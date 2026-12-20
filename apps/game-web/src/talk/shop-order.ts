/** 손님과 가게의 1:1 대화에 나오는 예약·견적 카드. 기록은 두 사람이 각자 자기 칸에 둔다 (규칙은 app/shop.ts) */
import '../shops.css';
import { fmtWon, h, locale, raw, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { qrImg } from '../ui/qr.ts';
import { ROOM_EVENT } from './app/calendar.ts';
import { addParcel, COURIERS, PARCELS, readParcels, REASONS, trackUrl, type Reason } from './app/parcel.ts';
import { codeOf, doneKey, newQuote, newReview, oddBook, ORDER, clean, readKeys, readMine, readReview, readShop, readShopGift, readTheirs, SHOP, SHOP_DONE, SHOP_GIFT, SHOP_IN, SHOP_REVIEW, shipped, stateOfOrder, type Ask, type Book, type Quote, type Answer, type State } from './app/shop.ts';
import { kitError } from './kit/errors.ts';
import { isChat, others, sharedOf, stateOf, type MatrixClient, type Msg, type Room } from './matrix.ts';
import { canMeet, staleMeets } from './meet-data.ts';
import { actBtn, dataUrl, txnId } from './session.ts';

const two = (n: number) => String(n).padStart(2, '0');
export const forInput = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; };
export const whenText = (ms: number) => new Date(ms).toLocaleString(locale(), { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
export const numOf = (el: HTMLInputElement) => { const t = el.value.replaceAll(',', '').trim(); return /^\d{1,10}$/.test(t) ? Number(t) : NaN; };
export interface Order { r: Room; id: string; who: string; mine: Ask | Book; theirs: Quote | Answer | null; state: State; at: number }

const recs = (r: Room) => sharedOf(r, ROOM_EVENT).filter((e) => 'order' in e.content);
export function orderOf(r: Room, id: string, who: string, now = Date.now()): Order | null {
  const all = recs(r).filter((e) => e.state_key === id), a = all.find((e) => e.sender === who), mine = readMine(a?.content);
  if (!a || !mine) return null;
  const theirs = readTheirs(all.find((e) => e.sender !== who)?.content);
  return { r, id, who, mine, theirs, state: stateOfOrder(mine, theirs, now), at: a.origin_server_ts };
}
/** 1:1 방마다 있는 모든 예약과 견적 */
export const allOrders = (c: MatrixClient): Order[] => [...c.rooms.values()].filter((r) => !r.encrypted && !r.invite && !r.title).flatMap((r) => recs(r).filter((e) => readMine(e.content)).map((e) => orderOf(r, e.state_key, e.sender)).filter((x) => x !== null)).sort((a, b) => b.at - a.at);

export async function putOrder(c: MatrixClient, r: Room, id: string, v: object | null) {
  if (!canMeet(c, r)) throw kitError('invalid', '비밀 대화가 아닌 1:1 대화에서만 쓸 수 있어요.');
  if (v) for (const old of staleMeets(r, c.session.userId, Date.now())) await c.setShared(r, ROOM_EVENT, old, null);
  await c.setShared(r, ROOM_EVENT, id, v);
}
/** card가 참이면 그 글 자리에 카드를 보인다. 알림이 가도록 보통 글로 보낸다 */
export const sayOrder = (c: MatrixClient, r: Room, body: string, card?: { id: string; who: string }) => c.event(r.id, 'm.room.message', { msgtype: 'm.text', body, ...(card && { [ORDER]: card }) }, txnId());

/** 공동구매에 든 단골 수. 나간 사람은 세지 않는다 */
export const joinedIn = (r: Room, deal: string) => sharedOf(r, SHOP_IN).filter((e) => e.state_key === deal && r.members[e.sender]?.membership === 'join').length;
/** 다시 주문할 배달. 가게 화면이 열리면 담은 메뉴를 채운다 */
export const again: { v: Book | null } = { v: null };
/** 여행 계획에서 넘어온 견적 요청 */
export const wish: { v: { cat: string; title: string; body: string; area: string; start: number } | null } = { v: null };
const LABEL: Record<State, string> = { asked: '견적을 기다리고 있어요', quoted: '견적이 왔어요', wait: '가게의 확인을 기다리고 있어요', yes: '예약이 확정됐어요', no: '이 예약은 어려워요', out: '배달을 보냈어요', done: '이용을 마쳤어요', gone: '취소된 예약이에요', past: '지난 예약이에요' };
const photo = (c: MatrixClient, url: string) => { const img = h('img', { class: 'sh-pic', alt: '첨부 사진', loading: 'lazy' }); void c.image(url).then(dataUrl).then((s) => { img.src = s; }, () => img.remove()); return img; };
const line = (k: string, v: string | HTMLElement) => h('div', {}, h('dt', {}, k), h('dd', {}, typeof v === 'string' ? raw(v) : v));
const STEPS: [State, string][] = [['wait', '주문'], ['yes', '준비'], ['out', '배달'], ['done', '도착']], DROP: Partial<Record<State, string>> = { wait: '가게의 확인을 기다리고 있어요', yes: '가게가 준비하고 있어요', no: '이 주문은 어려워요', done: '배달이 끝났어요' };

export const showQr = (o: Order) => { const b = o.mine as Book; codeSheet(b.way === 'pickup' ? '픽업 QR' : '예약 QR', codeOf(o.id, o.who), b.shopName, b.title, b.start, b.price); };
function codeSheet(title: string, code: string, shop: string, what: string, start: number, price?: number) {
  const m = openModal(h('section', { class: 'sheet talk-ask sh-qr' }, h('h2', {}, title), qrImg(`KKB${code}`, '예약 QR 코드', 220), h('p', { class: 'sh-code num' }, raw(`${code.slice(0, 4)}-${code.slice(4)}`)),
    h('dl', { class: 'sh-dl' }, line('가게', shop), line('예약', what), line('언제', whenText(start)), price === undefined ? null : line('금액', h('span', {}, fmtWon(price)))), h('p', { class: 'muted' }, price === undefined ? '가게에서 이 QR이나 번호를 보여 주세요.' : '가게에서 이 QR이나 번호를 보여 주세요. 돈은 가게에서 내요.'),
    h('button', { type: 'button', class: 'btn btn--block', onclick: () => m.close() }, '확인')), { label: title });
}
function quoteForm(c: MatrixClient, o: Order) {
  const price = h('input', { class: 'inp', inputmode: 'numeric', maxlength: 11, required: true }), at = h('input', { class: 'inp', type: 'datetime-local', min: forInput(Date.now()), value: forInput(o.mine.start || new Date().setHours(34, 0, 0, 0)) });
  const lines = h('textarea', { class: 'inp', rows: 4, maxlength: 300, placeholder: '예: 벽걸이 1대 분해 청소, 배수 호스 점검' }), as = h('input', { class: 'inp', maxlength: 30, placeholder: '예: 3개월' }), fee = h('input', { class: 'inp', maxlength: 30, placeholder: '예: 무료' });
  const row = (k: string, el: HTMLElement) => h('label', { class: 'field' }, k, el);
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '견적 보내기'), h('p', {}, raw(o.mine.title)), row('금액 (원)', price), row('방문 날짜와 시간', at), row('해 드리는 일', lines), row('AS 보증 (선택)', as), row('방문비 (선택)', fee),
    h('p', { class: 'muted' }, '손님이 이 견적을 고르면 예약이 바로 확정돼요.'),
    actBtn('견적 보내기', 'btn--block', async () => {
      const now = orderOf(o.r, o.id, o.who); if (now?.mine.order !== 'ask') throw kitError('expired', '이미 바뀐 요청이에요. 대화에서 다시 확인해 주세요.');
      const q = newQuote({ price: numOf(price), start: new Date(at.value).getTime(), lines: lines.value, as: as.value, fee: fee.value }, Date.now());
      await putOrder(c, o.r, o.id, q); await sayOrder(c, o.r, `🧾 ${o.mine.title}\n${tr('견적')} ${fmtWon(q.price)}`, { id: o.id, who: o.who }); m.close(); toast('견적을 보냈어요.');
    })), { label: '견적 보내기' });
}
const row = (k: string, el: HTMLElement) => h('label', { class: 'field sh-field' }, k, el);
const sheet = (title: string, ...body: (HTMLElement | null)[]) => openModal(h('section', { class: 'sheet talk-ask club' }, h('h2', {}, title), ...body), { label: title });
const pick = (list: [string, string][]) => h('select', { class: 'inp' }, ...list.map(([v, t]) => h('option', { value: v }, t)));
function shipForm(send: (more: object) => Promise<unknown>) {
  const by = pick([['', '가게가 직접 배달'], ...Object.entries(COURIERS).map(([k, v]) => [k, v[0]] as [string, string])]), no = h('input', { class: 'inp', inputmode: 'numeric', maxlength: 20 }), box = row('송장번호', no); box.hidden = true; by.onchange = () => { box.hidden = !by.value; };
  const m = sheet('배달 보내기', row('보내는 방법', by), box, actBtn('보내기', 'btn--block', async () => { await send(shipped(by.value, no.value)); m.close(); toast('배달을 보냈다고 알렸어요.'); }));
}
/** 친구와의 1:1 방. 비밀 대화는 빼고 */
const friendRooms = (c: MatrixClient, not = '') => [...c.rooms.values()].filter((r) => isChat(r) && !r.title && !r.invite && !r.encrypted && others(r, c.session.userId).length === 1).map((r) => ({ r, who: others(r, c.session.userId)[0]! })).filter((x) => x.who !== not);
function giveForm(c: MatrixClient, o: Order) {
  const b = o.mine as Book, shopKeeper = others(o.r, c.session.userId)[0], list = friendRooms(c, shopKeeper); if (!list.length) throw kitError('invalid', '선물할 친구와의 1:1 대화가 아직 없어요.');
  const to = pick(list.map((x) => [x.r.id, x.r.members[x.who]?.name ?? x.who])), memo = h('input', { class: 'inp', maxlength: 100 });
  const m = sheet('친구에게 선물하기', h('p', {}, raw(`${b.shopName} · ${b.title}`)), row('받는 친구', to), row('함께 보낼 말 (선택)', memo), h('div', { class: 'sh-faq' }, ...['생일 축하해!', '고마워요', '여행 잘 다녀와!'].map((t) => h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { memo.value = tr(t); } }, t))),
    h('p', { class: 'muted' }, '친구가 이 예약의 QR로 이용해요. 돈은 선물하는 사람이 가게와 미리 정해 주세요.'), actBtn('선물 보내기', 'btn--block', async () => {
      const n = orderOf(o.r, o.id, o.who); if (n?.state !== 'yes') throw kitError('expired', '이미 바뀐 예약이에요. 대화에서 다시 확인해 주세요.');
      const g = { code: codeOf(o.id, o.who), title: b.title, shop: b.shop, shopName: b.shopName, start: b.start, memo: clean(memo.value, 100) };
      await c.event(to.value, 'm.room.message', { msgtype: 'm.text', body: `🎁 ${b.shopName} · ${b.title}${g.memo ? `\n${g.memo}` : ''}`, [SHOP_GIFT]: g }, txnId()); m.close(); toast('선물을 보냈어요.');
    }));
}
export function shopGiftCard(m: Msg): HTMLElement | null {
  const g = m.deleted ? null : readShopGift(m.content?.[SHOP_GIFT]); if (!g) return null;
  return h('section', { class: 'room-plus-card meet-card' }, h('b', {}, '가게 선물'), h('p', {}, raw(g.title)), h('p', {}, raw(g.shopName)), g.memo ? h('p', {}, raw(g.memo)) : null, h('p', {}, raw(whenText(g.start))), h('small', {}, '보낸 사람이 예약을 취소하면 쓸 수 없어요.'),
    h('div', { class: 'meet-card__b' }, actBtn('선물 QR 보기', 'btn--sm', async () => codeSheet('선물 QR', g.code, g.shopName, g.title, g.start)), h('a', { class: 'btn btn--ghost btn--sm', href: `#/shops/${encodeURIComponent(g.shop)}` }, '가게 보기')));
}
function reviewForm(c: MatrixClient, o: Order) {
  let stars = 0; const text = h('textarea', { class: 'inp', rows: 3, maxlength: 200 }), box = h('div', { class: 'sh-stars', role: 'radiogroup', 'aria-label': '별점' });
  const draw = () => box.replaceChildren(...[1, 2, 3, 4, 5].map((n) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(n === stars), 'aria-label': tr(`${n}점`), 'data-on': n <= stars ? '1' : undefined, onclick: () => { stars = n; draw(); } }, '★'))); draw();
  const inside = c.rooms.get(o.mine.shop), m = sheet('후기 쓰기', h('p', {}, raw(`${o.mine.shopName} · ${o.mine.title}`)), box, row('한 줄 후기 (선택)', text), h('p', { class: 'muted' }, inside && !inside.invite ? '가게 화면에 내 이름과 함께 보여요.' : '가게 화면에 내 이름과 함께 보여요. 후기를 남기면 이 가게의 단골이 되고 특가 알림(광고)이 와요. 가게 화면에서 그만둘 수 있어요.'), actBtn('후기 남기기', 'btn--block', async () => {
    const v = newReview(stars, text.value); if (!inside || inside.invite) await c.join(o.mine.shop);
    for (let i = 0; i < 80 && (!c.rooms.get(o.mine.shop) || c.rooms.get(o.mine.shop)!.invite); i++) await new Promise((ok) => setTimeout(ok, 100));
    const r = c.rooms.get(o.mine.shop); if (!r) throw kitError('wait', '가게 정보를 받고 있어요. 잠시 뒤에 다시 눌러 주세요.');
    await c.setShared(r, SHOP_REVIEW, o.id, v); m.close(); toast('후기를 남겼어요.');
  }));
}
function backForm(c: MatrixClient, o: Order) {
  const why = pick([['', '고르기'], ...Object.entries(REASONS)]), more = h('textarea', { class: 'inp', rows: 3, maxlength: 200 });
  const m = sheet('반품·교환 요청', h('p', {}, raw(o.mine.title)), row('이유', why), row('자세한 설명 (선택)', more), h('p', { class: 'muted' }, '사장님과의 대화로 보내요. 돌려받을 돈과 방법은 가게와 정해 주세요.'), actBtn('요청 보내기', 'btn--block', async () => {
    if (!Object.hasOwn(REASONS, why.value)) throw kitError('required', '이유를 골라 주세요.');
    await sayOrder(c, o.r, `📦 ${tr('반품·교환 요청')}: ${o.mine.title}\n${tr(REASONS[why.value as Reason])}${more.value.trim() ? `\n${clean(more.value, 200)}` : ''}`); m.close(); toast('요청을 보냈어요.');
  }));
}
/** 확인된 후기만. 쓴 사람마다 가게가 남긴 확인 값과 맞춰 본다 */
export async function realReviews(list: { id: string; who: string; name: string; at: number; v: unknown }[], keys: readonly string[]) {
  const ok = new Set(keys), out = await Promise.all(list.map(async (x) => { const v = readReview(x.v); return v && ok.has(await doneKey(x.id, x.who)) ? { ...v, name: x.name, at: x.at } : null; }));
  return out.filter((x) => x !== null).sort((a, b) => b.at - a.at);
}
const odd = (c: MatrixClient, b: Book) => { const r = c.rooms.get(b.shop), mine = r?.state.get('m.room.create|')?.sender === c.session.userId; return oddBook(r && mine ? readShop(stateOf(r, SHOP)) : null, b, r ? joinedIn(r, b.deal) : 0); };
export function orderBox(c: MatrixClient, r: Room, id: string, who: string): HTMLElement {
  const o = orderOf(r, id, who); if (!o) return h('section', { class: 'room-plus-card meet-card', 'data-s': 'gone' }, h('small', {}, LABEL.gone));
  const customer = c.session.userId === who, drop = o.mine.order === 'book' ? o.mine.dlv : undefined, { mine: x, theirs: q, state: st } = o;
  const still = (...ok: State[]) => { const n = orderOf(r, id, who); if (!n || !ok.includes(n.state)) throw kitError('expired', '이미 바뀐 예약이에요. 대화에서 다시 확인해 주세요.'); return n; };
  const say = (body: string) => sayOrder(c, r, body);
  const reply = async (order: Answer['order'], ok: State[], more: object = {}) => { const n = still(...ok), b = n.mine; await putOrder(c, r, id, { order, price: b.order === 'book' ? b.price : 0, start: b.start, ...more }); };
  /** 후기를 쓸 수 있게 끝난 주문의 확인 값을 먼저 가게에 남긴다 */
  const finish = async (...ok: State[]) => { still(...ok); const shop = c.rooms.get(x.shop), key = await doneKey(id, who), keys = shop ? readKeys(stateOf(shop, SHOP_DONE)) : []; if (shop && !keys.includes(key)) await c.setState(shop.id, SHOP_DONE, { keys: [key, ...keys].slice(0, 1000) }); await reply('done', ok); };
  const btns: (HTMLElement | null)[] = [];
  const cancel = () => actBtn(x.order === 'ask' ? '요청 취소' : '예약 취소', 'btn--ghost btn--sm', async () => { still('asked', 'quoted', 'wait', 'yes'); if (!confirm(tr('취소할까요? 가게에도 알려요.'))) return; await putOrder(c, r, id, null); await say(`❌ ${x.title} · ${tr('취소했어요')}`); });
  if (canMeet(c, r) && customer) {
    if (st === 'quoted') btns.push(actBtn('이 견적으로 예약', 'btn--sm', async () => {
      const n = still('quoted'), t = n.theirs as Quote, a = n.mine as Ask; if (t.start < Date.now()) throw kitError('expired', '방문 날짜가 지난 견적이에요. 가게에 다시 물어봐 주세요.');
      const b: Book = { order: 'book', shop: a.shop, shopName: a.shopName, group: a.group, title: a.title, price: t.price, qty: 1, start: t.start, way: 'visit', deal: '', kind: 'meetup', remind: [60, 10] };
      await putOrder(c, r, id, b); await say(`✅ ${a.title} · ${whenText(b.start)} ${tr('예약했어요')}`); toast('예약했어요.');
    }));
    if (st === 'yes' && !drop) btns.push(actBtn('QR 보기', 'btn--sm', async () => showQr(still('yes'))), actBtn('친구에게 선물', 'btn--ghost btn--sm', async () => giveForm(c, still('yes'))));
    if (['asked', 'quoted', 'wait', ...(drop ? [] : ['yes'])].includes(st)) btns.push(cancel());
    if (st === 'out' && q?.order === 'out' && q.courier && q.no) { const { courier, no } = q; btns.push(h('a', { class: 'btn btn--sm', href: trackUrl(courier, no), target: '_blank', rel: 'noopener noreferrer' }, '배송 조회'), actBtn('택배 보관함에 넣기', 'btn--ghost btn--sm', async () => { await c.setAccount(PARCELS, { items: addParcel(readParcels(c.account.get(PARCELS)), { id: txnId(), courier, no, name: x.title }, Date.now()) }); toast('택배 보관함에 넣었어요.'); })); }
    if (st === 'done') btns.push(actBtn('후기 쓰기', 'btn--sm', async () => reviewForm(c, still('done'))));
    if (drop && st === 'done') btns.push(actBtn('다시 주문', 'btn--ghost btn--sm', async () => { again.v = x as Book; location.hash = `#/shops/${encodeURIComponent(x.shop)}`; }), actBtn('반품·교환 요청', 'btn--ghost btn--sm', async () => backForm(c, still('done'))));
  } else if (canMeet(c, r)) {
    if (st === 'asked' || st === 'quoted') btns.push(actBtn(st === 'asked' ? '견적 보내기' : '견적 고치기', 'btn--sm', async () => quoteForm(c, still('asked', 'quoted'))));
    if (st === 'wait') btns.push(actBtn(drop ? '주문 받기' : '예약 확정', 'btn--sm', async () => { await reply('yes', ['wait']); await say(drop ? `✅ ${x.title} · ${tr('주문을 받았어요')}` : `✅ ${x.title} · ${whenText(x.start)} ${tr('예약을 확정했어요')}`); }));
    if (st === 'yes' && drop) btns.push(actBtn('배달 보내기', 'btn--sm', async () => shipForm((more) => reply('out', ['yes'], more).then(() => say(`🛵 ${x.title} · ${tr('배달을 보냈어요')}`)))));
    if (drop ? st === 'out' : st === 'yes') btns.push(actBtn(drop ? '배달 완료' : '이용 완료', 'btn--sm', async () => { await finish('yes', 'out'); if (drop) await say(`🏠 ${x.title} · ${tr('배달을 마쳤어요')}`); toast('이용 완료로 바꿨어요.'); }));
    if (['asked', 'quoted', 'wait', 'yes'].includes(st)) btns.push(actBtn('어려워요', 'btn--ghost btn--sm', async () => { still('asked', 'quoted', 'wait', 'yes'); if (st === 'yes' && !confirm(tr('확정한 예약을 취소할까요? 손님에게도 알려요.'))) return; await reply('no', ['asked', 'quoted', 'wait', 'yes']); await say(`🙏 ${x.title} · ${tr('이번에는 어려워요')}`); }));
  }
  const quote = q?.order === 'quote' && x.order === 'ask' ? q : null;
  return h('section', { class: 'room-plus-card meet-card', 'data-s': st, 'data-order': id }, h('b', {}, raw(x.title)), customer ? h('p', {}, raw(x.shopName)) : h('p', {}, raw(r.members[who]?.name ?? '')),
    x.order === 'ask' ? h('div', {}, x.photo ? photo(c, x.photo) : null, x.body ? h('p', {}, raw(x.body)) : null, x.area ? h('p', {}, raw(x.area)) : null) : drop ? h('div', {}, h('ul', { class: 'sh-items' }, ...drop.items.map((i) => h('li', {}, h('span', {}, raw(i.name)), h('span', { class: 'num' }, `${i.qty}개`), h('span', { class: 'num' }, fmtWon(i.price * i.qty))))),
      h('dl', { class: 'sh-dl' }, line('배달팁', h('span', {}, fmtWon(drop.tip))), line('받을 때 낼 돈', h('b', {}, fmtWon(x.price))), line('받을 주소', drop.addr), drop.note ? line('요청', drop.note) : null, q?.order === 'out' && q.courier && q.no ? line(COURIERS[q.courier][0], q.no) : null),
      ['wait', 'yes', 'out', 'done'].includes(st) ? h('ol', { class: 'sh-steps', 'aria-label': '배달 진행' }, ...STEPS.map(([k, t], i) => h('li', { 'data-on': i <= STEPS.findIndex((s) => s[0] === st) ? '1' : undefined, 'aria-current': k === st ? 'step' : undefined }, t))) : null) : h('p', {}, x.way === 'pickup' ? '가지러 가요' : '방문해요', ` · ${x.qty}개 · `, h('b', {}, fmtWon(x.price))),
    quote ? h('dl', { class: 'sh-dl' }, line('견적', h('b', {}, fmtWon(quote.price))), line('언제', whenText(quote.start)), line('해 드리는 일', quote.lines), quote.as ? line('AS 보증', quote.as) : null, quote.fee ? line('방문비', quote.fee) : null) : x.start ? h('p', {}, raw(whenText(x.start))) : null,
    !customer && st === 'wait' && x.order === 'book' && odd(c, x) ? h('p', { class: 'talk-care' }, '가게에 올린 가격이나 조건과 달라요. 확정하기 전에 확인해 주세요.') : null,
    h('small', {}, (drop && DROP[st]) || LABEL[st]), btns.length ? h('div', { class: 'meet-card__b' }, ...btns) : null);
}
/** 대화 속 카드. 글에 적힌 손님이 정말 이 방 사람이고, 글쓴이가 둘 중 하나일 때만 */
export function orderCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const v = m.deleted ? null : m.content?.[ORDER] as { id?: unknown; who?: unknown } | null | undefined; if (!v || typeof v.id !== 'string' || typeof v.who !== 'string') return null;
  return [c.session.userId, ...others(r, c.session.userId)].includes(v.who) ? orderBox(c, r, v.id, v.who) : null;
}
