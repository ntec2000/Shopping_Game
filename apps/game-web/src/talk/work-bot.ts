/**
 * 업무 봇: 정한 시각에 오늘 업무를 대화방에 올리고, 보관 기간이 지난 내 할 일과 일정을 목록에서 지운다.
 * shortcut: 봇을 켠 사람의 앱이 열려 있을 때만 움직인다, 서버 프로그램을 두면 서버가 올린다
 */
import { kindOf, sharedOf, stateOf, type MatrixClient, type Room } from './matrix.ts';
import { books, botDue, dayOf, digest, docOf, docState, readSet, sealOf, staleWork, tasksOf, W, W_BOT, W_SET, type Entry } from './work-data.ts';

export const entries = (r: Room, type: string): Entry[] => sharedOf(r, type).map((e) => ({ id: e.state_key, by: e.sender, at: e.origin_server_ts, v: e.content }));
/** 오늘 업무를 글로. 휴가는 결재가 끝난 것만 */
export async function todayText(r: Room, now: number): Promise<string> {
  const name = (u: string) => r.members[u]?.name.slice(0, 80) || u.slice(1).split(':')[0]!, today = dayOf(now), signs = entries(r, W.sign), away: string[] = [];
  for (const d of entries(r, W.doc).map(docOf)) if (d.kind === 'leave' && dayOf(d.from) <= today && dayOf(d.to) >= today && docState(d, await sealOf(d), signs).state === 'ok') away.push(name(d.by));
  return digest(now, tasksOf(entries(r, W.task), entries(r, W.done)), books(entries(r, W.book)), away, name);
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
        if (bot && to && !to.invite && !to.encrypted && botDue(bot, r.mine.get(W_BOT), me, now)) {
          await c.send(to.id, await todayText(r, now), `bot-${today}-${r.id.slice(1, 40)}`); // 올린 뒤 기록하지 못해도 같은 번호라 두 번 올라가지 않는다
          await c.setAccount(W_BOT, { day: today, room: to.id }, r.id);
        }
        if (keep && tidied.get(`${me}|${r.id}`) !== today) {
          for (const [type, id] of staleWork(now, keep, me, entries(r, W.task), entries(r, W.done), entries(r, W.book))) await c.setShared(r, type, id, null);
          tidied.set(`${me}|${r.id}`, today);
        }
      } catch { /* 연결이 끊겼으면 다음 차례에 다시 한다 */ }
    }
  } finally { busy = false; }
}
