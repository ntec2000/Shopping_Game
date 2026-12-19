/**
 * 경품 응모 (#/prize): 매장을 고르면 그 매장 경품(시식권·상품교환권·할인권·상품 사진)이 돌림판에 나온다.
 * 무료 응모 · 매장마다 하루 1번 · 돈·포인트를 쓰지 않음. 결과는 서버 추첨, 돌리기·활쏘기는 결과를 보여 주는 연출.
 * 당첨 쿠폰은 '내 지갑'에 들어가고, 매장에서 QR(또는 코드)로 사용 처리하면 지갑에서 빠진다.
 */
import { api, type Store } from '../api/index.ts';
import type { PrizeDraw, PrizeWheel, WalletCoupon } from '../api/prize-mock.ts';
import { h, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { prizeWheel } from '../ui/prizewheel.ts';
import { qrImg } from '../ui/qr.ts';
import { play } from '../ui/sfx.ts';
import { storePromoCard } from '../ui/storecard.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';
import { loadStores } from './play.ts';

const KIND_IC: Record<string, string> = { taste: '🍽️', item: '🎁', voucher: '🎟️', discount: '💸', miss: '·' };
const ownerUrl = (code: string) => new URL(`#/owner?redeem=${code}`, location.href.split('#')[0]).toString();

/** 쿠폰 보여 주기: 큰 QR + 코드. 사장님이 휴대폰 카메라로 찍으면 사장님 화면에 코드가 채워진다 */
export function showCoupon(c: WalletCoupon, onUsed?: () => void) {
  const test = api.mode === 'mock' ? h('button', { type: 'button', class: 'btn btn--line btn--block' }, '매장에서 사용 처리 (시험)') : null;
  const m = openModal(h('div', { class: 'wl-qr' },
    h('h2', { class: 'x-h' }, c.title), h('p', { class: 'muted' }, `${c.storeName} · ${c.validUntil}까지`),
    qrImg(ownerUrl(c.code), `${c.title} 쿠폰 QR`, 220), h('b', { class: 'wl-code' }, c.code),
    h('p', { class: 'lx-fine' }, '매장 직원에게 이 화면을 보여 주세요. 사용 처리되면 지갑에서 사라져요.'), test), { label: `${c.title} 쿠폰` });
  test?.addEventListener('click', async () => { try { await api.raw('POST', '/v1/wallet/test-redeem', { code: c.code }); toast('사용 처리했어요'); m.close(); onUsed?.(); } catch (e) { showError(e); } });
}

export function prizePage(): Page {
  let tab = new URLSearchParams(location.hash.split('?')[1] ?? '').get('tab') === 'wallet' ? 'wallet' : 'wheel';
  const body = h('div', {});
  let wheel: ReturnType<typeof prizeWheel> | null = null;
  let stores: Store[] = [], cur = '';
  const tabs = h('div', { class: 'lx-tabs', role: 'tablist', 'aria-label': '경품' }, ...([['wheel', '경품 돌림판'], ['wallet', '내 지갑']] as const).map(([k, t]) => {
    const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab) }, t);
    b.addEventListener('click', () => { tab = k; tabs.querySelectorAll('button').forEach((x) => x.setAttribute('aria-selected', String(x === b))); history.replaceState(null, '', `#/prize?tab=${k}`); play('tap'); void paint(); });
    return b; }));

  async function paint() {
    wheel?.dispose(); wheel = null;
    body.replaceChildren(loading(1));
    try { if (tab === 'wallet') await walletView(); else await wheelView(); }
    catch (e) { const code = (e as { status?: number }).status; body.replaceChildren(code === 404 || code === 403 ? h('section', { class: 'sheet' }, h('h2', { class: 'x-h' }, '경품 응모는 곧 열려요'), h('p', { class: 'muted' }, '매장 경품이 준비되면 여기서 무료로 응모할 수 있어요.')) : retryView(paint)); }
  }

  async function walletView() {
    const { coupons } = await api.raw<{ coupons: WalletCoupon[] }>('GET', '/v1/wallet');
    body.replaceChildren(coupons.length
      ? h('ul', { class: 'wl-list' }, ...coupons.map((c) => { const b = h('button', { type: 'button', class: 'wl-item' },
          c.img ? h('img', { src: `./${c.img}`, alt: '' }) : h('span', { class: 'wl-ic', 'aria-hidden': 'true' }, KIND_IC[c.kind] ?? '🎟️'),
          h('span', {}, h('b', {}, c.title), h('small', {}, `${c.storeName} · ${c.validUntil}까지`)), h('span', { class: 'pill' }, 'QR'));
        b.addEventListener('click', () => showCoupon(c, () => void paint())); return h('li', {}, b); }))
      : h('p', { class: 'muted' }, '아직 쿠폰이 없어요. 경품 돌림판에서 무료로 응모해 보세요.'),
      h('p', { class: 'lx-fine' }, '쿠폰은 유효기간이 지나면 사라져요. 현금으로 바꿀 수 없어요.'));
  }

  async function wheelView() {
    if (!stores.length) stores = (await loadStores()).stores;
    cur ||= stores[0]?.id ?? '';
    const w = await api.raw<PrizeWheel>('GET', `/v1/prize/wheel?store=${encodeURIComponent(cur)}`);
    const store = stores.find((s) => s.id === cur)!;
    wheel = prizeWheel(w.slices);
    const msg = h('p', { class: 'gx-msg', 'aria-live': 'polite' }, w.entered ? '이 매장은 오늘 응모했어요. 다른 매장을 골라 보세요' : '돌리거나 활을 쏘아 응모해요');
    const chips = h('div', { class: 'pz-stores', role: 'group', 'aria-label': '매장 고르기' }, ...stores.map((s) => {
      const b = h('button', { type: 'button', 'aria-pressed': String(s.id === cur) }, s.name); b.addEventListener('click', () => { cur = s.id; play('tap'); void paint(); }); return b; }));
    const go = async (mode: 'spin' | 'bow', btn: HTMLButtonElement) => {
      if (!wheel) return; btns.forEach((x) => (x.disabled = true));
      try {
        const r = await api.raw<PrizeDraw>('POST', '/v1/prize/draw', { storeId: cur, mode });
        const i = w.slices.findIndex((s) => s.id === r.sliceId);
        msg.textContent = tr(mode === 'bow' ? '활시위를 당겨요…' : '두근두근…'); play(mode === 'bow' ? 'whoosh' : 'spin');
        await (mode === 'bow' ? wheel.shoot(i) : wheel.spinTo(i)); play(r.win ? 'win' : 'lose');
        msg.textContent = tr(r.win ? `당첨! ${r.coupon!.title} · 내 지갑에 넣었어요` : '꽝! 내일 또 응모해요');
        openModal(h('div', {}, r.coupon ? h('div', { class: 'wl-qr' }, h('p', { class: 'x-hero__k' }, 'WIN'), h('h2', { class: 'x-h' }, r.coupon.title), h('p', { class: 'muted' }, '내 지갑에 넣었어요. 매장에서 QR을 보여 주세요.')) : h('p', { class: 'x-h' }, '아쉬워요, 꽝!'),
          storePromoCard(store, { badge: r.win ? '당첨 매장' : '오늘의 매장' })), { label: r.win ? '당첨' : '꽝' });
      } catch (e) { showError(e); btns.forEach((x) => (x.disabled = false)); void btn; }
    };
    const spinB = h('button', { type: 'button', class: 'btn btn--lg' }, '돌림판 돌리기') as HTMLButtonElement;
    const bowB = h('button', { type: 'button', class: 'btn btn--line btn--lg' }, '🏹 활 쏘기') as HTMLButtonElement;
    const btns = [spinB, bowB];
    spinB.addEventListener('click', () => void go('spin', spinB)); bowB.addEventListener('click', () => void go('bow', bowB));
    if (w.entered) btns.forEach((x) => (x.disabled = true));
    const legend = h('p', { class: 'pz-legend' }, ...([['#d8f34e', '시식권'], ['#7950EA', '상품'], ['#ffc531', '상품교환권'], ['#30d1b4', '할인권'], ['#ececea', '꽝']] as const).map(([c, t]) => { const i = h('i', {}); i.style.background = c; return h('span', {}, i, t); }));
    body.replaceChildren(chips, h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, store.name), h('span', { class: 'muted' }, w.plan)),
      wheel.el, legend, msg, h('div', { class: 'lx-ctl' }, spinB, bowB),
      h('p', { class: 'lx-fine' }, '무료 응모예요. 매장마다 하루 한 번, 돈이나 포인트를 쓰지 않아요. 결과는 추첨으로 정해지고 돌리기·활쏘기는 결과를 보여 주는 연출이에요. 칸이 클수록 잘 나와요.')));
  }

  void paint();
  const el = h('div', {}, h('section', { class: 'x-hero x-hero--slim' }, h('p', { class: 'x-hero__k' }, 'FREE LUCKY DRAW'), h('h2', { class: 'x-hero__t' }, '경품 ', h('em', { style: 'display:inline' }, '응모')),
    h('p', { class: 'x-hero__note' }, '동네 매장 시식권·상품교환권을 무료로 응모해요')), tabs, body);
  return { el, title: '경품 응모', dispose: () => wheel?.dispose() };
}
