/** 친구 이름 옆 디데이: 친구가 공개한 생일과 D-Day, 내가 그 친구 앞으로 적어 둔 기념일 가운데 가장 가까운 하나. 지난 날은 보이지 않는다 */
import { h, tr } from '../ui/dom.ts';
import { lucide } from '../ui/lucide.ts';
import { ANNIV, readAnnivs } from './app/anniv.ts';
import { blockedOf, friendsOf } from './friends.ts';
import { dText, nearest } from './marks-data.ts';
import type { MatrixClient } from './matrix.ts';
import { peek } from './peek.ts';
import './friend-day.css';


const KEY = 'kkb-friend-day';
export const dayShown = () => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };
export const showDay = (on: boolean) => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* 이번만 */ } };

/** 친구가 아니거나 차단한 사람, 공개한 날이 없는 친구는 null */
export function dayChip(c: MatrixClient, id: string | undefined): HTMLElement | null {
  if (!id || !dayShown() || !friendsOf(c).friends[id] || blockedOf(c).includes(id)) return null;
  const p = peek(c, id), x = nearest(p.born, p.days, readAnnivs(c.account.get(ANNIV)?.items).filter((a) => a.who === id)); if (!x) return null;
  const say = () => x.birth ? tr('생일') : x.title;
  return h('span', { class: `fd${x.left ? x.left <= 7 ? ' is-soon' : '' : ' is-today'}`, role: 'img', 'aria-label': (x.left ? tr('{0}까지 {1}일 남음').replace('{1}', String(x.left)) : tr('오늘은 {0}')).replace('{0}', say) }, lucide(x.birth ? 'cake' : 'calendar-days'), h('span', { class: 'num' }, dText(x.left)));
}
