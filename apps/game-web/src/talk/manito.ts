/** 대화방 마니또 카드: 열기 → 참여 → 뽑기 → 밝히기. 뽑은 결과는 받는 사람만 풀 수 있게 잠가 보낸다(약속은 life/manito-room.ts) */
import '../life.css';
import { h, locale, raw, set, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, txnId } from './session.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { day } from '../life/day.ts';
import { draw, MAX, MIN, missionOf } from '../life/manito.ts';
import { gameOf, keepKeys, lock, MANITO, myKeys, newKeys, open, publicOf, readNote, type Game, type Line, type Note } from '../life/manito-room.ts';
import { banPick, openNote } from '../life/manito-ui.ts';

const send = (c: MatrixClient, room: string, body: string, note: Note) => c.event(room, 'm.room.message', { msgtype: 'm.text', body: `🎁 ${body}`, [MANITO]: note }, txnId());
const linesOf = (r: Room): Line[] => r.msgs.flatMap((m) => { const note = m.deleted ? null : readNote(m.content?.[MANITO]); return note ? [{ sender: m.sender, ts: m.ts, note }] : []; });
const nice = (d: string) => new Date(`${d}T00:00`).toLocaleDateString(locale(), { month: 'long', day: 'numeric', weekday: 'short' });
const ask = (title: string, ...x: (HTMLElement | null)[]) => openModal(h('div', { class: 'sheet talk-ask lf-sheet' }, h('h2', {}, title), ...x), { label: title });
const input = (label: string, max: number) => h('input', { class: 'inp', 'aria-label': label, maxlength: max });

export function openManito(c: MatrixClient, roomId: string) {
  const title = input('이름', 40), note = input('약속', 200), end = new Date(); end.setDate(end.getDate() + 7); title.value = tr('우리 방 마니또'); note.placeholder = tr('예: 선물 없이 응원만, 5천 원 안쪽');
  const until = h('input', { class: 'inp', type: 'date', 'aria-label': '밝히는 날', min: day(), value: day(end) });
  const m = ask('마니또', h('p', { class: 'muted' }, '참여한 사람끼리 한 사람씩 몰래 챙겨 줘요. 셋이 모이면 뽑을 수 있어요.'), h('label', {}, '이름', title), h('label', {}, '서로 정한 약속 (선택)', note), h('label', {}, '밝히는 날', until),
    actBtn('마니또 열기', 'btn--block', async () => {
      const v: Note = { t: 'start', id: crypto.randomUUID(), title: title.value.trim(), note: note.value.trim(), until: until.value }; if (!v.title) throw new Error(tr('이름을 적어 주세요.')); if (!readNote(v) || v.until < day()) throw new Error(tr('밝히는 날을 오늘이나 그 뒤로 골라 주세요.'));
      await send(c, roomId, `${tr('마니또')}: ${v.title}`, v); m.close();
    }));
}

/** 방에 아직 있는 참여자만 */
const here = (r: Room, g: Game) => [...g.joins].filter(([u]) => r.members[u]?.membership === 'join');
const nameOf = (r: Room, u: string) => (r.members[u]?.name ?? u).slice(0, 30);

function join(c: MatrixClient, r: Room, g: Game) {
  const wish = input('받고 싶은 것이나 좋아하는 것', 100), me = c.session.userId;
  const m = ask('마니또 참여', h('label', {}, '받고 싶은 것이나 좋아하는 것 (선택)', wish), h('p', { class: 'muted' }, '적은 글은 방 사람들이 볼 수 있어요. 누가 나를 챙기는지는 밝히는 날까지 보이지 않아요.'),
    actBtn('참여하기', 'btn--block', async () => { const k = await newKeys(); await keepKeys(me, g.start.id, k); await send(c, r.id, tr('마니또에 참여했어요'), { t: 'join', id: g.start.id, key: await publicOf(k), wish: wish.value.trim() }); m.close(); }));
}
function pick(c: MatrixClient, r: Room, g: Game) {
  const people = here(r, g), ban: [string, string][] = [], bans = banPick(() => people.map(([u]) => [u, nameOf(r, u)] as const), ban);
  const m = ask('마니또 뽑기', h('p', {}, `${people.length}명을 섞어서 뽑아요. 전체 결과는 누구에게도 보여 주지 않아요.`), g.draw ? h('p', { class: 'muted' }, '다시 뽑으면 앞의 쪽지는 쓰지 않아요.') : null, h('details', {}, h('summary', {}, '서로 뽑히지 않게 하기'), bans.el),
    actBtn('뽑기', 'btn--block', async () => {
      if (people.length > MAX) throw new Error(tr('{0}명까지 할 수 있어요.').replace('{0}', String(MAX)));
      const got = draw(people.map(([u]) => u), ban); if (!got) throw new Error(tr('이 조건으로는 짝을 지을 수 없어요. 서로 안 되는 짝을 줄이거나 사람을 더해 주세요.'));
      await send(c, r.id, tr('마니또를 뽑았어요. 내 쪽지를 펴 보세요'), await lock(g.start.id, got, (u) => g.joins.get(u)!.key)); m.close();
    }));
}
/** 내 쪽지를 연다. 열쇠가 없으면 까닭을 알린다 */
async function mine(c: MatrixClient, g: Game): Promise<string> {
  const k = await myKeys(c.session.userId, g.start.id).catch(() => undefined), why = tr('이 기기에서 참여한 기록이 없어 쪽지를 열 수 없어요. 다시 참여하고, 연 사람에게 다시 뽑아 달라고 해 주세요.'); if (!k) throw new Error(why);
  try { return await open(g.draw!, c.session.userId, k.privateKey); } catch { throw new Error(why); }
}

/** 대화 속 카드. 참여와 밝히기는 한 줄로만 보인다 */
export function manitoCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const n = m.deleted ? null : readNote(m.content?.[MANITO]); if (!n) return null;
  const line = (t: string) => h('p', { class: 'is-gone' }, raw(t));
  if (n.t === 'join') return line(`${tr('마니또에 참여했어요')}${n.wish ? ` · ${n.wish}` : ''}`);
  if (n.t === 'reveal') return line(tr('나는 {0}님의 마니또였어요').replace('{0}', nameOf(r, n.to)));
  const g = gameOf(n.id, linesOf(r)); if (!g) return line(tr('마니또 카드가 더 위에 있어요. 이전 대화를 불러와 주세요.'));
  const me = c.session.userId, people = here(r, g), joined = g.joins.has(me), drawn = !!g.draw && Object.hasOwn(g.draw.to, me), out = day() >= g.start.until, host = g.host === me;
  const peek = async () => { let to = ''; try { to = await mine(c, g); } catch (e) { if (!out) join(c, r, g); throw e; } const wish = g.joins.get(to)?.wish ?? ''; const x = ask('내 쪽지', openNote(nameOf(r, to), missionOf(`${g.start.id}|${me}`, day()), wish), h('p', { class: 'muted' }, out ? '밝히는 날이 됐어요. 이제 알려도 돼요.' : `밝히는 날은 ${nice(g.start.until)}이에요. 그때까지 비밀이에요.`), out && !g.reveals.has(me) ? actBtn('내가 마니또였다고 밝히기', 'btn--block', async () => { await send(c, r.id, tr('나는 {0}님의 마니또였어요').replace('{0}', nameOf(r, to)), { t: 'reveal', id: g.start.id, to }); x.close(); }) : null); };
  const say = h('p', { class: 'muted', role: 'status' }); set(say, g.draw ? (drawn ? (out ? '오늘부터 밝힐 수 있어요' : '뽑기가 끝났어요. 내 쪽지를 펴 보세요') : '이미 뽑았어요. 다음에 함께해요') : people.length < MIN ? `${MIN - people.length}명 더 참여하면 뽑을 수 있어요` : host ? '이제 뽑을 수 있어요' : '연 사람이 뽑으면 쪽지가 와요');
  return h('section', { class: 'room-plus-card mn-card lf-pool' }, h('h3', {}, raw(g.start.title)), g.start.note ? h('p', {}, raw(g.start.note)) : null,
    h('p', {}, `${people.length}명 참여`, raw(' · '), `${nice(g.start.until)}에 밝혀요`), h('div', { class: 'mn-steps', 'aria-hidden': 'true' }, ...[true, !!g.draw, !!g.draw && out].map((on) => h('i', { class: on ? 'is-on' : undefined }))), say,
    drawn ? actBtn('내 쪽지 펴기', 'btn--block', peek) : null, !g.draw && !joined ? actBtn('참여하기', 'btn--block', async () => join(c, r, g)) : null,
    host && people.length >= MIN && (!g.draw || !out) ? actBtn(g.draw ? '다시 뽑기' : '뽑기', g.draw || !joined ? 'btn--line btn--sm' : 'btn--block', async () => pick(c, r, g)) : null,
    g.reveals.size ? h('ul', { class: 'mn-all' }, ...[...g.reveals].map(([a, b]) => h('li', {}, h('span', {}, raw(nameOf(r, a))), h('small', {}, '챙긴 사람'), h('span', {}, raw(nameOf(r, b)))))) : null);
}
