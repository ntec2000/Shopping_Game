import { play } from '../ui/sfx.ts';
import { api, type FunStatus, type Store } from '../api/index.ts';
import { openModal } from '../ui/modal.ts';
import { storePromoCard } from '../ui/storecard.ts';
import { loadStores } from './play.ts';
import { haptic } from '../bridge.ts';
import { fmtNum, h, toast, withBusy, tr } from '../ui/dom.ts';
import { giftBox } from '../ui/giftbox.ts';
import { prizeWheel } from '../ui/prizewheel.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';

/** 오늘의 룰렛·깜짝 선물 상자 (하루 한 번씩, 무료) */
export function funPage(): Page {
  const el = h('div', {});
  async function load() {
    el.replaceChildren(loading(2));
    try { const [st, cat] = await Promise.all([api.fun(), loadStores()]); el.replaceChildren(roulette(st, cat.stores), gift(st, cat.stores), h('p', { class: 'notice' }, '무료로 하루 한 번씩 할 수 있어요. 포인트만 받으며 돈을 걸지 않아요.')); }
    catch { el.replaceChildren(retryView(load)); }
  }

  function roulette(st: FunStatus, cat: Store[]) {
    const r = st.roulette, stores = (r.stores ?? []).map((id) => cat.find((x) => x.id === id)).filter((x): x is Store => !!x);
    // 상품 룰렛: 칸마다 그 매장의 실제 상품 하나(무작위)를 사진·이름으로 보여 준다
    const picks = r.segments.map((_, i) => { const s = stores[i] ?? cat[i % Math.max(1, cat.length)]; const it = s?.items[Math.floor(Math.random() * (s?.items.length || 1))]; return { s, it }; });
    const wheel = prizeWheel(r.segments.map((v, i) => ({ id: String(i), kind: i % 2 ? 'item' : 'taste', label: `${picks[i]!.it?.name ?? '상품'} ${fmtNum(v)}P`, img: picks[i]!.it?.img ?? null, weight: 1 })));
    const showStore = (slot: number, prize: number) => { const { s, it } = picks[slot] ?? {}; if (s) openModal(storePromoCard(s, { badge: `${it?.name ?? ''} · ${fmtNum(prize)}P 당첨` }), { label: `${s.name} 매장 안내` }); };
    const msg = h('p', { class: 'fun__msg', 'aria-live': 'polite' }, r.done ? `오늘 ${fmtNum(r.prize ?? 0)}P를 받았어요` : '한 번 돌려 보세요');
    const btn = h('button', { class: 'btn btn--block btn--lg', type: 'button', disabled: r.done }, r.done ? '내일 다시 돌릴 수 있어요' : '룰렛 돌리기');
    if (r.done && r.slot !== null) void wheel.spinTo(r.slot, 1);
    btn.addEventListener('click', () => withBusy(btn, async () => {
      try {
        const res = await api.funPlay('roulette');
        msg.textContent = tr('두근두근…');
        await wheel.spinTo(res.slot ?? 0); haptic('success', false); play('win');
        showStore(res.slot ?? 0, res.prize);
        msg.textContent = tr(res.limited ? `${fmtNum(res.prize)}P 당첨! 오늘 한도로 ${fmtNum(res.credited)}P만 받았어요` : `${fmtNum(res.prize)}P 당첨!`);
        toast(`룰렛 +${fmtNum(res.credited)}P`); void refreshPoints(res.points);
        btn.textContent = tr('내일 다시 돌릴 수 있어요'); btn.dataset.done = '1';
      } catch (e) { showError(e); }
    }).then(() => { if (btn.dataset.done) btn.disabled = true; }));
    return h('section', { class: 'sheet fun', 'aria-labelledby': 'fun-r' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'fun-r' }, '상품 룰렛'), h('span', { class: 'muted num' }, `매장은 10분마다 바뀌어요 · 최대 ${fmtNum(Math.max(...r.segments))}P`)),
      h('p', { class: 'muted' }, '걸린 상품의 포인트를 받고, 그 상품과 매장 소개를 볼 수 있어요.'),
      wheel.el, msg, btn,
      r.done && r.slot !== null && stores[r.slot] ? h('button', { class: 'btn btn--line btn--block', type: 'button', onclick: () => showStore(r.slot!, r.prize ?? 0) }, `오늘 걸린 상품: ${picks[r.slot]?.it?.name ?? stores[r.slot]!.name}`) : null);
  }

  function gift(st: FunStatus, cat: Store[]) {
    const g = st.gift, box = giftBox();
    if (g.done) box.shown(g.prize ?? 0);
    const btn = h('button', { class: 'btn btn--mint btn--block', type: 'button', disabled: g.done }, g.done ? '내일 새 상자가 와요' : '상자 열기');
    const open = () => withBusy(btn, async () => {
      try {
        const res = await api.funPlay('gift');
        await box.open(res.prize); haptic('success', false); play('win');
        const gs = cat[Math.floor(Math.random() * cat.length)]; if (gs) openModal(storePromoCard(gs, { badge: `깜짝 선물 ${fmtNum(res.prize)}P` }), { label: `${gs.name} 매장 안내` });
        toast(`선물 +${fmtNum(res.credited)}P`); void refreshPoints(res.points);
        btn.textContent = tr('내일 새 상자가 와요'); btn.dataset.done = '1';
      } catch (e) { showError(e); }
    }).then(() => { if (btn.dataset.done) btn.disabled = true; });
    btn.addEventListener('click', open);
    return h('section', { class: 'sheet fun', 'aria-labelledby': 'fun-g' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'fun-g' }, '깜짝 선물 상자'), h('span', { class: 'muted num' }, '10~1,000P')),
      box.el, btn);
  }
  void load();
  return { el, title: '룰렛·선물' };
}
