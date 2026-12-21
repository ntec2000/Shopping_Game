/** 라이브를 보면서 하는 경매: 진행자가 물건을 올리고, 보는 사람은 큰 단추 하나로 부른다. 입찰에 포인트나 돈을 받지 않는다 */
import { api } from '../api/index.ts';
import { choosePhotos, inp } from '../mall/editor.ts';
import { photoSrc } from '../mall/view.ts';
import { fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { bidNow, leftSec, LIVE_BID, wonOf, type BidRef, type BidState } from './live-bid-data.ts';
import type { Live } from './p2p/live.ts';
import { actBtn, message, txnId } from './session.ts';
import type { MatrixClient, Room } from './matrix.ts';

const path = (b: BidRef, end = '') => `/v1/live-auctions/${encodeURIComponent(b.id)}${end}`, won = (n: number) => tr(`${fmtNum(n)}원`);
/** 물건 올리기 (승인된 가게 주인만. 서버가 확인한다) */
export function newBid(c: MatrixClient, r: Room, lv: Live) {
  let image = ''; const title = inp('물건 이름', '', { maxlength: 40 }), start = inp('시작하는 값 (원)', '', { inputmode: 'numeric' }), step = inp('한 번에 올릴 값 (원)', '1000', { inputmode: 'numeric' }), pic = h('img', { class: 'live-bid__pic', alt: '', hidden: true });
  const time = h('select', { class: 'inp', 'aria-label': '시간' }, ...[[60, '1분'], [180, '3분'], [300, '5분'], [600, '10분']].map(([v, t]) => h('option', { value: v }, t)));
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '경매 물건 올리기'), title, pic, actBtn('사진 고르기', 'btn--ghost', async () => choosePhotos(false, ([s]) => { if (s) { image = s; pic.src = photoSrc(s); pic.hidden = false; } })), h('label', { class: 'field' }, '시작하는 값 (원)', start), h('label', { class: 'field' }, '한 번에 올릴 값 (원)', step), h('label', { class: 'field' }, '시간', time),
    h('p', { class: 'muted' }, '낙찰되면 내 가게에 결제 대기 주문이 생겨요. 끝나기 10초 안에 새 값이 나오면 10초 늘어나요.'),
    actBtn('경매 시작', 'btn--block', async () => {
      const startPrice = wonOf(start.value), by = wonOf(step.value); if (!title.value.trim()) throw new Error('물건 이름을 적어 주세요.'); if (!startPrice || !by) throw new Error('값을 숫자로 적어 주세요.');
      const made = await api.raw<{ id: string; key: string }>('POST', '/v1/live-auctions', { title: title.value.trim(), image, startPrice, step: by, seconds: Number(time.value) });
      const ref: BidRef = { live: lv.info.id, id: String(made.id), key: made.key, title: title.value.trim() };
      await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: tr(`라이브 경매: ${ref.title}`), [LIVE_BID]: ref }, txnId()); m.close();
    })), { label: '경매 물건 올리기' });
}

/** 라이브 화면 안의 경매 칸. 1초마다 서버에 묻고, 끝나면 멈춘다 */
export function bidPanel(room: () => Room, lv: Live) {
  const el = h('section', { class: 'live-bid', 'aria-label': '라이브 경매', hidden: true }), name = h('b'), price = h('strong', { class: 'num' }), left = h('span', { class: 'num' }), who = h('p', { 'aria-live': 'polite' }), box = h('div', { class: 'live-bid__do' }); set(el, h('div', {}, name, left), h('div', {}, price, who), box);
  let ref: BidRef | null = null, s: BidState | null = null, seen = 0, busy = false, done = '', bad = 0, drawn = '';
  const take = (x: BidState) => { s = x; seen = Date.now(); if (x.state !== 'open') done = ref!.id; draw(); };
  const ask = async () => { if (busy || !ref || done === ref.id) return; busy = true; const at = ref; try { const x = await api.raw<BidState>('GET', `${path(at)}?key=${encodeURIComponent(at.key)}`); if (ref === at) { bad = 0; take(x); } } catch (e) { if (ref === at && ++bad === 5) { done = at.id; who.textContent = message(e); } } finally { busy = false; } };
  const act = (end: string, body: object = {}) => async () => { const at = ref!; try { await api.raw('POST', path(at, end), { key: at.key, ...body }); } finally { await ask(); } };
  const draw = () => {
    if (!ref || !s) return; const n = leftSec(s, seen, Date.now()), top = s.last[0], host = lv.can().host; name.replaceChildren(raw(ref.title)); price.textContent = won(s.price); left.textContent = s.state === 'open' ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : tr('끝났어요'); left.classList.toggle('is-hot', s.state === 'open' && n <= 10);
    who.replaceChildren(s.state === 'canceled' ? tr('취소한 경매예요') : s.mine ? tr(s.state === 'open' ? '지금 내가 1등이에요' : '내가 낙찰받았어요. 가게와 톡으로 이어 가세요.') : top ? raw(`${top.nick} · ${tr(`${s.bidders}명 참여`)}`) : tr('아직 부른 사람이 없어요'));
    const key = [ref.id, s.state, s.next, s.mine, host, !!top].join(); if (key === drawn) return; drawn = key;
    set(box, s.state !== 'open' ? null : host ? h('div', { class: 'club-row' }, actBtn('지금 끝내기', 'btn--sm', act('/close')), top ? null : actBtn('경매 취소', 'btn--ghost btn--sm', act('/cancel'))) : actBtn(s.mine ? '내가 1등이에요' : `${fmtNum(s.next)}원 부르기`, 'btn--block', async () => { if (s!.mine) { toast('이미 1등이에요.'); return; } await act('/bids', { price: s!.next })(); }));
  };
  const look = () => { const b = bidNow(room().msgs, lv.info.id, (u) => lv.can(u).host); if (b && b.id !== ref?.id) { ref = b; s = null; bad = 0; el.hidden = false; void ask(); } };
  const timer = setInterval(() => { if (!document.hidden) void ask(); draw(); }, 1000); look();
  return { el, look, stop: () => clearInterval(timer) };
}
