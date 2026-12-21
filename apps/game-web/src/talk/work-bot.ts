/**
 * 업무 봇: 정한 시각에 오늘 업무를 대화방에 올리고, 보관 기간이 지난 내 할 일과 일정을 목록에서 지운다.
 * 다음 글은 서버에 예약해 두어 앱을 닫아도 올라간다. 앱이 열려 있는 동안 업무가 바뀌면 예약한 글도 바꾼다.
 * shortcut: 서버는 24시간까지만 맡아 주므로 봇을 켠 사람이 하루에 한 번은 앱을 열어야 한다, 서버 프로그램을 두면 필요 없다
 */
import { kindOf, sharedOf, stateOf, type MatrixClient, type Room } from './matrix.ts';
import { delayedAction } from './kit/schedule.ts';
import { txnId } from './session.ts';
import { books, botDue, botNext, dayOf, digest, docOf, docState, readSet, sealOf, staleWork, shifts, tasksOf, W, W_BOT, W_CLOCK, W_SET, type Bot, type Doc, type Entry, type Shift } from './work-data.ts';
import { forgot, planKey, planOn, readPlan, W_OK, W_PLAN } from './work-time.ts';

export const entries = (r: Room, type: string): Entry[] => sharedOf(r, type).map((e) => ({ id: e.state_key, by: e.sender, at: e.origin_server_ts, v: e.content }));
/** 오늘 업무를 글로. 휴가는 결재가 끝난 것만 */
export async function todayText(r: Room, now: number): Promise<string> {
  const name = (u: string) => r.members[u]?.name.slice(0, 80) || u.slice(1).split(':')[0]!, today = dayOf(now), signs = entries(r, W.sign), away: string[] = [];
  for (const d of entries(r, W.doc).map(docOf)) if (d.kind === 'leave' && dayOf(d.from) <= today && dayOf(d.to) >= today && docState(d, await sealOf(d), signs).state === 'ok') away.push(name(d.by));
  return digest(now, tasksOf(entries(r, W.task), entries(r, W.done)), books(entries(r, W.book)), away, name);
}
/** 그 시각까지의 기록을 받았는지 */
export const loaded = (r: Room, since: number) => !r.prev || Math.min(...r.msgs.map((m) => m.ts), ...r.extra.map((e) => e.origin_server_ts), Date.now()) <= since;
const loading = new Set<string>();
/** 지난 기록을 그 시각까지 받는다(한 번에 40쪽까지). 다 받았으면 true */
export async function loadSince(c: MatrixClient, r: Room, since: number): Promise<boolean> {
  if (loading.has(r.id)) return false; loading.add(r.id);
  try { for (let i = 0; i < 40 && !loaded(r, since); i++) await c.older(r); return loaded(r, since); } finally { loading.delete(r.id); }
}
/** 출퇴근 글을 짝짓는다. 매장 확인은 관리자가 올린 것만 센다 */
export function clockOf(r: Room): Shift[] {
  const pl = stateOf(r, 'm.room.power_levels') as { users?: Record<string, number>; users_default?: number }, boss = (u: string) => (pl.users?.[u] ?? pl.users_default ?? 0) >= 50, evs = r.extra.filter((e) => !e.redacted);
  const ok = new Set(evs.filter((e) => e.type === W_OK && boss(e.sender)).map((e) => String(e.content.ref)));
  return shifts(evs.filter((e) => e.type === W_CLOCK).map((e) => ({ sender: e.sender, at: e.origin_server_ts, v: e.content.v, id: e.event_id, away: e.content.away })), ok);
}
const okDocs = async (r: Room, kind: Doc['kind'], by: string) => { const signs = entries(r, W.sign), out: Doc[] = []; for (const d of entries(r, W.doc).map(docOf)) if (d.kind === kind && d.by === by && docState(d, await sealOf(d), signs).state === 'ok') out.push(d); return out; };
/** 근무표가 있는데 출근이나 퇴근을 적지 않았으면 한 번 알린다. shortcut: 앱이 열려 있을 때만, 푸시 서버가 근무표를 알게 되면 서버가 보낸다 */
export async function remindClock(c: MatrixClient, tell: (text: string, room: string) => void, now = Date.now()): Promise<void> {
  const me = c.session.userId;
  for (const r of c.rooms.values()) {
    if (r.invite || r.encrypted || kindOf(r) !== 'work' || !readSet(stateOf(r, W_SET)).on.includes('clock')) continue;
    const p = readPlan(stateOf(r, W_PLAN, planKey(me))), day = dayOf(now); if (!planOn(p, day) && !planOn(p, day - 1)) continue;
    if (!loaded(r, now - 2 * 86_400_000) && !await loadSince(c, r, now - 2 * 86_400_000).catch(() => false)) continue; // 기록을 다 모르면 잊었다고 하지 않는다
    const f = forgot(me, clockOf(r), p, await okDocs(r, 'leave', me), now), k = 'kkb-forgot'; if (!f) continue;
    const mark = `${r.id}|${f.key}`; try { if (localStorage.getItem(k) === mark) continue; localStorage.setItem(k, mark); } catch { return; }
    tell(f.v === 'in' ? '출근을 적었나요? 근무 시작 시각이 지났어요.' : '퇴근을 적었나요? 근무 끝 시각이 지났어요.', r.id);
  }
}
interface Queued { delay_id: string; room_id: string; delay: number; running_since: number; content: Record<string, unknown> }
const LIST = '/_matrix/client/unstable/org.matrix.msc4140/delayed_events', planned = new Map<string, string>();
const queued = async (c: MatrixClient, space: string) => (await c.call<{ delayed_events: Queued[] }>('GET', LIST)).delayed_events.filter((x) => x.content[W_BOT] === space);
const cancel = async (c: MatrixClient, list: Queued[]) => { for (const x of list) { const q = delayedAction(x.delay_id, 'cancel'); await c.call(q.method, q.path, q.body); } };
/** 서버에 맡긴 글을 거둔다: 봇을 끄거나 바꿀 때 */
export async function dropPlan(c: MatrixClient, space: string) { planned.delete(space); if (await c.supportsSchedule()) await cancel(c, await queued(c, space)); }
async function plan(c: MatrixClient, r: Room, bot: Bot, mark: Record<string, unknown>, now: number) {
  const at = botNext(bot, mark.day, now); if (!at || !await c.supportsSchedule()) return;
  const body = await todayText(r, at), sig = `${c.session.userId}|${bot.room}|${at}|${body}`; if (planned.get(r.id) === sig && mark.next === dayOf(at)) return;
  const list = await queued(c, r.id), same = list.find((x) => x.room_id === bot.room && x.content.body === body && Math.abs(x.running_since + x.delay - at) < 60_000);
  if (!same) await c.schedule(bot.room, { msgtype: 'm.text', body, [W_BOT]: r.id }, txnId(), at); // 새 글을 맡긴 뒤에 옛 글을 거둔다: 중간에 끊겨도 글이 빠지지 않게
  await cancel(c, list.filter((x) => x !== same));
  if (mark.next !== dayOf(at)) await c.setAccount(W_BOT, { day: mark.day, room: bot.room, next: dayOf(at) }, r.id);
  planned.set(r.id, sig);
}
const tidied = new Map<string, number>();
let busy = false;
export async function runWork(c: MatrixClient, now = Date.now()): Promise<void> {
  if (busy || !c.ready) return; busy = true;
  const me = c.session.userId, today = dayOf(now);
  try {
    for (const r of [...c.rooms.values()]) {
      if (r.invite || r.encrypted || kindOf(r) !== 'work') continue;
      const { bot, keep } = readSet(stateOf(r, W_SET)), to = bot && c.rooms.get(bot.room);
      try {
        let mark = r.mine.get(W_BOT);
        if (bot && to && !to.invite && !to.encrypted && botDue(bot, mark, me, now)) {
          if (mark?.next !== today) await c.send(to.id, await todayText(r, now), `bot-${today}-${r.id.slice(1, 40)}`); // 올린 뒤 기록하지 못해도 같은 번호라 두 번 올라가지 않는다
          mark = { day: today, room: to.id }; await c.setAccount(W_BOT, mark, r.id);
        }
        if (bot && bot.by === me && to && !to.invite && !to.encrypted && mark?.room === bot.room) await plan(c, r, bot, mark, now);
        else if (mark?.next) { await dropPlan(c, r.id); await c.setAccount(W_BOT, { day: mark.day, room: mark.room }, r.id); }
        if (keep && tidied.get(`${me}|${r.id}`) !== today) {
          for (const [type, id] of staleWork(now, keep, me, entries(r, W.task), entries(r, W.done), entries(r, W.book))) await c.setShared(r, type, id, null);
          tidied.set(`${me}|${r.id}`, today);
        }
      } catch { /* 연결이 끊겼으면 다음 차례에 다시 한다 */ }
    }
  } finally { busy = false; }
}
