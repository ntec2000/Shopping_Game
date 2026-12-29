/** 판매자센터: 사장님이 할 일, 상품, 주문, 단골, 매출, 가게 설정을 한곳에서 본다. 셈은 talk/app/shop-center.ts */
import { blank, clearBtn } from '../ui/blank.ts';
import { icBag, icSearch } from '../ui/icons.ts';
import { insight } from './insight.ts';
import { nameKey } from '../stats/seen.ts';
import '../club.css';
import '../shops.css';
import { acts, fmtWon, h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { roomHref, talkPage } from '../talk/session.ts';
import { kindOf, sharedOf, stateOf, type MatrixClient } from '../talk/matrix.ts';
import { KitError } from '../talk/kit/errors.ts';
import { featureOn } from '../ui/features.ts';
import { canDep, DEALS, GIFTS, isTrip, KINDS, parseGoods, type House, liveDeals, MAX_GOODS, offOf, openNow, putGoods, readKeys, SALE, SHOP, SHOP_DEAL, SHOP_DONE, SHOP_REVIEW, type Goods, type Kind } from '../talk/app/shop.ts';
import { goodsAsks } from '../talk/app/facts.ts';
import { CENTER, CHANNELS, dayOf, guests, feeOf, isBack, lowStock, markPaid, monthOf, needs, netOf, paid, queue, readCenter, readMonth, SALES, searchGoods, shareOf, sum, tabOf, TABS, week, type Center, type Month, type Row, type Tab } from '../talk/app/shop-center.ts';
import { register } from '../talk/shop-server.ts';
import { allOrders, catchUp, editSales, numOf, orderBox, quoteForm, realReviews, whenText, type Order } from '../talk/shop-order.ts';
import { deskInfo, readDesk, type Desk } from '../talk/desk.ts';
import { noticeList } from './notices.ts';
import { care, type Mine } from '../talk/care.ts';
import { action, confirmAction, dialog, field, link } from './club.ts';
import { canSlot, slotForm } from '../talk/shop-live.ts';
import { proForm, stopForm } from '../talk/shop-plus.ts';
import { biz, bizPath, bizPick, checkCode, closeShop, dealForm, digits, factBox, houseBox, labeled, myShops, needAdult, now, priceOf, select, shopForm, shopHref, WEEK, type View } from './shops.ts';

type Page = 'home' | 'stats' | 'goods' | 'orders' | 'fans' | 'sales' | 'shop';
const PAGES: [Page, string][] = [['home', '가게 대시보드'], ['stats', '통계'], ['goods', '상품 · 서비스 관리'], ['orders', '주문 · 배달 · 택배 · 예약'], ['fans', '단골 · 타임특가 · 문의'], ['sales', '정산 · 매출 내역'], ['shop', '가게 정보 · 영업 설정']];
type Tree = Awaited<ReturnType<typeof biz>>;

const sellerNews = (d: Desk) => { const l = d.notices.filter((n) => n.to === 'shop').slice(0, 5); return l.length ? [h('h2', {}, '판매자 공지'), noticeList(l)] : []; };
function goodsForm(c: MatrixClient, shop: string, B: Tree, old?: Goods) {
  const kind = select(Object.entries(KINDS), old?.kind), cat = bizPick(B, old?.biz ?? '', 3), name = field('', 40), desc = field('', 70), full = digits(11, old ? String(old.was || old.price) : ''), off = digits(11, old?.was ? String(old.price) : ''), rate = h('small', { class: 'muted', 'aria-live': 'polite' });
  const left = digits(5, old && old.left >= 0 ? String(old.left) : ''), many = h('input', { type: 'checkbox', checked: !old || old.left < 0 }), st = select(Object.entries(SALE), old?.st), gift = select([['', '선물하기에 보이지 않기'], ...Object.entries(GIFTS)], old?.gift), say = field('', 60), sayBox = labeled('선물에 붙일 추천 문구 (선택)', say), stock = h('div', {}, labeled('재고 (개)', left), h('label', {}, many, '재고를 세지 않아요 (무제한)'));
  const home = now(c, shop).shop.cat === 'home', x0 = old?.house, deal = select(Object.entries(DEALS), x0?.deal), num = (n?: number) => digits(11, n ? String(n) : ''), rent = num(x0?.rent), fee = num(x0?.fee), size = h('input', { class: 'inp', inputmode: 'decimal', maxlength: 7, value: x0 ? String(x0.size / 100) : '' }), rooms = num(x0?.rooms), txt = (n: number, v = '') => { const e = field('', n); e.value = v; return e; }, floor = txt(20, x0?.floor), place = txt(60, x0?.place), move = txt(20, x0?.move), reg = txt(30, x0?.reg), isHouse = h('input', { type: 'checkbox', checked: !!x0 }), rentBox = labeled('월세 (원)', rent);
  const houseSet = h('fieldset', { class: 'sh-set' }, h('legend', {}, '매물 정보'), h('p', { class: 'muted' }, '정가 칸에는 보증금이나 전세금, 매매가를 적어 주세요. 공인중개사만 올릴 수 있어요.'), labeled('거래 형태', deal), rentBox, labeled('소재지 (예: 서울 금천구 독산동)', place), h('div', { class: 'sh-two' }, labeled('전용면적 (㎡)', size), labeled('방 수', rooms)), h('div', { class: 'sh-two' }, labeled('층 (예: 5층 / 15층)', floor), labeled('관리비 (원)', fee)), labeled('들어올 수 있는 날', move), labeled('중개사무소 등록번호', reg)), houseAsk = h('label', {}, isHouse, '부동산 매물이에요');
  const ins = field('한 줄에 하나, 예: 완전자차 15000', 200, true), insBox = labeled('보험과 하루 값 (선택, 3가지까지)', ins); ins.rows = 3; ins.value = (old?.ins ?? []).map((r) => `${r.name} ${r.price}`).join('\n');
  const dep = digits(9, old?.dep ? String(old.dep) : ''), depBox = labeled('예약금 (선택, 원)', dep);
  name.value = old?.name ?? ''; desc.value = old?.desc ?? ''; say.value = old?.say ?? '';
  const facts = factBox(() => goodsAsks(kind.value, cat.get()), old?.facts); cat.el.addEventListener('change', facts.draw); kind.addEventListener('change', facts.draw);
  const draw = () => { const f = numOf(full), o = numOf(off); rate.textContent = tr(o > 0 && o < f ? `${Math.round((1 - o / f) * 100)}% 할인해요` : '할인가를 적으면 할인율을 셈해 드려요.'); left.disabled = many.checked; sayBox.hidden = !gift.value; houseAsk.hidden = !home || kind.value !== 'booking'; houseSet.hidden = houseAsk.hidden || !isHouse.checked; rentBox.hidden = deal.value !== 'rent'; insBox.hidden = kind.value !== 'car'; depBox.hidden = !canDep(kind.value) || !houseSet.hidden; stock.hidden = isTrip(kind.value) || kind.value === 'service' || !houseSet.hidden; };
  for (const el of [full, off]) el.oninput = draw; for (const el of [many, gift, kind, isHouse, deal]) el.onchange = draw; draw();
  dialog(old ? '상품 고치기' : '상품·서비스 올리기', [labeled('이름', name), labeled('판매 유형', kind), houseAsk, houseSet, insBox, h('fieldset', { class: 'sh-set' }, h('legend', {}, '분류'), cat.el), facts.el, labeled('한 줄 설명 (선택)', desc), h('div', { class: 'sh-two' }, labeled('정가 (원)', full), labeled('할인가 (선택)', off)), rate, depBox, stock, labeled('판매 상태', st), labeled('선물하기', gift), sayBox,
    h('p', { class: 'muted' }, '렌터카는 하루, 숙소는 하룻밤, 맛집은 한 사람 값을 적어 주세요. 사거나 예약한 돈은 가게에서 받아요.')], async () => {
    needAdult(c, '가게는 19세 이상만 열 수 있어요.');
    const house: House | undefined = houseSet.hidden ? undefined : { deal: deal.value as House['deal'], rent: deal.value === 'rent' ? numOf(rent) : 0, fee: fee.value.trim() ? numOf(fee) : 0, size: Math.round(Number(size.value) * 100), rooms: rooms.value.trim() ? numOf(rooms) : 0, floor: floor.value, place: place.value, move: move.value, reg: reg.value }; if (house && !now(c, shop).shop.seller) throw new KitError('required', '매물을 올리려면 가게 정보에서 판매자 정보를 먼저 적어 주세요.');
    const cover = insBox.hidden ? [] : parseGoods(ins.value), free = stock.hidden || many.checked, v = now(c, shop), goods = putGoods(v.shop.goods, { name: name.value, kind: kind.value as Kind, biz: cat.get(), desc: desc.value, full: numOf(full), off: off.value.trim() ? numOf(off) : 0, left: free ? -1 : numOf(left), st: st.value as Goods['st'], gift: gift.value as Goods['gift'], say: gift.value ? say.value : '', facts: facts.get(), ...(house && { house }), ...(cover.length && { ins: cover }), ...(!depBox.hidden && dep.value.trim() && { dep: numOf(dep) }) }, old?.name);
    await c.setState(shop, SHOP, { ...v.shop, goods }); toast(old ? '상품을 고쳤어요.' : '상품을 올렸어요.');
  });
}

const qrOf = async (v: View) => (await import('../talk/shop-qr.ts')).shopQr(v.name, `${location.origin}${location.pathname}${shopHref(v.id)}`);
export function shopCenterPage() {
  let page: Page = 'home', tab: Tab = 'delivery', kind = '', sale = '', month = '', pay = '', cur: MatrixClient | null = null, B: Tree | null = null, sig = '', asked = false, desk = readDesk(null), why: Mine['why'] = {}; const told = new Map<string, string>();
  const find = h('input', { class: 'inp', type: 'search', placeholder: '상품 이름이나 분류', 'aria-label': '상품 찾기', maxlength: 40 }), goodsBox = h('div', { class: 'sh' }), box = h('div', { class: 'club sh sc' }); find.oninput = () => drawGoods();
  const pills = <T extends string>(label: string, list: readonly (readonly [T, string, number?])[], at: T, go: (v: T) => void) => h('div', { class: 'pc-pills', role: 'group', 'aria-label': label }, ...list.map(([k, n, x]) => h('button', { type: 'button', 'aria-pressed': String(at === k), onclick: () => { go(k); draw(true); } }, h('span', {}, n), x ? h('b', { class: 'sc-n' }, raw(String(x))) : null)));
  const to = (p: Page, t?: Tab) => { page = p; if (t) tab = t; draw(true); scrollTo(0, 0); };
  const pick = (c: MatrixClient) => { const l = myShops(c), id = readCenter(c.account.get(CENTER)).shop; return { list: l, v: l.find((x) => x.id === id) ?? l[0] }; };
  const save = (c: MatrixClient, x: Partial<Center>) => c.setAccount(CENTER, { ...readCenter(c.account.get(CENTER)), ...x });
  const months = (c: MatrixClient): { month: string; m: Month }[] => [...c.account].filter(([k]) => k.startsWith(SALES)).map(([k, v]) => ({ month: k.slice(SALES.length), m: readMonth(v) })).sort((a, b) => a.month.localeCompare(b.month));
  const ordersOf = (c: MatrixClient, shop: string) => allOrders(c).filter((o) => o.who !== c.session.userId && o.mine.shop === shop);
  const inTab = (o: Order, t: Tab) => t === 'back' ? isBack(o) : tabOf(o) === t;
  const fansOf = (v: View) => Math.max(0, Object.values(v.room!.members).filter((m) => m.membership === 'join').length - 1);
  const put = async (c: MatrixClient, id: string, edit: (l: Goods[]) => Goods[]) => { const s = now(c, id).shop; await c.setState(id, SHOP, { ...s, goods: edit(s.goods) }); };

  /** 켜 둔 가게의 이번 달 실적을 보낸다. 바뀐 것이 없으면 보내지 않는다 */
  const share = async (c: MatrixClient, v: View) => {
    const month = monthOf(Date.now()), q = { do: 'share', room: v.id, month, rows: shareOf(months(c).flatMap((x) => x.m.rows), v.id, month), wait: ordersOf(c, v.id).filter(needs).length }, s = JSON.stringify(q);
    if (told.get(v.id) === s) return; told.set(v.id, s); try { await care(c, q); } catch (e) { told.delete(v.id); throw e; }
  };
  const home = (c: MatrixClient, v: View, os: Order[]) => {
    const t = Date.now(), ms = months(c), rows = ms.flatMap((x) => x.m.rows).filter((r) => r.shop === v.id), days = week(rows, t), top = Math.max(1, ...days.map((d) => d.won)), today = days[6]!.won, mine = rows.filter((r) => r.day.startsWith(dayOf(t).slice(0, 7))), due = mine.filter((r) => !paid(r));
    const n = (k: Tab) => os.filter((o) => needs(o) && inTab(o, k) && (k === 'back' || !isBack(o) || o.state !== 'done')).length, g = guests(ms, v.id, t), open = openNow(v.shop.time, t), low = lowStock(v.shop.goods);
    const kpi = (name: string, value: string, note: HTMLElement | string, go: () => void) => h('button', { type: 'button', class: 'sc-kpi', onclick: go }, h('span', {}, name), h('b', {}, value), h('small', {}, note));
    const job = (count: number, name: string, go: () => void) => count ? h('li', {}, h('button', { type: 'button', class: 'sc-job', onclick: go }, h('b', { class: 'num' }, raw(String(count))), h('span', {}, name))) : null;
    const wait = [...c.rooms.values()].filter((r) => r.invite && (!r.title || kindOf(r) === 'shopchat')).length, jobs = [job(wait, '새 대화 신청 받기 (받아야 주문이 보여요)', () => { location.hash = '#/talk'; }), job(n('delivery'), '배달 주문 처리', () => to('orders', 'delivery')), job(n('parcel'), '택배 보내기', () => to('orders', 'parcel')), job(n('visit'), '픽업·예약 확인', () => to('orders', 'visit')), job(n('gift'), '선물 주문 처리', () => to('orders', 'gift')), job(n('trip'), '여행·맛집 예약 확인', () => to('orders', 'trip')), job(n('quote'), '견적 보내기', () => to('orders', 'quote')), job(n('ask'), '문의에 답하기', () => to('fans')), job(n('back'), '반품·교환 처리', () => to('orders', 'back')), readCenter(c.account.get(CENTER)).stock ? job(low.length, '재고가 얼마 남지 않은 상품', () => to('goods')) : null].filter((x) => x !== null);
    return [h('div', { class: 'sc-hi' }, h('div', {}, h('h2', {}, raw(v.name)), h('small', { class: 'muted' }, raw(new Date(t).toLocaleDateString(locale(), { month: 'long', day: 'numeric', weekday: 'long' })))), open ? h('p', { class: 'sh-open', 'data-s': open }, h('b', {}, open === 'open' ? '영업 중' : open === 'off' ? '오늘은 쉬는 날이에요' : '영업이 끝났어요')) : null),
      h('h2', {}, '지금 할 일'), jobs.length ? h('ul', { class: 'sh-list' }, ...jobs) : h('p', { class: 'empty' }, '지금 처리할 일이 없어요. 모두 마쳤어요.'),
      h('div', { class: 'sc-kpis' }, kpi('오늘 매출', fmtWon(today), '이용을 마친 주문만 세요', () => to('sales')), kpi('이번 달 매출', fmtWon(sum(mine)), `주문 ${mine.reduce((a, r) => a + r.n, 0)}건`, () => to('sales')), kpi('아직 못 받은 돈', fmtWon(due.reduce((a, r) => a + netOf(r) - r.got, 0)), '받으면 매출에서 표시하세요', () => to('sales')), kpi('단골', `${fansOf(v)}명`, `재구매율 ${g.rate}%`, () => to('fans'))),
      h('section', { class: 'sc-card' }, h('div', { class: 'sc-row' }, h('h2', {}, '최근 7일 매출'), h('b', {}, fmtWon(days.reduce((a, d) => a + d.won, 0)))),
        h('ol', { class: 'sc-bars' }, ...days.map((d, i) => h('li', { 'data-now': i === 6 ? '1' : undefined }, h('small', {}, raw(d.won ? Math.abs(d.won) >= 10_000 ? new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(d.won) : d.won.toLocaleString() : '0')), h('i', { 'aria-hidden': 'true', style: `height:${Math.max(2, d.won / top * 96)}px` }), h('span', {}, i === 6 ? '오늘' : WEEK[new Date(d.at + 9 * 3_600_000).getUTCDay()]!))))),
      h('div', { class: 'sh-top' }, action('예약 확인하기', async () => checkCode(c), ''), action('가게 QR 홍보물', async () => qrOf(v)), link('손님이 보는 화면', shopHref(v.id)))];
  };
  const drawGoods = () => {
    const c = cur, v = c && pick(c).v; if (!c || !v) return; const all = v.shop.goods, name = (b: string) => B ? bizPath(B, b).flatMap((x) => [x, tr(x)]).join(' ') : '', list = searchGoods(all, find.value, kind, sale, name), n = (k: string) => all.filter((g) => g.st === k).length;
    set(goodsBox, h('p', { class: 'muted' }, h('span', {}, `상품 ${all.length}개`), raw(' · '), h('span', {}, `판매중 ${n('on')}`), raw(' · '), h('span', {}, `품절 ${n('soldout')}`), raw(' · '), h('span', {}, `숨김 ${n('hidden')}`)),
      list.length ? h('ul', { class: 'sh-deals' }, ...list.map((g) => h('li', { class: 'sh-deal', 'data-goods': g.name }, h('div', { class: 'sh-deal__h' }, h('b', {}, raw(g.name)), h('span', {}, KINDS[g.kind])), B && g.biz ? h('small', { class: 'muted' }, ...bizPath(B, g.biz).flatMap((x, i) => i ? [raw(' > '), h('span', {}, x)] : [h('span', {}, x)])) : h('small', { class: 'talk-care' }, '분류가 없어요. 고치기에서 골라 주세요.'), g.desc ? h('p', {}, raw(g.desc)) : null, g.house ? houseBox(g) : priceOf(g),
        isTrip(g.kind) || g.kind === 'service' ? null : h('small', { 'data-low': g.left >= 0 && g.left <= 3 ? '1' : undefined, class: 'sc-left' }, g.left < 0 ? '재고 무제한' : g.left ? `재고 ${g.left}개` : '재고가 없어요'), g.gift ? h('small', {}, h('span', {}, '선물'), raw(' · '), h('span', {}, GIFTS[g.gift]), g.say ? raw(` · “${g.say}”`) : null) : null,
        h('div', { class: 'pc-pills', role: 'group', 'aria-label': '판매 상태' }, ...Object.entries(SALE).map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(g.st === k), onclick: (e: Event) => { const b = e.currentTarget as HTMLButtonElement; if (g.st === k) return; b.disabled = true; void put(c, v.id, (l) => l.map((x) => x.name === g.name ? { ...x, st: k as Goods['st'] } : x)).catch(() => { b.disabled = false; toast('바꾸지 못했어요. 다시 눌러 주세요.', 'err'); }); } }, t))),
        h('div', { class: 'sh-top' }, action('고치기', async () => goodsForm(c, v.id, B ?? await biz(), now(c, v.id).shop.goods.find((x) => x.name === g.name) ?? g)), v.shop.sid && canSlot(g) ? action('받을 자리', async () => slotForm(v.shop.sid!, g)) : null, action('지우기', async () => confirmAction('이 상품을 지울까요? 받은 주문은 그대로 있어요.', async () => { await put(c, v.id, (l) => l.filter((x) => x.name !== g.name)); toast('상품을 지웠어요.'); }))))))
        : all.length ? blank(icSearch, '조건에 맞는 상품이 없어요.', '', clearBtn(() => { find.value = kind = sale = ''; draw(true); })) : blank(icBag, '아직 상품이 없어요. 첫 상품을 올려 보세요.'));
  };
  const goods = (c: MatrixClient, v: View) => { drawGoods(); return [action('상품·서비스 등록', async () => { if (now(c, v.id).shop.goods.length >= MAX_GOODS) throw new KitError('limit', `상품은 ${MAX_GOODS}개까지 올릴 수 있어요.`); goodsForm(c, v.id, B ?? await biz()); }, ''), find, pills('판매 유형', [['', '전체'], ...Object.entries(KINDS)], kind, (k) => { kind = k; }), pills('판매 상태', [['', '전체'], ...Object.entries(SALE)], sale, (k) => { sale = k; }), goodsBox]; };
  const cardOf = (c: MatrixClient, o: Order) => h('div', { class: 'sc-order' }, h('small', { class: 'muted' }, raw(whenText(o.at))), orderBox(c, o.r, o.id, o.who), link('대화 열기', roomHref(o.r.id)));
  const orders = (c: MatrixClient, v: View, os: Order[]) => {
    const tabs = (Object.entries(TABS) as [Tab, string][]).filter(([k]) => k !== 'ask'), list = queue(os.filter((o) => inTab(o, tab) && (tab === 'back' || !isBack(o))));
    return [pills('주문 나누기', tabs.map(([k, t]) => [k, t, os.filter((o) => needs(o) && inTab(o, k) && (k === 'back' || !isBack(o))).length] as const), tab, (k) => { tab = k; }), h('div', { class: 'sh-top' }, action('예약 확인하기', async () => checkCode(c)), tab === 'quote' ? action('견적서 먼저 보내기', async () => quoteForm(c, null, { id: v.id, name: v.name })) : null),
      ...(list.length ? list.slice(0, 100).map((o) => cardOf(c, o)) : [h('p', { class: 'empty' }, '아직 받은 주문이 없어요.')]), h('p', { class: 'muted' }, '주문 카드는 한 달이 지나면 정리돼요. 매출은 계속 남아요.')];
  };
  let stat: { id: string; el: HTMLElement } | null = null; // 새 소식이 와서 다시 그려도 보던 통계는 그대로 둔다
  const statOf = (v: View) => { const id = v.shop.sid ?? '', names = new Map(v.shop.goods.map((g) => [nameKey(g.name), g.name])); return (stat = stat?.id === id ? stat : { id, el: insight('tshop', id, { titleOf: (x) => names.has(x) ? { title: names.get(x)! } : null }) }).el; };
  const fans = (c: MatrixClient, v: View, os: Order[]) => {
    const g = guests(months(c), v.id, Date.now()), asks = queue(os.filter((o) => inTab(o, 'ask'))), live = liveDeals(v.shop, Date.now()), past = v.room!.msgs.filter((m) => !m.deleted && m.content?.[SHOP_DEAL]).slice(-10).reverse(), stars = h('p', {});
    void realReviews(sharedOf(v.room!, SHOP_REVIEW).map((e) => ({ id: e.state_key, who: e.sender, name: '', at: e.origin_server_ts, v: e.content })), readKeys(stateOf(v.room!, SHOP_DONE))).then((l) => { if (l.length) set(stars, h('span', {}, `후기 ${l.length}개 · ★ ${(l.reduce((a, x) => a + x.stars, 0) / l.length).toFixed(1)}`), raw(' '), link('후기 보기', shopHref(v.id))); });
    return [h('div', { class: 'sc-kpis sc-kpis--3' }, ...([['단골', `${fansOf(v)}명`], ['재구매율', `${g.rate}%`], ['이번 달 재방문', `${g.again}명`]] as const).map(([k, n]) => h('div', { class: 'sc-kpi' }, h('span', {}, k), h('b', {}, n)))), h('p', { class: 'muted' }, '재구매율은 이용을 마친 손님 가운데 두 번 넘게 온 사람의 비율이에요.'), stars,
      h('h2', {}, '특가 알림'), h('div', { class: 'sh-top' }, action('타임특가 알림 보내기', async () => dealForm(c, v.id, false), ''), action('공동구매 열기', async () => dealForm(c, v.id, true)), action('가게 QR 홍보물', async () => qrOf(v))), live.length ? h('ul', { class: 'sh-list' }, ...live.map((d) => h('li', { class: 'sc-line' }, h('b', {}, raw(d.title)), h('span', {}, raw(`${offOf(d)}% · ${fmtWon(d.now)}`)), h('small', { class: 'muted' }, raw(whenText(d.until)), ' 마감')))) : h('p', { class: 'empty' }, '지금 열린 특가가 없어요.'),
      past.length ? h('details', {}, h('summary', {}, '보낸 알림'), h('ul', { class: 'sh-list' }, ...past.map((m) => h('li', { class: 'sc-line' }, h('span', {}, raw(m.body)), h('small', { class: 'muted' }, raw(whenText(m.ts))))))) : null,
      h('h2', {}, '1:1 문의'), h('p', { class: 'muted' }, '손님의 전화번호는 보이지 않고, 문의 대화에는 광고가 나오지 않아요.'), ...(asks.length ? asks.slice(0, 50).map((o) => cardOf(c, o)) : [h('p', { class: 'empty' }, '아직 문의가 없어요.')])];
  };
  const sales = (c: MatrixClient, v: View) => {
    const all = months(c).filter((x) => x.m.rows.some((r) => r.shop === v.id)), cm = monthOf(Date.now()), at = month || cm, keys = [...new Set([cm, ...all.map((x) => x.month)])].sort().reverse(), rows = (all.find((x) => x.month === at)?.m.rows ?? []).filter((r) => r.shop === v.id).sort((a, b) => b.day.localeCompare(a.day) || a.ch.localeCompare(b.ch)), list = rows.filter((r) => !pay || paid(r) === (pay === 'got'));
    const when = select(keys.map((k) => [k, new Date(Number(k.slice(0, 4)), Number(k.slice(4)) - 1, 1).toLocaleDateString(locale(), { year: 'numeric', month: 'long' })]), at); when.onchange = () => { month = when.value; draw(true); };
    const line = (k: string, n: number) => h('div', {}, h('dt', {}, k), h('dd', {}, h('b', {}, fmtWon(n)))), feeOn = Object.values(desk.fee).some(Boolean), got = rows.reduce((a, r) => a + Math.min(r.got, Math.max(0, netOf(r))), 0);
    const charge = featureOn('pay') && v.shop.sid ? action('광고비 충전', async () => { const n = digits(9, '50000'); dialog('광고비 충전', [labeled('충전할 돈 (원, 1,000원 단위)', n), h('p', { class: 'muted' }, '가게 광고에만 쓰는 돈이에요. 광고를 누른 만큼 빠져요.')], async () => { const w = numOf(n); if (!(w >= 1000) || w % 1000) throw new KitError('invalid', '1,000원 단위로 적어 주세요.'); await (await import('./pay.ts')).payFor('adcharge', v.shop.sid, w); }); }) : null;
    return [charge, labeled('어느 달', when), h('div', { class: 'st-glass' }, h('dl', { class: 'sh-dl sc-card' }, line('판 돈', rows.reduce((a, r) => a + r.won, 0)), line('돌려준 돈', rows.reduce((a, r) => a + r.back, 0)), line('매출', sum(rows)), line('받은 돈', got), line('아직 못 받은 돈', sum(rows) - got), line('앱 수수료', feeOf(rows, desk.fee)), feeOn ? line('수수료를 뺀 돈', sum(rows) - feeOf(rows, desk.fee)) : null)),
      h('p', { class: 'muted' }, feeOn ? '이용을 마친 주문만 세요. 수수료는 정해진 비율로 셈만 한 것이고, 지금은 실제로 받지 않아요.' : '이용을 마친 주문만 세요. 돈은 손님이 가게에 직접 내고, 까까바톡은 수수료를 받지 않아요. 그래서 정산 계좌도 묻지 않아요.'), pills('받은 상태', [['', '전체'], ['wait', '받을 돈'], ['got', '받은 돈']], pay, (k) => { pay = k; }),
      list.length ? h('ul', { class: 'sh-list' }, ...list.map((r: Row) => h('li', { class: 'sc-sale' }, h('div', {}, h('b', {}, raw(new Date(`${r.day}T12:00:00`).toLocaleDateString(locale(), { month: 'long', day: 'numeric', weekday: 'short' }))), h('small', {}, h('span', {}, CHANNELS[r.ch]), raw(' · '), h('span', {}, `주문 ${r.n}건`), r.back ? h('span', {}, raw(' · '), h('span', {}, '돌려준 돈'), raw(` ${fmtWon(r.back)}`)) : null)), h('b', {}, fmtWon(netOf(r))), action(paid(r) ? '돈 받았어요' : '받음 표시', async () => editSales(c, at, (m) => markPaid(m, r)), paid(r) ? 'btn--ghost btn--sm' : 'btn--sm')))) : h('p', { class: 'empty' }, '이 조건의 매출이 아직 없어요.')];
  };
  const PUSH = { order: '새 주문 알림', ask: '문의와 견적 요청 알림' } as const;
  const setup = (c: MatrixClient, v: View, list: View[]) => {
    const x = readCenter(c.account.get(CENTER)), s = v.shop;
    const flip = (k: 'order' | 'ask' | 'stock', name: string, note: string) => { const el = h('input', { type: 'checkbox', role: 'switch', checked: x[k] }); el.onchange = () => { el.disabled = true; void (async () => {
      // 앱을 닫아 두었을 때 오는 알림은 톡 서버의 알림 규칙으로 끈다
      if (k !== 'stock') await c.call(el.checked ? 'DELETE' : 'PUT', `/pushrules/global/override/com.kkakkabatalk.shop.${k}`, el.checked ? undefined : { actions: [], conditions: [{ kind: 'event_match', key: 'content.com\\.kkakkabatalk\\.order.to', pattern: k }] }).catch((e: unknown) => { if (!el.checked || (e as { status?: number }).status !== 404) throw e; });
      await save(c, { [k]: el.checked }); toast('알림 설정을 바꿨어요.'); })().catch(() => { el.checked = !el.checked; toast('바꾸지 못했어요. 다시 눌러 주세요.', 'err'); }).finally(() => { el.disabled = false; }); }; return h('label', { class: 'sc-flip' }, h('span', {}, h('b', {}, name), h('small', {}, note)), el); };
    return [list.length > 1 ? h('h2', {}, '가게 바꾸기') : null, list.length > 1 ? h('ul', { class: 'sh-list' }, ...list.map((y) => h('li', { class: 'sc-line' }, h('b', {}, raw(y.name)), y.id === v.id ? h('small', {}, '지금 보는 가게') : action('이 가게로', async () => { await save(c, { shop: y.id }); page = 'home'; draw(true); }, 'btn--ghost btn--sm')))) : null,
      h('h2', {}, '가게 정보'), h('dl', { class: 'sh-dl sc-card' }, ...([['가게 이름', raw(v.name)], ['동네', raw(s.area)], ['영업 시간', s.time ? `${s.time.open} ~ ${s.time.shut}` : '아직 안 적었어요'], ['배달 최소 금액', s.dlv ? fmtWon(s.dlv.min) : '배달 안 함'], ['배달팁', s.dlv ? fmtWon(s.dlv.tip) : '-'], ['판매자 정보', s.seller ? raw(`${s.seller.ceo} · ${s.seller.no}`) : '아직 안 적었어요']] as const).map(([k, t]) => h('div', {}, h('dt', {}, k), h('dd', {}, t)))), h('div', { class: 'sh-top' }, action('가게 정보 고치기', async () => shopForm(c, now(c, v.id)), ''), action('소개·단가표·자동 답', async () => proForm(c, v.id)), s.cat === 'truck' ? action('오늘 서는 곳 알리기', async () => stopForm(c, v.id)) : null),
      h('h2', {}, '알림'), flip('order', PUSH.order, '손님이 주문하거나 예약하면 알려요.'), flip('ask', PUSH.ask, '손님이 묻거나 견적을 요청하면 알려요.'), flip('stock', '재고 알림', '재고가 3개 이하로 남으면 알려요.'),
      (() => { const el = h('input', { type: 'checkbox', role: 'switch', checked: x.share.includes(v.id) }); el.onchange = () => { el.disabled = true; void (async () => { if (el.checked) await share(c, v); else { told.delete(v.id); await care(c, { do: 'unshare', room: v.id }); } const rest = readCenter(c.account.get(CENTER)).share.filter((y) => y !== v.id); await save(c, { share: el.checked ? [...rest, v.id] : rest }); toast(el.checked ? '이번 달 실적을 운영자에게 보냈어요.' : '운영자에게 보낸 실적을 지웠어요.'); })().catch((e: Error) => { el.checked = !el.checked; toast(e.message, 'err'); }).finally(() => { el.disabled = false; }); };
        return h('label', { class: 'sc-flip' }, h('span', {}, h('b', {}, '운영자에게 실적 보내기'), h('small', {}, '이번 달 주문 수와 매출, 돌려준 돈, 처리할 주문 수만 보내요. 손님과 상품은 보내지 않아요. 판매자센터를 열 때 새로 보내고, 끄면 바로 지워요.')), el); })(),
      (() => { const slot = h('div', {}); void import('./shop-docs.ts').then((x) => x.docsSection(c, v.id, v.name)).then((el) => { if (el) slot.replaceWith(el); }).catch(() => {}); return slot; })(),
      h('div', { class: 'sh-top' }, action('가게 하나 더 열기', async () => (await import('./shop-open.ts')).openShopEasy(c)), action('가게 닫기', async () => closeShop(c, v.id)))];
  };
  const draw = (force = false) => {
    const c = cur; if (!c) return; const { list, v } = pick(c);
    if (!v) { set(box, h('p', { class: 'empty' }, '아직 연 가게가 없어요. 가게를 열면 여기서 상품과 주문을 관리해요.'), acts(action('가게 열기 (쉬운 단계)', async () => (await import('./shop-open.ts')).openShopEasy(c), ''), action('자세히 적어 열기', async () => { needAdult(c, '가게는 19세 이상만 열 수 있어요.'); await shopForm(c); }), link('가게 톡', '#/shops'))); sig = ''; return; }
    const os = ordersOf(c, v.id), s = JSON.stringify([page, list.map((x) => x.id), v.id, v.name, v.shop, fansOf(v), v.room!.msgs.length, !!B, [...c.rooms.values()].filter((r) => r.invite).length, os.map((o) => [o.id, o.state, o.mine, o.theirs]), [...c.account].filter(([k]) => k === CENTER || k.startsWith(SALES)), Math.floor(Date.now() / 60_000)]);
    if (!force && s === sig) return; sig = s; const typing = document.activeElement === find, spot = find.selectionStart;
    set(box, pills('판매자센터 메뉴', PAGES.filter(([k]) => k !== 'stats' || (featureOn('stats') && !!v.shop.sid)).map(([k, t]) => [k, t, k === 'orders' ? os.filter((o) => needs(o) && tabOf(o) !== 'ask').length : k === 'fans' ? os.filter((o) => needs(o) && tabOf(o) === 'ask').length : 0] as const), page, (k) => { page = k; }), ...(page === 'home' ? [desk.hold.includes(v.id) ? h('p', { class: 'talk-care', role: 'status' }, '운영자가 이 가게를 잠시 보류했어요. 가게 찾기에 나오지 않아요. 단골과 받은 주문은 그대로예요.', why[v.id] ? h('span', {}, raw(' '), h('b', {}, '이유'), raw(`: ${why[v.id]}`)) : null, h('div', {}, link('운영자에게 도움 요청', '#/help'))) : desk.review && !desk.ok.includes(v.id) ? h('p', { class: 'talk-care', role: 'status' }, '운영자가 가게를 확인하고 있어요. 승인되면 가게 찾기에 나와요.') : null, ...home(c, v, os), ...(sellerNews(desk))] : page === 'stats' ? [statOf(v)] : page === 'goods' ? goods(c, v) : page === 'orders' ? orders(c, v, os) : page === 'fans' ? fans(c, v, os) : page === 'sales' ? sales(c, v) : setup(c, v, list)));
    for (const b of box.querySelectorAll<HTMLElement>('.pc-pills > [aria-pressed=true]')) { const p = b.parentElement!, x = b.getBoundingClientRect(), y = p.getBoundingClientRect(); if (x.right > y.right || x.left < y.left) p.scrollLeft += x.left - y.left - 40; }
    if (typing) { find.focus(); find.setSelectionRange(spot, spot); }
  };
  return talkPage('판매자센터', (c) => { cur = c; if (!asked) { asked = true; void Promise.all(myShops(c).map((y) => register(c, y.id, y.name).catch(() => {}))).then(() => catchUp(c, false)); void biz().then((x) => { B = x; draw(); }, () => { asked = false; }); void deskInfo().then((d) => { desk = d; draw(true); }); void care<Mine>(c, { do: 'mine' }).then((m) => { why = m.why; draw(true); }, () => {}); for (const y of myShops(c)) if (readCenter(c.account.get(CENTER)).share.includes(y.id)) void share(c, y).catch(() => {}); } draw(); return [box]; });
}
