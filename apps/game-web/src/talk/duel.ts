/** 대화방 게임 대결: 24시간 안에 낸 점수 가운데 높은 쪽이 이긴다. 포인트나 경품은 없다 */
import { h, raw, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { duelContent, duelResult, SCORE, scoreContent } from './kit/together.ts';
import type { TEvent } from './kit/event.ts';
import { others, type MatrixClient, type Room } from './matrix.ts';

/** 점수가 높을수록 이기는 무료 게임만 (pages/arcade.ts의 아이디) */
export const DUELS = [['stroop', '🎨', '색 이름'], ['simon', '🧩', '기억 패턴'], ['mole', '🔨', '두더지 잡기'], ['calc', '➗', '빠른 계산'], ['stack', '📦', '상자 쌓기'], ['merge', '➕', '숫자 합치기'], ['catch', '🛒', '장바구니 받기']] as const;
const KEY = 'kkb-duel', HOURS = 24 * 3_600_000;
type Open = { room: string; game: string; until: number };
export interface Duel { to: string; until: number }
/** 받은 대결 값이 맞는지 (기한은 하루까지만 인정) */
export function readDuel(e: TEvent): (Duel & { game: string }) | null {
  const v = e.content[SCORE] as { game?: unknown; duel?: { to?: unknown; until?: unknown } } | undefined, d = v?.duel;
  if (!d || typeof d !== 'object' || !DUELS.some(([id]) => id === v?.game) || typeof d.to !== 'string' || !/^@[^\s:]+:[^\s]+$/.test(d.to) || d.to.length > 255 || typeof d.until !== 'number' || d.until <= e.origin_server_ts || d.until > e.origin_server_ts + HOURS + 60_000) return null;
  return { game: v!.game as string, to: d.to, until: d.until };
}
export async function openDuel(c: MatrixClient, r: Room) {
  const { actBtn, txnId } = await import('./session.ts');
  const peers = others(r, c.session.userId), who = h('select', { class: 'inp', 'aria-label': '상대' }, ...peers.map((id) => h('option', { value: id }, raw(r.members[id]!.name.slice(0, 50)))));
  if (!peers.length) { toast('상대가 들어온 뒤에 신청할 수 있어요.'); return; }
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '게임 대결'), h('p', { class: 'muted' }, '24시간 안에 낸 가장 높은 점수로 겨뤄요. 포인트나 경품은 없어요.'), peers.length > 1 ? who : null,
    ...DUELS.map(([id, em, name]) => actBtn(`${em} ${name}`, 'btn--ghost btn--block', async () => { await c.event(r.id, 'm.room.message', duelContent(id, name, peers.length > 1 ? who.value : peers[0]!, Date.now() + HOURS), txnId()); m.close(); }))), { label: '게임 대결' });
}
export function duelCard(c: MatrixClient, r: Room, e: TEvent, evs: readonly TEvent[]): HTMLElement | null {
  const d = readDuel(e); if (!d) return null;
  const [, em, title] = DUELS.find(([id]) => id === d.game)!, res = duelResult(evs, d.game, e.sender, d.to, e.origin_server_ts, d.until), done = Date.now() > d.until, name = (u: string) => (r.members[u]?.name ?? u).slice(0, 50), me = c.session.userId;
  const line = (u: string, n: number | null) => h('p', { class: 'duel-row' }, raw(name(u)), h('b', { class: 'num' }, n === null ? '아직' : `${n}점`));
  return h('section', { class: 'room-plus-card' }, h('h3', {}, `${em} ${title}`), line(e.sender, res.a), line(d.to, res.b),
    h('small', {}, done ? (res.winner === null ? '아무도 점수를 내지 않았어요' : res.winner === 'draw' ? '비겼어요' : raw(`🏆 ${name(res.winner)}`)) : `마감까지 ${Math.max(1, Math.ceil((d.until - Date.now()) / 3_600_000))}시간`),
    !done && (me === e.sender || me === d.to) ? h('a', { class: 'btn btn--block', role: 'button', href: `#/arcade/${d.game}`, onclick: () => { const v: Open = { room: r.id, game: d.game, until: d.until }; sessionStorage.setItem(KEY, JSON.stringify(v)); } }, '게임 하러 가기') : null);
}
/** 게임이 끝났을 때: 대결 중이면 점수를 보내는 단추 */
export async function duelSend(game: string, score: number): Promise<HTMLElement | null> {
  const { actBtn, client, txnId } = await import('./session.ts');
  let v: Partial<Open> = {}; try { v = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Partial<Open>; } catch { /* 없는 것과 같다 */ }
  const c = client, r = typeof v.room === 'string' ? c?.rooms.get(v.room) : undefined, title = DUELS.find(([id]) => id === game)?.[2];
  if (!c || !r || !title || v.game !== game || !Number.isSafeInteger(score) || typeof v.until !== 'number' || Date.now() > v.until) return null;
  return actBtn('대결 방에 점수 보내기', 'btn--block', async () => { await c.event(r.id, 'm.room.message', scoreContent(game, score, title), txnId()); location.hash = `#/talk/r/${encodeURIComponent(r.id)}`; });
}
