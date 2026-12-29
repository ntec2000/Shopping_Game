/**
 * 가게 톡: 사장님이 여는 공개 가게방. 손님은 들어가지 않고도 가게를 볼 수 있고, 단골이 되면(방에 들어가면) 특가 알림을 받는다.
 * 예약과 견적은 사장님과의 1:1 대화에서 주고받아 다른 손님에게 보이지 않는다.
 */
import { emoji3d } from '../ui/emoji3d.ts';
import { nameKey, seen } from '../stats/seen.ts';
import { icQrCode } from '../ui/icons.ts';
import { findAddress } from '../ui/address.ts';
import { readQr } from '../ui/qr.ts';
import '../club.css';
import '../shops.css';
import { acts, fmtWon, h, raw, set, toast, tr } from '../ui/dom.ts';
import { blank } from '../ui/blank.ts';
import { icClock, icSlip } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { avatar, roomHref, talkPage, txnId } from '../talk/session.ts';
import { KIND, kindOf, MatrixError, SHARED, sharedOf, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { KitError } from '../talk/kit/errors.ts';
import { kitOf, many } from '../talk/ask-kits.ts';
import { ASK_MAX, ASK_MORE, BUDGET, HOUR, bookDays, daysTo, DEALS, dueOf, matchShops, putSeller, CATS, clean, codeOf, compareQuotes, dayTime, GIFTS, isTrip, liveDeals, newAsk, newBook, newDeal, newDelivery, newGift, newInquiry, newStay, newTake, offOf, openNow, parseFaq, parseGoods, putFacts, readKeys, readShop, sellable, SHOP, SHOP_DONE, SHOP_REVIEW, SHOP_DEAL, SHOP_IN, typedCode, unitsOf, type Book, type Ask, type Cat, type Deal, type Goods, type Hours, type Quote, type Shop, type ShopGift, type Stay, type Way } from '../talk/app/shop.ts';
import { shopAsks, type Fact } from '../talk/app/facts.ts';
import type { BIZ as BizTree } from '../talk/app/biz.ts';
import { checkQr, dealAct, hiddenGifts, putDeal, unrate } from '../talk/shop-server.ts';
import { ended, live as onLive, liveDeal, slotNote } from '../talk/shop-live.ts';
import { stopAsks, take, again, allOrders, catchUp, forInput, joinedIn, numOf, orderBox, orderOf, putOrder, realReviews, sayOrder, whenText, wish, type Order } from '../talk/shop-order.ts';
import { readyRoom } from '../talk/meet-data.ts';
import { action, confirmAction, dialog, field, isAdult, link, myAge, ownerOf, photos, record, roomId, str, uploadPhotos } from './club.ts';
import { INFO, readInfo } from '../talk/terms.ts';
import { deskInfo, shopShown } from '../talk/desk.ts';
import { reportClub } from './club-find.ts';
import { reviewRule } from '../ui/review-rule.ts';
import { dealTile, inTown, town } from '../ui/deal-tile.ts';
import type { Slide } from '../ui/ad-rotor.ts';
import '../lay.css';
import { BIZ_CATS, bizCat, inBiz } from '../menu/biz-cats.ts';
import { openRegion, tap } from '../ui/region-sheet.ts';
import { pointPill } from '../ui/shell.ts';
import { newSteps, nextStep, rangeFor, rateFor, unitAt } from '../talk/app/shop-plus.ts';
import { dealFaces, dealRoom, liveAnswer, proBox, proForm, quietForm, quietLine, stopForm, stopLine } from '../talk/shop-plus.ts';

export interface View { id: string; name: string; face: string; owner: string; shop: Shop; room?: Room }
export const shopHref = (id: string) => `#/shops/${encodeURIComponent(id)}`;
const path = (id: string) => `/rooms/${encodeURIComponent(id)}`;
const viewOf = (r: Room): View | null => { const shop = !r.encrypted && !r.invite && kindOf(r) === 'shop' ? readShop(stateOf(r, SHOP)) : null; return shop && { id: r.id, name: str(r.title, 40) || '가게', face: str(stateOf(r, 'm.room.avatar').url, 300), owner: ownerOf(r), shop, room: r }; };
export const joined = (c: MatrixClient) => [...c.rooms.values()].map(viewOf).filter((x) => x !== null);
export const myShops = (c: MatrixClient) => joined(c).filter((v) => v.owner === c.session.userId && !v.shop.closed);
const myShop = (c: MatrixClient) => myShops(c)[0];
export const needAdult = (c: MatrixClient, what: string) => { if (!isAdult(c)) throw new KitError('ownerOnly', myAge(c) === null ? '프로필에 생년월일을 먼저 넣어 주세요.' : what); };
export const labeled = (k: string, el: HTMLElement) => { el.removeAttribute('aria-label'); return h('label', { class: 'field sh-field' }, k, el); }; // 보이는 이름과 읽어 주는 이름을 같게
export const digits = (max = 11, value = '') => h('input', { class: 'inp', inputmode: 'numeric', maxlength: max, value });
const timeBox = (ms: number) => h('input', { class: 'inp', type: 'datetime-local', min: forInput(Date.now()), value: forInput(ms) });
export const select = (list: readonly (readonly [string, string])[], value = '') => { const s = h('select', { class: 'inp' }, ...list.map(([v, t]) => h('option', { value: v }, t))); if (value) s.value = value; return s; };

/* ── 업종 분류 ── */
export const biz = async () => (await import('../talk/app/biz.ts')).BIZ;
export function bizPath(B: typeof BizTree, code: string): string[] { const [a, m, s] = code.split('.'), x = B[a ?? ''], y = x?.[1][Number(m)]; return !x || !y ? [] : s === undefined ? [x[0], y[0]] : [x[0], y[0], y[1][Number(s)] ?? ''].filter(Boolean); }
/** 대분류부터 차례로 고르는 칸. 소분류 이름은 한국어로만 있다 */
export function bizPick(B: typeof BizTree, value: string, depth: 2 | 3) {
  const [a = '', m = '', s = ''] = value.split('.'), box = (label: string) => h('select', { class: 'inp', 'aria-label': label }), one = box('대분류'), two = box('중분류'), three = box('소분류');
  const fill = (el: HTMLSelectElement, label: string, list: string[], plain = false) => { el.replaceChildren(h('option', { value: '' }, label), ...list.map((t, i) => h('option', { value: String(i) }, plain ? raw(t) : t))); el.disabled = !list.length; };
  one.replaceChildren(h('option', { value: '' }, '대분류 고르기'), ...Object.entries(B).map(([k, [n]]) => h('option', { value: k }, n)));
  const mids = () => fill(two, '중분류 고르기', (B[one.value]?.[1] ?? []).map((x) => x[0])), subs = () => fill(three, '소분류 고르기', two.value === '' ? [] : B[one.value]?.[1][Number(two.value)]?.[1] ?? [], true);
  const put = (a = '', m = '', s = '') => { one.value = a; mids(); two.value = m; subs(); three.value = s; }; put(a, m, s); one.onchange = () => { mids(); subs(); }; two.onchange = subs;
  return { put, el: h('div', { class: 'sh-biz' }, one, two, depth === 3 ? three : null), get: () => [one.value, two.value, ...(depth === 3 ? [three.value] : [])].every((v) => v !== '') ? [one.value, two.value, ...(depth === 3 ? [three.value] : [])].join('.') : '' };
}
export const WEEK = ['일', '월', '화', '수', '목', '금', '토'] as const;
const OPEN = { open: '영업 중', shut: '영업이 끝났어요', off: '오늘은 쉬는 날이에요' } as const;

/** 아직 단골이 아닌 공개 가게. 서버가 준 값은 모양을 다시 확인한다 */
export async function findShops(c: MatrixClient, text: string, since: string): Promise<{ list: View[]; next: string }> {
  const r = record(await c.call('POST', '/publicRooms', { limit: 20, ...(since && { since }), filter: { room_types: [SHOP], ...(text && { generic_search_term: text }) } }));
  const rows = (Array.isArray(r.chunk) ? r.chunk : []).map(record).filter((x) => roomId(str(x.room_id, 401)));
  const list = await Promise.all(rows.map(async (x): Promise<View | null> => {
    const id = str(x.room_id, 401), mine = c.rooms.get(id); if (mine && !mine.invite) return viewOf(mine);
    const e = record(await c.call('GET', `${path(id)}/state/${SHOP}/?format=event`).catch(() => null)), shop = readShop(e.content);
    return shop && { id, name: str(x.name, 40) || '가게', face: str(x.avatar_url, 300), owner: str(e.sender, 401), shop }; // 가게 정보는 사장님만 쓸 수 있으므로 쓴 사람이 사장님
  }));
  const desk = await deskInfo();
  return { list: list.filter((x) => x !== null && !x.shop.closed && (x.owner === c.session.userId || shopShown(desk, x.id))) as View[], next: str(r.next_batch, 500) };
}
/** 홈의 가게 소식: 위쪽 배너(특가, 푸드트럭 도착)와 특가 칸. 내가 방금 보낸 특가와 내 동네 가게가 먼저, 나머지는 날마다 다른 가게부터 */
export async function homeShops(c: MatrixClient): Promise<{ slides: Slide[]; cards: HTMLElement[] }> {
  const { list } = await findShops(c, '', ''), t = Date.now(), day = list.length ? Math.floor(t / 86_400_000) % list.length : 0, first = (v: View) => (v.owner === c.session.userId && liveDeals(v.shop, t).length ? 2 : 0) + (inTown(v.shop.area) ? 1 : 0), all = [...list.slice(day), ...list.slice(0, day)].sort((a, b) => first(b) - first(a));
  const pic = (v: View) => avatar(v.name, v.face || undefined, v.id), art = (v: View) => v.face ? pic(v) : h('span', { class: 'ly-face' }, emoji3d(BIZ_CATS.find((b) => inBiz(b, v.shop))?.em ?? '🏪', 56)), deals = all.flatMap((v) => liveDeals(v.shop, t).slice(0, 2).map((d) => ({ v, d }))), here = all.filter((v) => v.shop.stop && v.shop.stop.from <= t && v.shop.stop.until > t);
  const ban = (v: View, tag: string, title: string, desc: string): Slide => ({ tag, brand: v.name, title, desc, href: shopHref(v.id), cta: '매장 톡 바로가기', pic: pic(v) });
  const left = (until: number) => { const m = Math.max(1, Math.round((until - t) / 60_000)); return m < 60 ? `마감 ${m}분` : m < 1440 ? `마감 ${Math.round(m / 60)}시간` : '특가'; };
  const slides = [...deals.map(({ v, d }) => ban(v, d.goal ? '공동구매' : '오늘의 특가', `${d.title} ${offOf(d)}%`, `${fmtWon(d.was)} → ${fmtWon(d.now)}`)), ...here.map((v) => ban(v, '푸드트럭 도착', v.shop.stop!.place, v.shop.about || v.shop.area))].slice(0, 6);
  const cards = [...deals.map(({ v, d }) => dealTile({ href: shopHref(v.id), kind: d.goal ? 'group' : v.shop.cat, pic: art(v), tag: d.goal ? '공동구매' : left(d.until), hot: true, shop: v.name, name: d.title, now: d.now, was: d.was })),
    ...[0, 1].flatMap((n) => all.flatMap((v) => { const g = v.shop.goods.filter(sellable)[n]; return g ? [dealTile({ href: shopHref(v.id), kind: v.shop.cat, pic: art(v), tag: v.shop.cat === 'home' ? '매물' : g.kind === 'service' ? '견적' : undefined, shop: v.name, name: g.name, now: g.price })] : n ? [] : [dealTile({ href: shopHref(v.id), kind: v.shop.cat, pic: art(v), tag: v.shop.quote ? '견적' : undefined, shop: v.name, name: v.shop.about || v.name })]; }))];
  return { slides, cards };
}
/** 후기 사진은 펼칠 때 받는다 */
function shots(c: MatrixClient, list: string[]) { const d = h('details', {}, h('summary', {}, tr(`사진 ${list.length}장 보기`))); d.addEventListener('toggle', () => d.append(photos(c, list)), { once: true }); return d; }
type Said = { id: string; who: string; name: string; at: number; v: unknown }[];
export async function loadShop(c: MatrixClient, id: string): Promise<{ view: View; count: (deal: string) => number; said: Said; keys: string[] } | null> {
  const all = await c.call<unknown>('GET', `${path(id)}/state`).catch((e) => { if (e instanceof MatrixError && (e.status === 403 || e.status === 404)) return []; throw e; }), evs = (Array.isArray(all) ? all : []).map(record);
  const of = (type: string) => evs.find((e) => e.type === type && e.state_key === ''), shop = readShop(of(SHOP)?.content), made = of('m.room.create'); if (!shop || !made || record(made.content)[KIND] !== 'shop') return null;
  const here = new Set(evs.filter((e) => e.type === 'm.room.member' && record(e.content).membership === 'join').map((e) => e.state_key));
  const count = (deal: string) => evs.filter((e) => e.type === SHOP_IN && e.state_key === e.sender && here.has(e.sender) && Object.hasOwn(record(record(e.content).items), deal)).length;
  return { view: { id, name: str(record(of('m.room.name')?.content).name, 40) || '가게', face: str(record(of('m.room.avatar')?.content).url, 300), owner: str(made.sender, 401), shop }, count, keys: readKeys(of(SHOP_DONE)?.content),
    said: evs.filter((e) => e.type === SHOP_REVIEW && e.state_key === e.sender).flatMap((e) => Object.entries(record(record(e.content).items)).map(([k, v]) => ({ id: k, who: str(e.sender, 401), name: str(record(evs.find((m) => m.type === 'm.room.member' && m.state_key === e.sender)?.content).displayname, 40), at: Number(record(v).at) || 0, v }))) };
}

/* ── 사장님 ── */
/** 업종 예시: 이름, 종류, 업종 분류, 여는 시간, 닫는 시간, 쉬는 요일, [최소 주문, 배달팁], 견적 받기 */
const SAMPLES: [string, Cat, string, string, string, number[], [number, number] | null, boolean][] = [
  ['반찬가게', 'food', 'K03.7', '08:00', '20:00', [1], [12_000, 2500], false], ['푸드트럭', 'truck', 'K01.15', '11:00', '21:00', [1], [8000, 2000], false],
  ['개인 고수 (과외·수리·심부름)', 'repair', 'K17.3', '09:00', '21:00', [], null, true], ['청소', 'repair', 'K17.3', '09:00', '18:00', [0], null, true], ['부동산', 'home', 'K21.1', '09:30', '19:00', [0], null, false],
  ['렌터카', 'car', 'K18.1', '08:00', '20:00', [], null, true], ['숙소', 'stay', 'K19.0', '00:00', '23:59', [], null, true], ['맛집', 'food', 'K01.0', '07:00', '19:00', [2], null, false]];
/** 가게 만들기·고치기: 큰 폼과 쉬운 단계가 함께 쓴다 */
/** 가게 소개 영상: 글 안 영상과 같은 재생 방식 */
function introVideo(c: MatrixClient, url: string) { const box = h('div', { class: 'sh-intro' }); void import('../ui/inline-video.ts').then(({ inlineVideo }) => box.append(inlineVideo(c, { url, type: 'video/mp4' }, () => { const v = box.querySelector('video'); if (v) { v.muted = !v.muted; void v.play().catch(() => {}); } }))); return box; }
export async function saveShop(c: MatrixClient, B: typeof BizTree, title: string, v: Pick<Shop, 'cat' | 'biz' | 'area' | 'about'> & object, old: View | undefined, photo: Blob | null): Promise<string> {
    const topic = [CATS[v.cat], ...bizPath(B, v.biz), v.area, v.about].join(' ').slice(0, 300);
    const id = old?.id ?? await c.create({ name: title, topic, preset: 'public_chat', creation_content: { type: SHOP }, initial_state: [{ type: KIND, state_key: '', content: { kind: 'shop' } }, { type: SHOP, state_key: '', content: v }, { type: 'm.room.history_visibility', state_key: '', content: { history_visibility: 'world_readable' } }, { type: 'm.room.guest_access', state_key: '', content: { guest_access: 'forbidden' } }],
      power_level_content_override: { events_default: 50, state_default: 50, invite: 50, events: { ...SHARED.events, 'com.kkakkabatalk.event': 50, 'com.kkakkabatalk.album': 50, [SHOP_IN]: 0, [SHOP_REVIEW]: 0 } } });
    if (old) { await c.setState(id, SHOP, v); await c.setState(id, 'm.room.topic', { topic }); if (title !== old.name) await c.setState(id, 'm.room.name', { name: title }); }
    if (photo) { const url = await c.upload(photo, photo instanceof File ? photo.name : 'shop.jpg'); await c.setState(id, 'm.room.avatar', { url }); }
    try { await c.call('PUT', `/directory/list/room/${encodeURIComponent(id)}`, { visibility: 'public' }); } catch (e) { if (e instanceof MatrixError && e.status === 403) throw new KitError('invalid', '가게는 만들었지만 톡 서버가 공개 목록을 막고 있어요. 관리자에게 알려 주세요.'); throw e; }
    toast(old ? '가게 정보를 고쳤어요.' : '가게를 열었어요.'); if (!old) location.hash = shopHref(id);
    return id;
}
/** 업종에 맞는 안내 칸. 업종을 바꾸면 칸도 바뀌고, 적은 글은 남는다 */
export function factBox(asks: () => [string, string][], old: readonly Fact[] = []) {
  const has = new Map(old), el = h('fieldset', { class: 'sh-set' }), draw = () => { const l = asks(); el.hidden = !l.length; set(el, h('legend', {}, '업종별 안내 (선택)'), ...l.map(([n, eg]) => { const i = field('', 60); i.placeholder = tr(eg); i.value = has.get(n) ?? ''; i.oninput = () => { has.set(n, i.value); }; return labeled(n, i); })); };
  draw(); el.addEventListener('change', (e) => e.stopPropagation()); return { el, draw, get: (): Fact[] => asks().map(([n]): Fact => [n, has.get(n)?.trim() ?? '']).filter(([, t]) => t) };
}
const factList = (l?: readonly Fact[]) => l?.length ? h('dl', { class: 'sh-dl sh-info' }, ...l.map(([n, t]) => h('div', {}, h('dt', {}, n), h('dd', {}, raw(t))))) : null;
export async function shopForm(c: MatrixClient, old?: View) {
  if (!old && myShops(c).length >= 5) throw new KitError('limit', '가게는 5곳까지 열 수 있어요.');
  const B = await biz(), kind = bizPick(B, old?.shop.biz ?? '', 2), t0 = old?.shop.time, from = h('input', { class: 'inp', type: 'time', value: t0?.open ?? '' }), to = h('input', { class: 'inp', type: 'time', value: t0?.shut ?? '' }), days = WEEK.map((_, i) => h('input', { type: 'checkbox', checked: t0?.off.includes(i) ?? false }));
  const s = old?.shop, name = field('가게 이름', 40); name.value = old?.name ?? '';
  const cat = select(Object.entries(CATS), s?.cat), area = field('동네 (여러 곳이면 쉼표로, 예: 독산동, 시흥동)', 40), hours = field('영업 안내 (예: 쉬는 시간 3시부터 5시)', 80), about = field('가게 소개', 300, true), goods = field('메뉴와 가격 (한 줄에 하나, 예: 비빔밥 8000)', 2000, true), faq = field('자주 묻는 질문 (한 줄에 하나, 예: 주차 되나요? = 가게 앞에 두 대)', 4000, true);
  const quote = h('input', { type: 'checkbox', checked: s?.quote ?? false }), send = h('input', { type: 'checkbox', checked: !!s?.dlv }), min = digits(9, String(s?.dlv?.min ?? 10_000)), tip = digits(7, String(s?.dlv?.tip ?? 3000)), real = h('input', { type: 'checkbox', checked: !!old }), who = { ceo: field('', 30), no: field('', 12), mail: field('', 40), addr: field('', 100), tel: field('', 20) }, file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': '가게 사진' });
  who.no.inputMode = 'numeric'; who.tel.inputMode = 'tel'; if (s?.seller) for (const [k, v] of Object.entries(s.seller)) who[k as keyof typeof who].value = v;
  if (s) { area.value = s.area; hours.value = s.hours; about.value = s.about; faq.value = s.faq.map((f) => `${f.q} = ${f.a}`).join('\n'); }
  const facts = factBox(() => shopAsks(cat.value, kind.get()), s?.facts); cat.addEventListener('change', facts.draw); kind.el.addEventListener('change', facts.draw);
  const fill = ([, k, code, open, shut, off, dlv, ask]: typeof SAMPLES[number]) => { cat.value = k; kind.put(...code.split('.')); from.value = open; to.value = shut; days.forEach((d, i) => { d.checked = off.includes(i); }); send.checked = !!dlv; if (dlv) { min.value = String(dlv[0]); tip.value = String(dlv[1]); } quote.checked = ask; facts.draw(); toast('예시로 채웠어요. 내 가게에 맞게 고쳐 주세요.'); };
  dialog(old ? '가게 정보 고치기' : '가게 열기', [h('fieldset', { class: 'sh-set' }, h('legend', {}, '업종 예시로 채우기 (선택)'), h('div', { class: 'sh-top sh-top--3' }, ...SAMPLES.map((x) => h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => fill(x) }, x[0])))), labeled('가게 이름', name), labeled('종류', cat), h('fieldset', { class: 'sh-set' }, h('legend', {}, '업종 분류 (선택)'), kind.el), labeled('동네', area), h('div', { class: 'sh-two' }, labeled('문 여는 시간', from), labeled('문 닫는 시간', to)), h('fieldset', { class: 'sh-set' }, h('legend', {}, '매주 쉬는 날'), h('div', { class: 'sh-days' }, ...days.map((d, i) => h('label', {}, d, WEEK[i]!)))), labeled('영업 안내 (선택)', hours), facts.el, labeled('소개', about), ...(old ? [h('p', { class: 'muted' }, '메뉴와 가격은 판매자센터의 상품에서 고쳐요.')] : [labeled('메뉴와 가격', goods)]), labeled('자주 묻는 질문', faq), labeled('가게 사진 (선택)', file),
    h('label', {}, quote, '견적 요청을 받을게요'), h('label', {}, send, '메뉴를 배달이나 택배로 보낼게요'), labeled('배달 최소 주문 금액 (원)', min), labeled('배달팁 (원)', tip), h('fieldset', { class: 'sh-set' }, h('legend', {}, '판매자 정보 (사업자라면 꼭)'), h('p', { class: 'muted' }, '가게 화면에서 모든 손님에게 보여요. 손님이 누구와 거래하는지 알 수 있게 법에서 정한 내용이에요. 집 주소나 개인 번호 대신 사업장 것을 적어 주세요.'), labeled('대표자 이름', who.ceo), labeled('통신판매업 신고번호 (있으면)', who.mail), labeled('사업장 주소', who.addr), findAddress((a) => { who.addr.value = `${a.road}${a.extra} `; who.addr.focus(); }), labeled('연락처', who.tel)), h('label', {}, real, '실제로 운영하는 가게이고, 적은 내용이 사실이에요'), h('p', { class: 'muted' }, '로그인한 모든 사람에게 보여요. 까까바톡은 돈을 받지 않고, 거래의 당사자가 아니에요.')], async () => {
    needAdult(c, '가게는 19세 이상만 열 수 있어요.'); if (!real.checked) throw new KitError('invalid', '실제로 운영하는 가게인지 확인해 주세요.');
    if (!!from.value !== !!to.value) throw new KitError('required', '문 여는 시간과 닫는 시간을 함께 적어 주세요.');
    const time: Hours | null = from.value ? { open: from.value, shut: to.value, off: days.flatMap((d, i) => d.checked ? [i] : []) } : null;
    const title = clean(name.value, 40, '가게 이름을 적어 주세요.'), v = { ...(old && now(c, old.id).shop), facts: putFacts(facts.get()), biz: kind.get(), time, cat: cat.value as Cat, area: clean(area.value, 40, '동네를 적어 주세요.'), hours: clean(hours.value, 80), about: clean(about.value, 300), quote: quote.checked, goods: old ? now(c, old.id).shop.goods : parseGoods(goods.value), faq: parseFaq(faq.value), deals: old ? now(c, old.id).shop.deals : [], closed: false, dlv: send.checked ? { min: numOf(min), tip: numOf(tip) } : null, seller: putSeller({ ceo: who.ceo.value, no: who.no.value, mail: who.mail.value, addr: who.addr.value, tel: who.tel.value }) };
    if (v.dlv && !(v.dlv.min >= 0 && v.dlv.tip >= 0 && v.dlv.tip <= 1_000_000)) throw new KitError('invalid', '배달 금액을 숫자로 적어 주세요.'); if (v.dlv && !v.goods.length) throw new KitError('required', '배달하려면 메뉴와 가격을 적어 주세요.');
    if (new Set(v.goods.map((g) => g.name)).size !== v.goods.length) throw new KitError('invalid', '같은 이름의 메뉴가 있어요. 이름을 다르게 적어 주세요.');
    await saveShop(c, B, title, v, old, file.files?.[0] ?? null);
  });
}
export const now = (c: MatrixClient, id: string) => { const r = c.rooms.get(id), v = r && viewOf(r); if (!v) throw new KitError('wait', '가게 정보를 받고 있어요. 잠시 뒤에 다시 눌러 주세요.'); return v; };
export function dealForm(c: MatrixClient, id: string, group: boolean) {
  const shop = now(c, id), fans = Math.max(0, Object.values(shop.room!.members).filter((m) => m.membership === 'join').length - 1), shown = h('div', { class: 'sh-say', 'aria-live': 'polite' });
  const step = [0, 1].map(() => ({ goal: digits(3), off: digits(2) })), title = field('무엇을 파나요?', 40), was = digits(), off = digits(2, '20'), left = digits(4, '0'), goal = digits(3, '10'), until = timeBox(Date.now() + (group ? 2 * 86_400_000 : 3 * 3_600_000)), way = select([['pickup', '가지러 오기'], ['visit', '방문해서 이용']]);
  const midnight = () => { const d = new Date(); d.setHours(23, 59, 0, 0); return d.getTime(); }, soon: [string, () => number][] = [['1시간 뒤', () => Date.now() + 3_600_000], ['2시간 뒤', () => Date.now() + 2 * 3_600_000], ['3시간 뒤', () => Date.now() + 3 * 3_600_000], ['오늘 자정까지', midnight]];
  const look = () => { const w = numOf(was) || 0, o = numOf(off) || 0; set(shown, h('small', {}, '단골에게 보이는 알림'), h('b', {}, raw(shop.name)), h('span', {}, raw(title.value.trim() || '…')), h('span', { class: 'sh-price' }, h('em', {}, `${o}%`), h('b', {}, fmtWon(Math.round(w * (100 - o) / 1000) * 10))), h('span', {}, raw(until.value ? whenText(new Date(until.value).getTime()) : ''), ' 마감')); };
  for (const el of [title, was, off, until]) el.addEventListener('input', look); look();
  dialog(group ? '공동구매 열기' : '오늘의 특가 보내기', [labeled('상품이나 서비스', title), labeled('원래 가격 (원)', was), labeled('할인 (%)', off), ...(group ? [labeled('몇 명이 모이면 할인할까요?', goal), h('fieldset', { class: 'sh-set' }, h('legend', {}, '더 모이면 더 할인 (선택)'), ...step.map((s) => h('div', { class: 'sh-two' }, labeled('몇 명이 모이면', s.goal), labeled('할인 (%)', s.off))))] : []), ...(group ? [] : [labeled('선착순 수량 (0이면 제한 없음)', left)]), labeled('마감', until), h('div', { class: 'sh-faq' }, ...soon.map(([t, at]) => h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { until.value = forInput(at()); look(); } }, t))), labeled('이용 방법', way), shown, h('p', {}, `받는 사람: 단골 ${fans}명`),
    h('p', { class: 'muted' }, '단골에게 알림이 가요. 밤 9시부터 아침 8시까지는 알림 없이 가게 화면에만 올라가요. 알림은 하루 3번까지예요.')], async () => {
    needAdult(c, '가게는 19세 이상만 열 수 있어요.');
    const v = now(c, id), r = v.room!, t = Date.now(), made = newSteps(newDeal({ id: txnId().replace(/[^\w.-]/g, '-'), title: title.value, was: numOf(was), off: numOf(off), left: group ? 0 : numOf(left), goal: group ? numOf(goal) : 0, until: new Date(until.value).getTime(), way: way.value as Way }, t), group ? step.filter((s) => s.goal.value.trim() || s.off.value.trim()).map((s) => ({ goal: numOf(s.goal), off: numOf(s.off) })) : []), live = v.shop.deals.filter((x) => x.until > t);
    if (live.length >= 10) throw new KitError('limit', '한꺼번에 열 수 있는 특가는 10개까지예요.');
    const d = await putDeal(v.shop.sid, made, v.shop.cat, v.shop.area || CATS[v.shop.cat]);
    await c.setState(id, SHOP, { ...v.shop, deals: [d, ...live, ...ended(v.shop, t)].slice(0, 10) });
    const sent = r.msgs.filter((m) => !m.deleted && m.ts > t - 86_400_000 && m.content?.[SHOP_DEAL]).length;
    if (!dayTime(t) || sent >= 3) { toast('가게 화면에 올렸어요. 알림은 보내지 않았어요.'); return; }
    await c.event(id, 'm.room.message', { msgtype: 'm.text', body: `(광고) ${v.name}\n${d.title} ${offOf(d)}% ${fmtWon(d.now)}\n${whenText(d.until)} ${tr('마감')}`, [SHOP_DEAL]: { id: d.id } }, txnId()); toast('단골에게 알렸어요.');
  });
}
/** 손님이 보여 준 번호나 QR 사진으로 예약을 찾는다 */
export function checkCode(c: MatrixClient) {
  const code = field('예약 번호 8자리', 12), sids = myShops(c).flatMap((v) => v.shop.sid ?? []), file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true }), out = h('div', { role: 'status' });
  let timer = 0; const show = (o: Order) => { let was = ''; const draw = () => { const n = orderOf(o.r, o.id, o.who), s = JSON.stringify([n?.state, n?.theirs]); if (s !== was) { was = s; set(out, orderBox(c, o.r, o.id, o.who)); } }; clearInterval(timer); draw(); timer = window.setInterval(() => { if (out.isConnected) draw(); else clearInterval(timer); }, 1000); };
  const find = async () => {
    const want = typedCode(code.value), me = c.session.userId, hit = allOrders(c).find((o) => o.who !== me && o.mine.order === 'book' && codeOf(o.id, o.who) === want);
    clearInterval(timer); if (hit) show(hit); else set(out, h('p', {}, '이 번호의 예약이 없어요. 번호를 다시 확인해 주세요.'));
  };
  file.onchange = () => void (async () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return;
    const got = await readQr(f);
    if (!got) { toast('QR을 읽지 못했어요. 아래 번호를 적어 주세요.', 'err'); return; }
    const once = /^KKB([a-f0-9]{32})$/.exec(got)?.[1]; if (!once) { code.value = got.slice(0, 12); await find(); return; }
    const oid = await checkQr(sids, once), hit = oid && allOrders(c).find((o) => o.who !== c.session.userId && o.mine.order === 'book' && o.mine.oid === oid);
    clearInterval(timer); if (hit) show(hit); else set(out, h('p', {}, '시간이 지났거나 이 가게의 QR이 아니에요. 손님에게 새 QR을 보여 달라고 해 주세요.'));
  })();
  openModal(h('section', { class: 'sheet talk-ask sh' }, h('h2', {}, '예약 확인하기'), h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => file.click() }, 'QR 사진 찍기'), file, code, action('찾기', find, 'btn--block'), out), { label: '예약 확인하기' });
}

/* ── 손님 ── */
/** 주문을 적고 카드를 보낸다. 글을 못 보내면 적은 것도 되돌린다 */
/** 매장 톡: 가게마다 따로 여는 문의 방(사장님 개인 1:1 방이 아니라). 예약·견적·문의 카드도 여기에 붙는다 */
export async function shopRoom(c: MatrixClient, v: Pick<View, 'id' | 'name' | 'face' | 'owner'> & { ticket?: string }) {
  const r = await readyRoom(c, await c.openShopChat(v)); if (r) return r;
  throw new KitError('wait', '가게와의 대화방이 준비된 뒤 다시 시도해 주세요.');
}
async function place(c: MatrixClient, v: View, b: Book | Ask, text: string, to: 'order' | 'ask') {
  const id = txnId(), r = await shopRoom(c, v); await putOrder(c, r, id, b);
  try { await sayOrder(c, r, text, { id, who: c.session.userId, to }); } catch (e) { await putOrder(c, r, id, null).catch(() => {}); throw e; }
  return r;
}
/** 렌터카·숙소·맛집 예약 */
function stayForm(c: MatrixClient, v: View, g: Goods) {
  const kind = g.kind as Stay['kind'], day = 86_400_000, base = new Date(); base.setHours(kind === 'stay' ? 15 : kind === 'car' ? 10 : 18, 0, 0, 0); const first = base.getTime() + day;
  const ins = select([['', '보험 없이'], ...(g.ins ?? []).map((r) => [r.name, `${r.name} +${fmtWon(r.price)}`] as const)]), each = () => g.price + (g.ins?.find((r) => r.name === ins.value)?.price ?? 0), a = timeBox(first), b = timeBox(first + day - (kind === 'stay' ? 4 * 3_600_000 : 0)), people = digits(2, '2'), kids = digits(2, '0'), ride = select([['', '정하지 않았어요'], ['걸어서', '걸어서'], ['차로', '차로']]), want = field('', 100), sum = h('b', {}), note = h('small', { class: 'muted' });
  const draw = () => { const s = new Date(a.value).getTime(), e = new Date(b.value).getTime(), n = unitsOf({ kind, end: e, people: numOf(people) || 0 }, s), ok = Number.isFinite(n) && n > 0; sum.textContent = fmtWon(ok ? n * each() : 0); note.textContent = ok ? tr(kind === 'food' ? `${n}명` : kind === 'stay' ? `${n}박` : `${n}일 동안`) : ''; };
  for (const el of [a, b, people]) el.oninput = draw; ins.onchange = draw; draw();
  dialog('예약하기', [h('p', {}, h('b', {}, raw(g.name))), labeled(kind === 'car' ? '빌리는 때' : kind === 'stay' ? '들어가는 때' : '언제', a), ...(kind === 'food' ? [] : [labeled(kind === 'car' ? '돌려주는 때' : '나가는 때', b)]), labeled('인원', people), ...(kind === 'car' ? [] : [labeled('그 가운데 어린이', kids), labeled('오는 방법', ride)]), labeled('요청 (선택)', want), slotNote(v.shop.sid, g.name, () => { const start = new Date(a.value).getTime(), stay = { kind, end: kind === 'food' ? start : new Date(b.value).getTime(), people: numOf(people) || 1 }; return { start, qty: unitsOf(stay, start) || 1, way: 'visit', deal: '', stay }; }, [a, b, people]), ...(g.ins ? [labeled('보험', ins), h('p', { class: 'muted' }, '가게가 파는 보험이에요. 어디까지 보상하는지 빌리기 전에 가게에 확인하세요.')] : []), h('p', {}, h('span', {}, '가게에서 낼 돈'), raw(' '), sum, raw(' '), note), h('p', { class: 'muted' }, '가게가 확인하면 예약이 확정되고 QR이 나와요. 사장님에게 내 이름이 보여요.')], async () => {
    const x = newStay({ shop: v.id, shopName: v.name, start: new Date(a.value).getTime(), end: new Date(b.value).getTime(), people: numOf(people), ins: ins.value }, await freshGoods(c, v, g.name), Date.now());
    const young = numOf(kids) || 0; if (young < 0 || young >= numOf(people) + (kind === 'car' ? 1 : 0)) throw new KitError('invalid', '어린이 수는 전체 인원보다 적어야 해요.');
    const tell = kind === 'car' ? [] : [`${tr('어른')} ${numOf(people) - young}`, ...(young ? [`${tr('어린이')} ${young}`] : []), ...(ride.value ? [tr(ride.value)] : [])], ask = clean(want.value, 100);
    const r = await place(c, v, x, `🧳 ${x.title}\n${whenText(x.start)} · ${fmtWon(x.price)}${tell.length ? `\n${tell.join(' · ')}` : ''}${ask ? `\n${tr('요청')}: ${ask}` : ''}`, 'order'); toast('예약을 보냈어요.'); location.hash = roomHref(r.id);
  });
}
async function freshShop(c: MatrixClient, v: View) { const s = v.room ? now(c, v.id).shop : (await loadShop(c, v.id))?.view.shop; if (!s) throw new KitError('wait', '가게를 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.'); return s; }
async function freshGoods(c: MatrixClient, v: View, name: string) { const s = await freshShop(c, v), g = s.goods.find((x) => x.name === name); if (s.closed || !g || !sellable(g)) throw new KitError('expired', '지금은 살 수 없는 상품이 있어요. 가게를 다시 열어 주세요.'); return g; }
/** 택배 선물 사기. 교환권 선물은 예약한 뒤 카드의 "친구에게 선물"로 보낸다 */
function giftForm(c: MatrixClient, v: View, g: Goods) {
  const qty = digits(2, '1'), say = field('', 60), tip = v.shop.dlv?.tip ?? 0, sum = h('b', {}), draw = () => { sum.textContent = fmtWon(g.price * (numOf(qty) || 0) + tip); }; say.value = g.say; qty.oninput = draw; draw();
  dialog('선물로 보내기', [h('p', {}, h('b', {}, raw(g.name))), labeled('수량', qty), labeled('함께 보낼 말 (선택)', say), h('p', {}, h('span', {}, '배송비'), raw(' '), fmtWon(tip)), h('p', {}, h('span', {}, '가게에 낼 돈'), raw(' '), sum), h('p', { class: 'muted' }, '가게가 주문을 받으면 친구를 골라 보내요. 주소는 친구가 적어요. 돈 내는 방법은 사장님과 대화로 정해 주세요.')], async () => {
    const good = await freshGoods(c, v, g.name), x = newGift({ shop: v.id, shopName: v.name, qty: numOf(qty), say: say.value }, good, await freshShop(c, v), Date.now());
    const r = await place(c, v, x, `🎁 ${tr('택배 선물 주문')}: ${x.title} ${x.qty}${tr('개')} · ${fmtWon(x.price)}`, 'order'); toast('선물 주문을 보냈어요.'); location.hash = roomHref(r.id);
  });
}
function takeForm(c: MatrixClient, v: View, g: ShopGift) {
  const info = readInfo(c.account.get(INFO)), addr = h('input', { class: 'inp', maxlength: 120, autocomplete: 'street-address', value: [info.addr, info.addr2].filter(Boolean).join(' ') }), note = field('', 100);
  if (allOrders(c).some((o) => o.who === c.session.userId && o.mine.order === 'book' && o.mine.gift === g.code)) throw new KitError('invalid', '이 선물의 주소는 이미 보냈어요.');
  dialog('선물 받을 주소', [h('p', {}, h('b', {}, raw(`${g.title} · ${v.name}`))), labeled('받을 주소', addr), findAddress((a) => { addr.value = `${a.road}${a.extra} `; addr.focus(); }), labeled('요청 (선택)', note), h('p', { class: 'muted' }, '주소는 이 가게 사장님에게만 보여요. 선물을 보낸 친구에게는 보이지 않아요.')], async () => {
    const r = await place(c, v, newTake(g, addr.value, note.value, Date.now()), `🎁 ${tr('선물 받을 주소를 보냈어요')}: ${g.title}`, 'order'); toast('주소를 보냈어요.'); location.hash = roomHref(r.id);
  });
}
function inquiryForm(c: MatrixClient, v: View) {
  const what = select([['', '가게에 대해'], ...v.shop.goods.filter((g) => g.st !== 'hidden').map((g) => [g.name, g.name] as const)]), body = field('궁금한 것 (전화번호는 적지 마세요)', 500, true);
  dialog('문의하기', [labeled('무엇이 궁금한가요?', what), labeled('내용', body), liveAnswer(v.shop, v.name, body), h('p', { class: 'muted' }, '사장님에게 내 전화번호는 보이지 않아요.')], async () => {
    const q = newInquiry({ shop: v.id, shopName: v.name, title: what.value || tr('가게 문의'), body: body.value }); await place(c, v, q, `💬 ${tr('문의')}: ${q.title}`, 'ask'); toast('문의를 보냈어요. 답이 오면 알려 드려요.'); location.hash = '#/bookings';
  });
}
/** 예약금은 가게가 직접 받는다. 앱 결제가 켜지면 확정된 뒤 예약 카드에서 낼 수 있다 */
const depLine = (n?: number) => n ? h('p', { class: 'sh-say' }, '예약금 ', h('b', {}, fmtWon(n)), h('br'), '가게가 예약을 확정하면 먼저 내는 돈이에요. 아래 전체 금액에 들어 있어요.') : h('span', { hidden: true });
function bookForm(c: MatrixClient, v: View, what: { title: string; unit: number; way?: Way; deal?: Deal; say?: string }) {
  const d = what.deal, qty = digits(2, '1'), soon = Date.now() + 30 * 60_000, at = timeBox(d && d.way === 'pickup' ? Math.min(soon, d.until) : soon), way = select([['pickup', '가지러 가기'], ['visit', '방문해서 이용']], what.way), sum = h('b', {}, fmtWon(what.unit));
  if (what.way) way.disabled = true; qty.oninput = () => { sum.textContent = fmtWon(what.unit * (numOf(qty) || 0)); };
  dialog('예약하기', [h('p', {}, h('b', {}, raw(what.title))), labeled('수량', qty), labeled('언제', at), labeled('이용 방법', way), slotNote(v.shop.sid, what.title, () => ({ start: new Date(at.value).getTime(), qty: numOf(qty) || 1, way: way.value as Way, deal: d?.id ?? '' }), [at, qty, way]), depLine(v.shop.goods.find((g) => !d && g.name === what.title)?.dep), what.unit ? h('p', {}, '가게에서 낼 돈 ', sum) : h('p', {}, '집을 보러 가는 약속이에요. 돈은 내지 않아요.'), h('p', { class: 'muted' }, '가게가 확인하면 예약이 확정되고 QR이 나와요. 사장님에게 내 이름이 보여요.')], async () => {
    const good = d ? null : await freshGoods(c, v, what.title); if (good && good.left > 0 && numOf(qty) > good.left) throw new KitError('limit', `${good.left}개만 남았어요: ${good.name}`);
    const b = newBook({ shop: v.id, shopName: v.name, title: what.title, unit: good ? dueOf(good) : what.unit, ...(good?.dep && { dep: good.dep }), qty: numOf(qty), start: new Date(at.value).getTime(), way: way.value as Way, deal: d?.id ?? '', group: '', ...(what.say !== undefined && { say: what.say }), ...(d && d.was > what.unit && { save: (d.was - what.unit) * (numOf(qty) || 0) }) }, Date.now(), d?.until);
    const held = !!d && onLive(d); if (held) await dealAct(d.id, 'join', b.qty);
    const r = await place(c, v, b, `🛍️ ${b.title} ${b.qty}${tr('개')}\n${whenText(b.start)} · ${fmtWon(b.price)}`, 'order').catch((e) => { if (held) void dealAct(d.id, 'leave').catch(() => {}); throw e; });
    toast('예약을 보냈어요.'); location.hash = roomHref(r.id);
  });
}
/** 담은 것을 한 번에 픽업 예약한다. 가게가 하나씩 확인하도록 상품마다 예약 한 건으로 보낸다 */
function pickForm(c: MatrixClient, v: View, list: { g: Goods; qty: number }[], sent: (name: string) => void) {
  const at = timeBox(Date.now() + 30 * 60_000), sum = list.reduce((a, x) => a + x.g.price * x.qty, 0);
  dialog('픽업 주문하기', [h('ul', { class: 'sh-list' }, ...list.map((x) => h('li', {}, raw(`${x.g.name} × ${x.qty}`), ' ', h('b', {}, fmtWon(x.g.price * x.qty))))), labeled('언제', at), h('p', {}, '가게에서 낼 돈 ', h('b', {}, fmtWon(sum))), h('p', { class: 'muted' }, '가게가 확인하면 예약이 확정되고 QR이 나와요. 사장님에게 내 이름이 보여요.')], async () => {
    const start = new Date(at.value).getTime(), books = await Promise.all(list.map(async (x) => { const g = await freshGoods(c, v, x.g.name); if (g.left > 0 && x.qty > g.left) throw new KitError('limit', `${g.left}개만 남았어요: ${g.name}`); return newBook({ shop: v.id, shopName: v.name, title: g.name, unit: dueOf(g), ...(g.dep && { dep: g.dep }), qty: x.qty, start, way: 'pickup', deal: '', group: '' }, Date.now()); }));
    let to = ''; for (const b of books) { to = (await place(c, v, b, `🛍️ ${b.title} ${b.qty}${tr('개')}\n${whenText(b.start)} · ${fmtWon(b.price)}`, 'order')).id; sent(b.title); }
    toast('주문을 보냈어요.'); location.hash = roomHref(to);
  });
}
const NOTES = ['문 앞에 놓아 주세요', '벨을 누르지 말아 주세요', '도착하면 톡을 보내 주세요'];
function deliveryForm(c: MatrixClient, v: View, old?: { name: string; qty: number }[]) {
  const d = v.shop.dlv!, info = readInfo(c.account.get(INFO)), addr = h('input', { class: 'inp', maxlength: 120, autocomplete: 'street-address', value: [info.addr, info.addr2].filter(Boolean).join(' ') }), note = field('', 100), sum = h('b', {}), left = h('small', { class: 'muted', role: 'status' });
  const rows = v.shop.goods.filter((g) => sellable(g) && (g.kind === 'delivery' || g.kind === 'parcel')).map((g) => ({ g, el: digits(2, String(old?.find((o) => o.name === g.name)?.qty ?? 0)) }));
  const draw = () => { const n = rows.reduce((a, r) => a + r.g.price * (numOf(r.el) || 0), 0); sum.textContent = fmtWon(n + (n ? d.tip : 0)); left.textContent = n >= d.min ? '' : tr(`${fmtWon(d.min - n)} 더 담으면 주문할 수 있어요.`); };
  const step = (el: HTMLInputElement, by: number, label: string) => h('button', { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-label': label, onclick: () => { el.value = String(Math.min(20, Math.max(0, (numOf(el) || 0) + by))); draw(); } }, by > 0 ? '+' : '−');
  for (const r of rows) { r.el.oninput = draw; r.el.setAttribute('aria-label', `${r.g.name} ${tr('수량')}`); } draw();
  dialog('배달 주문하기', [h('ul', { class: 'sh-list sh-goods' }, ...rows.map((r) => h('li', {}, h('span', {}, raw(r.g.name), h('br'), h('b', {}, fmtWon(r.g.price))), h('div', { class: 'sh-qty' }, step(r.el, -1, '빼기'), r.el, step(r.el, 1, '더하기'))))), labeled('받을 주소', addr), findAddress((a) => { addr.value = `${a.road}${a.extra} `; addr.focus(); }), labeled('요청 (선택)', note),
    h('div', { class: 'sh-faq' }, ...NOTES.map((t) => h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { note.value = tr(t); } }, t))), h('p', {}, h('span', {}, '배달팁'), ' ', fmtWon(d.tip)), h('p', {}, h('span', {}, '받을 때 낼 돈'), ' ', sum), left, h('p', { class: 'muted' }, '배달은 가게가 직접 해요. 주소는 이 가게 사장님에게만 보여요.')], async () => {
    const fresh = await freshShop(c, v), b = newDelivery({ shop: v.id, shopName: v.name, items: rows.map((r) => ({ name: r.g.name, price: r.g.price, qty: r.el.value.trim() === '' ? 0 : numOf(r.el) })), addr: addr.value, note: note.value }, fresh, Date.now());
    const r = await place(c, v, b, `${b.dlv!.post ? '📦' : '🛵'} ${tr(b.dlv!.post ? '택배 주문' : '배달 주문')}: ${b.title} · ${fmtWon(b.price)}`, 'order');
    toast('주문을 보냈어요.'); location.hash = roomHref(r.id);
  });
}
function askForm(c: MatrixClient, shops: View[], first?: NonNullable<typeof wish.v>) {
  const me = c.session.userId, only = shops.length === 1, open = (l: View[]) => l.filter((v) => v.shop.quote && v.owner !== me && !v.shop.closed); let can = open(shops); if (only && !can.length) throw new KitError('invalid', '견적을 받는 가게가 아직 없어요.');
  const title = field('무엇이 필요한가요? (예: 벽걸이 에어컨 청소)', 60), body = field('자세한 설명 (주소와 전화번호는 적지 마세요)', 350, true), area = field('동네', 40), at = h('input', { class: 'inp', type: 'datetime-local', min: forInput(Date.now()) }), file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': '사진' });
  area.value = town(); if (first) { title.value = first.title; body.value = first.body; area.value = first.area || town(); if (first.start) at.value = forInput(first.start); }
  const cat = select(Object.entries(CATS), only ? shops[0]!.shop.cat : first?.cat || can[0]?.shop.cat || 'repair'), more = h('div', { class: 'sh' }), where = h('div', { class: 'sh' }), said = new Map<string, string>(); let kit = '?', picks: { v: View; el: HTMLInputElement }[] = [], turn = 0;
  /** 묻는 것: 적은 일에 맞는 업종 질문이 있으면 그것을, 없으면 가게 종류의 질문을 보여 준다 */
  const pills = ([q, list]: readonly [string, readonly string[]]) => { const box = h('div', { class: 'pc-pills', role: 'group', 'aria-label': q }), on = new Set<string>(), paint = () => set(box, ...list.map((t) => h('button', { type: 'button', 'aria-pressed': String(on.has(t)), onclick: () => { const had = on.has(t); if (!many(q)) on.clear(); if (had) on.delete(t); else on.add(t); if (on.size) said.set(q, [...on].map((x) => tr(x)).join(' · ')); else said.delete(q); paint(); } }, t))); paint(); return h('div', { class: 'field sh-field' }, h('span', {}, q), box); };
  const drawMore = () => {
    const k = first?.start ? null : kitOf(title.value) ?? (only ? kitOf(`${shops[0]!.name} ${shops[0]!.shop.about}`) : null), key = k?.id ?? `:${cat.value}`; if (key === kit) return; kit = key; said.clear(); body.placeholder = tr(k?.memo ?? '자세한 설명 (주소와 전화번호는 적지 마세요)');
    set(more, ...(k ? [k.types, k.size, k.more].flatMap((x) => x ? [pills(x)] : []) : []), ...(k?.asks ?? []).map(([q, eg]) => { const el = h('input', { class: 'inp', maxlength: 40, placeholder: eg, oninput: () => { const t = el.value.trim(); if (t) said.set(q, t); else said.delete(q); } }); return labeled(q, el); }), ...(k ? [HOUR, ...(k.id === 'errand' ? [] : [BUDGET])] : first?.start ? [] : ASK_MORE[cat.value as Cat] ?? []).map(pills));
  };
  const drawShops = (busy = false) => { if (only) { picks = [{ v: can[0]!, el: h('input', { type: 'checkbox', checked: true }) }]; return; }
    const was = new Set(picks.filter((p) => p.el.checked).map((p) => p.v.id)), list = matchShops(can, cat.value, area.value).slice(0, 50), near = list.filter((x) => x.near).length;
    picks = list.map(({ v, near: n }, i) => ({ v, el: h('input', { type: 'checkbox', checked: touched ? was.has(v.id) : (near ? n : true) && i < 5 }) })); for (const p of picks) p.el.addEventListener('change', () => { touched = true; });
    set(where, h('p', {}, busy ? '조건에 맞는 가게를 찾고 있어요.' : list.length ? near ? '동네가 맞는 가게부터 골라 두었어요. 10곳까지 바꿀 수 있어요.' : '보낼 가게를 10곳까지 골라 주세요.' : '이 종류에서 견적을 받는 가게가 아직 없어요.'), h('div', { class: 'sh-pick' }, ...picks.map((p) => h('label', {}, p.el, raw(`${p.v.name} · ${p.v.shop.area}`))))); };
  let touched = false;
  const look = async () => { const my = ++turn; if (only) { drawShops(); return; } drawShops(true); const r = await findShops(c, CATS[cat.value as Cat], '').catch(() => null); if (my !== turn) return; if (r) { const ids = new Set(can.map((v) => v.id)); can = [...can, ...open(r.list).filter((v) => !ids.has(v.id))]; } drawShops(); };
  cat.onchange = () => { touched = false; picks = []; drawMore(); void look(); }; area.addEventListener('input', () => drawShops()); drawMore(); void look();
  title.addEventListener('input', () => { clearTimeout(typed); typed = window.setTimeout(drawMore, 400); }); let typed = 0;
  const guess = h('p', { role: 'status' }), estimate = () => { const t = `${title.value} ${body.value}`, r = only ? rateFor(shops[0]!.shop.rates, t) : null, g = only ? null : rangeFor(can.map((v) => v.shop.rates), t); set(guess, r ? raw(tr('이 가게의 기본 단가: {0} {1}').replace('{0}', () => r.name).replace('{1}', fmtWon(r.price))) : g ? raw(tr('예상 금액: {0}~{1} (단가표를 올린 가게 {2}곳 기준, 실제 견적과 다를 수 있어요)').replace('{0}', fmtWon(g.lo)).replace('{1}', fmtWon(g.hi)).replace('{2}', String(g.n))) : null); }; for (const el of [title, body]) el.addEventListener('input', estimate); estimate();
  dialog('견적 요청하기', [...(only ? [] : [labeled('종류', cat)]), labeled('필요한 일', title), ...(only && shops[0]!.shop.rates?.length ? [h('dl', { class: 'sh-dl' }, ...shops[0]!.shop.rates.slice(0, 8).map((r) => h('div', {}, h('dt', {}, raw(r.name)), h('dd', {}, fmtWon(r.price)))))] : []), guess, more, labeled('설명', body), labeled('동네', area), labeled('원하는 날짜 (선택)', at), labeled('사진 (선택)', file), where, h('p', { class: 'muted' }, '주소와 전화번호는 적지 마세요. 견적은 48시간 동안 받고 저절로 마감해요.')], async () => {
    const to = picks.filter((p) => p.el.checked).map((p) => p.v); if (!to.length || to.length > ASK_MAX) throw new KitError('invalid', '보낼 가게를 한 곳에서 열 곳까지 골라 주세요.');
    const group = txnId(), base = { group, title: title.value, body: [[...said].map(([q, a]) => `${tr(q).replace(/ \(.*\)$/, '')}: ${a}`).join(', '), body.value.trim()].filter(Boolean).join(' / '), area: area.value, photo: '', start: at.value ? new Date(at.value).getTime() : 0, ...(first?.start && { trip: true }) }; newAsk({ ...base, shop: to[0]!.id, shopName: to[0]!.name }, Date.now());
    let sent = 0;
    for (const v of to) { try {
      const r = await shopRoom(c, v); if (!base.photo && file.files?.length) base.photo = (await uploadPhotos(c, r, file))[0] ?? '';
      const id = txnId(), a = newAsk({ ...base, shop: v.id, shopName: v.name }, Date.now()); await putOrder(c, r, id, a);
      await sayOrder(c, r, `🧾 ${tr('견적 요청')}: ${a.title}`, { id, who: me, to: 'ask' }); sent++;
    } catch (e) { if (!sent && v === to.at(-1)) throw e; } }
    toast(sent === to.length ? '견적을 요청했어요.' : `${sent}곳에만 보냈어요. 나머지는 잠시 뒤에 다시 보내 주세요.`); location.hash = '#/bookings';
  });
}
/** 부동산 매물: 거래 형태와 값, 면적, 층, 중개사무소 */
export function houseBox(g: Goods) {
  const x = g.house!, row = (k: string, v: string) => h('div', {}, h('dt', {}, k), h('dd', {}, raw(v)));
  return h('dl', { class: 'sh-dl sh-house' }, h('div', {}, h('dt', {}, DEALS[x.deal]), h('dd', {}, h('b', {}, fmtWon(g.price), x.deal === 'rent' ? raw(` / ${fmtWon(x.rent)}`) : null))), row('소재지', x.place), row('전용면적', `${x.size / 100}㎡ (${Math.round(x.size / 330.58)}${tr('평')})`), x.rooms ? row('방', `${x.rooms}${tr('개')}`) : null, x.floor ? row('층', x.floor) : null, x.fee ? row('관리비', fmtWon(x.fee)) : null, x.move ? row('들어오는 날', x.move) : null, row('중개사무소 등록번호', x.reg));
}
/** 값과 할인 */
const booky = (g: Goods) => g.kind === 'booking' || g.kind === 'service' || isTrip(g.kind) || !!g.house;
/** 매장 톡: 사장님과 1:1 대화방을 열고, 무엇을 묻는지 알 수 있게 상품 카드(이름·값·가게)를 먼저 보낸다 */
export async function askOwner(c: MatrixClient, v: View, g: Goods) {
  const room = (await shopRoom(c, v)).id, what = booky(g) ? tr('예약 문의') : tr('구매 문의');
  await c.event(room, 'm.room.message', { msgtype: 'm.text', body: `[${what}] ${g.name} ${fmtWon(g.price)}\n${v.name} ${location.origin}${location.pathname}${shopHref(v.id)}`, 'com.kkakkabatalk.ask': { shop: v.id, item: g.name, price: g.price, kind: booky(g) ? 'book' : 'buy' } }, txnId());
  location.hash = roomHref(room);
}
const GOODS_EM: Record<string, string> = { food: '🍽️', delivery: '🛵', parcel: '📦', service: '🛠️', booking: '📅', stay: '🏨', car: '🚗' };
export const priceOf = (g: Goods) => g.was ? h('span', { class: 'sh-price' }, h('em', {}, `${Math.round((1 - g.price / g.was) * 100)}%`), h('b', {}, fmtWon(g.price)), h('s', {}, fmtWon(g.was))) : h('b', {}, fmtWon(g.price));
export const closeShop = (c: MatrixClient, id: string) => confirmAction('가게를 닫을까요? 목록에서 사라지고 특가도 내려가요. 받은 예약은 그대로 있어요.', async () => { await c.setState(id, SHOP, { ...now(c, id).shop, deals: [], closed: true }); await (await import('./shop-docs.ts')).dropDocs(now(c, id).shop.sid); await c.call('PUT', `/directory/list/room/${encodeURIComponent(id)}`, { visibility: 'private' }); toast('가게를 닫았어요.'); location.hash = '#/shops'; });
export const follow = (c: MatrixClient, id: string) => confirmAction('단골이 될까요? 특가 알림(광고)을 받고, 이 가게의 다른 단골에게 내 이름과 공개 프로필이 보일 수 있어요. 언제든 그만둘 수 있어요.', async () => { await c.join(id); toast('단골이 됐어요.'); });

function dealCard(c: MatrixClient, v: View, d: Deal, count: number, full: boolean) {
  const mine = v.owner === c.session.userId, r = v.room, off = action('내리기', async () => confirmAction('이 특가를 내릴까요? 이미 받은 예약은 그대로 있어요.', async () => { if (onLive(d)) await dealAct(d.id, 'close'); const x = now(c, v.id); await c.setState(v.id, SHOP, { ...x.shop, deals: onLive(d) && d.goal ? x.shop.deals.map((y) => y.id === d.id ? { ...y, until: Date.now() } : y) : x.shop.deals.filter((y) => y.id !== d.id) }); }));
  if (full && onLive(d)) return liveDeal(c, v, d, { follow: () => follow(c, v.id), book: (x) => bookForm(c, v, { title: d.title, unit: x.now, way: d.way, deal: d }), send: async (b) => { const room = await place(c, v, b, `🛍️ ${b.title} ${b.qty}${tr('개')}\n${whenText(b.start)} · ${fmtWon(b.price)}`, 'order'); location.hash = roomHref(room.id); }, owner: [d.until > Date.now() ? off : null, d.goal && count ? action('참여자 단톡방', async () => dealRoom(c, v, d)) : null] });
  const inIt = !!r && sharedOf(r, SHOP_IN).some((e) => e.sender === c.session.userId && e.state_key === d.id), open = !d.goal || count >= d.goal, unit = unitAt(d, count), next = nextStep(d, count);
  const book = () => action(d.way === 'pickup' ? '픽업 예약' : '방문 예약', async () => bookForm(c, v, { title: d.title, unit, way: d.way, deal: d }), '');
  return h('li', { class: 'sh-deal' }, h('div', { class: 'sh-deal__h' }, h('b', {}, d.goal ? '공동구매' : '오늘의 특가'), h('span', {}, raw(whenText(d.until)), ' 마감')), full ? null : h('a', { class: 'sh-from', href: shopHref(v.id) }, raw(v.name)), h('b', {}, raw(d.title)),
    h('p', { class: 'sh-price' }, h('em', {}, `${offOf({ ...d, now: unit })}%`), h('b', {}, fmtWon(unit)), h('s', {}, fmtWon(d.was))), d.left ? h('small', {}, `선착순 ${d.left}개`) : null,
    d.goal && full ? h('div', {}, h('div', { class: 'sh-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.min(100, count / d.goal * 100)}%` })), h('small', {}, `${d.goal}명 가운데 ${count}명 참여`, open ? ' · 모두 모였어요' : ''), open && next ? h('small', { class: 'sh-more' }, raw(' '), tr('{0}명 더 모이면 {1}').replace('{0}', String(next.goal - count)).replace('{1}', fmtWon(next.now))) : null, r ? dealFaces(r, d.id) : null) : null,
    !full ? h('a', { class: 'btn', href: shopHref(v.id) }, d.goal ? '공동구매 보기' : '가게 보기')
      : mine ? off
        : d.goal && !r ? action('단골이 되고 참여하기', async () => follow(c, v.id), '')
          : d.goal && !inIt ? action('참여하기', async () => { if (d.until <= Date.now()) throw new KitError('expired', '마감한 특가예요.'); await c.setShared(r!, SHOP_IN, d.id, { ok: true }); toast('참여했어요. 사람이 모이면 예약할 수 있어요.'); }, '')
            : open ? book() : h('p', { class: 'muted' }, `참여했어요. ${d.goal - count}명 더 모이면 예약할 수 있어요.`),
    full && mine && d.goal && count ? action('참여자 단톡방', async () => dealRoom(c, v, d)) : null,
    full && inIt && !open ? action('참여 취소', async () => { await c.setShared(r!, SHOP_IN, d.id, null); }) : null);
}

const giftOk = (sid: string | undefined, name: string, el: HTMLElement) => { if (sid) void hiddenGifts(sid).then((x) => { el.hidden = x.has(name); }); return el; };
export function shopsPage(id = '', asking = false) {
  let found: View[] = [], next = '', state = '', asked = false, turn = 0, guest: Awaited<ReturnType<typeof loadShop>> = null, cat = '', order: 'near' | 'stars' | 'count' | 'done' = 'near', cur: MatrixClient | null = null; const facts = new Map<string, Facts>();
  const find = h('input', { class: 'inp', type: 'search', placeholder: '가게 이름이나 동네', 'aria-label': '가게 찾기', maxlength: 50 }), head = h('div', {}), list = h('div', { class: 'sh' }), kinds = h('div', {}), home = h('div', { class: 'club sh' }, kinds, find, list, head);
  const load = async (more = false) => {
    const c = cur; if (!c) return; const t = ++turn; state = 'load';
    try {
      if (sub && !fits) { const [B, { inSub }] = await Promise.all([biz(), import('../talk/app/biz-find.ts')]); fits = (v) => inSub(B, sub, { ...v.shop, name: v.name }); }
      const got: View[] = []; let r = { list: [] as View[], next: more ? next : '' };
      for (let i = 0; i < 5; i++) { r = await findShops(c, find.value.trim(), r.next); if (t !== turn) return; got.push(...r.list); if (!sub || !r.next || got.some((v) => inBiz(only!, v.shop) && fits!(v))) break; } // 세부 업종은 서버가 거르지 못하므로 맞는 가게가 나올 때까지 다섯 쪽만 더 본다
      found = more ? [...found, ...got] : got; next = r.next; state = ''; const w = wish.v; if (w) { wish.v = null; const all = [...joined(c).filter((v) => !v.shop.closed), ...found.filter((v) => !c.rooms.has(v.id))].filter((v) => v.shop.cat === w.cat); try { askForm(c, all, w); } catch (e) { toast(e instanceof Error ? e.message : '', 'err'); } } else if (asking) { asking = false; try { askForm(c, [...joined(c), ...found.filter((v) => !c.rooms.has(v.id))]); } catch (e) { toast(e instanceof Error ? e.message : '', 'err'); } } } catch { if (t !== turn) return; state = 'err'; }
    draw(); if (!id && asking && !state) { asking = false; try { askForm(c, [...joined(c).filter((v) => !v.shop.closed), ...found.filter((v) => !c.rooms.has(v.id))]); } catch (e) { toast(e instanceof Error ? e.message : '', 'err'); } }
  };
  const asked0 = new URLSearchParams(location.hash.split('?')[1] ?? '').get('cat') ?? ''; if (!id && Object.hasOwn(CATS, asked0)) { cat = asked0; find.value = ''; }
  const bz = id ? undefined : bizCat(new URLSearchParams(location.hash.split('?')[1] ?? '').get('biz') ?? ''); let only = bz, sub = bz ? new URLSearchParams(location.hash.split('?')[1] ?? '').get('sub')?.slice(0, 40) ?? '' : '', fits: ((v: View) => boolean) | null = null; if (!id) find.value = new URLSearchParams(location.hash.split('?')[1] ?? '').get('q') ?? find.value;
  if (!id && wish.v) { cat = wish.v.cat; find.value = CATS[cat as Cat] ?? ''; }
  let wait = 0; find.oninput = () => { clearTimeout(wait); wait = window.setTimeout(() => void load(), 400); };
  const draw = () => {
    const c = cur; if (!c) return; const t = Date.now(), q = find.value.trim().toLowerCase(), own = myShop(c);
    const mine = joined(c).filter((v) => !v.shop.closed && (!q || `${v.name} ${v.shop.area} ${v.shop.about}`.toLowerCase().includes(q))), ids = new Set(mine.map((v) => v.id)), home = town(), near = (v: View) => inTown(v.shop.area), f = (v: View) => facts.get(v.id), all = [...mine, ...found.filter((v) => !ids.has(v.id) && !c.rooms.has(v.id))].filter((v) => only ? inBiz(only, v.shop) && (!sub || !!fits?.(v)) : !cat || v.shop.cat === cat).sort((a, b) => order === 'near' ? Number(near(b)) - Number(near(a)) : (f(b)?.[order] ?? 0) - (f(a)?.[order] ?? 0));
    const deals = all.flatMap((v) => liveDeals(v.shop, t).map((d) => ({ v, d }))).sort((a, b) => Number(!!b.v.room) - Number(!!a.v.room) || a.d.until - b.d.until).slice(0, 10);
    set(head, h('div', { class: 'sh-top' }, action('견적 요청하기', async () => askForm(c, all, sub ? { cat: only?.cat ?? cat, title: tr(sub), body: '', area: '', start: 0 } : undefined), ''), link('견적·예약 보기', '#/bookings'), own ? link('판매자센터', '#/shop-center') : action('가게 열기', async () => { needAdult(c, '가게는 19세 이상만 열 수 있어요.'); await shopForm(c); })));
    set(kinds, h('div', { class: 'pc-pills', role: 'group', 'aria-label': '종류' }, ...[['', '전체'], ...Object.entries(CATS)].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(!only && cat === k), onclick: () => { cat = k!; only = undefined; sub = ''; draw(); } }, n!)), only ? h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => { if (sub) sub = ''; else only = undefined; draw(); } }, sub ? raw(`${tr(only.name)} · ${tr(sub)}`) : only.name) : null));
    set(list, h('div', { class: 'pc-pills', role: 'group', 'aria-label': '가게 순서' }, ...([['near', home ? raw(`📍 ${home}`) : '내 동네 정하기'], ['stars', '별점 높은 것부터'], ['count', '후기 많은 것부터'], ['done', '이용 많은 것부터']] as const).map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(order === k), onclick: async () => { if (k === 'near' && (order === 'near' || !home)) { order = k; townForm(draw); return; } order = k; if (k !== 'near') await Promise.all(all.slice(0, 40).map(async (v) => { if (!facts.has(v.id)) facts.set(v.id, await factsOf(c, v.id)); })); draw(); } }, n))),
      all.length ? h('ul', { class: 'ly-shops' }, ...all.map((v) => shopCard(c, v, false, [...(f(v)?.count ? [raw(` · ★ ${f(v)!.stars.toFixed(1)} (${f(v)!.count})`)] : []), ...(f(v)?.done ? [` · 이용 ${f(v)!.done}건`] : [])]))) : null,
      state === 'load' ? h('p', { role: 'status' }, '가게를 찾고 있어요.') : state === 'err' ? h('div', {}, h('p', { role: 'alert' }, '가게 목록을 불러오지 못했어요.'), action('다시 시도', () => load())) : all.length ? null : h('p', { class: 'empty' }, sub ? '조건에 맞는 곳이 없어요.' : '아직 가게가 없어요. 첫 가게를 열어 보세요.'),
      next && !state ? action('가게 더 보기', () => load(true)) : null, deals.length ? h('h2', {}, '오늘의 특가') : null, deals.length ? h('ul', { class: 'sh-deals' }, ...deals.map(({ v, d }) => dealCard(c, v, d, 0, false))) : null);
  };
  const detail = (c: MatrixClient, v: View, count: (deal: string) => number, said: Said, keys: string[]) => {
    const stars = h('div', { class: 'sh' }); const drawStars = (said: Said) => void realReviews(said, keys).then((l) => { set(stars, ...(l.length ? [h('h2', {}, `후기 ${l.length}개 · ★ ${(l.reduce((a, x) => a + x.stars, 0) / l.length).toFixed(1)}`), h('ul', { class: 'sh-list' }, ...l.slice(0, 30).map((x) => h('li', { class: 'sh-rev' }, h('b', {}, raw(x.name || '손님')), h('span', { 'aria-label': tr(`${x.stars}점`) }, '★'.repeat(x.stars)), x.text ? h('p', {}, raw(x.text)) : null, x.photos ? shots(c, x.photos) : null,
      x.who === me && c.rooms.get(v.id) ? action('지우기', async () => confirmAction('이 후기를 지울까요? 되돌릴 수 없어요.', async () => { const o = allOrders(c).find((y) => y.id === x.id && y.who === me)?.mine, kept = record(said.find((y) => y.id === x.id && y.who === me)?.v).oid, oid = typeof kept === 'string' && /^[1-9]\d{0,18}$/.test(kept) ? kept : o?.order === 'book' ? o.oid : undefined; await unrate(oid); await c.setShared(c.rooms.get(v.id)!, SHOP_REVIEW, x.id, null); toast(o || oid ? '후기를 지웠어요.' : '후기 글을 지웠어요. 대화방을 나간 주문이라 별점은 남아 있을 수 있어요. 고객센터에 알려 주시면 지워 드려요.'); drawStars(said.filter((y) => y.id !== x.id || y.who !== me)); })) : null)))] : []), reviewRule('talk')); });
    const s = v.shop, me = c.session.userId, mine = v.owner === me, r = v.room, answer = h('div', { role: 'status' }), goods = s.goods.filter((g) => g.st !== 'hidden'), open = openNow(s.time, Date.now()), trade = h('p', { class: 'muted' }), deals = [...liveDeals(s, Date.now()), ...(mine || s.closed ? [] : ended(s, Date.now()))];
    if (s.biz) void biz().then((B) => set(trade, ...bizPath(B, s.biz).flatMap((t, i) => i ? [raw(' > '), h('span', {}, t)] : [h('span', {}, t)])), () => {});
    // 담은 것: 배달·택배와 가지러 가는 것은 주문하는 방법이 달라 한쪽만 담는다
    const ship = (g: Goods) => !!s.dlv && (g.kind === 'delivery' || g.kind === 'parcel'), canCart = (g: Goods) => !mine && !s.closed && sellable(g) && !booky(g) && (ship(g) || g.kind !== 'parcel'), basket = h('div', { class: 'sh-cart', role: 'status', hidden: true });
    const inCart = () => goods.filter((g) => canCart(g) && cart.get(g.name)).map((g) => ({ g, qty: cart.get(g.name)! }));
    const drawCart = () => { const l = inCart(); basket.hidden = !l.length; set(basket, h('span', {}, h('small', {}, tr('{0}개 담음').replace('{0}', String(l.reduce((a, x) => a + x.qty, 0)))), h('b', { class: 'num' }, fmtWon(l.reduce((a, x) => a + x.g.price * x.qty, 0)))), h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { cart.clear(); drawCart(); } }, '비우기'), action('주문하기', async () => { const l = inCart(); if (ship(l[0]!.g)) deliveryForm(c, v, l.map((x) => ({ name: x.g.name, qty: x.qty }))); else pickForm(c, v, l, (n) => { cart.delete(n); drawCart(); }); }, 'btn--sm')); };
    const put = (g: Goods) => { const l = inCart(); if (l.length && ship(l[0]!.g) !== ship(g)) { toast('배달 상품과 가지러 가는 상품은 따로 주문해 주세요.', 'err'); return; } const n = cart.get(g.name) ?? 0, max = g.left > 0 ? Math.min(20, g.left) : 20; if (n >= max) { toast(tr('{0}개까지 담을 수 있어요.').replace('{0}', String(max)), 'err'); return; } cart.set(g.name, n + 1); drawCart(); };
    drawCart(); drawStars(said); const told = (w: string, t = '') => { if (s.sid && !mine) seen('tshop', s.sid, w, t); }; told('view');
    const dealList = deals.length ? h('ul', { class: 'sh-deals' }, ...deals.map((d) => dealCard(c, v, d, count(d.id), true))) : null;
    // 가게 상품을 두 칸씩 먼저 보여 주고, 누르면 아래의 예약·문의 줄로 간다
    const tiles = goods.length && !mine ? h('div', { class: 'ly' }, h('div', { class: 'ly-h' }, h('h2', {}, '가게 상품')), h('div', { class: 'ly-goods' }, ...goods.slice(0, 6).map((g, i) => h('button', { type: 'button', onclick: () => shown?.querySelectorAll('.sh-goods > li')[i]?.scrollIntoView({ block: 'center' }) }, h('span', {}, emoji3d(GOODS_EM[g.kind ?? ''] ?? '🛍️', 40)), h('b', {}, raw(g.name)), h('small', { class: 'num' }, fmtWon(g.price)))))) : null;
    return h('div', { class: 'club sh' }, h('div', { class: 'talk-row' }, avatar(v.name, v.face || undefined, v.id), h('span', { class: 'talk-row__t' }, h('h2', {}, raw(v.name)), h('small', {}, CATS[s.cat], raw(` · ${s.area}`)))), s.about ? h('p', {}, raw(s.about)) : null, s.svc?.length ? h('ul', { class: 'sh-svc', 'aria-label': '해 드리는 일' }, ...s.svc.map((x) => h('li', {}, x))) : null, s.intro ? introVideo(c, s.intro.url) : null, s.biz ? trade : null,
      s.time && open && !s.closed ? h('p', { class: 'sh-open', 'data-s': open }, h('b', {}, OPEN[open]), raw(` ${s.time.open} ~ ${s.time.shut}`), s.time.off.length ? h('span', {}, raw(' · '), h('span', {}, '쉬는 날'), raw(' '), ...s.time.off.map((d) => h('span', {}, WEEK[d]!, raw(' ')))) : null) : null, s.hours ? h('p', {}, '영업 안내 ', raw(s.hours)) : null, factList(s.facts), stopLine(s),
      quietLine(s),
      mine ? null : dealList,
      s.closed ? h('p', { role: 'status' }, '문을 닫은 가게예요.') : mine ? h('div', { class: 'sh-top' }, h('a', { class: 'btn', href: '#/shop-center' }, '판매자센터 열기'), action('오늘의 특가 보내기', async () => dealForm(c, v.id, false)), action('공동구매 열기', async () => dealForm(c, v.id, true)), action('한가한 시간 할인', async () => quietForm(c, v.id)), action('예약 확인하기', async () => checkCode(c)), s.cat === 'truck' ? action('오늘 서는 곳 알리기', async () => stopForm(c, v.id)) : null, action('소개·단가표·자동 답', async () => proForm(c, v.id)), link('받은 예약과 견적', '#/bookings'), action('가게 정보 고치기', async () => shopForm(c, now(c, v.id))), action('가게 닫기', async () => closeShop(c, v.id)))
        : h('div', { class: 'ly sh-go' }, h('div', { class: 'ly-two' }, h('a', { class: 'btn btn--line', href: mapLink(s.seller?.addr || `${s.area} ${v.name}`), target: '_blank', rel: 'noopener noreferrer' }, '🗺️ ', h('span', {}, '길찾기')), h('button', { type: 'button', class: 'btn btn--line', onclick: tap(async () => (await import('../talk/open-poll.ts')).shareLink(v.name, `${location.origin}${location.pathname}${shopHref(v.id)}`)) }, '🔗 ', h('span', {}, '공유')), s.seller?.tel ? h('a', { class: 'btn btn--line', href: `tel:${s.seller.tel.replace(/[^\d+]/g, '')}` }, '📞 ', h('span', {}, '전화')) : null),
          h('div', { class: 'ly-two' }, h('button', { type: 'button', class: 'btn', onclick: tap(async () => { told('talk'); location.hash = roomHref((await shopRoom(c, v)).id); }) }, '💬 ', h('span', {}, '매장 톡')), h('button', { type: 'button', class: 'btn btn--line', onclick: tap(async () => { const l = shown?.querySelector('.sh-goods'); if (l) l.scrollIntoView({ block: 'start' }); else inquiryForm(c, v); }) }, '📅 ', h('span', {}, '예약하기'))),
          h('div', { class: 'sh-top' }, action('가게에 문의하기', async () => { told('talk'); inquiryForm(c, v); }), s.quote ? action('견적 요청하기', async () => askForm(c, [v])) : null, r ? action('단골 그만두기', async () => confirmAction('단골을 그만둘까요? 특가 알림도 오지 않아요.', async () => { await c.leave(v.id); await c.call('POST', `${path(v.id)}/forget`, {}).catch(() => {}); /* 잊지 않으면 서버가 나갈 때의 옛 가게 정보를 계속 준다 */ toast('단골을 그만뒀어요.'); location.hash = '#/shops'; })) : action('단골 되기', async () => follow(c, v.id)))),
      r && !mine ? action(c.muted.has(v.id) ? '특가 알림 켜기' : '특가 알림 끄기', async () => { await c.setMuted(v.id, !c.muted.has(v.id)); toast('알림 설정을 바꿨어요.'); }) : null,
      s.dlv && !mine && !s.closed && goods.some((g) => sellable(g) && (g.kind === 'delivery' || g.kind === 'parcel')) ? action(goods.every((g) => g.kind !== 'delivery') ? '택배로 주문하기' : '배달 주문하기', async () => deliveryForm(c, v), '') : null,
      mine ? dealList : null,
      tiles,
      proBox(c, s, keys.length),
      goods.length ? h('h2', {}, '메뉴와 상품') : null, goods.length ? h('ul', { class: 'sh-list sh-goods' }, ...goods.map((g) => h('li', { onclick: () => told('item', nameKey(g.name)) }, h('span', {}, raw(g.name), g.desc ? h('small', { class: 'sh-desc' }, raw(g.desc)) : h('br'), g.house ? houseBox(g) : priceOf(g), g.dep ? h('small', { class: 'sh-desc' }, '예약금 ', fmtWon(g.dep)) : null, g.ins ? h('small', { class: 'sh-desc' }, '보험 ', raw(g.ins.map((r) => `${r.name} +${fmtWon(r.price)}`).join(', '))) : null, factList(g.facts), g.left > 0 && g.left <= 10 ? h('small', {}, raw(' '), `${g.left}개 남았어요`) : null), mine || s.closed ? null : !sellable(g) ? h('small', { class: 'sh-out' }, '품절') : h('div', { class: 'sh-acts' },
        g.kind === 'service' ? action('견적 요청', async () => askForm(c, [{ ...v, shop: { ...s, quote: true } }], { cat: '', title: g.name, body: '', area: s.area, start: 0 }), 'btn--sm') : isTrip(g.kind) ? action('예약', async () => stayForm(c, v, g), 'btn--sm') : g.kind === 'parcel' && s.dlv ? null : action(g.house ? '집 보러 가기' : '예약', async () => bookForm(c, v, { title: g.name, unit: dueOf(g), ...(g.kind === 'booking' && { way: 'visit' }) }), 'btn--sm'),
        canCart(g) ? h('button', { type: 'button', class: 'btn btn--sm', 'aria-label': `${g.name} ${tr('담기')}`, onclick: () => put(g) }, '+ ', h('span', {}, '담기')) : null,
        mine || s.closed ? null : action(booky(g) ? '예약 문의' : '구매 문의', async () => { told('talk', nameKey(g.name)); await askOwner(c, v, g); }, 'btn--ghost btn--sm'),
        g.gift ? giftOk(s.sid, g.name, action('선물', async () => g.gift === 'parcel' ? giftForm(c, v, g) : bookForm(c, v, { title: g.name, unit: g.price, say: g.say }), 'btn--ghost btn--sm')) : null)))) : null, goods.some((g) => g.gift === 'voucher') && !mine ? h('p', { class: 'muted' }, h('span', {}, GIFTS.voucher), raw(': '), h('span', {}, '예약이 확정되면 예약 카드에서 "친구에게 선물"을 눌러 보내요.')) : null,
      s.faq.length ? h('h2', {}, '자주 묻는 질문') : null, s.faq.length ? h('div', { class: 'sh-faq' }, ...s.faq.map((f) => h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => set(answer, h('p', { class: 'sh-say' }, raw(f.a))) }, raw(f.q)))) : null, answer, stars,
      h('details', { class: 'sh-who' }, h('summary', {}, '판매자 정보와 취소·환불 안내'), s.seller ? h('dl', { class: 'sh-dl' }, ...([['상호', v.name], ['대표자', s.seller.ceo], ['사업자등록번호', s.seller.no], ['통신판매업 신고', s.seller.mail], ['사업장 주소', s.seller.addr], ['연락처', s.seller.tel]] as const).filter(([, t]) => t).map(([k, t]) => h('div', {}, h('dt', {}, k), h('dd', {}, raw(t))))) : h('p', { class: 'talk-care' }, mine ? '판매자 정보를 아직 적지 않았어요. 사업자라면 가게 정보 고치기에서 적어 주세요.' : '이 가게는 사업자 정보를 적지 않았어요. 돈을 보내기 전에 꼭 확인하세요.'),
        h('ul', {}, ...['까까바톡은 통신판매중개자이고, 거래 당사자는 판매자예요.', '배달로 받은 물건은 받은 날부터 7일 안에 취소하거나 돌려보낼 수 있어요. 마음이 바뀌어 돌려보내는 배송비는 손님이 내요.', '조리를 시작한 음식, 쓰거나 망가진 물건, 이미 쓴 교환권은 취소가 안 될 수 있어요.', '예약은 이용하기 전에 예약 카드에서 취소하고, 이미 낸 돈은 가게에서 돌려받아요.'].map((t) => h('li', {}, t))), mine ? null : link('운영자에게 도움 요청', '#/help')),
      mine ? null : action('가게 신고', async () => reportClub(c, v.id, v.name)), h('p', { class: 'muted' }, '까까바톡은 돈을 받지 않고, 거래의 당사자가 아니에요. 돈은 가게에서 확인하고 내세요.'), basket);
  };
  const cart = new Map<string, number>();
  const reorder = (c: MatrixClient, v: View) => { const g = take.v; if (g?.shop === v.id) { take.v = null; try { takeForm(c, v, g); } catch (e) { toast(e instanceof Error ? e.message : '', 'err'); } return; } const b = again.v; if (b?.shop !== v.id) return; again.v = null; if (v.shop.dlv && !v.shop.closed && b.dlv) deliveryForm(c, v, b.dlv.items); else toast('지금은 배달을 하지 않는 가게예요.', 'err'); };
  let shown: HTMLElement | null = null, sig = '';
  return talkPage('가게 톡', (c) => {
    cur = c;
    if (!id) { if (!asked) { asked = true; void load(); } draw(); return [home]; }
    const r = c.rooms.get(id), v = r && viewOf(r);
    if (v) { const s = JSON.stringify([v.name, v.face, v.shop, c.muted.has(id), sharedOf(r, SHOP_IN).map((e) => [e.sender, e.state_key]), sharedOf(r, SHOP_REVIEW).map((e) => [e.sender, e.state_key, e.content]), stateOf(r, SHOP_DONE), Object.values(r.members).filter((m) => m.membership === 'join').length, Math.floor(Date.now() / 60_000)]); if (s !== sig) { sig = s; shown = detail(c, v, (d) => joinedIn(r, d), sharedOf(r, SHOP_REVIEW).map((e) => ({ id: e.state_key, who: e.sender, name: r.members[e.sender]?.name ?? '', at: Number(e.content.at) || e.origin_server_ts, v: e.content })), readKeys(stateOf(r, SHOP_DONE))); reorder(c, v); } return [shown!]; }
    if (!asked) { asked = true; state = 'load'; void loadShop(c, id).then((x) => { guest = x; state = ''; }, () => { state = 'err'; }).then(() => c.onChange()); }
    if (guest) { if (sig !== 'guest') { sig = 'guest'; shown = detail(c, guest.view, guest.count, guest.said, guest.keys); reorder(c, guest.view); } return [shown!]; }
    return [h('div', { class: 'club' }, state === 'load' ? h('p', { role: 'status' }, '가게를 불러오고 있어요.') : h('p', {}, state === 'err' ? '가게를 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.' : '열 수 없는 가게예요.'), link('가게 톡', '#/shops'))];
  });
}

/** 가게마다 확인된 후기의 평균 별점. 한 번 받은 것은 이 화면에서 다시 쓴다 */
interface Facts { stars: number; count: number; done: number }
async function factsOf(c: MatrixClient, id: string): Promise<Facts> { const x = await loadShop(c, id).catch(() => null), l = x ? await realReviews(x.said, x.keys) : []; return { stars: l.length ? l.reduce((a, r) => a + r.stars, 0) / l.length : 0, count: l.length, done: x?.keys.length ?? 0 }; }
const starsOf = async (c: MatrixClient, id: string) => (await factsOf(c, id)).stars;
/** 동네 이름을 직접 적는다. 위치 정보는 쓰지 않고 이 기기에만 둔다 */
export const townForm = (done: () => void) => void import('../ui/region-sheet.ts').then((m) => m.openRegion(done));
/** 견적·예약: 손님으로 보낸 것과 사장님으로 받은 것 */
/** 받은 견적을 한 표에 나란히: 값·시작·포함·A/S·추가 비용·유효기간·별점 */
function compareTable(quoted: Order[], stars: Map<string, number>) {
  const q = (o: Order) => o.theirs as Quote, day = (t?: number) => t ? new Date(t).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' }) : '-';
  const low = Math.min(...quoted.map((o) => q(o).price));
  const rows: [string, (o: Order) => Node | string][] = [['금액', (o) => h('b', { class: q(o).price === low ? 'sh-best num' : 'num' }, fmtWon(q(o).price))], ['시작', (o) => day(q(o).start)], ['포함', (o) => raw(q(o).lines || '-')], ['A/S', (o) => raw(q(o).as || '-')], ['추가 비용', (o) => raw(q(o).fee || '-')], ['유효기간', (o) => day(q(o).until)], ['별점', (o) => stars.has(o.mine.shop) ? `★ ${stars.get(o.mine.shop)!.toFixed(1)}` : '-']];
  return h('div', { class: 'sh-cmp-wrap' }, h('table', { class: 'sh-cmp' }, h('caption', {}, '견적 나란히 보기'), h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, ''), ...quoted.map((o) => h('th', { scope: 'col' }, raw((o.mine as { shopName?: string }).shopName ?? '가게'))))),
    h('tbody', {}, ...rows.map(([k, f]) => h('tr', {}, h('th', { scope: 'row' }, k), ...quoted.map((o) => h('td', {}, f(o))))))));
}
/** 길 찾기: 휴대폰의 지도 앱을 고르게 한다(안드로이드 geo:, 아이폰 지도), 컴퓨터는 오픈스트리트맵 */
export const mapLink = (where: string) => /android/i.test(navigator.userAgent) ? `geo:0,0?q=${encodeURIComponent(where)}` : /iphone|ipad/i.test(navigator.userAgent) ? `https://maps.apple.com/?q=${encodeURIComponent(where)}` : `https://www.openstreetmap.org/search?query=${encodeURIComponent(where)}`;
/** 예약 달력: 이번 달부터, 예약이 있는 날에 점. 여러 날 묵거나 빌리면 그 기간을 연두 막대로 잇는다. 날짜를 누르면 그날 예약을 보여 준다 */
function bookCalendar(list: Order[]) {
  let at = new Date(); at = new Date(at.getFullYear(), at.getMonth(), 1);
  const box = h('details', { class: 'sh-cal' }, h('summary', {}, '달력으로 보기')), body = h('div', {}), out = h('ul', { class: 'sh-cal-day' }); box.append(body, out);
  const key = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
  const byDay = new Map<string, Order[]>(), bar = new Map<string, string>(), today = key(Date.now());
  for (const o of list) if (o.mine.start) { const ds = bookDays(o.mine as Book); ds.forEach((d, i) => { const k = key(d.getTime()); byDay.set(k, [...byDay.get(k) ?? [], o]); if (ds.length > 1) bar.set(k, `${bar.get(k) ?? ' in'}${i ? ' l' : ''}${i < ds.length - 1 ? ' r' : ''}`); }); }
  const draw = () => {
    const y = at.getFullYear(), m = at.getMonth(), first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
    const nav = (d: number, label: string) => h('button', { type: 'button', class: 'btn btn--line btn--sm', 'aria-label': label, onclick: () => { at = new Date(y, m + d, 1); draw(); } }, d < 0 ? '‹' : '›');
    set(body, h('div', { class: 'sh-cal-head' }, nav(-1, '지난달'), h('b', {}, `${y}. ${m + 1}`), nav(1, '다음달')),
      h('div', { class: 'sh-cal-grid', role: 'grid' }, ...['일', '월', '화', '수', '목', '금', '토'].map((w) => h('span', { class: 'sh-cal-w' }, w)), ...Array.from({ length: first }, () => h('span', {})),
        ...Array.from({ length: days }, (_, i) => { const k = `${y}-${m}-${i + 1}`, os = byDay.get(k) ?? []; return h('button', { type: 'button', class: `sh-cal-d${os.length ? ' has' : ''}${bar.get(k) ?? ''}`, 'aria-current': k === today ? 'date' : undefined, 'aria-label': os.length ? tr('{0}월 {1}일 예약 {2}건').replace('{0}', String(m + 1)).replace('{1}', String(i + 1)).replace('{2}', String(os.length)) : tr('{0}월 {1}일').replace('{0}', String(m + 1)).replace('{1}', String(i + 1)), onclick: () => set(out, ...os.map((o) => h('li', {}, raw(`${new Date(o.mine.start).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} · ${o.mine.title}`)))) }, String(i + 1)); })));
  };
  draw(); return box;
}

/** 예약 카드 위 한 줄: 며칠 남았는지. 배달처럼 날을 정하지 않은 주문에는 없다 */
function whenLeft(o: Order) {
  const b = o.mine as Book; if (b.order !== 'book' || b.way !== 'visit' && b.way !== 'pickup' || !b.start) return null;
  const n = daysTo(b.start, Date.now()); return n < 0 ? null : h('p', { class: 'sh-left' }, n ? tr('{0}일 뒤').replace('{0}', String(n)) : '오늘이에요');
}
/** 가게 한 칸: 얼굴, 이름, 종류와 동네, 오늘의 특가 한 줄, 오른쪽 단추 하나 */
export const shopCard = (c: MatrixClient, v: View, book = false, more: (string | Node)[] = []) => {
  const d = liveDeals(v.shop, Date.now())[0], dep = v.shop.goods.filter((g) => sellable(g) && g.dep).map((g) => g.dep!), open = openNow(v.shop.time, Date.now());
  return h('li', { class: 'ly-shop' }, h('a', { href: shopHref(v.id) }, avatar(v.name, v.face || undefined, v.id), h('span', {}, h('b', {}, raw(v.name), open && !v.shop.closed ? h('i', { 'data-s': open }, OPEN[open]) : null), h('small', {}, CATS[v.shop.cat], raw(` · ${v.shop.area}`), v.owner === c.session.userId ? ' · 내 가게' : v.room ? ' · 단골' : '', ...more), v.shop.about && !book ? h('small', {}, raw(v.shop.about)) : null, book ? h('small', { class: 'num' }, dep.length ? tr('예약금 {0}부터').replace('{0}', fmtWon(Math.min(...dep))) : '예약금 없음') : null)),
    book ? h('a', { class: 'btn', href: shopHref(v.id) }, '📅 ', h('span', {}, '예약하기')) : h('div', { class: 'ly-shop__d' }, d ? h('span', {}, h('b', {}, raw(d.title), raw(' '), h('span', { class: 'num' }, fmtWon(d.now))), h('small', {}, raw(whenText(d.until)), ' 까지')) : h('small', {}, '지금 열린 특가가 없어요'), v.owner === c.session.userId ? link('판매자센터', '#/shop-center') : action('톡 문의', async () => { location.hash = roomHref((await shopRoom(c, v)).id); }, 'btn--sm')));
};
/** 예약을 받는 업종. 가게가 예약 상품을 올렸을 때만 보인다 */
const BOOKS: [string, string[], RegExp?][] = [['음식점', ['food']], ['이미용·뷰티', ['beauty']], ['마사지·스파', ['beauty'], /마사지|스파|테라피|왁싱|피부/], ['숙박', ['stay']], ['병원', ['hospital']], ['동물병원', ['vet']], ['운동·레저', ['sport', 'leisure']]];
function bookNear(c: MatrixClient) {
  let pick = '', all: View[] = [], state = 'load'; const el = h('section', { class: 'ly' });
  const draw = () => {
    const near = all.filter((v) => !town() || inTown(v.shop.area)), of = (n: string) => { const b = BOOKS.find((x) => x[0] === n); return !b ? near : near.filter((v) => b[1].some((id) => inBiz(bizCat(id)!, v.shop)) && (!b[2] || b[2].test(`${v.name} ${v.shop.about} ${v.shop.goods.map((g) => g.name).join(' ')}`))); }, list = of(pick);
    set(el, h('div', { class: 'ly-bar' }, h('span', {}, h('b', {}, '📍 ', raw((town() ? tr('{0} 예약 가능 업소') : tr('예약 가능 업소')).replace('{0}', town()))), h('small', {}, '예약을 받는 가게만 보여요 · 예약금은 가게마다 달라요')), h('button', { type: 'button', class: 'btn', onclick: () => openRegion(draw) }, '지역 변경')),
      h('div', { class: 'ly-pick is-row', role: 'group', 'aria-label': '예약 업종' }, ...['', ...BOOKS.map((x) => x[0])].map((n) => h('button', { type: 'button', 'aria-pressed': String(pick === n), onclick: () => { pick = n; draw(); } }, n || '전체'))),
      h('p', { class: 'muted small', role: 'status' }, state === 'load' ? '예약할 수 있는 가게를 찾고 있어요.' : state === 'err' ? '가게 목록을 불러오지 못했어요.' : tr('{0} · 총 {1}곳').replace('{0}', tr(pick || '전체')).replace('{1}', String(list.length))),
      list.length ? h('ul', { class: 'ly-shops' }, ...list.slice(0, 30).map((v) => shopCard(c, v, true))) : state ? null : h('p', { class: 'muted' }, '이 동네에는 아직 예약을 받는 가게가 없어요. 지역을 바꾸거나 견적을 요청해 보세요.'),
      state === 'err' ? action('다시 시도', load) : null, pick === '동물병원' ? h('a', { class: 'btn btn--line', href: '#/places?k=vet' }, '전국 동물병원에 전화로 예약하기') : null);
  };
  const load = async () => { state = 'load'; draw(); try { const { list } = await findShops(c, '', ''), mine = joined(c); all = [...mine, ...list.filter((v) => !mine.some((m) => m.id === v.id))].filter((v) => !v.shop.closed && v.owner !== c.session.userId && v.shop.goods.some((g) => sellable(g) && booky(g))); state = ''; } catch { state = 'err'; } draw(); };
  void load(); return el;
}
export function bookingsPage() {
  let side: 'me' | 'shop' = 'me', cur: MatrixClient | null = null, sig = '', by: 'price' | 'date' | 'stars' = 'price', tab: '' | 'quote' | 'book' = ''; const stars = new Map<string, number>(), box = h('div', { class: 'club sh' }); let near: HTMLElement | null = null;
  const draw = (force = false) => {
    const c = cur; if (!c) return; const me = c.session.userId, all = allOrders(c), shop = !!myShop(c) || all.some((o) => o.who !== me), list = all.filter((o) => (o.who === me) === (side === 'me'));
    const wait = [...c.rooms.values()].filter((r) => r.invite && (!r.title || kindOf(r) === 'shopchat')).length, s = JSON.stringify([side, tab, shop, wait, all.map((o) => [o.id, o.state, o.theirs])]); if (!force && s === sig) return; sig = s;
    const asks = new Map<string, Order[]>(); for (const o of list) if (side === 'me' && o.mine.group) asks.set(o.mine.group, [...asks.get(o.mine.group) ?? [], o]);
    const card = (o: Order) => { const v = o.mine.order === 'book' ? c.rooms.get(o.mine.shop) : undefined, where = v && viewOf(v)?.shop.area; return h('div', {}, orderBox(c, o.r, o.id, o.who), link('대화 열기', roomHref(o.r.id)), where ? h('a', { class: 'link', href: mapLink(where), target: '_blank', rel: 'noopener noreferrer' }, '길 찾기') : null); }, rest = list.filter((o) => side === 'shop' || !o.mine.group);
    const PAST = ['done', 'gone', 'past', 'no'], next = rest.filter((o) => !PAST.includes(o.state)), past = rest.filter((o) => PAST.includes(o.state));
    const view = side === 'shop' ? 'all' : tab || (next.length || !asks.size ? 'book' : 'quote'); // 처음엔 다가오는 예약이 있으면 예약, 없으면 견적
    // 견적 묶음의 단계: 요청 → 받음 → 선택 → 예약
    const steps = (os: Order[]) => { const at = os.some((o) => o.mine.order === 'book' && ['yes', 'cook', 'out', 'done'].includes(o.state)) ? 4 : os.some((o) => o.mine.order === 'book') ? 3 : os.some((o) => o.theirs?.order === 'quote') ? 2 : 1;
      return h('ol', { class: 'sh-steps', 'aria-label': `진행 ${at}/4` }, ...['요청', '받음', '선택', '예약'].map((t, i) => h('li', { 'aria-current': i + 1 === at ? 'step' : undefined, class: i < at ? 'is-done' : undefined }, t))); };
    const empty = (ic: () => SVGElement, title: string, why: string, go: string, href: string) => blank(ic, title, why, h('a', { class: 'btn', href }, go));
    set(box, shop ? h('div', { class: 'pc-pills', role: 'group', 'aria-label': '보기' }, ...([['me', '내가 보낸 것'], ['shop', '가게로 온 것']] as const).map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(side === k), onclick: () => { side = k; draw(); } }, n))) : null,
      side === 'me' ? h('nav', { class: 'pc-pills', 'aria-label': '예약과 배송' }, h('a', { href: '#/bookings', 'aria-current': 'page' }, '예약·견적'), h('a', { href: '#/orders' }, '배달'), h('a', { href: '#/parcels' }, '택배'), h('a', { href: '#/gifts' }, '선물')) : null,
      side === 'me' ? h('div', { class: 'sh-tabs', role: 'tablist', 'aria-label': '견적과 예약' }, ...([['quote', '견적', asks.size], ['book', '예약', next.length]] as const).map(([k, n, cnt]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(view === k), onclick: () => { tab = k; draw(); } }, n, cnt ? h('small', { class: 'num' }, cnt) : null))) : action('예약 확인하기', async () => checkCode(c), ''),
      acts(side === 'shop' && wait ? link(`새 대화 신청 ${wait}개. 수락하면 주문이 보여요`, '#/talk') : null,
      side === 'shop' ? link('정식 견적서 만들기', '#/quote-doc') : null),
      ...[...asks].filter(() => view === 'quote').map(([group, os]) => { const quoted = compareQuotes(os.filter((o) => o.theirs?.order === 'quote' && o.mine.order === 'ask').map((o) => ({ o, q: o.theirs as Quote, stars: stars.get(o.mine.shop) })), by).map((x) => x.o), won = os.filter((o) => o.mine.order === 'book'); return h('section', { class: 'sh' }, h('h2', {}, raw(os[0]!.mine.title)), steps(os), os.length > 1 ? h('p', { class: 'muted' }, `${os.length}곳 가운데 ${os.filter((o) => o.theirs?.order === 'quote').length}곳이 견적을 보냈어요.`) : null,
        quoted.length > 1 ? h('div', { class: 'pc-pills', role: 'group', 'aria-label': '견적 순서' }, ...([['price', '싼 것부터'], ['date', '빠른 날짜부터'], ['stars', '별점 높은 것부터']] as const).map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(by === k), onclick: async () => { by = k; if (k === 'stars') await Promise.all(quoted.map(async (o) => { if (!stars.has(o.mine.shop)) stars.set(o.mine.shop, await starsOf(c, o.mine.shop)); })); draw(true); } }, n))) : null,
        quoted.length > 1 ? compareTable(quoted, stars) : null,
        ...won.map(card), ...quoted.map((o) => h('div', {}, stars.get(o.mine.shop) ? h('p', { class: 'muted' }, raw(`★ ${stars.get(o.mine.shop)!.toFixed(1)}`)) : null, card(o))), os.some((o) => o.mine.order === 'ask' && (o.state === 'asked' || won.length && o.state === 'quoted')) ? action('견적 그만 받기', async () => confirmAction('아직 고르지 않은 가게에 그만 받는다고 알릴까요?', async () => { await stopAsks(c, group); toast('견적을 그만 받아요.'); draw(true); })) : null, ...os.filter((o) => !won.includes(o) && !quoted.includes(o)).map(card)); }),
      view === 'quote' && !asks.size ? empty(icSlip, '아직 받은 견적이 없어요', '여러 가게에 한 번에 물어보고 값과 날짜를 나란히 비교해요.', '견적 요청하기', '#/shops?do=ask') : null,
      ...(view === 'book' ? [h('div', { class: 'd-h' }, h('h2', {}, '다가오는 예약'), h('small', {}, next.length ? `${next.length}건` : '')), next.length ? bookCalendar(next) : null, ...next.map((o) => h('div', { class: 'sh-next' }, whenLeft(o), card(o))),
        next.length ? null : empty(icClock, '다가오는 예약이 없어요', '톡에서 바로 예약하면 여기에 QR 카드가 생겨요.', '톡에서 예약하러 가기', '#/talk'),
        past.length ? h('details', { class: 'sh-past' }, h('summary', {}, `지난 예약 ${past.length}건`), ...past.map(card)) : null] : []),
      ...(side === 'shop' ? [h('div', { class: 'd-h' }, h('h2', {}, '받은 예약과 견적'), h('small', {}, rest.length ? `${rest.length}건` : '내역 없음')), ...rest.map(card), rest.length ? null : h('div', { class: 'd-sheet d-none' }, icQrCode(), h('b', {}, '아직 받은 예약이 없어요'), link('톡에서 예약하러 가기', '#/talk'))] : []),
      h('div', { class: 'd-h' }, h('h2', {}, '배달·택배·여행')), h('div', { class: 'd-sheet d-rows' }, ...([['#/orders', '배달·주문', '주문한 것과 배달 상태'], ['#/parcels', '택배 조회', '송장 번호로 어디쯤인지 보기'], ['#/shops?cat=car', '렌트카 예약', '여행 원스톱 예약'], ['#/shops?cat=stay', '숙소 예약', '여행 원스톱 예약'], ['#/shops?cat=food', '맛집 예약', '여행 원스톱 예약'], ['#/travel', '여행 계획', '날짜와 할 일 정리']] as const).map(([href, n, w]) => h('a', { class: 'd-row', href }, h('span', {}, h('b', {}, n), h('small', {}, w)), h('i', { class: 'go', 'aria-hidden': 'true' })))));
  };
  const page = talkPage('견적·예약', (c) => { if (!cur) { catchUp(c, true); if (myShop(c)) catchUp(c, false); } cur = c; draw(); return [near ??= bookNear(c), box]; });
  return { ...page, tools: [pointPill] };
}
