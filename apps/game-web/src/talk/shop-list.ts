/** 톡 목록의 가게 줄과 처리 상태, 대화방의 큰 단추. 예약과 견적의 규칙은 app/shop.ts에 있다 */
import '../shops.css';
import { fmtNum, fmtWon, h, raw, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { faqHit, stopNow } from './app/shop-plus.ts';
import { CATS, liveDeals, orderTag, readShop, SHOP, type Faq, type Shop } from './app/shop.ts';
import { kindOf, lastTs, others, stateOf, type MatrixClient, type Msg, type Room } from './matrix.ts';
import { avatar, time } from './session.ts';
import { allOrders, joinedIn, orderBox, whenText, type Order } from './shop-order.ts';

const ownerOf = (r: Room) => r.state.get('m.room.create|')?.sender ?? '';
/** 단골이거나 내가 연 가게 */
export function myShopsIn(c: Pick<MatrixClient, 'rooms'>): Map<string, Shop> {
  const out = new Map<string, Shop>();
  for (const r of c.rooms.values()) { const s = !r.encrypted && !r.invite && kindOf(r) === 'shop' ? readShop(stateOf(r, SHOP)) : null; if (s && !s.closed) out.set(r.id, s); }
  return out;
}
/** 방마다 가장 새로운, 아직 끝나지 않은 예약이나 견적 */
export function openOrders(c: MatrixClient): Map<string, Order> {
  const out = new Map<string, Order>();
  for (const o of allOrders(c)) if (!out.has(o.r.id) && orderTag(o, c.session.userId)) out.set(o.r.id, o);
  return out;
}

export type Show = 'all' | 'deal' | 'team';
/** 가게 한 줄: 살아 있는 특가나 공동구매가 있으면 그것을, 없으면 마지막 글을 보인다 */
export function shopRow(c: MatrixClient, r: Room, s: Shop, pick: Show): HTMLElement | null {
  const live = liveDeals(s, Date.now()), d = live.find((x) => pick === 'all' || !!x.goal === (pick === 'team')); if (pick === 'team' && !d) return null;
  const stop = d || pick !== 'all' ? null : stopNow(s, Date.now()), what = stop ? h('small', { class: 'sh-state' }, h('b', {}, '서는 곳'), raw(` ${stop.place} · ${whenText(stop.from)}`)) : d ? h('small', { class: 'sh-state' }, h('b', {}, d.goal ? tr('{0}/{1}명 참여').replace('{0}', fmtNum(joinedIn(r, d.id))).replace('{1}', fmtNum(d.goal)) : tr('특가')), raw(` ${d.title} ${fmtWon(d.now)} · ${whenText(d.until)}`), ' 마감') : h('small', {}, pick === 'deal' ? '지금은 특가가 없어요' : raw(r.msgs.at(-1)?.body.slice(0, 120) ?? s.area));
  const face = stateOf(r, 'm.room.avatar').url;
  return h('li', { class: `talk-list-entry${r.unread ? ' is-new' : ''}` }, h('a', { class: 'talk-row', href: `#/shops/${encodeURIComponent(r.id)}` }, h('span', { class: 'talk-whole' }, avatar(r.title, typeof face === 'string' && face ? face : undefined, r.id)),
    h('span', { class: 'talk-row__t' }, h('b', {}, h('span', {}, raw(r.title)), ownerOf(r) === c.session.userId ? h('span', { class: 'inv-tag' }, '내 가게') : h('span', { class: 'talk-kind', 'data-k': d?.goal ? 'group' : s.cat === 'truck' ? 'truck' : 'deal' }, d?.goal ? '공구톡방' : s.cat === 'truck' ? '푸드트럭' : '단골특가')), what), h('span', { class: 'talk-row__m num' }, time(lastTs(r)), r.unread ? h('i', { class: 'k-n num', 'aria-label': `안 읽은 메시지 ${r.unread}개` }, r.unread > 99 ? '99+' : fmtNum(r.unread)) : null)));
}
export const dealCount = (shops: Map<string, Shop>, team: boolean) => [...shops.values()].reduce((n, s) => n + liveDeals(s, Date.now()).filter((d) => !!d.goal === team).length, 0);

function openFaq(r: Room, s: Shop) {
  openModal(h('section', { class: 'sheet talk-ask club' }, h('h2', {}, '자주 묻는 질문'), ...s.faq.map((f) => h('details', { class: 'sh-who' }, h('summary', {}, raw(f.q)), h('p', { class: 'sh-say' }, raw(f.a)))), h('a', { class: 'btn btn--block', href: `#/shops/${encodeURIComponent(r.id)}` }, '가게 보기')), { label: '자주 묻는 질문' });
}
export interface Bar { key: string; el: HTMLElement | null }
/** 입력 칸 위에 늘 보이는 한 줄: 지금 할 일 하나와 자주 묻는 질문. 할 일 단추는 예약 카드의 첫째 단추를 그대로 쓴다 */
/** card: 매장 톡 방의 사장님에게 '예약 카드 보내기' */
export function roomBar(c: MatrixClient, rooms: readonly Room[], peer: string, old: Bar | null, card?: () => void, quick?: () => void, menu = ''): Bar {
  const open = openOrders(c), o = rooms.map((r) => open.get(r.id)).filter((x) => x !== undefined).sort((a, b) => b.at - a.at)[0];
  const shop = [...myShopsIn(c)].map(([id, s]) => ({ r: c.rooms.get(id)!, s })).find((x) => ownerOf(x.r) === peer && x.s.faq.length);
  const key = `${card ? 'card|' : ''}${menu}${o ? `${o.id}|${o.state}|${o.at}|${JSON.stringify(o.theirs)}` : ''}|${shop ? shop.r.id + JSON.stringify(shop.s.faq) : ''}`;
  if (old?.key === key) return old; // 같은 내용이면 누르던 단추를 그대로 둔다
  if (!o && !shop && !card && !menu) return { key, el: null };
  const act = o && orderBox(c, o.r, o.id, o.who).querySelector<HTMLElement>('.btn:not(.btn--ghost)'); act?.classList.remove('btn--sm');
  const price = o && (o.theirs?.order === 'quote' ? o.theirs.price : o.mine.order === 'book' ? o.mine.price : 0);
  return { key, el: h('div', { class: 'sh-now' }, o ? h('span', { class: 'sh-now__t' }, h('b', {}, orderTag(o, c.session.userId)), h('small', {}, raw(`${o.mine.title}${price ? ` · ${fmtWon(price)}` : ''}`))) : null, act ?? null, menu ? h('a', { class: 'btn btn--ghost btn--sm', href: menu }, '주문표') : null,
      shop ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => openFaq(shop.r, shop.s) }, '자주 묻는 질문') : null,
      card ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: card }, '예약 카드 보내기') : null, card && quick ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: quick }, '자주 쓰는 답') : null) };
}

/* ── 자동으로 답하기 ── */
/** 1:1 대화 상대 가운데 자동 답을 켠 가게. 두 사람 모두 단골방에 있어 같은 답을 볼 수 있을 때만 */
export function autoShops(c: MatrixClient, room: Room): { owner: string; name: string; faq: Faq[] }[] {
  if (room.encrypted || room.title) return []; const me = c.session.userId, peer = others(room, me)[0]; if (!peer) return [];
  return [...c.rooms.values()].filter((r) => !r.invite && !r.encrypted && kindOf(r) === 'shop' && [me, peer].includes(ownerOf(r)) && [me, peer].every((u) => r.members[u]?.membership === 'join')).flatMap((r) => { const s = readShop(stateOf(r, SHOP)); return s?.auto && !s.closed ? [{ owner: ownerOf(r), name: r.title, faq: s.faq }] : []; });
}
/** 손님이 쓴 글에 맞는 답 */
export function autoAnswer(shops: ReturnType<typeof autoShops>, m: Msg): { name: string; f: Faq } | null {
  if (m.deleted || m.image || m.file || m.poll) return null;
  for (const s of shops) { const f = m.sender === s.owner ? null : faqHit(s.faq, m.body); if (f) return { name: s.name, f }; } return null;
}
export const answerBox = (x: { name: string; f: Faq }) => h('div', { class: 'sh-auto' }, h('small', {}, '가게가 미리 적어 둔 답'), h('b', {}, raw(x.f.q)), h('p', {}, raw(x.f.a)));

/* ── 톡 첫 화면의 한 줄 ── */
/** 진행 중인 배달·택배·선물·예약 수와 곧 끝나는 단골 특가. 보여 줄 것이 없으면 null */
export function talkStrip(c: MatrixClient, shops: ReadonlyMap<string, Shop>): HTMLElement | null {
  const me = c.session.userId, live = allOrders(c).filter((o) => o.who === me && ['wait', 'yes', 'cook', 'out'].includes(o.state)), n = { d: 0, p: 0, g: 0, b: 0 };
  for (const o of live) { const b = o.mine.order === 'book' ? o.mine : null; if (!b) continue; if (b.way === 'gift' || b.gift) n.g++; else if (b.dlv?.post) n.p++; else if (b.dlv) n.d++; else n.b++; }
  const t = Date.now(), top = [...shops].filter(([id]) => ownerOf(c.rooms.get(id)!) !== me).flatMap(([id, s]) => liveDeals(s, t).map((d) => ({ id, d }))).sort((a, b) => a.d.until - b.d.until)[0], truck = [...shops].find(([id, s]) => ownerOf(c.rooms.get(id)!) !== me && stopNow(s, t));
  const chips = ([['🛵', '배달', n.d], ['📦', '택배', n.p], ['🎁', '선물', n.g], ['📅', '예약', n.b]] as const).filter((x) => x[2]);
  if (!chips.length && !top && !truck) return null;
  return h('div', { class: 'sh-strip' }, ...chips.map(([e, k, x]) => h('a', { href: '#/bookings' }, raw(`${e} `), k, h('b', { class: 'num' }, x))),
    top ? h('a', { href: `#/shops/${encodeURIComponent(top.id)}` }, h('b', {}, '특가'), raw(` ${top.d.title} ${fmtWon(top.d.now)}`)) : null, truck ? h('a', { href: `#/shops/${encodeURIComponent(truck[0])}` }, h('b', {}, CATS.truck), raw(` ${truck[1].stop!.place}`)) : null);
}

/* ── 내 동네와 마이의 요약 ── */
export { setTown, town } from '../ui/deal-tile.ts';
/** 내가 단골인 가게 수, 이번 달에 특가로 아낀 돈(확정된 예약만), 내 가게가 있는지 */
export function mySummary(c: MatrixClient): { fans: number; saved: number; owner: boolean } {
  const me = c.session.userId, d = new Date(), from = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), ids = [...myShopsIn(c).keys()], owned = ids.filter((id) => ownerOf(c.rooms.get(id)!) === me).length;
  return { fans: ids.length - owned, owner: owned > 0, saved: allOrders(c).reduce((n, o) => n + (o.who === me && o.mine.order === 'book' && o.mine.start >= from && ['yes', 'cook', 'out', 'done'].includes(o.state) ? o.mine.save ?? 0 : 0), 0) };
}
/** 글쓴이가 내가 아는 가게의 사장님이면 가게 이름 */
export const shopNameOf = (c: MatrixClient, user: string) => { for (const id of myShopsIn(c).keys()) if (ownerOf(c.rooms.get(id)!) === user) return c.rooms.get(id)!.title; return ''; };
