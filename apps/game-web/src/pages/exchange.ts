import { TALK } from '../talk/flag.ts';
import { api, type Coupon, type ExchangeItem, type LinkCode, type RewardSummary } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { fmtClock, fmtNum, h, set, toast, withBusy, tr } from '../ui/dom.ts';
import { tearCoupon } from '../ui/coupon.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { everySecond, loading, retryView, showError } from './common.ts';

import { qrImg } from '../ui/qr.ts';
/** 포인트 → 할인권 교환 + 보관함 + 까까바 앱 연결 코드 */
export function exchangePage(): Page {
  const el = h('div', { class: 'xc' });
  let stop = () => {};

  async function load() {
    set(el, loading(3));
    try {
      const [items, sum, coupons] = await Promise.all([api.exchangeCatalog(), api.summary(), api.coupons()]);
      render(items, sum, coupons);
    } catch { set(el, retryView(load)); }
  }

  function render(items: ExchangeItem[], sum: RewardSummary, coupons: Coupon[]) {
    const main = items.find((i) => i.faceValueWon > 0)!;
    const lack = Math.max(0, main.costPoints - sum.points);
    const fresh = tearCoupon({
      faceValueWon: main.faceValueWon, sub: `${fmtNum(main.costPoints)}P로 교환 · 유효기간 ${main.validDays}일`,
      note: lack ? `${fmtNum(lack)}P 더 모으면 받을 수 있어요` : sum.linked ? '받으면 까까바 앱 쿠폰함에 바로 들어가요' : '받은 할인권은 보관함에 있다가, 까까바 앱과 연결하면 쿠폰함으로 옮겨져요',
      disabled: lack > 0, disabledLabel: '부족', getLabel: `${fmtNum(main.costPoints)}포인트로 할인권 받기`,
      onGet: async () => {
        try { const o = await api.exchange(main.id); haptic('success'); void refreshPoints(); setTimeout(() => void load(), 1600); return o.couponCode ?? null; }
        catch (e) { showError(e); return null; }
      },
    });
    const others = items.filter((i) => i.faceValueWon <= 0).map((it) => {
      const btn = h('button', { class: 'btn', type: 'button', disabled: sum.points < it.costPoints }, sum.points < it.costPoints ? '포인트 부족' : '교환');
      btn.addEventListener('click', () => withBusy(btn, async () => {
        try { await api.exchange(it.id); haptic('success'); toast(`${it.title}을 받았어요`); void refreshPoints(); void load(); } catch (e) { showError(e); }
      }));
      return h('div', { class: 'row' }, h('div', {}, h('p', { class: 'row__title' }, it.title), h('p', { class: 'row__meta num' }, `${fmtNum(it.costPoints)}P`)), btn);
    });
    set(el,
      h('section', { class: 'sheet xc__hero' },
        h('p', { class: 'xc__pts num' }, h('span', {}, '내 포인트'), h('b', {}, `${fmtNum(sum.points)}P`)),
        fresh),
      coupons.length ? h('section', { class: 'sheet', 'aria-labelledby': 'cb' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'cb' }, '내 할인권'), h('span', { class: 'muted num' }, `${coupons.length}장`)),
        h('ul', { class: 'cbox' }, ...coupons.map((c) => h('li', {},
          h('b', { class: 'num' }, `${fmtNum(c.faceValueWon)}원`),
          h('code', {}, c.code),
          h('span', { class: `tag${c.status === 'HELD' ? ' tag--pending' : ''}` }, c.status === 'HELD' ? '보관 중' : '앱에 발급됨'))))) : null,
      linkSection(sum),
      others.length ? h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '게임 아이템')), ...others) : null,
      h('p', { class: 'notice' }, '할인권은 까까바 앱에서 사용할 수 있어요. 포인트는 현금으로 바꿀 수 없어요.'));
  }

  function linkSection(sum: RewardSummary) {
    if (sum.linked) return h('section', { class: 'sheet link-ok' }, h('p', {}, h('b', {}, '까까바 앱과 연결됨'), ' 포인트와 할인권이 회원 계정에 쌓여요.'));
    stop(); const k = linkBox(() => void load()); stop = k.stop; return k.el;
  }

  void load();
  return { el, title: '할인권 교환', dispose: () => stop() };
}

/** 까까바 앱과 연결하는 코드 상자. 포인트 보내기 화면도 쓴다 */
export function linkBox(done: () => void): { el: HTMLElement; stop: () => void } {
  let stop = () => {};
  const box = h('div', { class: 'lk__code', 'aria-live': 'polite' });
  const btn = h('button', { class: 'btn btn--block', type: 'button' }, '연결 코드 받기');
  btn.addEventListener('click', () => withBusy(btn, async () => {
    try { show(await api.linkCode()); } catch (e) { showError(e); }
  }));
  const show = (c: LinkCode) => {
    if (c.linked || !c.code || !c.expiresAt) { done(); return; }
    const exp = Date.parse(c.expiresAt);
    const left = h('span', { class: 'num' });
    const tick = () => { const ms = exp - Date.now(); left.textContent = tr(ms > 0 ? `${fmtClock(ms)} 남음` : '만료됨 · 새 코드를 받아 주세요'); };
    tick(); stop(); stop = everySecond(tick);
    const copy = h('button', { class: 'btn btn--ghost', type: 'button' }, '복사');
    copy.addEventListener('click', () => { void navigator.clipboard?.writeText(c.code!).catch(() => {}); toast('연결 코드를 복사했어요'); });
    box.replaceChildren(h('code', { class: 'lk__big' }, c.code), h('div', { class: 'lk__row' }, left, copy),
      h('div', { class: 'lk__qr' }, qrImg(c.code, `연결 코드 ${c.code} QR`, 120), h('small', { class: 'muted' }, 'PC에서 보고 있다면 휴대폰 카메라로 찍어 코드를 복사할 수 있어요. 까까바 앱에는 QR 읽기 기능이 없어서 코드는 직접 붙여 넣어 주세요.')));
    btn.textContent = tr('새 코드 받기');
  };
  const el = h('section', { class: 'sheet lk', 'aria-labelledby': 'lk' },
    h('div', { class: 'sheet__head' }, h('h2', { id: 'lk' }, '까까바 앱과 연결')),
    h('ol', { class: 'lk__steps' },
      h('li', {}, '아래에서 연결 코드를 받아요 (10분 동안 유효).'),
      h('li', {}, '까까바 앱에 로그인한 뒤 내 정보 → 게임 포인트 연결에 코드를 입력해요.'),
      h('li', {}, TALK ? '연결되면 이 화면에서 포인트를 보낼 수 있어요.' : '연결되면 포인트와 보관 중인 할인권이 내 회원 계정으로 옮겨져요.')),
    box, btn,
    TALK ? null : h('p', { class: 'muted' }, '연결하기 전에는 포인트가 이 기기에 저장돼요. 앱을 지우거나 기기를 바꾸기 전에 연결해 주세요.'));
  return { el, stop: () => stop() };
}
