/** 홈의 특가 칸과 내 동네. 첫 화면 묶음에 들어가니 가볍게 둔다 */
import '../home.css';
import { fmtWon, h, raw } from './dom.ts';

const TOWN = 'kkb-town';
export const town = () => { try { return localStorage.getItem(TOWN) ?? ''; } catch { return ''; } };
/** wide: 목록에서 고른 동네가 속한 곳('서울 금천구'). 직접 적었으면 비어 있다 */
export const setTown = (t: string, wide = '') => { try { if (t) { localStorage.setItem(TOWN, t); localStorage.setItem(`${TOWN}-in`, wide); } else { localStorage.removeItem(TOWN); localStorage.removeItem(`${TOWN}-in`); } } catch { /* 저장소를 쓸 수 없는 환경 */ } };
export const townIn = () => { try { return localStorage.getItem(`${TOWN}-in`) ?? ''; } catch { return ''; } };
/** 가게가 적은 동네가 내 동네인지. '독산1동'을 골라도 '독산동' 가게를 찾는다 */
export const inTown = (area: string, t = town()) => { const cut = (x: string) => x.replace(/제?\d+(?=동)/g, ''); return !!t && cut(area).includes(cut(t)); };

/** 시안의 특가 칸: 그림 위에 짧은 표시, 가게 이름, 상품, 값 */
export function dealTile(x: { href: string; kind: string; pic: Node; tag?: string; hot?: boolean; shop: string; name: string; now?: number; was?: number; note?: string }) {
  const off = x.now && x.was && x.was > x.now ? Math.round((1 - x.now / x.was) * 100) : 0;
  return h('a', { class: 'd-card', href: x.href, 'data-c': x.kind || undefined }, h('span', { class: 'd-card__p' }, x.pic, x.tag ? h('i', { 'data-hot': x.hot || undefined }, x.tag) : null),
    h('span', { class: 'd-card__t' }, h('small', {}, raw(x.shop)), h('b', {}, raw(x.name)), x.now ? h('p', { class: 'num' }, off ? h('em', {}, `${off}% `) : null, fmtWon(x.now), off ? raw(' ') : null, off ? h('s', {}, fmtWon(x.was!)) : null) : null, x.note ? h('small', {}, x.note) : null));
}
