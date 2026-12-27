/** 손님과 가게의 1:1 대화에 나오는 예약·견적 카드. 기록은 두 사람이 각자 자기 칸에 둔다 (규칙은 app/shop.ts) */
import '../shops.css';
import { fmtWon, h, locale, raw, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { featureOn } from '../ui/features.ts';
import { qrImg } from '../ui/qr.ts';
import { ROOM_EVENT } from './app/calendar.ts';
import { addParcel, COURIERS, PARCELS, readParcels, REASONS, trackUrl, type Reason } from './app/parcel.ts';
import { codeOf, doneKey, GIFTS, moveStock, newQuote, newReview, newTold, oddBook, oddTake, ORDER, clean, readKeys, readMine, readReview, readShop, readShopGift, readTheirs, SHOP, SHOP_DONE, SHOP_GIFT, SHOP_IN, SHOP_REVIEW, shipped, stateOfOrder, unitsOf, type Ask, type Book, type Quote, type Answer, type ShopGift, type State, type Told } from './app/shop.ts';
import { addBack, addSale, CENTER, channelOf, lowStock, monthOf, readCenter, readMonth, SALES, type Month } from './app/shop-center.ts';
import { rateFor } from './app/shop-plus.ts';
import { onServer } from './app/shop-sync.ts';
import { TRIP } from './app/trip.ts';
import { helpFor } from './care.ts';
import { kitError } from './kit/errors.ts';
import { isChat, kindOf, others, sharedOf, stateOf, type MatrixClient, type Msg, type Room } from './matrix.ts';
import { canMeet, staleMeets } from './meet-data.ts';
import { actBtn, dataUrl, txnId } from './session.ts';
import { sure } from '../ui/sure.ts';
const REVIEW_ASKED = 'com.kkakkabatalk.review-asked';

const server = () => import('./shop-server.ts');
const two = (n: number) => String(n).padStart(2, '0');
export const forInput = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; };
export const whenText = (ms: number) => new Date(ms).toLocaleString(locale(), { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
export const numOf = (el: HTMLInputElement) => { const t = el.value.replaceAll(',', '').trim(); return /^\d{1,10}$/.test(t) ? Number(t) : NaN; };
export interface Order { r: Room; id: string; who: string; mine: Ask | Book; theirs: Quote | Answer | Told | null; state: State; at: number }

const recs = (r: Room) => sharedOf(r, ROOM_EVENT).filter((e) => 'order' in e.content);
export function orderOf(r: Room, id: string, who: string, now = Date.now()): Order | null {
  const all = recs(r).filter((e) => e.state_key === id), a = all.find((e) => e.sender === who), b = all.find((e) => e.sender !== who), theirs = readTheirs(b?.content), offer = theirs?.order === 'quote' ? theirs.offer : undefined;
  const mine = readMine(a?.content) ?? (!a && offer ? { order: 'ask' as const, ...offer, group: '', body: '', area: '', photo: '', start: 0 } : null); // 가게가 먼저 보낸 견적서는 손님 칸이 아직 비어 있다
  return mine && { r, id, who, mine, theirs, state: stateOfOrder(mine, theirs, now), at: (a ?? b)!.origin_server_ts };
}
/** 1:1 방마다 있는 모든 예약과 견적 */
export const allOrders = (c: MatrixClient): Order[] => [...c.rooms.values()].filter((r) => !r.encrypted && !r.invite && (!r.title || kindOf(r) === 'shopchat')).flatMap((r) => { const l = recs(r); return l.flatMap((e) => { if (readMine(e.content)) return orderOf(r, e.state_key, e.sender) ?? []; const t = readTheirs(e.content), who = others(r, e.sender)[0]; return who && t?.order === 'quote' && t.offer && !l.some((x) => x.state_key === e.state_key && x.sender === who) ? orderOf(r, e.state_key, who) ?? [] : []; }); }).sort((a, b) => b.at - a.at);

export async function putOrder(c: MatrixClient, r: Room, id: string, v: object | null) {
  if (!canMeet(c, r)) throw kitError('invalid', '비밀 대화가 아닌 1:1 대화에서만 쓸 수 있어요.');
  if (v) for (const old of staleMeets(r, c.session.userId, Date.now())) await c.setShared(r, ROOM_EVENT, old, null);
  const old = orderOf(r, id, c.session.userId)?.mine, was = old?.order === 'book' ? old.oid : undefined, b = readMine(v), fresh = b?.order === 'book' && !b.oid && !was && !b.gift && b.way !== 'gift' && old?.order !== 'book'; // 선물은 받을 친구를 고를 때 만든다
  if (!v && was) await (await server()).cancel(was);
  if (!v && old?.order === 'book' && onServer(old.deal)) void server().then((x) => x.dealAct(old.deal, 'leave')).catch(() => {}); // 마감 전이면 잡아 둔 수량을 돌려준다
  const oid = fresh ? await (await server()).open(c, b) : undefined;
  try { await c.setShared(r, ROOM_EVENT, id, oid ? { ...v, oid } : v); } catch (e) { if (oid) void server().then((x) => x.cancel(oid)).catch(() => {}); throw e; }
  if (v && !fresh) { const o = orderOf(r, id, b ? c.session.userId : others(r, c.session.userId)[0]!); if (o) void server().then((x) => x.follow(c, [o], allOrders(c))).catch(() => {}); } // 놓친 것은 판매자센터나 내 주문을 열 때 따라잡는다
}
/** 서버와 어긋난 주문을 따라잡는다 */
export const catchUp = (c: MatrixClient, buyer: boolean) => { const all = allOrders(c); void server().then((x) => x.follow(c, all.filter((o) => (o.who === c.session.userId) === buyer && o.at > Date.now() - 30 * 86_400_000), all)).catch(() => {}); };
/** card가 참이면 그 글 자리에 카드를 보인다. 알림이 가도록 보통 글로 보낸다 */
export const sayOrder = (c: MatrixClient, r: Room, body: string, card?: { id: string; who: string; to?: 'order' | 'ask' }) => c.event(r.id, 'm.room.message', { msgtype: 'm.text', body, ...(card && { [ORDER]: card }) }, txnId());
/** 상태는 이미 바뀌었으므로 알림 글은 기다리지 않는다 */
const tellLater = (...a: Parameters<typeof sayOrder>) => { void sayOrder(...a).catch(() => toast('바꿨지만 알리는 글을 보내지 못했어요. 대화에서 직접 알려 주세요.', 'err')); };

/** 공동구매에 든 단골 수. 나간 사람은 세지 않는다 */
export const joinedIn = (r: Room, deal: string) => sharedOf(r, SHOP_IN).filter((e) => e.state_key === deal && r.members[e.sender]?.membership === 'join').length;
/** 다시 주문할 배달. 가게 화면이 열리면 담은 메뉴를 채운다 */
export const again: { v: Book | null } = { v: null };
/** 주소를 적을 택배 선물 */
export const take: { v: ShopGift | null } = { v: null };
/** 여행 계획에서 넘어온 견적 요청 */
export const wish: { v: { cat: string; title: string; body: string; area: string; start: number } | null } = { v: null };
const LABEL: Record<State, string> = { asked: '견적을 기다리고 있어요', told: '답변이 왔어요', cook: '준비하고 있어요', quoted: '견적이 왔어요', wait: '가게의 확인을 기다리고 있어요', yes: '예약이 확정됐어요', no: '이 예약은 어려워요', out: '배달을 보냈어요', done: '이용을 마쳤어요', gone: '취소된 예약이에요', past: '지난 예약이에요' };
/** 아직 답하지 않은 가게의 요청을 거둔다. 이미 한 곳을 골랐으면 받은 견적도 함께 거둔다 */
export async function stopAsks(c: MatrixClient, group: string): Promise<number> {
  const all = allOrders(c).filter((o) => o.who === c.session.userId && o.mine.group === group), won = all.some((o) => o.mine.order === 'book'), left = all.filter((o) => o.mine.order === 'ask' && (o.state === 'asked' || won && o.state === 'quoted'));
  for (const o of left) { await putOrder(c, o.r, o.id, null); tellLater(c, o.r, `❌ ${o.mine.title} · ${tr('견적을 그만 받아요')}`); }
  return left.length;
}
const photo = (c: MatrixClient, url: string) => { const img = h('img', { class: 'sh-pic', alt: '첨부 사진', loading: 'lazy' }); void c.image(url).then(dataUrl).then((s) => { img.src = s; }, () => img.remove()); return img; };
const line = (k: string, v: string | HTMLElement) => h('div', {}, h('dt', {}, k), h('dd', {}, typeof v === 'string' ? raw(v) : v));
const STEPS: [State, string][] = [['wait', '주문'], ['yes', '수락'], ['cook', '준비'], ['out', '배달'], ['done', '도착']], POST: [State, string][] = [['wait', '주문'], ['yes', '준비'], ['out', '발송'], ['done', '도착']], DROP: Partial<Record<State, string>> = { wait: '가게의 확인을 기다리고 있어요', yes: '가게가 주문을 받았어요', no: '이 주문은 어려워요', done: '배달이 끝났어요' };

export const showQr = async (o: Order) => { const b = o.mine as Book, once = b.oid ? await (await server()).qrCode(b.oid) : null; codeSheet(b.way === 'pickup' ? '픽업 QR' : '예약 QR', codeOf(o.id, o.who), b.shopName, b.title, b.start, b.price, once && { ...once, again: () => showQr(o) }); };
/** once: 서버가 준 2분짜리 번호. 지나면 새로 받는다 */
function codeSheet(title: string, code: string, shop: string, what: string, start: number, price?: number, once?: { code: string; expiresAt: number; again: () => Promise<void> } | null) {
  const left = once ? h('p', { class: 'muted', role: 'timer' }) : null, end = Date.now() + 120_000; // 기기 시계가 틀려도 2분은 같다
  const m = openModal(h('section', { class: 'sheet talk-ask sh-qr' }, h('h2', {}, title), qrImg(`KKB${once?.code ?? code}`, '예약 QR 코드', 220), left, h('p', { class: 'sh-code num' }, raw(`${code.slice(0, 4)}-${code.slice(4)}`)),
    h('dl', { class: 'sh-dl' }, line('가게', shop), line('예약', what), line('언제', whenText(start)), price === undefined ? null : line('금액', h('span', {}, fmtWon(price)))), h('p', { class: 'muted' }, price === undefined ? '가게에서 이 QR이나 번호를 보여 주세요.' : '가게에서 이 QR이나 번호를 보여 주세요. 돈은 가게에서 내요.'),
    h('button', { type: 'button', class: 'btn btn--block', onclick: () => m.close() }, '확인')), { label: title });
  if (!once || !left) return;
  const tick = () => { const s = Math.ceil((end - Date.now()) / 1000); if (!left.isConnected) { clearInterval(t); return; } if (s > 0) { left.textContent = tr(`${s}초 동안 쓸 수 있어요`); return; } clearInterval(t); left.replaceChildren(actBtn('새 QR 받기', 'btn--sm', async () => { m.close(); await once.again(); })); }, t = setInterval(tick, 1000); tick();
}
/** o가 없으면 손님이 묻지 않아도 대화 중인 손님에게 먼저 보내는 견적서 */
/** into: 매장 톡 방 안에서 그 손님에게 바로 보내는 예약 카드(받는 손님을 고르지 않는다) */
export function quoteForm(c: MatrixClient, o: Order | null, shop?: { id: string; name: string }, into?: Room) {
  const list = o ? [] : into ? [{ r: into, who: others(into, c.session.userId)[0]! }] : friendRooms(c); if (!o && !list.length) throw kitError('invalid', '견적서를 보낼 손님과의 1:1 대화가 아직 없어요.');
  const to = pick(list.map((x) => [x.r.id, x.r.members[x.who]?.name ?? x.who])), what = h('input', { class: 'inp', maxlength: 60, placeholder: '예: 간식 반찬 주간 납품' });
  const price = h('input', { class: 'inp', inputmode: 'numeric', maxlength: 11, required: true }), at = h('input', { class: 'inp', type: 'datetime-local', min: forInput(Date.now()), value: forInput(o?.mine.start || new Date().setHours(34, 0, 0, 0)) });
  const lines = h('textarea', { class: 'inp', rows: 4, maxlength: 300, placeholder: '예: 벽걸이 1대 분해 청소, 배수 호스 점검' }), valid = pick([3, 7, 14, 30].map((d) => [String(d), `${d}일`])), as = h('input', { class: 'inp', maxlength: 30, placeholder: '예: 3개월' }), fee = h('input', { class: 'inp', maxlength: 30, placeholder: '예: 무료' });
  valid.value = '7'; const base0 = o?.mine.order === 'ask' && !o.theirs ? rateFor(ownShop(c, o.mine.shop)?.s.rates, `${o.mine.title} ${o.mine.body}`) : null; if (base0) { price.value = String(base0.price); lines.value = base0.name; } // 단가표에 맞으면 미리 채운다
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, into ? '예약 카드 보내기' : '견적 보내기'), o ? h('p', {}, raw(o.mine.title)) : h('div', { class: 'sh' }, into ? goodsPick(c, shop?.id ?? '', what, price, lines) : row('받는 손님', to), row(into ? '상품이나 서비스' : '견적 항목', what)), row('금액 (원)', price), row('방문 날짜와 시간', at), row('해 드리는 일', lines), row('AS 보증 (선택)', as), row('방문비 (선택)', fee), row('유효 기간', valid),
    h('p', { class: 'muted' }, '손님이 이 견적을 고르면 예약이 바로 확정돼요.'), h('p', { class: 'muted' }, '앱에서는 아직 돈을 내지 않아요. 손님은 가게에서 확인하고 내요.'),
    actBtn('견적 보내기', 'btn--block', async () => {
      const until = Date.now() + Number(valid.value) * 86_400_000, base = { price: numOf(price), start: new Date(at.value).getTime(), lines: lines.value, as: as.value, fee: fee.value, until };
      if (!o) { const x = list.find((y) => y.r.id === to.value)!, id = txnId(), q = newQuote({ ...base, offer: { shop: shop!.id, shopName: shop!.name, title: what.value } }, Date.now()); await putOrder(c, x.r, id, q); await sayOrder(c, x.r, `🧾 ${q.offer!.title}\n${tr('견적')} ${fmtWon(q.price)}`, { id, who: x.who }); m.close(); toast('견적서를 보냈어요.'); return; }
      const now = orderOf(o.r, o.id, o.who); if (now?.mine.order !== 'ask' || now.state === 'past') throw kitError('expired', '이미 바뀐 요청이에요. 대화에서 다시 확인해 주세요.');
      const was = now.theirs, q = newQuote({ ...base, ...(was?.order === 'quote' && was.offer && { offer: was.offer }) }, Date.now());
      await putOrder(c, o.r, o.id, q); tellLater(c, o.r, `🧾 ${o.mine.title}\n${tr('견적')} ${fmtWon(q.price)}`, { id: o.id, who: o.who }); m.close(); toast('견적을 보냈어요.');
    })), { label: '견적 보내기' });
}
const row = (k: string, el: HTMLElement) => h('label', { class: 'field sh-field' }, k, el);
const sheet = (title: string, ...body: (HTMLElement | null)[]) => openModal(h('section', { class: 'sheet talk-ask club' }, h('h2', {}, title), ...body), { label: title });
const pick = (list: [string, string][]) => h('select', { class: 'inp' }, ...list.map(([v, t]) => h('option', { value: v }, t)));
function tellForm(c: MatrixClient, o: Order) {
  const t = o.theirs, text = h('textarea', { class: 'inp', rows: 4, maxlength: 300 }); text.value = t?.order === 'told' ? t.text : '';
  const m = sheet('문의에 답하기', h('p', {}, raw(`${o.mine.title}`)), o.mine.order === 'ask' ? h('p', { class: 'sh-say' }, raw(o.mine.body)) : null, row('답변', text), actBtn('답변 보내기', 'btn--block', async () => { await putOrder(c, o.r, o.id, newTold(text.value)); tellLater(c, o.r, `💬 ${o.mine.title} · ${tr('답변이 왔어요')}`, { id: o.id, who: o.who }); m.close(); toast('답변을 보냈어요.'); }));
}
function memoForm(old: string, save: (memo: string) => Promise<unknown>) {
  const text = h('textarea', { class: 'inp', rows: 3, maxlength: 120, placeholder: '예: 도착이 6시로 늦어져 1시간 뒤로 바꿨어요' }); text.value = old;
  const m = sheet('일정 변경 메모', row('메모', text), h('p', { class: 'muted' }, '손님의 예약 카드에도 보여요.'), actBtn('저장', 'btn--block', async () => { await save(clean(text.value, 120)); m.close(); toast('메모를 저장했어요.'); }));
}
function shipForm(post: boolean, send: (more: object) => Promise<unknown>, old?: Answer) {
  const by = pick([['', '가게가 직접 배달'], ...Object.entries(COURIERS).map(([k, v]) => [k, v[0]] as [string, string])]), no = h('input', { class: 'inp', inputmode: 'numeric', maxlength: 20 }), box = row('송장번호', no); by.value = old?.courier ?? (post ? 'cj' : ''); no.value = old?.no ?? ''; box.hidden = !by.value; by.onchange = () => { box.hidden = !by.value; };
  const m = sheet(old ? '송장 바꾸기' : post ? '택배 보내기' : '배달 보내기', row('보내는 방법', by), box, actBtn('보내기', 'btn--block', async () => { await send(shipped(by.value, no.value)); m.close(); toast(old ? '송장을 바꿨어요.' : '보냈다고 알렸어요.'); }));
}
/** 친구와의 1:1 방. 비밀 대화는 빼고 */
const friendRooms = (c: MatrixClient, not = '') => [...c.rooms.values()].filter((r) => isChat(r) && !r.title && !r.invite && !r.encrypted && others(r, c.session.userId).length === 1).map((r) => ({ r, who: others(r, c.session.userId)[0]! })).filter((x) => x.who !== not);
function giveForm(c: MatrixClient, o: Order) {
  const b = o.mine as Book, shopKeeper = others(o.r, c.session.userId)[0], list = friendRooms(c, shopKeeper); if (!list.length) throw kitError('invalid', '선물할 친구와의 1:1 대화가 아직 없어요.');
  const to = pick(list.map((x) => [x.r.id, x.r.members[x.who]?.name ?? x.who])), memo = h('input', { class: 'inp', maxlength: 100, value: b.say ?? '' }), send = b.way === 'gift';
  const m = sheet('친구에게 선물하기', h('p', {}, raw(`${b.shopName} · ${b.title}`)), row('받는 친구', to), row('함께 보낼 말 (선택)', memo), h('div', { class: 'sh-faq' }, ...['생일 축하해!', '고마워요', '여행 잘 다녀와!'].map((t) => h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { memo.value = tr(t); } }, t))),
    h('p', { class: 'muted' }, send ? '친구가 받을 주소를 적으면 가게가 보내요. 주소는 사장님에게만 보여요.' : '친구가 이 예약의 QR로 이용해요. 돈은 선물하는 사람이 가게와 미리 정해 주세요.'), actBtn('선물 보내기', 'btn--block', async () => {
      const n = orderOf(o.r, o.id, o.who); if (n?.state !== 'yes') throw kitError('expired', '이미 바뀐 예약이에요. 대화에서 다시 확인해 주세요.');
      if (send && !(n.mine as Book).oid) { const oid = await (await server()).open(c, b, list.find((x) => x.r.id === to.value)!.who); if (oid) await putOrder(c, o.r, o.id, { ...n.mine, oid }); }
      const g = { code: codeOf(o.id, o.who), title: b.title, shop: b.shop, shopName: b.shopName, start: b.start, memo: clean(memo.value, 100), qty: b.qty, send };
      await c.event(to.value, 'm.room.message', { msgtype: 'm.text', body: `🎁 ${b.shopName} · ${b.title}${g.memo ? `\n${g.memo}` : ''}`, [SHOP_GIFT]: g }, txnId()); m.close(); toast('선물을 보냈어요.');
    }));
}
export function shopGiftCard(m: Msg, me = ''): HTMLElement | null {
  const g = m.deleted ? null : readShopGift(m.content?.[SHOP_GIFT]); if (!g) return null;
  return h('section', { class: 'room-plus-card meet-card' }, h('b', {}, '가게 선물'), h('p', {}, raw(g.title)), h('p', {}, raw(g.shopName)), g.memo ? h('p', {}, raw(g.memo)) : null, h('small', {}, GIFTS[g.send ? 'parcel' : 'voucher']), g.send ? null : h('p', {}, raw(whenText(g.start))), h('small', {}, '보낸 사람이 예약을 취소하면 쓸 수 없어요.'),
    h('div', { class: 'meet-card__b' }, g.send ? m.sender === me ? null : actBtn('받을 주소 적기', 'btn--sm', async () => { take.v = g; location.hash = `#/shops/${encodeURIComponent(g.shop)}`; }) : actBtn('선물 QR 보기', 'btn--sm', async () => codeSheet('선물 QR', g.code, g.shopName, g.title, g.start)), h('a', { class: 'btn btn--ghost btn--sm', href: `#/shops/${encodeURIComponent(g.shop)}` }, '가게 보기')));
}
function reviewForm(c: MatrixClient, o: Order) {
  let stars = 0; const text = h('textarea', { class: 'inp', rows: 3, maxlength: 200 }), file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true }), box = h('div', { class: 'sh-stars', role: 'radiogroup', 'aria-label': '별점' });
  const draw = () => box.replaceChildren(...[1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(n === stars), 'aria-label': tr(`${n}점`), 'data-on': n <= stars ? '1' : undefined, onclick: () => { stars = n; draw(); } }, '★'))); draw();
  const inside = c.rooms.get(o.mine.shop), m = sheet('후기 쓰기', h('p', {}, raw(`${o.mine.shopName} · ${o.mine.title}`)), box, row('한 줄 후기 (선택)', text), row('사진 (선택, 3장까지)', file), h('p', { class: 'muted' }, inside && !inside.invite ? '가게 화면에 내 이름과 함께 보여요.' : '가게 화면에 내 이름과 함께 보여요. 후기를 남기면 이 가게의 단골이 되고 특가 알림(광고)이 와요. 가게 화면에서 그만둘 수 있어요.'), actBtn('후기 남기기', 'btn--block', async () => {
    newReview(stars, text.value); if ((file.files?.length ?? 0) > 3) throw kitError('limit', '사진은 3장까지예요.'); if (!inside || inside.invite) await c.join(o.mine.shop);
    for (let i = 0; i < 80 && (!c.rooms.get(o.mine.shop) || c.rooms.get(o.mine.shop)!.invite); i++) await new Promise((ok) => setTimeout(ok, 100));
    const r = c.rooms.get(o.mine.shop); if (!r) throw kitError('wait', '가게 정보를 받고 있어요. 잠시 뒤에 다시 눌러 주세요.');
    const pics = file.files?.length ? await (await import('../pages/club.ts')).uploadPhotos(c, r, file) : [];
    const said = newReview(stars, text.value, pics); await c.setShared(r, SHOP_REVIEW, o.id, { ...said, ...((o.mine as Book).oid && { oid: (o.mine as Book).oid }) }); // 대화방을 나가도 별점을 지울 수 있게 주문 번호를 함께 둔다
    void server().then((x) => x.rate((o.mine as Book).oid, said.stars, said.text)).catch(() => {}); m.close(); toast('후기를 남겼어요.');
  }));
}
function backForm(c: MatrixClient, o: Order) {
  const swap = pick([['', '반품'], ['1', '교환']]), why = pick([['', '고르기'], ...Object.entries(REASONS)]), more = h('textarea', { class: 'inp', rows: 3, maxlength: 200 });
  const m = sheet('반품·교환 요청', h('p', {}, raw(o.mine.title)), row('원하는 것', swap), row('이유', why), row('자세한 설명 (선택)', more), h('p', { class: 'muted' }, '사장님과의 대화로 보내요. 돌려받을 돈과 방법은 가게와 정해 주세요.'), actBtn('요청 보내기', 'btn--block', async () => {
    if (!Object.hasOwn(REASONS, why.value)) throw kitError('required', '이유를 골라 주세요.');
    const n = orderOf(o.r, o.id, o.who); if (n?.state !== 'done' || n.mine.order !== 'book' || n.mine.back) throw kitError('expired', '이미 바뀐 예약이에요. 대화에서 다시 확인해 주세요.');
    await putOrder(c, o.r, o.id, { ...n.mine, back: { swap: swap.value === '1', why: why.value, more: clean(more.value, 200) } });
    await sayOrder(c, o.r, `📦 ${tr('반품·교환 요청')}: ${o.mine.title}\n${tr(REASONS[why.value as Reason])}${more.value.trim() ? `\n${clean(more.value, 200)}` : ''}`); m.close(); toast('요청을 보냈어요.');
  }));
}
/** 확인된 후기만. 쓴 사람마다 가게가 남긴 확인 값과 맞춰 본다 */
export async function realReviews(list: { id: string; who: string; name: string; at: number; v: unknown }[], keys: readonly string[]) {
  const ok = new Set(keys), out = await Promise.all(list.map(async (x) => { const v = readReview(x.v); return v && ok.has(await doneKey(x.id, x.who)) ? { ...v, id: x.id, who: x.who, name: x.name, at: x.at } : null; }));
  return out.filter((x) => x !== null).sort((a, b) => b.at - a.at);
}
const origin = (c: MatrixClient, code: string) => allOrders(c).find((o) => o.who !== c.session.userId && o.mine.order === 'book' && o.mine.way === 'gift' && codeOf(o.id, o.who) === code);
const odd = (c: MatrixClient, b: Book) => { if (b.gift) { const f = origin(c, b.gift); return oddTake(b, f?.state === 'yes' ? f.mine as Book : null, allOrders(c).filter((o) => o.mine.order === 'book' && o.mine.gift === b.gift).length); } const r = c.rooms.get(b.shop), mine = r?.state.get('m.room.create|')?.sender === c.session.userId; return oddBook(r && mine ? readShop(stateOf(r, SHOP)) : null, b, r ? joinedIn(r, b.deal) : 0); };
/* ── 사장님의 장부와 재고 ── */
/** 예약 카드: 내 가게 상품을 고르면 이름과 값을 채운다 */
function goodsPick(c: MatrixClient, id: string, what: HTMLInputElement, price: HTMLInputElement, lines: HTMLTextAreaElement) {
  const goods = ownShop(c, id)?.s.goods.filter((g) => g.st === 'on') ?? []; if (!goods.length) return null;
  const sel = pick([['', tr('직접 적기')], ...goods.map((g, i) => [String(i), `${g.name} · ${fmtWon(g.price)}`] as [string, string])]);
  sel.onchange = () => { const g = goods[Number(sel.value)]; if (sel.value && g) { what.value = g.name; price.value = String(g.price); if (!lines.value) lines.value = g.desc || g.name; } };
  return row('내 상품에서 고르기', sel);
}
const ownShop = (c: MatrixClient, id: string) => { const r = c.rooms.get(id), s = r?.state.get('m.room.create|')?.sender === c.session.userId ? readShop(stateOf(r, SHOP)) : null; return s && { id, s }; };
/** 이 달의 장부. 다른 곳에서 고친 것을 덮지 않게 서버에서 새로 읽는다 */
export async function editSales(c: MatrixClient, month: string, edit: (m: Month) => Month) {
  const old = await c.call<unknown>('GET', `/user/${encodeURIComponent(c.session.userId)}/account_data/${SALES}${month}`).catch((e: unknown) => { if ((e as { status?: number }).status === 404) return {}; throw e; });
  await c.setAccount(SALES + month, { ...edit(readMonth(old)) });
}
async function stock(c: MatrixClient, b: Book, by: 1 | -1) {
  const x = ownShop(c, b.shop); if (!x) return; const goods = moveStock(x.s.goods, b, by); if (JSON.stringify(goods) === JSON.stringify(x.s.goods)) return;
  await c.setState(x.id, SHOP, { ...x.s, goods }); const low = lowStock(goods).filter((g) => x.s.goods.some((o) => o.name === g.name && o.left !== g.left));
  if (by < 0 && low.length && readCenter(c.account.get(CENTER)).stock) toast(tr(`재고가 얼마 남지 않았어요: ${low[0]!.name} ${low[0]!.left}개`));
}
export function orderBox(c: MatrixClient, r: Room, id: string, who: string): HTMLElement {
  const o = orderOf(r, id, who); if (!o) return h('section', { class: 'room-plus-card meet-card', 'data-s': 'gone' }, h('small', {}, LABEL.gone));
  const customer = c.session.userId === who, { mine: x, theirs: q, state: st } = o, b1 = x.order === 'book' ? x : null, drop = b1?.dlv, post = !!drop?.post, gift = b1?.way === 'gift', ans = q && q.order !== 'quote' && q.order !== 'told' ? q : undefined, inquiry = x.order === 'ask' && !!x.q;
  const still = (...ok: State[]) => { const n = orderOf(r, id, who); if (!n || !ok.includes(n.state)) throw kitError('expired', '이미 바뀐 예약이에요. 대화에서 다시 확인해 주세요.'); return n; };
  const say = (body: string) => tellLater(c, r, body);
  const reply = async (order: Answer['order'], ok: State[], more: object = {}) => { const n = still(...ok), b = n.mine; await putOrder(c, r, id, { order, price: b.order === 'book' ? b.price : 0, start: b.start, ...(ans?.memo && { memo: ans.memo }), ...(ans?.courier && { courier: ans.courier, no: ans.no }), ...more }); };
  /** 후기를 쓸 수 있게 끝난 주문의 확인 값을 먼저 가게에 남긴다 */
  const finish = async (...ok: State[]) => { still(...ok); const shop = c.rooms.get(x.shop), key = await doneKey(id, who), keys = shop ? readKeys(stateOf(shop, SHOP_DONE)) : []; if (shop && !keys.includes(key)) await c.setState(shop.id, SHOP_DONE, { keys: [key, ...keys].slice(0, 1000) }); await reply('done', ok); if (!b1) return;
    const f = b1.gift ? origin(c, b1.gift) : undefined; // 선물은 보낸 사람의 주문까지 끝낸다
    if (f?.state === 'yes') await putOrder(c, f.r, f.id, { order: 'done', price: (f.mine as Book).price, start: f.mine.start });
    const s = f?.state === 'yes' ? { b: f.mine as Book, who: f.who } : b1.gift ? null : { b: b1, who };
    if (s && ownShop(c, s.b.shop)) await editSales(c, monthOf(Date.now()), (m) => addSale(m, { shop: s.b.shop, ch: channelOf(s.b), won: s.b.price, who: s.who }, Date.now())).catch(() => toast('이용은 끝냈지만 매출 장부에 적지 못했어요.', 'err')); };
  const btns: (HTMLElement | null)[] = [];
  const cancel = () => actBtn(inquiry ? '문의 지우기' : x.order === 'ask' ? '요청 취소' : '예약 취소', 'btn--ghost btn--sm', async () => { still('asked', 'told', 'quoted', 'wait', 'yes'); if (!await sure(tr('취소할까요? 가게에도 알려요.'))) return; await putOrder(c, r, id, null); await say(`❌ ${x.title} · ${tr('취소했어요')}`); });
  if (canMeet(c, r) && customer) {
    if (st === 'quoted') btns.push(actBtn('이 견적으로 예약', 'btn--sm', async () => {
      const n = still('quoted'), t = n.theirs as Quote, a = n.mine as Ask; if (t.start < Date.now()) throw kitError('expired', '방문 날짜가 지난 견적이에요. 가게에 다시 물어봐 주세요.'); if (t.until && t.until < Date.now()) throw kitError('expired', '유효 기간이 지난 견적이에요. 가게에 다시 물어봐 주세요.');
      const b: Book = { order: 'book', shop: a.shop, shopName: a.shopName, group: a.group, title: a.title, price: t.price, qty: 1, start: t.start, way: 'visit', deal: '', kind: 'meetup', remind: [60, 10], svc: true };
      await putOrder(c, r, id, b); await say(`✅ ${a.title} · ${whenText(b.start)} ${tr('예약했어요')}`); toast('예약했어요.');
    }));
    if (st === 'yes' && !drop) btns.push(gift ? null : actBtn('QR 보기', 'btn--sm', async () => showQr(still('yes'))), featureOn('pay') && b1?.oid && b1.price ? actBtn(b1.dep ? '예약금 결제' : '앱에서 결제', 'btn--sm', async () => { const b = still('yes').mine as Book; await (await import('../pages/pay.ts')).payFor(b.dep ? 'deposit' : 'ticket', b.oid); }) : null, b1?.stay ? null : actBtn('친구에게 선물', gift ? 'btn--sm' : 'btn--ghost btn--sm', async () => giveForm(c, still('yes'))));
    if (['asked', ...(inquiry ? ['told'] : []), ...(x.start || !(q?.order === 'quote' && q.offer) ? ['quoted'] : []), 'wait', ...(drop ? [] : ['yes'])].includes(st)) btns.push(cancel());
    if (st === 'out' && ans?.courier && ans.no) { const { courier, no } = ans; btns.push(h('a', { class: 'btn btn--sm', href: trackUrl(courier, no), target: '_blank', rel: 'noopener noreferrer' }, '배송 조회'), actBtn('택배 보관함에 넣기', 'btn--ghost btn--sm', async () => { await c.setAccount(PARCELS, { items: addParcel(readParcels(c.account.get(PARCELS)), { id: txnId(), courier, no, name: x.title }, Date.now()) }); toast('택배 보관함에 넣었어요.'); })); }
    if (st === 'done' && !b1?.gift) btns.push(actBtn('후기 쓰기', 'btn--sm', async () => reviewForm(c, still('done'))));
    if (drop && st === 'done' && !b1?.gift) btns.push(actBtn('다시 주문', 'btn--ghost btn--sm', async () => { again.v = x as Book; location.hash = `#/shops/${encodeURIComponent(x.shop)}`; }), b1?.back ? null : actBtn('반품·교환 요청', 'btn--ghost btn--sm', async () => backForm(c, still('done'))));
  } else if (canMeet(c, r)) {
    if (inquiry) btns.push(actBtn(st === 'told' ? '답변 고치기' : '답변하기', 'btn--sm', async () => tellForm(c, still('asked', 'told'))));
    else if (st === 'asked' || st === 'quoted') btns.push(actBtn(st === 'asked' ? '견적 보내기' : '견적 고치기', 'btn--sm', async () => quoteForm(c, still('asked', 'quoted'))));
    // 후기 부탁은 끝난 이용 하나에 한 번만(여러 번 조르지 않게). 어느 기기에서 눌렀든 계정에 남긴다
    const asked = (c.account.get(REVIEW_ASKED)?.ids as string[] | undefined) ?? [];
    if (st === 'done' && !b1?.gift && !asked.includes(id)) btns.push(actBtn('후기 부탁하기', 'btn--ghost btn--sm', async () => { await c.setAccount(REVIEW_ASKED, { ids: [...asked, id].slice(-500) }); await say(`⭐ ${x.title} · ${tr('이용해 주셔서 고마워요. 괜찮으셨다면 후기를 남겨 주세요.')}`); toast('후기를 부탁했어요.'); }));
    if (st === 'wait') btns.push(actBtn(drop ? '주문 받기' : gift ? '선물 주문 받기' : '예약 확정', 'btn--sm', async () => { still('wait'); const shop = ownShop(c, x.shop); if (shop && b1) moveStock(shop.s.goods, b1, -1); await reply('yes', ['wait']); if (b1) await stock(c, b1, -1).catch(() => toast('주문은 받았지만 재고를 줄이지 못했어요. 상품 관리에서 확인해 주세요.', 'err')); await say(drop || gift ? `✅ ${x.title} · ${tr('주문을 받았어요')}` : `✅ ${x.title} · ${whenText(x.start)} ${tr('예약을 확정했어요')}`); }));
    if (st === 'yes' && drop && !post) btns.push(actBtn('준비 시작', 'btn--sm', async () => { await reply('cook', ['yes']); await say(`👩‍🍳 ${x.title} · ${tr('준비를 시작했어요')}`); }));
    if (drop && (st === 'yes' || st === 'cook')) btns.push(actBtn(post ? '송장 넣고 보내기' : '배달 보내기', st === 'yes' && !post ? 'btn--ghost btn--sm' : 'btn--sm', async () => shipForm(post, (more) => reply('out', ['yes', 'cook'], more).then(() => say(`${post ? '📦' : '🛵'} ${x.title} · ${tr(post ? '택배를 보냈어요' : '배달을 보냈어요')}`)))));
    if (drop && st === 'out' && ans?.courier) btns.push(actBtn('송장 바꾸기', 'btn--ghost btn--sm', async () => shipForm(post, (more) => reply('out', ['out'], { courier: undefined, no: undefined, ...more }).then(() => say(`📦 ${x.title} · ${tr('송장을 바꿨어요')}`)), ans)));
    if (st === 'yes' && b1 && !drop && !gift) btns.push(actBtn('일정 변경 메모', 'btn--ghost btn--sm', async () => memoForm(ans?.memo ?? '', async (memo) => { await reply('yes', ['yes'], { memo }); await say(`📝 ${x.title} · ${memo || tr('일정 메모를 지웠어요')}`); })));
    if (st === 'done' && b1?.back && !ans?.back) for (const [k, t] of [['ok', '승인'], ['no', '반려']] as const) btns.push(actBtn(t, k === 'ok' ? 'btn--sm' : 'btn--ghost btn--sm', async () => {
      const b = b1.back!; if (!await sure(tr(k === 'ok' ? b.swap ? '교환을 승인할까요? 새 상품은 손님과 정해서 보내 주세요.' : '반품을 승인할까요? 돈은 손님에게 직접 돌려주세요.' : '요청을 반려할까요? 손님에게 알려요.'))) return;
      await reply('done', ['done'], { back: k }); await say(`📦 ${x.title} · ${tr(k === 'ok' ? b.swap ? '교환을 승인했어요' : '반품을 승인했어요' : '요청을 받아들이기 어려워요')}`);
      if (k === 'ok' && !b.swap && ownShop(c, x.shop)) { await editSales(c, monthOf(Date.now()), (m) => addBack(m, { shop: x.shop, ch: channelOf(b1), won: b1.price }, Date.now())); await stock(c, b1, 1); }
    }));
    if (drop ? st === 'out' : st === 'yes' && !gift) btns.push(actBtn(drop ? '배달 완료' : '이용 완료', 'btn--sm', async () => { await finish('yes', 'out'); if (drop) await say(`🏠 ${x.title} · ${tr('배달을 마쳤어요')}`); toast('이용 완료로 바꿨어요.'); }));
    if (!inquiry && ['asked', 'quoted', 'wait', 'yes', 'cook'].includes(st)) btns.push(actBtn(q?.order === 'quote' && q.offer && st === 'quoted' ? '견적서 거두기' : '어려워요', 'btn--ghost btn--sm', async () => { const taken = st === 'yes' || st === 'cook'; still('asked', 'quoted', 'wait', 'yes', 'cook'); if (taken && !await sure(tr('확정한 예약을 취소할까요? 손님에게도 알려요.'))) return; await reply('no', ['asked', 'quoted', 'wait', 'yes', 'cook']); if (taken && b1) await stock(c, b1, 1).catch(() => {}); await say(`🙏 ${x.title} · ${tr('이번에는 어려워요')}`); }));
  }
  if (b1 && (customer ? ['yes', 'cook', 'out', 'done'].includes(st) : b1.back)) btns.push(actBtn('운영자에게 도움 요청', 'btn--ghost btn--sm', async () => { helpFor.v = { shop: x.shopName.slice(0, 60) || '-', title: x.title.slice(0, 100), price: b1.price, state: LABEL[st].slice(0, 20) }; location.hash = '#/help'; }));
  const quote = q?.order === 'quote' && x.order === 'ask' ? q : null, steps = post ? POST : STEPS, name = r.members[who]?.name ?? '', shopName = quote?.offer ? `${x.shopName} · ${r.members[others(r, who)[0] ?? '']?.name ?? ''}` : x.shopName, stay = b1?.stay;
  return h('section', { class: 'room-plus-card meet-card', 'data-s': st, 'data-order': id }, h('b', {}, raw(x.title)), h('p', {}, raw(customer ? shopName : name)), b1?.gift ? h('p', { class: 'sh-tag' }, '선물 받는 주소') : gift ? h('p', { class: 'sh-tag' }, '택배 선물') : x.order === 'ask' && x.trip ? h('p', { class: 'sh-tag' }, '여행 계획에서 왔어요') : null,
    x.order === 'ask' ? h('div', {}, x.photo ? photo(c, x.photo) : null, x.body ? h('p', {}, raw(x.body)) : null, x.area ? h('p', {}, raw(x.area)) : null) : drop ? h('div', {}, h('ul', { class: 'sh-items' }, ...drop.items.map((i) => h('li', {}, h('span', {}, raw(i.name)), h('span', { class: 'num' }, `${i.qty}개`), b1?.gift ? null : h('span', { class: 'num' }, fmtWon(i.price * i.qty))))),
      h('dl', { class: 'sh-dl' }, b1?.gift ? null : line('배달팁', h('span', {}, fmtWon(drop.tip))), b1?.gift ? null : line(post ? '낼 돈' : '받을 때 낼 돈', h('b', {}, fmtWon(b1!.price))), line('받을 주소', drop.addr), drop.note ? line('요청', drop.note) : null, ans?.courier && ans.no ? line(COURIERS[ans.courier][0], ans.no) : null),
      steps.some((s) => s[0] === st) ? h('ol', { class: 'sh-steps', 'aria-label': '배달 진행' }, ...steps.map(([k, t], i) => h('li', { 'data-on': i <= steps.findIndex((s) => s[0] === st) ? '1' : undefined, 'aria-current': k === st ? 'step' : undefined }, t))) : null) : stay ? h('p', {}, TRIP[stay.kind], raw(' · '), `${stay.people}명`, stay.ins ? raw(` · ${stay.ins}`) : null, stay.kind === 'food' ? null : raw(' · '), stay.kind === 'food' ? null : stay.kind === 'stay' ? `${unitsOf(stay, x.start)}박` : `${unitsOf(stay, x.start)}일 동안`, raw(' · '), h('b', {}, fmtWon(b1!.price)))
      : h('p', {}, x.way === 'pickup' ? '가지러 가요' : gift ? '선물로 보내요' : '방문해요', ` · ${b1!.qty}개 · `, h('b', {}, fmtWon(b1!.price))),
    b1?.dep ? h('p', {}, '예약금 ', h('b', {}, fmtWon(b1.dep))) : null,
    quote ? h('dl', { class: 'sh-dl' }, line('견적', h('b', {}, fmtWon(quote.price))), line('언제', whenText(quote.start)), line('해 드리는 일', quote.lines), quote.until ? line('유효 기간', whenText(quote.until)) : null, quote.as ? line('AS 보증', quote.as) : null, quote.fee ? line('방문비', quote.fee) : null) : x.start && !drop && !gift ? h('p', {}, raw(`${whenText(x.start)}${stay && stay.kind !== 'food' ? ` ~ ${whenText(stay.end)}` : ''}`)) : null,
    q?.order === 'told' ? h('p', { class: 'sh-say' }, raw(q.text)) : null, ans?.memo ? h('p', { class: 'sh-memo' }, h('b', {}, '일정 변경 메모'), raw(` ${ans.memo}`)) : null,
    b1?.back ? h('dl', { class: 'sh-dl' }, line(b1.back.swap ? '교환 요청' : '반품 요청', h('span', {}, REASONS[b1.back.why])), b1.back.more ? line('설명', b1.back.more) : null, line('결과', h('span', {}, ans?.back === 'ok' ? '승인했어요' : ans?.back === 'no' ? '반려했어요' : '검토하고 있어요'))) : null,
    !customer && st === 'wait' && x.order === 'book' && odd(c, x) ? h('p', { class: 'talk-care' }, b1?.gift ? '내가 받은 선물 주문과 맞지 않아요. 보내기 전에 보낸 사람에게 확인해 주세요.' : '가게에 올린 가격이나 조건과 달라요. 확정하기 전에 확인해 주세요.') : null,
    h('small', {}, x.order === 'ask' && st === 'past' ? '마감한 견적 요청이에요' : inquiry ? st === 'told' ? '답변을 했어요' : '답변을 기다리고 있어요' : (post && st === 'out') ? '택배를 보냈어요' : gift && st === 'yes' ? '가게가 선물 주문을 받았어요. 친구에게 보내면 주소를 적을 수 있어요' : (drop && DROP[st]) || LABEL[st]), st === 'quoted' && !featureOn('pay') ? h('small', { class: 'muted' }, '앱에서는 아직 돈을 내지 않아요. 가게에서 확인하고 내세요.') : null, btns.length ? h('div', { class: 'meet-card__b' }, ...btns) : null);
}
/** 대화 속 카드. 글에 적힌 손님이 정말 이 방 사람이고, 글쓴이가 둘 중 하나일 때만 */
export function orderCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const v = m.deleted ? null : m.content?.[ORDER] as { id?: unknown; who?: unknown } | null | undefined; if (!v || typeof v.id !== 'string' || typeof v.who !== 'string') return null;
  return [c.session.userId, ...others(r, c.session.userId)].includes(v.who) ? orderBox(c, r, v.id, v.who) : null;
}
