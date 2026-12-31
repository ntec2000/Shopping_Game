import { play } from '../ui/sfx-game.ts';
import { beat } from '../ui/sfx-beat.ts';
import { api, type CardItem, type ShootGame, type ShootHit, type Store } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { acts, fmtNum, fmtWon, h, prefersReducedMotion, set } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';
import { loadStores, productArt } from './play.ts';
import { DEV_POLICY } from '../config.ts';
const CB = DEV_POLICY.mini.shoot;

const MODES: { id: 'rain' | 'boss' | 'swarm'; name: string; desc: string }[] = [
  { id: 'rain', name: '떨어지는 상품', desc: '여러 상품이 하나씩 떨어져요' },
  { id: 'boss', name: '대왕 상품 부수기', desc: '큰 상품 하나를 연타로 부숴요' },
  { id: 'swarm', name: '한꺼번에 격파', desc: '같은 상품이 무더기로 쏟아져요' },
];

export function shootPage(storeParam: string | null): Page {
  const el = h('div', {});
  let mode: 'rain' | 'boss' | 'swarm' = 'rain';
  let raf = 0, alive = true;
  let onModal: ((e: Event) => void) | null = null;
  const drum = beat('fight');
  const stop = () => { drum.stop(); cancelAnimationFrame(raf); if (onModal) document.removeEventListener('kkb-modal', onModal); onModal = null; };

  async function pick() {
    stop();
    set(el, loading(3));
    try {
      const [cat, st] = await Promise.all([loadStores(), api.miniStatus()]);
      const pre = cat.stores.find((s) => s.id === storeParam);
      if (pre) { storeParam = null; return void start(pre); }
      set(el,
        h('section', { class: 'sheet setup' },
          h('div', { class: 'sheet__head' }, h('h2', {}, '상품 격파')),
          h('p', { class: 'muted' }, '방식과 매장을 고르면 30초 동안 그 매장 상품을 격파해요.'),
          h('div', { class: 'sh-modes', role: 'radiogroup', 'aria-label': '게임 방식' }, ...MODES.map((m) => {
            const b = h('button', { class: 'sh-mode', type: 'button', role: 'radio', 'aria-checked': String(m.id === mode) }, h('b', {}, m.name), h('small', {}, m.desc));
            b.addEventListener('click', () => { mode = m.id; b.parentElement!.querySelectorAll('.sh-mode').forEach((x) => x.setAttribute('aria-checked', String(x === b))); play('tap'); });
            return b;
          })),
          h('ul', { class: 'tiers num' }, ...st.shoot.tiers.slice().reverse().map((t) => h('li', {}, `${t.hits}개 이상`, h('b', {}, `${t.points}P`)))),
          h('p', { class: 'muted num' }, `오늘 보상 ${st.shoot.rewardedToday}/${st.shoot.dailyLimit}회`)),
        h('section', { class: 'sheet' },
          h('div', { class: 'sheet__head' }, h('h2', {}, '매장 고르기')),
          h('div', { class: 'store-grid' }, ...cat.stores.map((s) => {
            const b = h('button', { class: 'store-chip', type: 'button', onclick: () => void start(s) }, productArt(s.items[0]!, s.hue, 'store-chip__art'), h('span', {}, s.name), h('small', {}, s.type));
            return b;
          }))));
    } catch { set(el, retryView(pick)); }
  }

  async function start(store: Store) {
    set(el, loading(1));
    let g: ShootGame;
    try { g = await api.shootStart(store.id, mode); } catch (e) { showError(e); return void pick(); }
    const items = new Map<string, CardItem>(store.items.map((i) => [i.id, { ...i, img: i.img ?? null, storeName: store.name, hue: store.hue }]));
    let t0 = performance.now(), pausedAt: number | null = null;
    const clock = () => (pausedAt ?? performance.now()) - t0;
    // 광고·안내 팝업이 뜨면 잠시 멈추고, 닫으면 이어서 (게임 시간만 멈춤)
    onModal = (e: Event) => {
      const d = (e as CustomEvent<string>).detail;
      if (d === 'open' && pausedAt === null) { pausedAt = performance.now(); arena.classList.add('is-paused'); }
      if (d === 'close' && pausedAt !== null) { t0 += performance.now() - pausedAt; pausedAt = null; arena.classList.remove('is-paused'); }
    };
    document.addEventListener('kkb-modal', onModal);
    const hits: ShootHit[] = []; let warned = 99; drum.start();
    let chain = 0;
    let won = 0;
    const statHits = h('b', { class: 'num' }, '0');
    const statWon = h('b', { class: 'num' }, '0원');
    const statTime = h('b', { class: 'num' }, String(Math.ceil(g.durationMs / 1000)));
    const arena = h('div', { class: 'arena', role: 'application', 'aria-label': `${store.name} 상품 격파 게임. 떨어지는 상품을 누르세요` },
      h('div', { class: 'arena__cannon', 'aria-hidden': 'true' }));
    const nodes = new Map<number, HTMLElement>();
    const gone = new Set<number>();
    const reduce = prefersReducedMotion();

    function hit(t: number, node: HTMLElement, ev: PointerEvent) {
      if (gone.has(t) || pausedAt !== null) return;
      const at = Math.round(clock());
      gone.add(t);
      // 콤보 표시 (실제 보너스는 서버가 다시 계산)
      const lastAt = hits.length ? hits[hits.length - 1]!.at : -Infinity;
      chain = at - lastAt <= CB.comboGapMs && chain < 5 ? chain + 1 : 1;
      hits.push({ t, at });
      const price = items.get(g.targets[t]!.itemId)!.price;
      won += price;
      statHits.textContent = fmtNum(hits.length); statWon.textContent = fmtWon(won);
      haptic('light', false); play('hit', chain); if (chain >= 2) play('combo'); if (chain === 5) play('boom');
      const r = arena.getBoundingClientRect();
      const x = ev.clientX - r.left, y = ev.clientY - r.top;
      if (!reduce) {
        const shot = h('span', { class: 'shot', 'aria-hidden': 'true' });
        const dx = x - r.width / 2, dy = r.height - 28 - y;
        shot.style.setProperty('--len', `${Math.hypot(dx, dy)}px`);
        shot.style.setProperty('--rot', `${Math.atan2(dx, dy)}rad`);
        arena.append(shot); setTimeout(() => shot.remove(), 220);
      }
      if (chain >= 2) {
        const cb = h('span', { class: `combo combo--${chain} num`, 'aria-hidden': 'true' }, `${chain} COMBO`, h('small', {}, `+${CB.comboPoints[chain] ?? 0}P`));
        cb.style.setProperty('--x', `${x}px`); cb.style.setProperty('--y', `${y - 36}px`);
        arena.append(cb); setTimeout(() => cb.remove(), 800);
      }
      const pop = h('span', { class: 'pop num', 'aria-hidden': 'true' }, `+${fmtWon(price)}`);
      pop.style.setProperty('--x', `${x}px`); pop.style.setProperty('--y', `${y}px`);
      arena.append(pop); setTimeout(() => pop.remove(), 700);
      node.classList.add('is-hit'); setTimeout(() => node.remove(), 180);
    }

    function frame() {
      if (!alive) return;
      const now = clock();
      const H = arena.clientHeight, W = arena.clientWidth;
      if (g.mode === 'boss') paintBoss();
      else for (const tg of g.targets) {
        const age = now - tg.spawnMs;
        let n = nodes.get(tg.t);
        if (age < 0 || age > tg.lifeMs || gone.has(tg.t)) { if (n && !gone.has(tg.t)) { n.remove(); nodes.delete(tg.t); } continue; }
        if (!n) {
          const item = items.get(tg.itemId)!;
          n = h('button', { class: 'target', type: 'button', 'aria-label': `${item.name} ${fmtWon(item.price)}` }, productArt(item, item.hue, 'target__art'), h('span', { class: 'target__price num' }, fmtWon(item.price)));
          const node = n;
          n.addEventListener('pointerdown', (ev) => { ev.preventDefault(); hit(tg.t, node, ev); });
          nodes.set(tg.t, n); arena.append(n);
        }
        const x = ((tg.lane + 0.5) / 5) * W - 36;
        const y = (age / tg.lifeMs) * (H + 72) - 72;
        n.style.transform = `translate(${x}px, ${y}px)`;
      }
      const rest = Math.ceil((g.durationMs - now) / 1000); if (rest < warned && rest > 0 && rest <= 8) play(rest <= 4 ? 'heart' : 'tick'); warned = rest; // 막판 초읽기
      statTime.textContent = String(Math.max(0, Math.ceil((g.durationMs - now) / 1000)));
      if (now >= g.durationMs) return void finish();
      raf = requestAnimationFrame(frame);
    }

    // 대왕 상품: 지금 부수는 보스의 남은 조각을 막대로 보여 주고, 누를 때마다 다음 조각을 명중 처리한다
    let bossNode: HTMLElement | null = null, bossIdx = -1;
    const bossBar = h('i', {});
    function paintBoss() {
      const left = g.targets.filter((t) => !gone.has(t.t));
      const b = left[0]?.boss ?? -1;
      if (b < 0) { bossNode?.remove(); bossNode = null; return; }
      if (b !== bossIdx) {
        if (bossIdx >= 0) { play('boom'); haptic('success', false); }
        bossIdx = b; bossNode?.remove();
        const first = left[0]!, item = items.get(first.itemId)!;
        const node = h('button', { class: 'boss', type: 'button', 'aria-label': `${item.name} 부수기` }, productArt(item, item.hue, 'boss__art'),
          h('span', { class: 'boss__hp', 'aria-hidden': 'true' }, bossBar), h('span', { class: 'target__price num' }, fmtWon(item.price)));
        node.addEventListener('pointerdown', (ev) => {
          ev.preventDefault();
          const next = g.targets.find((t) => t.boss === bossIdx && !gone.has(t.t));
          if (!next) return;
          const fake = h('span', {}); hit(next.t, fake, ev);
          if (!reduce) node.animate([{ transform: 'translate(-50%,-50%) scale(.92) rotate(-3deg)' }, { transform: 'translate(-50%,-50%)' }], { duration: 120 });
        });
        bossNode = node; arena.append(node);
      }
      const all = g.targets.filter((t) => t.boss === bossIdx).length, rest = left.filter((t) => t.boss === bossIdx).length;
      bossBar.style.width = `${(rest / all) * 100}%`;
    }

    async function finish() {
      stop();
      arena.classList.add('is-over');
      try {
        const r = await api.shootFinish(g.id, hits);
        if (r.reward > 0) void refreshPoints();
        play(r.reward > 0 ? 'win' : 'lose');
        const title = r.reward > 0 ? `${r.reward}P 받았어요` : r.limitReached ? '오늘 보상은 다 받았어요' : `${r.hits}개 격파`;
        el.append(h('div', { class: 'result', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rt' },
          h('div', { class: 'result__card' },
            h('p', { class: 'result__big num', id: 'rt' }, title),
            h('p', { class: 'muted num' }, `상품 ${r.hits}개, 모두 ${fmtWon(r.totalWon)}어치를 격파했어요.`),
            r.comboBonus ? h('p', { class: 'combo-sum num' }, `콤보 ${r.combos?.length ?? 0}번 · 보너스 +${r.comboBonus}P`) : null,
            r.points === 0 ? h('p', { class: 'muted' }, '10개 이상 격파하면 포인트를 받아요. 빠르게 연속으로 맞히면 콤보 보너스!') : null,
            acts(h('button', { class: 'btn btn--mint btn--block', type: 'button', onclick: () => void start(store) }, '한 판 더'),
            h('button', { class: 'btn btn--line btn--block', type: 'button', onclick: () => void pick() }, '다른 매장')))));
      } catch (e) { showError(e); void pick(); }
    }

    set(el,
      h('div', { class: 'hud' }, h('p', {}, '격파', statHits), h('p', {}, '격파 금액', statWon), h('p', {}, '남은 초', statTime)),
      arena);
    raf = requestAnimationFrame(frame);
  }

  void pick();
  return { el, title: '상품 격파', dispose: () => { alive = false; stop(); } };
}
