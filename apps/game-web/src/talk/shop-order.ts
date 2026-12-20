/** 손님과 가게의 1:1 대화에 나오는 예약·견적 카드. 기록은 두 사람이 각자 자기 칸에 둔다 (규칙은 app/shop.ts) */
import { fmtWon, h, locale, raw, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { qrImg } from '../ui/qr.ts';
import { ROOM_EVENT } from './app/calendar.ts';
import { codeOf, newQuote, oddBook, ORDER, readMine, readShop, readTheirs, SHOP, SHOP_IN, stateOfOrder, type Ask, type Book, type Quote, type Answer, type State } from './app/shop.ts';
import { kitError } from './kit/errors.ts';
import { others, sharedOf, stateOf, type MatrixClient, type Msg, type Room } from './matrix.ts';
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
const LABEL: Record<State, string> = { asked: '견적을 기다리고 있어요', quoted: '견적이 왔어요', wait: '가게의 확인을 기다리고 있어요', yes: '예약이 확정됐어요', no: '이 예약은 어려워요', done: '이용을 마쳤어요', gone: '취소된 예약이에요', past: '지난 예약이에요' };
const photo = (c: MatrixClient, url: string) => { const img = h('img', { class: 'sh-pic', alt: '첨부 사진', loading: 'lazy' }); void c.image(url).then(dataUrl).then((s) => { img.src = s; }, () => img.remove()); return img; };
const line = (k: string, v: string | HTMLElement) => h('div', {}, h('dt', {}, k), h('dd', {}, typeof v === 'string' ? raw(v) : v));

export function showQr(o: Order) {
  const b = o.mine as Book, code = codeOf(o.id, o.who), m = openModal(h('section', { class: 'sheet talk-ask sh-qr' }, h('h2', {}, b.way === 'pickup' ? '픽업 QR' : '예약 QR'), qrImg(`KKB${code}`, '예약 QR 코드', 220), h('p', { class: 'sh-code num' }, raw(`${code.slice(0, 4)}-${code.slice(4)}`)),
    h('dl', { class: 'sh-dl' }, line('가게', b.shopName), line('예약', b.title), line('언제', whenText(b.start)), line('금액', h('span', {}, fmtWon(b.price)))), h('p', { class: 'muted' }, '가게에서 이 QR이나 번호를 보여 주세요. 돈은 가게에서 내요.'),
    h('button', { type: 'button', class: 'btn btn--block', onclick: () => m.close() }, '확인')), { label: '예약 QR' });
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
const odd = (c: MatrixClient, b: Book) => { const r = c.rooms.get(b.shop), mine = r?.state.get('m.room.create|')?.sender === c.session.userId; return oddBook(r && mine ? readShop(stateOf(r, SHOP)) : null, b, r ? joinedIn(r, b.deal) : 0); };
export function orderBox(c: MatrixClient, r: Room, id: string, who: string): HTMLElement {
  const o = orderOf(r, id, who); if (!o) return h('section', { class: 'room-plus-card meet-card', 'data-s': 'gone' }, h('small', {}, LABEL.gone));
  const customer = c.session.userId === who, { mine: x, theirs: q, state: st } = o;
  const still = (...ok: State[]) => { const n = orderOf(r, id, who); if (!n || !ok.includes(n.state)) throw kitError('expired', '이미 바뀐 예약이에요. 대화에서 다시 확인해 주세요.'); return n; };
  const say = (body: string) => sayOrder(c, r, body);
  const reply = async (order: Answer['order'], ...ok: State[]) => { const n = still(...ok), b = n.mine; await putOrder(c, r, id, { order, price: b.order === 'book' ? b.price : 0, start: b.start }); };
  const btns: (HTMLElement | null)[] = [];
  const cancel = () => actBtn(x.order === 'ask' ? '요청 취소' : '예약 취소', 'btn--ghost btn--sm', async () => { still('asked', 'quoted', 'wait', 'yes'); if (!confirm(tr('취소할까요? 가게에도 알려요.'))) return; await putOrder(c, r, id, null); await say(`❌ ${x.title} · ${tr('취소했어요')}`); });
  if (canMeet(c, r) && customer) {
    if (st === 'quoted') btns.push(actBtn('이 견적으로 예약', 'btn--sm', async () => {
      const n = still('quoted'), t = n.theirs as Quote, a = n.mine as Ask; if (t.start < Date.now()) throw kitError('expired', '방문 날짜가 지난 견적이에요. 가게에 다시 물어봐 주세요.');
      const b: Book = { order: 'book', shop: a.shop, shopName: a.shopName, group: a.group, title: a.title, price: t.price, qty: 1, start: t.start, way: 'visit', deal: '', kind: 'meetup', remind: [60, 10] };
      await putOrder(c, r, id, b); await say(`✅ ${a.title} · ${whenText(b.start)} ${tr('예약했어요')}`); toast('예약했어요.');
    }));
    if (st === 'yes') btns.push(actBtn('QR 보기', 'btn--sm', async () => showQr(still('yes'))));
    if (['asked', 'quoted', 'wait', 'yes'].includes(st)) btns.push(cancel());
  } else if (canMeet(c, r)) {
    if (st === 'asked' || st === 'quoted') btns.push(actBtn(st === 'asked' ? '견적 보내기' : '견적 고치기', 'btn--sm', async () => quoteForm(c, still('asked', 'quoted'))));
    if (st === 'wait') btns.push(actBtn('예약 확정', 'btn--sm', async () => { await reply('yes', 'wait'); await say(`✅ ${x.title} · ${whenText(x.start)} ${tr('예약을 확정했어요')}`); }));
    if (st === 'yes') btns.push(actBtn('이용 완료', 'btn--sm', async () => { await reply('done', 'yes'); toast('이용 완료로 바꿨어요.'); }));
    if (['asked', 'quoted', 'wait', 'yes'].includes(st)) btns.push(actBtn('어려워요', 'btn--ghost btn--sm', async () => { still('asked', 'quoted', 'wait', 'yes'); if (st === 'yes' && !confirm(tr('확정한 예약을 취소할까요? 손님에게도 알려요.'))) return; await reply('no', 'asked', 'quoted', 'wait', 'yes'); await say(`🙏 ${x.title} · ${tr('이번에는 어려워요')}`); }));
  }
  const quote = q?.order === 'quote' && x.order === 'ask' ? q : null;
  return h('section', { class: 'room-plus-card meet-card', 'data-s': st, 'data-order': id }, h('b', {}, raw(x.title)), customer ? h('p', {}, raw(x.shopName)) : h('p', {}, raw(r.members[who]?.name ?? '')),
    x.order === 'ask' ? h('div', {}, x.photo ? photo(c, x.photo) : null, x.body ? h('p', {}, raw(x.body)) : null, x.area ? h('p', {}, raw(x.area)) : null) : h('p', {}, x.way === 'pickup' ? '가지러 가요' : '방문해요', ` · ${x.qty}개 · `, h('b', {}, fmtWon(x.price))),
    quote ? h('dl', { class: 'sh-dl' }, line('견적', h('b', {}, fmtWon(quote.price))), line('언제', whenText(quote.start)), line('해 드리는 일', quote.lines), quote.as ? line('AS 보증', quote.as) : null, quote.fee ? line('방문비', quote.fee) : null) : x.start ? h('p', {}, raw(whenText(x.start))) : null,
    !customer && st === 'wait' && x.order === 'book' && odd(c, x) ? h('p', { class: 'talk-care' }, '가게에 올린 가격이나 조건과 달라요. 확정하기 전에 확인해 주세요.') : null,
    h('small', {}, LABEL[st]), btns.length ? h('div', { class: 'meet-card__b' }, ...btns) : null);
}
/** 대화 속 카드. 글에 적힌 손님이 정말 이 방 사람이고, 글쓴이가 둘 중 하나일 때만 */
export function orderCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const v = m.deleted ? null : m.content?.[ORDER] as { id?: unknown; who?: unknown } | null | undefined; if (!v || typeof v.id !== 'string' || typeof v.who !== 'string') return null;
  return [c.session.userId, ...others(r, c.session.userId)].includes(v.who) ? orderBox(c, r, v.id, v.who) : null;
}
