/** 홈의 특가 칸과 내 동네. 첫 화면 묶음에 들어가니 가볍게 둔다 */
import '../home.css';
import { fmtWon, h, raw } from './dom.ts';

const TOWN = 'kkb-town';
export const town = () => { try { return localStorage.getItem(TOWN) ?? ''; } catch { return ''; } };
export const setTown = (t: string) => { try { if (t) localStorage.setItem(TOWN, t); else localStorage.removeItem(TOWN); } catch { /* 저장소를 쓸 수 없는 환경 */ } };

/** 시안의 특가 칸: 그림 위에 짧은 표시, 가게 이름, 상품, 값 */
export function dealTile(x: { href: string; kind: string; pic: Node; tag?: string; hot?: boolean; shop: string; name: string; now?: number; was?: number; note?: string }) {
  const off = x.now && x.was && x.was > x.now ? Math.round((1 - x.now / x.was) * 100) : 0;
  return h('a', { class: 'd-card', href: x.href, 'data-c': x.kind || undefined }, h('span', { class: 'd-card__p' }, x.pic, x.tag ? h('i', { 'data-hot': x.hot || undefined }, x.tag) : null),
    h('span', { class: 'd-card__t' }, h('small', {}, raw(x.shop)), h('b', {}, raw(x.name)), x.now ? h('p', { class: 'num' }, off ? h('em', {}, `${off}% `) : null, fmtWon(x.now), off ? raw(' ') : null, off ? h('s', {}, fmtWon(x.was!)) : null) : null, x.note ? h('small', {}, x.note) : null));
}
