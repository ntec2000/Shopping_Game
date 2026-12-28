/** 매장 픽업 주문: 앱에서 고르고 결제는 매장에서 한다. 금액은 서버가 다시 계산한다. */
import { lead } from './tops-talk.ts';
import { TALK } from '../talk/flag.ts';
import '../orders.css';
import { api, ApiFailure, type Store } from '../api/index.ts';
import { fmtNum, fmtWon, h, set, toast, withBusy, tr, locale } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';
import type { MallOrder } from '../mall/api.ts';
import type { Shipping } from '../mall/ship.ts';

export interface Order { /** 테이블 QR 주문 */ table?: number | null; id: string; /** 쇼핑몰 주문이면 가게 번호 */ shopId?: string; storeId: string; storeName: string; summary: string; lines: { itemId: string; name: string; unit: number; qty: number; sum: number }[]; total: number; pickupAt: string | null; pickupCode: string | null; status: string; createdAt: string; shipping?: Shipping | null }
export const ORDER_STATUS: Record<string, string> = { placed: '매장 확인 중', accepted: '매장이 받았어요', ready: '준비됐어요', picked: '받아 갔어요', canceled: '취소됨', noshow: '찾아가지 않음', shipped: '배송 중', delivered: '배송 끝', returning: '반품 요청', exchanging: '교환 요청', returned: '반품 끝' };
const kst = new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
export const pickupText = (iso: string | null) => iso ? kst.format(new Date(iso)) : '';
/** datetime-local 칸에 넣는 한국 시각 (기기 시간대와 상관없이 매장 시각으로) */
export const kstInput = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 16);
const MIN = 60_000, MAX_QTY = 10;

/** 매장 화면의 장바구니. shortcut: 화면을 나가면 비워진다, 여러 매장을 한 번에 담게 되면 저장한다 */
export function orderSection(s: Store, again: () => void) {
  const qty = new Map<string, number>(), outs = new Map<string, () => void>();
  const el = h('section', { class: 'sheet od-cart', id: 'st-order', 'aria-label': '픽업 주문' });
  const when = h('input', { class: 'inp', type: 'datetime-local', step: 600 });
  const total = () => s.items.reduce((n, i) => n + i.price * (qty.get(i.id) ?? 0), 0);
  const change = (id: string, by: number) => {
    const n = Math.max(0, Math.min(MAX_QTY, (qty.get(id) ?? 0) + by));
    if (n) qty.set(id, n); else qty.delete(id);
    outs.get(id)?.(); draw();
  };
  const go = h('button', { type: 'button', class: 'btn btn--block btn--lg' }, '주문하기');
  go.addEventListener('click', () => void withBusy(go, async () => {
    const at = Date.parse(`${when.value}:00+09:00`), now = Date.now();
    if (!(at >= now + 30 * MIN && at <= now + 7 * 24 * 60 * MIN)) { toast('찾으러 갈 시각은 30분 뒤부터 7일 안으로 골라 주세요', 'err'); return; }
    try {
      await api.raw<Order>('POST', '/v1/orders', { storeId: s.id, lines: [...qty].map(([itemId, n]) => ({ itemId, qty: n })), expectTotal: total(), pickupAt: `${when.value}:00+09:00`, method: 'store' });
      toast('주문했어요. 매장이 확인하면 상태가 바뀌어요'); location.hash = '#/orders';
    } catch (e) { showError(e); if (e instanceof ApiFailure && e.code === 'PRICE_CHANGED') again(); }
  }));
  const body = h('div', { role: 'status' });
  const form = h('div', { class: 'od-form' }, h('label', { class: 'field' }, '찾으러 갈 시각 (한국 시각)', when), go, h('p', { class: 'muted' }, '앱에서는 돈을 받지 않아요. 매장에서 결제하고 받아 가세요.'));
  function draw() {
    const rows = s.items.filter((i) => qty.has(i.id));
    form.hidden = !rows.length;
    if (rows.length && !when.value) { const t = Date.now(), slot = (min: number) => kstInput(Math.ceil((t + min * MIN) / (10 * MIN)) * 10 * MIN); when.min = slot(40); when.value = slot(60); when.max = kstInput(t + 7 * 24 * 60 * MIN); }
    set(body, rows.length
      ? h('ul', { class: 'od-lines' }, ...rows.map((i) => h('li', {}, h('span', {}, `${i.name} × ${qty.get(i.id)}`), h('b', { class: 'num' }, fmtWon(i.price * qty.get(i.id)!)))), h('li', { class: 'od-total' }, h('span', {}, '합계'), h('b', { class: 'num' }, fmtWon(total()))))
      : h('p', { class: 'muted' }, '위 메뉴에서 + 를 누르면 여기에 담겨요.'));
  }
  set(el, h('div', { class: 'sheet__head' }, h('h2', {}, '픽업 주문'), h('a', { class: 'link', href: '#/orders' }, '내 주문')), body, form); draw();
  /** 메뉴 한 칸에 붙는 수량 버튼 */
  const stepper = (id: string, name: string) => {
    const out = h('b', { class: 'num', 'aria-live': 'polite' }, '0');
    const less = h('button', { type: 'button', class: 'od-q', 'aria-label': `${name} 하나 빼기`, disabled: true }, '−'), more = h('button', { type: 'button', class: 'od-q', 'aria-label': `${name} 하나 담기` }, '+');
    less.addEventListener('click', () => change(id, -1)); more.addEventListener('click', () => change(id, 1));
    outs.set(id, () => { const n = qty.get(id) ?? 0; out.textContent = String(n); less.disabled = n === 0; more.disabled = n >= MAX_QTY; });
    return h('div', { class: 'od-step' }, less, out, more);
  };
  return { el, stepper };
}

export const orderLines = (o: Order) => h('ul', { class: 'od-lines' }, ...o.lines.map((l) => h('li', {}, h('span', {}, `${l.name} × ${l.qty}`), h('b', { class: 'num' }, fmtWon(l.sum)))), h('li', { class: 'od-total' }, h('span', {}, o.shipping ? '가게에 낼 돈 (배송비 포함)' : '매장에서 낼 돈'), h('b', { class: 'num' }, fmtWon(o.total))));

/** 내 주문 */
export function ordersPage(): Page {
  const el = h('div', {});
  async function load() {
    set(el, loading(3));
    try {
      const { rows } = await api.raw<{ rows: Order[] }>('GET', '/v1/orders'), ship = rows.some((o) => o.shipping) ? (await import('../mall/ship-ui.ts')).shipView : null;
      set(el, TALK ? lead('주문한 배달·픽업 내역이에요. 배달과 예약은 예약·견적에서도 볼 수 있어요.') : null, rows.length ? null : h('div', { class: 'empty' }, h('h2', {}, '아직 주문이 없어요'), h('p', {}, '매장 메뉴에서 골라 담고 찾으러 갈 시각을 정하면 돼요.'), h('a', { class: 'btn', href: '#/stores' }, '매장 보기')),
        ...rows.map((o) => {
          const open = ['placed', 'accepted', 'ready'].includes(o.status);
          const cancel = h('button', { type: 'button', class: 'btn btn--ghost btn--block' }, '주문 취소');
          let sure = false;
          cancel.addEventListener('click', () => {
            if (!sure) { sure = true; cancel.textContent = tr('한 번 더 누르면 취소돼요'); return; }
            void withBusy(cancel, async () => { try { await api.raw('POST', `/v1/orders/${o.id}/cancel`, {}); toast('주문을 취소했어요'); } catch (e) { showError(e); } await load(); });
          });
          return h('section', { class: 'sheet', 'aria-label': `${o.storeName} 주문` },
            h('div', { class: 'sheet__head' }, h('h2', {}, h('a', { href: o.shopId ? `#/mall?shop=${encodeURIComponent(o.shopId)}` : `#/store/${o.storeId}` }, o.storeName)), h('span', { class: 'tag' }, ORDER_STATUS[o.status] ?? o.status)),
            ship && o.shipping ? ship('user', o as unknown as MallOrder, () => void load()) : o.table ? h('p', {}, tr('테이블 {0}번 주문 · 결제는 매장에서').replace('{0}', String(o.table))) : h('p', {}, `${pickupText(o.pickupAt)}에 찾으러 가기`),
            open && !o.shipping && !o.table ? h('p', { class: 'od-code' }, h('span', {}, '매장에 보여 줄 번호'), 'place' in o && o.place ? h('small', {}, String(o.place)) : null, h('b', { class: 'num' }, o.pickupCode ?? '')) : null,
            (o as { gift?: boolean }).gift ? h('p', {}, o.lines.map((l) => `${l.name} × ${l.qty}`).join(', ')) : orderLines(o),
            o.shopId && ['picked', 'delivered'].includes(o.status) && !(o as { gift?: boolean }).gift && featureOn('shopstamps') && featureOn('stamps') ? h('a', { class: 'btn btn--ghost btn--block', href: '#/stamps' }, '가게 도장판 보기') : null, o.shipping ? null : o.status === 'placed' || o.status === 'accepted' ? cancel : null);
        }), featureOn('mall') || featureOn('shopmall') ? null : h('p', { class: 'notice' }, '지금은 새 주문을 받지 않아요. 이미 한 주문은 여기에서 볼 수 있어요.'));
    } catch { set(el, retryView(() => void load())); }
  }
  void load();
  return { el, title: '내 주문' };
}

const NEXT: Record<string, [string, string][]> = { placed: [['accept', '주문 받기'], ['cancel', '거절']], accepted: [['ready', '준비 끝'], ['cancel', '취소']], ready: [['picked', '손님이 받아 감'], ['noshow', '오지 않음']] };
/** 사장님 화면의 주문 칸. 새 주문은 30초마다 확인한다 */
export function ownerOrders(call: <T>(method: 'GET' | 'POST', path: string, body?: unknown) => Promise<T>, fail: (e: unknown) => void) {
  const list = h('div', {}), count = h('span', { class: 'pill' }, ''), el = h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '픽업 주문'), count), list);
  let known = -1, stopped = false;
  async function load(quiet = false) {
    try {
      const { rows } = await call<{ rows: Order[] }>('GET', '/v1/owner/orders');
      if (stopped) return;
      const open = rows.filter((o) => NEXT[o.status]), fresh = rows.filter((o) => o.status === 'placed').length;
      if (known >= 0 && fresh > known) toast(`새 주문이 ${fmtNum(fresh - known)}건 들어왔어요`);
      known = fresh; count.textContent = tr(`진행 중 ${fmtNum(open.length)}건`);
      if (quiet && list.contains(document.activeElement)) return; // 누르려던 버튼이 바뀌지 않게
      set(list, open.length ? null : h('p', { class: 'muted' }, '진행 중인 주문이 없어요.'), ...open.map((o) => h('article', { class: 'od-owner' },
        h('p', { class: 'od-code' }, h('span', {}, `${ORDER_STATUS[o.status]} · ${pickupText(o.pickupAt)}`), h('b', { class: 'num' }, o.pickupCode ?? '')), orderLines(o),
        h('div', { class: 'cta-row' }, ...NEXT[o.status]!.map(([a, label], i) => {
          const b = h('button', { type: 'button', class: `btn${i ? ' btn--ghost' : ''}` }, label);
          b.addEventListener('click', () => { if (i && !confirm(`${o.pickupCode}번 주문: ${label}. 되돌릴 수 없어요.`)) return; void withBusy(b, async () => { try { await call('POST', `/v1/owner/orders/${o.id}/${a}`, {}); } catch (e) { fail(e); } b.blur(); await load(); }); });
          return b;
        })))));
    } catch (e) { if (!quiet) { set(list, h('p', { class: 'muted' }, '주문을 불러오지 못했어요.')); fail(e); } }
  }
  void load();
  const timer = window.setInterval(() => { if (!document.hidden) void load(true); }, 30_000);
  return { el, stop: () => { stopped = true; clearInterval(timer); } };
}
