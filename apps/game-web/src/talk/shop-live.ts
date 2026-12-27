/** 서버가 세는 특가와 예약 자리의 화면 (shop-server.ts). 서버가 켜 주지 않으면 쓰이지 않는다 */
import { fmtWon, h, raw, set, toast, tr } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import { action, dialog, field, link } from '../pages/club.ts';
import { newBook, offOf, SHOP_IN, type Book, type Deal, type Goods, type Shop } from './app/shop.ts';
import { onServer, slotLeft, slotSpan, slotTimes, type Slot } from './app/shop-sync.ts';
import { KitError } from './kit/errors.ts';
import { sharedOf, type MatrixClient, type Room } from './matrix.ts';
import { allOrders, forInput, numOf, whenText } from './shop-order.ts';
import { deal, dealAct, orderDeal, putSlot, slots, type Live } from './shop-server.ts';

interface View { id: string; name: string; owner: string; shop: Shop; room?: Room }
const num = (v: string, max = 3) => h('input', { class: 'inp', inputmode: 'numeric', maxlength: max, value: v });
const row = (k: string, el: HTMLElement) => h('label', { class: 'field sh-field' }, k, el);
export const live = (d: Deal) => onServer(d.id) && featureOn('shopdeals');
/** 마감했지만 참여한 사람이 주문할 수 있는 공동구매. 이레 동안 보인다 */
export const ended = (s: Shop, now: number) => s.deals.filter((d) => d.goal && live(d) && d.until <= now && d.until > now - 7 * 86_400_000);

/** 수량과 참여자를 서버가 세는 특가 카드 */
export function liveDeal(c: MatrixClient, v: View, d: Deal, on: { follow: () => unknown; book: (x: Live) => void; send: (b: Book) => Promise<unknown>; owner: (HTMLElement | null)[] }): HTMLElement {
  const li = h('li', { class: 'sh-deal', 'aria-busy': 'true' }), mine = v.owner === c.session.userId, r = v.room;
  const act = async (go: () => Promise<Live>, say: string) => { draw(await go()); toast(say); };
  const joinForm = () => { const qty = num('1', 2); dialog('공동구매 참여하기', [h('p', {}, h('b', {}, raw(d.title))), row('수량', qty), h('p', { class: 'muted' }, '지금은 돈을 내지 않아요. 마감하면 정해진 값으로 주문할 수 있어요. 참여한 사람 수는 모두에게 보여요.')], async () => {
    const n = numOf(qty); if (!(n >= 1 && n <= 20)) throw new KitError('invalid', '수량은 1개부터 20개까지예요.'); const x = await dealAct(d.id, 'join', n);
    await c.setShared(r!, SHOP_IN, d.id, { ok: true }).catch(() => {}); /* 얼굴과 단톡방 초대에만 쓴다 */ draw(x); toast('참여했어요. 마감하면 주문할 수 있어요.'); }); };
  const orderForm = (x: Live) => { const at = h('input', { class: 'inp', type: 'datetime-local', min: forInput(Date.now()), value: forInput(Date.now() + 3_600_000) }); dialog('공동구매 주문하기', [h('p', {}, h('b', {}, raw(d.title)), raw(' '), `${x.mine}개`), row('언제 가지러 가나요?', at), h('p', {}, '가게에서 낼 돈 ', h('b', {}, fmtWon(x.now * x.mine)))], async () => {
    const b = newBook({ shop: v.id, shopName: v.name, title: d.title, unit: x.now, qty: x.mine, start: new Date(at.value).getTime(), way: 'pickup', deal: d.id, group: '', save: (x.was - x.now) * x.mine }, Date.now());
    await on.send({ ...b, oid: await orderDeal(v.shop.sid!, d.id) }); toast('주문을 보냈어요.'); }); };
  const draw = (x: Live) => {
    li.removeAttribute('aria-busy'); const open = x.state === 'open', ordered = allOrders(c).some((o) => o.who === c.session.userId && o.mine.order === 'book' && o.mine.deal === d.id);
    if (!open && !x.mine) { li.remove(); return; }
    set(li, h('div', { class: 'sh-deal__h' }, h('b', {}, d.goal ? '공동구매' : '오늘의 특가'), h('span', {}, raw(whenText(x.until)), ' 마감')), h('b', {}, raw(d.title)), h('p', { class: 'sh-price' }, h('em', {}, `${offOf({ ...d, now: x.now })}%`), h('b', {}, fmtWon(x.now)), h('s', {}, fmtWon(d.was))),
      d.goal ? h('div', {}, h('div', { class: 'sh-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.min(100, x.joined / x.goal * 100)}%` })), h('small', {}, `${x.goal}명 가운데 ${x.joined}명 참여`), open && x.next ? h('small', { class: 'sh-more' }, raw(' '), tr('{0}명 더 모이면 {1}').replace('{0}', String(x.next.goal - x.joined)).replace('{1}', fmtWon(x.next.now))) : null) : h('small', { class: 'sh-more' }, x.left ? `남은 수량 ${x.left}개` : '모두 나갔어요'),
      ...(mine ? on.owner : !d.goal ? [x.mine ? h('p', { class: 'muted' }, '이미 예약한 특가예요.') : x.left ? action(d.way === 'pickup' ? '픽업 예약' : '방문 예약', async () => on.book(x), '') : null]
        : x.state === 'failed' ? [h('p', { class: 'muted' }, '사람이 다 모이지 않아 열리지 않았어요. 낼 돈은 없어요.')]
          : !open ? [ordered ? link('주문 보기', '#/bookings') : action('주문하기', async () => orderForm(x), '')]
            : x.mine ? [h('p', { class: 'muted' }, `참여했어요. ${x.mine}개를 마감 때 값으로 주문할 수 있어요.`), action('참여 취소', async () => { await act(() => dealAct(d.id, 'leave'), '참여를 취소했어요.'); if (r && sharedOf(r, SHOP_IN).some((e) => e.sender === c.session.userId && e.state_key === d.id)) await c.setShared(r, SHOP_IN, d.id, null); })]
              : [r ? action('참여하기', async () => joinForm(), '') : action('단골이 되고 참여하기', async () => { on.follow(); }, '')]));
  };
  const load = () => deal(d.id).then(draw, () => set(li, h('b', {}, raw(d.title)), h('p', { role: 'alert' }, '남은 수량을 불러오지 못했어요.'), action('다시 시도', async () => { await load(); }))); void load(); return li;
}

/** 고른 날짜에 남은 자리. 자리를 열어 두지 않은 상품이면 아무것도 보이지 않는다 */
export function slotNote(sid: string | undefined, name: string, now: () => Parameters<typeof slotSpan>[0], watch: HTMLElement[]): HTMLElement {
  const box = h('p', { class: 'sh-say', role: 'status', hidden: true }); if (!sid || !featureOn('slots')) return box;
  void slots(sid, name).then((l) => {
    if (!l.length) return; const days = [...new Set(l.filter((s) => s.left > 0 && s.at + (s.unit === 'hour' ? 0 : 86_400_000) > Date.now()).map((s) => new Date(s.at + 9 * 3_600_000).toISOString().slice(5, 10).replace('-', '/')))].slice(0, 7);
    const draw = () => { const s = slotSpan(now()), n = s && Number.isFinite(s.at) ? slotLeft(l, s) : 0; set(box, n ? h('b', {}, `남은 자리 ${n}개`) : h('b', {}, '그때는 남은 자리가 없어요.'), !n && days.length ? h('span', {}, raw(' '), '자리가 있는 날', raw(`: ${days.join(', ')}`)) : null); };
    box.hidden = false; for (const el of watch) el.addEventListener('input', draw); draw();
  }, () => {}); return box;
}
/** 사장님: 날짜마다 받을 자리 수 */
export function slotForm(sid: string, g: Goods) {
  const unit: Slot['unit'] = g.kind === 'stay' ? 'night' : g.kind === 'car' ? 'day' : 'hour', day = (n: number) => forInput(Date.now() + n * 86_400_000).slice(0, 10), from = h('input', { class: 'inp', type: 'date', min: day(0), value: day(0) }), to = h('input', { class: 'inp', type: 'date', min: day(0), value: day(6) }), h1 = num('11', 2), h2 = num('20', 2), cap = field('', 5), had = h('p', { class: 'muted', role: 'status' }); cap.inputMode = 'numeric'; cap.value = '1';
  void slots(sid, g.name).then((l) => set(had, l.length ? `열어 둔 자리 ${l.reduce((a, s) => a + s.capacity, 0)}개 가운데 ${l.reduce((a, s) => a + s.left, 0)}개가 남았어요.` : '아직 자리를 열지 않았어요. 열기 전에는 예약을 개수 제한 없이 받아요.'), () => set(had, '열어 둔 자리를 불러오지 못했어요.'));
  dialog('받을 자리 정하기', [h('p', {}, h('b', {}, raw(g.name))), had, h('div', { class: 'sh-two' }, row('첫날', from), row('마지막 날', to)), unit === 'hour' ? h('div', { class: 'sh-two' }, row('여는 시각 (0~23)', h1), row('닫는 시각 (1~24)', h2)) : null, row(unit === 'night' ? '하룻밤에 받을 방 수' : unit === 'day' ? '하루에 빌려줄 수' : '한 시간에 받을 사람 수', cap),
    h('p', { class: 'muted' }, '같은 때에 자리가 다 차면 예약을 더 받지 않아요. 한 번 열면 열어 둔 날짜에만 예약돼요. 0으로 적으면 그날은 받지 않아요.')].filter((x) => x !== null), async () => {
    const n = numOf(cap), a = numOf(h1), b = numOf(h2); if (!(n >= 0 && n <= 1000) || (unit === 'hour' && !(a >= 0 && a < b && b <= 24))) throw new KitError('invalid', '시각과 자리 수를 다시 확인해 주세요.');
    const list = slotTimes(unit, from.value, to.value, a, b).filter((t) => t + (unit === 'hour' ? 0 : 86_400_000) > Date.now()); if (!list.length) throw new KitError('invalid', '날짜를 다시 확인해 주세요.'); if (list.length > 200) throw new KitError('limit', '한 번에 200칸까지 열 수 있어요. 날짜를 나누어 주세요.');
    let done = 0; try { for (const t of list) { await putSlot(sid, g.name, unit, t, n); done++; } } catch (e) { throw done ? new KitError('wait', `${list.length}칸 가운데 ${done}칸만 바꿨어요. 이미 받은 예약보다 적게 줄일 수는 없어요.`) : e; } toast('받을 자리를 정했어요.');
  });
}
export const canSlot = (g: Goods) => featureOn('slots') && !g.house && (g.kind === 'booking' || g.kind === 'stay' || g.kind === 'car' || g.kind === 'food');
