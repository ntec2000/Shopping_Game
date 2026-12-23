import { play } from '../ui/sfx.ts';
import { api, type FunStatus, type Store } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { fmtNum, h, prefersReducedMotion, toast, withBusy, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { storePromoCard } from '../ui/storecard.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';
import { loadStores, productArt } from './play.ts';

/** 매장 잭팟: 오늘의 매장 상품 6개가 도는 3줄 슬롯. 무료, 하루 횟수 제한, 포인트만 (돈·포인트를 걸지 않음) */
export function jackpotPage(): Page {
  const el = h('div', {});
  async function load() {
    el.replaceChildren(loading(2));
    try {
      const [st, cat] = await Promise.all([api.fun(), loadStores()]);
      el.replaceChildren(machine(st, cat.stores));
    } catch { el.replaceChildren(retryView(load)); }
  }

  function machine(st: FunStatus, all: Store[]) {
    const j = st.jackpot!;
    const stores = j.stores.map((id) => all.find((s) => s.id === id)).filter((s): s is Store => !!s);
    const sym = (i: number) => { const s = stores[i]!; const it = s.items[0]!; return h('div', { class: 'jp__sym' }, productArt(it, s.hue, 'jp__art'), h('span', { class: 'jp__lbl' }, s.name)); };
    // 줄마다 상품 띠: 같은 6개를 여러 번 이어 붙여 돌리고, 결과 칸에서 멈춘다
    const LOOPS = 6;
    const strips = [0, 1, 2].map(() => h('div', { class: 'jp__strip' }, ...Array.from({ length: stores.length * LOOPS }, (_, k) => sym(k % stores.length))));
    const reels = strips.map((s) => h('div', { class: 'jp__reel' }, s));
    let spins = j.spins;
    const left = h('b', { class: 'num' }, '');
    const paintLeft = () => { left.textContent = `${Math.max(0, j.dailySpins - spins)}`; };
    paintLeft();
    const msg = h('p', { class: 'jp__msg', 'aria-live': 'polite' }, '같은 상품 3개가 한 줄이면 성공');
    const lever = h('button', { class: 'jp__lever', type: 'button', 'aria-label': '상품 맞추기 돌리기' }, h('span', {}));
    const btn = h('button', { class: 'btn btn--block btn--lg jp__go', type: 'button' }, 'SPIN');
    const lights = h('div', { class: 'jp__lights', 'aria-hidden': 'true' }, ...Array.from({ length: 14 }, () => h('i', {})));
    const box = h('div', { class: 'jp' },
      h('div', { class: 'jp__top' }, h('span', { class: 'jp__title' }, 'JACKPOT'), lights),
      h('div', { class: 'jp__window' }, ...reels, h('i', { class: 'jp__line', 'aria-hidden': 'true' })),
      h('div', { class: 'jp__pay num' },
        h('span', {}, `3개 ${fmtNum(j.pays.three)}P`), h('span', {}, `2개 ${fmtNum(j.pays.two)}P`), h('span', {}, `꽝 ${fmtNum(j.pays.none)}P`)),
      lever);
    const set = (i: number, idx: number, ms: number) => {
      const strip = strips[i]!, hgt = (strip.firstElementChild as HTMLElement).offsetHeight;
      const pos = stores.length * (LOOPS - 1) + idx; // 마지막 바퀴에서 결과 칸
      strip.style.transition = ms ? `transform ${ms}ms cubic-bezier(.15,.75,.2,1)` : 'none';
      strip.style.transform = `translateY(${-pos * hgt}px)`;
    };
    const reset = (i: number, cur: number) => { const strip = strips[i]!, hgt = (strip.firstElementChild as HTMLElement).offsetHeight; strip.style.transition = 'none'; strip.style.transform = `translateY(${-cur * hgt}px)`; void strip.offsetHeight; };
    let cur = [0, 1, 2];
    requestAnimationFrame(() => cur.forEach((c, i) => reset(i, c)));
    const spin = () => withBusy(btn, async () => {
      if (spins >= j.dailySpins) { toast('오늘 상품 맞추기는 다 했어요. 내일 다시 와요'); return; }
      lever.classList.remove('is-pull'); void lever.offsetWidth; lever.classList.add('is-pull');
      try {
        const r = await api.jackpot();
        spins = r.spins; paintLeft();
        box.classList.remove('is-win', 'is-big');
        const fast = prefersReducedMotion();
        r.reels.forEach((idx, i) => { reset(i, cur[i]!); set(i, idx, fast ? 0 : 1400 + i * 500); });
        cur = r.reels.slice();
        await new Promise((res) => setTimeout(res, fast ? 0 : 1400 + 2 * 500 + 100));
        haptic(r.match >= 2 ? 'success' : 'light', false); play(r.match === 3 ? 'win' : r.match === 2 ? 'coin' : 'lose');
        if (r.match === 3) box.classList.add('is-win', 'is-big'); else if (r.match === 2) box.classList.add('is-win');
        msg.textContent = tr(r.match === 3 ? `🎉 3개 맞춤! ${fmtNum(r.prize)}P` : r.match === 2 ? `2개 맞춤! ${fmtNum(r.prize)}P` : `아깝다! 참가 ${fmtNum(r.prize)}P`);
        if (r.limited) msg.textContent += ` (오늘 한도로 ${fmtNum(r.credited)}P)`;
        void refreshPoints(r.points);
        if (r.match === 3) { const s = stores[r.reels[0]!]; if (s) setTimeout(() => openModal(storePromoCard(s, { badge: `3개 맞춤 ${fmtNum(r.prize)}P` }), { label: `${s.name} 매장 안내` }), 600); }
      } catch (e) { showError(e); }
    });
    btn.addEventListener('click', () => void spin());
    lever.addEventListener('click', () => void spin());
    return h('section', { class: 'sheet jp-wrap', 'aria-labelledby': 'jp-t' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'jp-t' }, '오늘의 상품 맞추기'), h('span', { class: 'muted num' }, '남은 횟수 ', left)),
      box, msg, btn,
      h('p', { class: 'notice' }, `무료로 하루 ${j.dailySpins}번 돌릴 수 있어요. 돈이나 포인트를 걸지 않고, 받은 포인트는 하루 적립 한도 안에서 쌓여요.`));
  }
  void load();
  return { el, title: '상품 맞추기' };
}
