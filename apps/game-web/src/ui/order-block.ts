/** 홈의 배달·택배·포장·예약·견적 다섯 칸과 펼쳐 보는 진행 상태. 대화방 주문과 매장·쇼핑몰 주문을 함께 센다 */
import { api } from '../api/index.ts';
import type { Order as Pickup } from '../pages/orders.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { PARCELS, readParcels } from '../talk/app/parcel.ts';
import { roomHref } from '../talk/session.ts';
import { allOrders, whenText, type Order } from '../talk/shop-order.ts';
import { emoji3d } from './emoji3d.ts';
import { fmtNum, fmtWon, h, raw, set, tr } from './dom.ts';

export type Kind = 'dlv' | 'post' | 'pick' | 'book' | 'ask';
export interface Going { kind: Kind; shop: string; title: string; at: number; step: number; note?: string; href: string; price?: number; done?: boolean }
export const KINDS: Record<Kind, { em: string; name: string; steps: string[]; doing: string[] }> = {
  dlv: { em: '🚚', name: '배달', steps: ['주문 완료', '조리 중', '배달 중', '배달 완료'], doing: ['접수', '조리', '진행', '완료'] },
  post: { em: '📦', name: '택배', steps: ['주문 접수', '상품 준비', '배송 중', '배송 완료'], doing: ['접수', '준비', '배송', '완료'] },
  pick: { em: '🛍️', name: '포장', steps: ['주문 접수', '포장 중', '포장 완료', '픽업 완료'], doing: ['접수', '포장', '완료', '픽업'] },
  book: { em: '📅', name: '예약', steps: ['예약 요청', '예약 확정', '방문 예정', '방문 완료'], doing: ['요청', '확정', '방문', '완료'] },
  ask: { em: '🧾', name: '견적', steps: ['견적 요청', '회신 대기', '견적 도착', '거래 확정'], doing: ['요청', '대기', '도착', '확정'] },
};
const OVER = ['no', 'gone', 'past'];
/** 대화방 주문 하나가 어디까지 왔는지. 값은 이미 수량까지 셈한 총액이다. 거절·취소·지난 것은 빼고, 문의는 세지 않는다 */
export function goingOf(o: Pick<Order, 'mine' | 'state' | 'at'>, href: string, now = Date.now()): Going | null {
  const m = o.mine, s = o.state; if (OVER.includes(s)) return null;
  if (m.order === 'ask') return m.q ? null : { kind: 'ask', shop: m.shopName, title: m.title, at: o.at, step: s === 'quoted' ? 2 : 1, href };
  const kind: Kind = m.dlv ? m.dlv.post ? 'post' : 'dlv' : m.way === 'pickup' ? 'pick' : 'book', done = s === 'done';
  const step = done ? 3 : kind === 'book' ? s === 'wait' ? 0 : m.start - now < 86_400_000 ? 2 : 1 : s === 'out' ? 2 : s === 'cook' ? 1 : s === 'yes' && kind === 'post' ? 1 : 0;
  return { kind, shop: m.shopName, title: m.title, at: m.start || o.at, step, href, price: m.price, done };
}
const PICK: Record<string, number> = { placed: 0, accepted: 1, ready: 2, picked: 3 }, SHIP: Record<string, number> = { placed: 0, accepted: 1, ready: 1, shipped: 2, delivered: 3 };
/** 매장 픽업과 쇼핑몰 주문 */
export function pickupOf(o: Pickup): Going | null {
  const post = !!o.shipping, step = (post ? SHIP : PICK)[o.status]; if (step === undefined) return null;
  return { kind: post ? 'post' : 'pick', shop: o.storeName, title: o.summary, at: Date.parse(o.pickupAt ?? '') || 0, step, href: '#/orders', price: o.total, done: step === 3 };
}
/** 내 주문을 모두 모은다. 한쪽을 못 받아도 나머지는 보인다 */
export async function goings(c: MatrixClient | null): Promise<Going[]> {
  const shop = await api.raw<{ rows: Pickup[] }>('GET', '/v1/orders').then((x) => x.rows, () => [] as Pickup[]);
  const talk = c ? allOrders(c).filter((o) => o.who === c.session.userId).map((o) => goingOf(o, roomHref(o.r.id))) : [];
  const box = c ? readParcels(c.account.get(PARCELS)).filter((p) => !p.got).map((p): Going => ({ kind: 'post', shop: '택배 보관함', title: p.name || p.no, at: p.at, step: 2, href: '#/parcels' })) : [];
  return [...talk, ...shop.map(pickupOf), ...box].filter((x) => x !== null).sort((a, b) => Number(!!a.done) - Number(!!b.done) || b.at - a.at);
}
export const stepBar = (g: Going) => h('ol', { class: 'ly-steps', 'aria-label': tr('{0}단계 가운데 {1}').replace('{0}', '4').replace('{1}', tr(KINDS[g.kind].steps[g.step]!)) }, ...KINDS[g.kind].steps.map((t, i) => h('li', { class: i < g.step ? 'is-done' : undefined, 'aria-current': i === g.step ? 'step' : undefined }, t)));
export const goingCard = (g: Going) => h('a', { class: 'ly-order', href: g.href }, h('span', { class: 'ly-order__h' }, h('b', {}, raw(g.shop || tr(KINDS[g.kind].name))), h('i', {}, KINDS[g.kind].steps[g.step]!)), h('span', {}, raw(g.title)),
  g.kind === 'book' ? h('span', { class: 'ly-order__w' }, '예약 시간 · ', raw(whenText(g.at))) : stepBar(g), g.kind === 'ask' ? h('span', { class: 'ly-order__w' }, g.step === 2 ? '견적이 왔어요. 눌러서 비교해 보세요' : '가게의 답을 기다리고 있어요') : g.price ? h('b', { class: 'num' }, fmtWon(g.price)) : null);

const OPEN = 'kkb-home-orders';
export function orderBlock(client: () => MatrixClient | null): HTMLElement {
  let list: Going[] = [], pick: Kind | '' = '', open = false; try { open = sessionStorage.getItem(OPEN) === '1'; } catch { /* 저장소를 쓸 수 없는 환경 */ }
  const tiles = h('div', { class: 'ly-five', role: 'group', 'aria-label': '배달·택배·포장·예약·견적' }), cards = h('div', { class: 'ly-orders', id: 'ly-orders' }), more = h('button', { type: 'button', class: 'ly-fold', 'aria-controls': 'ly-orders' }), all = h('button', { type: 'button', class: 'ly-all' }, '전체 보기 ›');
  const draw = () => {
    set(tiles, ...(Object.keys(KINDS) as Kind[]).map((k) => { const on = list.filter((g) => g.kind === k && !g.done), v = KINDS[k];
      return h('button', { type: 'button', class: 'ly-five__b', 'aria-pressed': String(open && pick === k), onclick: () => { const same = open && pick === k; pick = same ? '' : k; open = !same; draw(); } }, h('span', { class: 'ly-five__i', 'aria-hidden': 'true' }, emoji3d(v.em, 22)), h('b', {}, v.name), h('small', { class: 'num' }, on.length ? `${tr(v.doing[on[0]!.step]!)} ${fmtNum(on.length)}` : '없음')); }));
    more.setAttribute('aria-expanded', String(open)); more.textContent = tr(open ? '접기' : '펼치기'); cards.hidden = !open;
    const now = list.filter((g) => pick ? g.kind === pick : !g.done).slice(0, 10);
    set(cards, ...now.map(goingCard), now.length ? null : h('p', { class: 'muted' }, pick ? tr('진행 중인 {0} 내역이 없어요.').replace('{0}', tr(KINDS[pick].name)) : '진행 중인 주문이 없어요.'));
    try { sessionStorage.setItem(OPEN, open ? '1' : ''); } catch { /* 이번에만 기억하지 않는다 */ }
  };
  more.onclick = () => { open = !open; if (!open) pick = ''; draw(); };
  all.onclick = () => { pick = ''; open = true; draw(); };
  draw(); const load = () => void goings(client()).then((l) => { list = l; draw(); }, () => {}); load();
  return h('section', { class: 'ly-block', 'aria-label': '내 주문' }, tiles, h('div', { class: 'ly-h ly-h--s' }, h('h2', {}, '내 주문 · 배송 · 포장 · 예약 · 견적'), h('span', {}, all, more)), cards);
}
