import { play as sfx } from '../ui/sfx-game.ts';
import { beat } from '../ui/sfx-beat.ts';
import { api, type CardItem, type MemoryGame, type MiniStatus } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { acts, fmtClock, fmtWon, h, prefersReducedMotion, set, withBusy, tr } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { everySecond, loading, retryView, showError } from './common.ts';
import { loadStores, productArt } from './play.ts';

export function memoryPage(storeParam: string | null): Page {
  const el = h('div', {});
  let stop = () => {};
  let storeId: string | null = storeParam;
  let pairs = 6;

  async function setup() {
    stop();
    set(el, loading(2));
    try {
      const [cat, st] = await Promise.all([loadStores(), api.miniStatus()]);
      const sel = h('select', { class: 'select', id: 'store', onchange: () => { storeId = sel.value || null; } },
        h('option', { value: '' }, '여러 매장 섞기'),
        ...cat.stores.map((s) => h('option', { value: s.id, selected: s.id === storeId }, `${s.name} (${s.type})`)));
      const chips = Object.entries(st.memory.rewards).map(([n, p]) => {
        const b = h('button', { class: 'chip chip--big', type: 'button', 'aria-pressed': String(Number(n) === pairs), onclick: () => {
          pairs = Number(n); chips.forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
        } }, h('b', { class: 'num' }, `${Number(n) * 2}장`), h('small', { class: 'num' }, `${p}P`));
        return b;
      });
      const start = h('button', { class: 'btn btn--mint btn--block', type: 'button' }, '게임 시작');
      start.addEventListener('click', () => withBusy(start, async () => {
        try { play(await api.memoryStart(storeId, pairs), st); } catch (e) { showError(e); }
      }));
      set(el,
        h('section', { class: 'sheet setup' },
          h('div', { class: 'sheet__head' }, h('h2', {}, '카드 뒤집기')),
          h('p', { class: 'muted' }, '매장 상품 카드를 두 장씩 뒤집어 같은 상품을 찾아요. 모두 찾으면 포인트를 드려요.'),
          h('label', { class: 'field', for: 'store' }, '매장'), sel,
          h('p', { class: 'field' }, '카드 수'), h('div', { class: 'chips' }, ...chips),
          h('p', { class: 'muted num' }, `오늘 보상 ${st.memory.rewardedToday}/${st.memory.dailyLimit}회 · 3분 안에 끝내야 해요`),
          start));
    } catch { set(el, retryView(setup)); }
  }

  function play(g: MemoryGame, st: MiniStatus) {
    let busy = false, matched = 0, flips = 0;
    const end = Date.parse(g.startedAt) + g.timeLimitMs;
    const statPairs = h('b', { class: 'num' }, `0/${g.pairs}`);
    const statFlips = h('b', { class: 'num' }, '0');
    const statTime = h('b', { class: 'num' }, fmtClock(g.timeLimitMs));
    const cards = Array.from({ length: g.cards }, (_, i) => {
      const face = h('div', { class: 'mcard__face' });
      const btn = h('button', { class: 'mcard', type: 'button', 'aria-label': `카드 ${i + 1}, 뒷면` },
        h('div', { class: 'mcard__in' }, h('div', { class: 'mcard__back', 'aria-hidden': 'true' }, h('img', { src: './kkakkaba-symbol.svg', alt: '', draggable: 'false' })), face));
      btn.addEventListener('click', () => void flip(i));
      return { btn, face };
    });
    const show = (i: number, item: CardItem) => {
      const c = cards[i]!;
      c.face.replaceChildren(productArt(item, item.hue, 'mcard__art'), h('p', { class: 'mcard__store' }, item.storeName), h('p', { class: 'mcard__name' }, item.name), h('p', { class: 'mcard__price num' }, fmtWon(item.price)));
      c.btn.classList.add('is-open');
      c.btn.setAttribute('aria-label', `${item.storeName} ${item.name} ${fmtWon(item.price)}`);
    };
    const hide = (i: number) => { const c = cards[i]!; c.btn.classList.remove('is-open'); c.btn.setAttribute('aria-label', tr(`카드 ${i + 1}, 뒷면`)); };

    async function flip(i: number) {
      sfx('flip');
      const c = cards[i]!;
      if (busy || c.btn.classList.contains('is-open')) return;
      busy = true;
      try {
        const r = await api.memoryFlip(g.id, i);
        show(i, r.card.item);
        flips = r.flips; statFlips.textContent = String(flips);
        if (r.result === 'match' && r.other) {
          matched = r.matchedPairs; statPairs.textContent = `${matched}/${g.pairs}`;
          [i, r.other.index].forEach((k) => cards[k]!.btn.classList.add('is-matched'));
          haptic('success', false); sfx('combo');
        } else if (r.result === 'miss' && r.other) {
          haptic('error'); sfx('wrong');
          await new Promise((res) => setTimeout(res, prefersReducedMotion() ? 500 : 800));
          hide(i); hide(r.other.index);
        }
        if (r.done) { stop(); finish(r.reward, r.limitReached, r.elapsedMs, flips); }
      } catch (e) { showError(e); if ((e as { code?: string }).code === 'SESSION_EXPIRED') { stop(); finish(0, false, g.timeLimitMs, flips, true); } }
      finally { busy = false; }
    }

    function finish(reward: number, limit: boolean, ms: number, n: number, expired = false) {
      if (reward > 0) void refreshPoints(); sfx(expired ? 'lose' : 'win');
      const msg = expired ? '시간이 다 됐어요' : reward > 0 ? `${reward}P 받았어요` : limit ? '모두 찾았어요' : '모두 찾았어요';
      const sub = expired ? '다음엔 3분 안에 찾아 보세요.' : limit ? `오늘 보상 ${st.memory.dailyLimit}회를 다 받았어요. 내일 다시 받을 수 있어요.` : reward > 0 ? `${fmtClock(ms)} 동안 ${n}번 뒤집었어요.` : '너무 빨리 끝나서 이번 판은 보상이 없어요.';
      el.append(h('div', { class: 'result', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rt' },
        h('div', { class: 'result__card' },
          h('p', { class: 'result__big num', id: 'rt' }, msg), h('p', { class: 'muted' }, sub),
          acts(h('button', { class: 'btn btn--mint btn--block', type: 'button', onclick: () => void setup() }, '한 판 더'),
          h('a', { class: 'btn btn--line btn--block', href: '#/play', role: 'button' }, '게임 목록')))));
      (el.querySelector('.result .btn') as HTMLButtonElement | null)?.focus();
    }

    set(el,
      h('div', { class: 'hud' },
        h('p', {}, '찾은 쌍', statPairs), h('p', {}, '뒤집기', statFlips), h('p', {}, '남은 시간', statTime)),
      h('div', { class: `board board--${g.cards}` }, ...cards.map((c) => c.btn)));
    const tick = () => { const left = end - Date.now(); statTime.textContent = fmtClock(left); statTime.classList.toggle('is-low', left < 30_000); if (left > 0 && left < 11_000) sfx('heart'); };
    const drum = beat('think'), off = everySecond(tick); drum.start(); stop = () => { off(); drum.stop(); };
  }

  void setup();
  return { el, title: '카드 뒤집기', dispose: () => stop() };
}
