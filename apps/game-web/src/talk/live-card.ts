/** 대화방에 남는 라이브 안내 카드. 누르면 라이브 화면을 불러온다 */
import { h, raw } from '../ui/dom.ts';
import { KINDS, LIVE, LIVE_END, readLive } from './p2p/live.ts';
import { powerOf } from './room-plus.ts';
import { actBtn } from './session.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';

const OLD = 12 * 3_600_000;
/** 연 사람이나 방장이 끝냈거나 12시간이 지났으면 끝난 것 */
export const liveOver = (r: Room, m: Msg, id: string, now = Date.now()) => now - m.ts > OLD || r.msgs.some((x) => (x.content?.[LIVE_END] as { id?: unknown } | undefined)?.id === id && (x.sender === m.sender || powerOf(r, x.sender) >= 50));
export function liveCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  if (m.deleted) return null;
  if (m.content?.[LIVE_END]) return h('p', { class: 'is-gone' }, '라이브가 끝났어요');
  const x = readLive(m.content?.[LIVE]); if (!x) return null; const over = liveOver(r, m, x.id);
  return h('div', { class: 'talk-file talk-call' }, h('b', {}, over ? KINDS[x.kind] : raw('🔴 '), over ? null : h('span', {}, KINDS[x.kind])), x.title ? h('span', {}, raw(x.title)) : null, h('small', {}, over ? '끝났어요' : '지금 하고 있어요'),
    over ? null : actBtn('참여하기', 'btn--sm', async () => (await import('./live-ui.ts')).enterLive(c, r, x, m.sender)));
}
