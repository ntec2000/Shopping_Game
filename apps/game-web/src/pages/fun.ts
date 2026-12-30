import { play } from '../ui/sfx-game.ts';
import { api, type FunStatus, type Store } from '../api/index.ts';
import { openModal } from '../ui/modal.ts';
import { storePromoCard } from '../ui/storecard.ts';
import { loadStores } from './play.ts';
import { haptic } from '../bridge.ts';
import { kstDay } from '../config.ts';
import { acts, fmtNum, h, toast, withBusy, tr } from '../ui/dom.ts';
import { giftBox } from '../ui/giftbox.ts';
import { prizeWheel } from '../ui/prizewheel.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';

/** 오늘 나온 상품을 이 기기에 적어 둔다: 매장이 10분마다 바뀌어도 다시 들어왔을 때 같은 상품이 보이게 */
const SEEN = 'kkb-roulette';
const readSeen = (): { store: string; item: string } | null => { try { const v = JSON.parse(localStorage.getItem(SEEN) ?? 'null'); return v?.day === kstDay(Date.now()) ? v : null; } catch { return null; } };
const writeSeen = (store: string, item: string) => { try { localStorage.setItem(SEEN, JSON.stringify({ day: kstDay(Date.now()), store, item })); } catch { /* 다음에 무작위로 보인다 */ } };

/** 오늘의 룰렛·깜짝 선물 상자 (하루 한 번씩, 무료) */
export function funPage(): Page {
  const el = h('div', {});
  async function load() {
    el.replaceChildren(loading(2));
    try { const [st, cat] = await Promise.all([api.fun(), loadStores()]); el.replaceChildren(roulette(st, cat.stores), gift(st, cat.stores), h('p', { class: 'notice' }, '무료로 하루 한 번씩 할 수 있어요. 무엇이 나와도 받는 포인트는 같고, 돈을 걸지 않아요.')); }
    catch { el.replaceChildren(retryView(load)); }
  }

  function roulette(st: FunStatus, cat: Store[]) {
    const r = st.roulette, stores = (r.stores ?? []).map((id) => cat.find((x) => x.id === id)).filter((x): x is Store => !!x);
    // 상품 룰렛: 칸마다 그 매장의 실제 상품 하나(무작위)를 사진·이름으로 보여 준다
    const picks = r.segments.map((_, i) => { const s = stores[i] ?? cat[i % Math.max(1, cat.length)]; const it = s?.items[Math.floor(Math.random() * (s?.items.length || 1))]; return { s, it }; });
    const old = r.done && r.slot !== null ? readSeen() : null, was = old && cat.find((x) => x.id === old.store);
    if (was) picks[r.slot!] = { s: was, it: was.items.find((x) => x.id === old.item) ?? picks[r.slot!]!.it };
    const wheel = prizeWheel(r.segments.map((_, i) => ({ id: String(i), kind: i % 2 ? 'item' : 'taste', label: picks[i]!.it?.name ?? '상품', img: picks[i]!.it?.img ?? null, weight: 1 })));
    const showStore = (slot: number) => { const { s, it } = picks[slot] ?? {}; if (s) openModal(storePromoCard(s, { badge: it?.name ?? '' }), { label: `${s.name} 매장 안내` }); };
    const msg = h('p', { class: 'fun__msg', 'aria-live': 'polite' }, r.done ? `오늘 ${fmtNum(r.prize ?? 0)}P를 받았어요` : '판을 손으로 밀거나 단추를 눌러 돌려 보세요');
    const btn = h('button', { class: 'btn btn--block btn--lg', type: 'button', disabled: r.done }, r.done ? '내일 다시 돌릴 수 있어요' : '룰렛 돌리기');
    if (r.done && r.slot !== null) void wheel.spinTo(r.slot, 1);
    btn.addEventListener('click', () => withBusy(btn, async () => {
      try {
        const res = await api.funPlay('roulette'), hit = picks[res.slot ?? 0];
        if (hit?.s && hit.it) writeSeen(hit.s.id, hit.it.id);
        msg.textContent = tr('두근두근…');
        await wheel.spinTo(res.slot ?? 0); haptic('success', false); play('win');
        showStore(res.slot ?? 0);
        msg.textContent = tr(res.limited ? `오늘 한도로 ${fmtNum(res.credited)}P만 받았어요` : `${fmtNum(res.prize)}P를 받았어요`);
        toast(`룰렛 +${fmtNum(res.credited)}P`); void refreshPoints(res.points);
        btn.textContent = tr('내일 다시 돌릴 수 있어요'); btn.dataset.done = '1';
      } catch (e) { showError(e); again?.(); }
    }).then(() => { if (btn.dataset.done) btn.disabled = true; }));
    const again = r.done ? null : wheel.onFlick(() => btn.click());
    return h('section', { class: 'sheet fun', 'aria-labelledby': 'fun-r' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'fun-r' }, '상품 룰렛'), h('span', { class: 'muted num' }, `매장은 10분마다 바뀌어요 · ${fmtNum(r.segments[0] ?? 0)}P`)),
      h('p', { class: 'muted' }, '어느 상품이 나와도 같은 포인트를 받고, 그 상품과 매장 소개를 볼 수 있어요.'),
      wheel.el, msg, acts(btn,
      r.done && r.slot !== null && picks[r.slot]?.s ? h('button', { class: 'btn btn--line btn--block', type: 'button', onclick: () => showStore(r.slot!) }, `오늘 나온 상품: ${picks[r.slot]!.it?.name ?? picks[r.slot]!.s!.name}`) : null));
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
      h('div', { class: 'sheet__head' }, h('h2', { id: 'fun-g' }, '깜짝 선물 상자'), h('span', { class: 'muted num' }, '하루 한 번')),
      box.el, btn);
  }
  void load();
  return { el, title: '룰렛·선물' };
}
