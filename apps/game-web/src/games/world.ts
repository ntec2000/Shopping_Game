/**
 * 해외 인기 게임 6종 — 세계에서 많이 하는 오픈 소스·전통 게임을 우리 앱에 맞게 새로 짠 것.
 * 2048(원작 Gabriele Cirulli, MIT — 규칙만 참고)·클론다이크 솔리테어·프리셀·요트 주사위·해전·네모 로직.
 * 카드 그림은 public/cards/(CC0). 다른 회사 게임 이름·그림은 쓰지 않는다. 포인트와 연결하지 않음.
 */
import { h, tr } from '../ui/dom.ts';
import { later, btn, cardEl, deck, dirs, rand, sleep, type Card, type GameCtx, type GameDef } from './kit.ts';
import { dieEl, setDie } from './cards-art.ts';
import { canFound, canStack, isRed, nonoClue, slide, yachtBonus, yachtScore, YACHT_CATS } from './3d/rules.ts';

const G = (id: string, name: string, desc: string, art: string, unit: string, better: 'high' | 'low', run: (c: GameCtx) => void, credit?: string): GameDef => ({ id, cat: 'world', name, desc, art, unit, better, run, credit });
const msg = (t = '') => h('p', { class: 'gx-msg', 'aria-live': 'polite' }, t);
const hud = () => { const el = h('div', { class: 'gx-hud num' }); return { el, set: (...kv: [string, string | number][]) => el.replaceChildren(...kv.map(([k, v]) => h('span', {}, k, ' ', h('b', {}, String(v))))) }; };
const clock = (c: GameCtx, on: (s: number) => void) => { const t0 = Date.now(); const id = window.setInterval(() => on(Math.floor((Date.now() - t0) / 1000)), 1000); c.onDispose(() => clearInterval(id)); return () => Math.floor((Date.now() - t0) / 1000); };

/* 1. 2048 */
const g2048 = G('2048', '2048', '같은 숫자를 밀어 합쳐 2048을 만들어요', 'game', '점', 'high', (c) => {
  let b = Array.from({ length: 4 }, () => new Array<number>(4).fill(0)), score = 0, over = false, won = false;
  const hd = hud(), m = msg('밀어서 합쳐요 (화살표·밀기)');
  const add = () => { const e: [number, number][] = []; b.forEach((r, i) => r.forEach((v, j) => { if (!v) e.push([i, j]); })); if (!e.length) return; const [i, j] = e[rand(e.length)]!; b[i]![j] = Math.random() < .9 ? 2 : 4; return `${i}-${j}`; };
  const grid = h('div', { class: 'wx-2048' });
  const paint = (born?: string) => { grid.replaceChildren(...b.flatMap((r, i) => r.map((v, j) => h('span', { class: `wx-t v${Math.min(v, 4096)}${born === `${i}-${j}` ? ' is-new' : ''}` }, v ? String(v) : '')))); hd.set(['점수', score], ['최고 칸', Math.max(...b.flat())]); };
  const canMove = () => ([0, 1, 2, 3] as const).some((d) => slide(b, d).moved);
  dirs(c, grid, (d) => {
    if (over || d === 'act') return; const r = slide(b, ({ left: 0, up: 1, right: 2, down: 3 } as const)[d]); if (!r.moved) return;
    b = r.board; score += r.gain; c.sfx(r.gain >= 64 ? 'combo' : r.gain ? 'correct' : 'tap'); paint(add());
    if (!won && b.flat().includes(2048)) { won = true; m.textContent = tr('2048 완성! 계속 해도 돼요'); c.sfx('win'); }
    if (!canMove()) { over = true; c.end(score); }
  });
  add(); add(); paint(); c.stage.append(hd.el, grid, m);
}, '2048 (Gabriele Cirulli, MIT) 규칙 참고, 코드는 새로 작성');

/* 카드 자리 공통 (솔리테어·프리셀) */
type Pile = { cards: Card[]; up: number; el: HTMLElement; kind: 'tab' | 'found' | 'cell' | 'stock' | 'waste' };
function cardBtn(cd: Card | null, sel = false) { const e = cardEl(cd, true); if (sel) e.classList.add('is-sel'); return e; }

/* 2. 클론다이크 솔리테어 */
const klondike = G('klondike', '솔리테어', '같은 무늬 A부터 K까지 위로 올려요 (클론다이크)', 'cards', '초', 'low', (c) => {
  const d = deck(), tab: Pile[] = [], found: Pile[] = [];
  const stock: Pile = { cards: [], up: 0, el: h('button', { type: 'button', class: 'wx-slot', 'aria-label': '카드 더미' }), kind: 'stock' };
  const waste: Pile = { cards: [], up: 0, el: h('button', { type: 'button', class: 'wx-slot', 'aria-label': '뒤집은 카드' }), kind: 'waste' };
  for (let i = 0; i < 7; i++) { const cards = d.splice(0, i + 1); tab.push({ cards, up: i, el: h('div', { class: 'wx-col' }), kind: 'tab' }); }
  for (let i = 0; i < 4; i++) found.push({ cards: [], up: 0, el: h('button', { type: 'button', class: 'wx-slot wx-found', 'aria-label': `올리는 자리 ${i + 1}` }), kind: 'found' });
  stock.cards = d; let sel: { p: Pile; i: number } | null = null, moves = 0;
  const hd = hud(), m = msg('카드를 누르고, 옮길 곳을 누르세요'), time = clock(c, (s) => hd.set(['시간', `${s}초`], ['옮김', moves]));
  const top = (p: Pile) => p.cards[p.cards.length - 1];
  const move = (from: Pile, i: number, to: Pile) => {
    const run = from.cards.slice(i), first = run[0]!;
    if (to.kind === 'found' ? run.length !== 1 || !canFound(top(to), first) : to.kind !== 'tab' || !canStack(top(to), first)) return false;
    to.cards.push(...from.cards.splice(i)); if (from.kind === 'tab' && from.up >= from.cards.length) from.up = Math.max(0, from.cards.length - 1); moves++; c.sfx(to.kind === 'found' ? 'coin' : 'flip'); return true;
  };
  const autoFound = (p: Pile, i: number) => { if (i !== p.cards.length - 1) return false; for (const f of found) if (move(p, i, f)) return true; return false; };
  const won = () => found.every((f) => f.cards.length === 13);
  const tap = (p: Pile, i: number) => {
    if (sel) { const s = sel; sel = null; if (s.p !== p && move(s.p, s.i, p)) { paint(); if (won()) c.end(time(), `${moves}번 옮겨 완성`); return; } if (s.p === p && s.i === i && autoFound(p, i)) { paint(); if (won()) c.end(time()); return; } }
    if (p.kind === 'tab' && (i < p.up || !p.cards.length)) { paint(); return; }
    if (p.cards.length) sel = { p, i: p.kind === 'tab' ? i : p.cards.length - 1 }; paint();
  };
  stock.el.addEventListener('click', () => { sel = null; if (stock.cards.length) waste.cards.push(stock.cards.pop()!); else { stock.cards = waste.cards.reverse(); waste.cards = []; } c.sfx('flip'); paint(); });
  waste.el.addEventListener('click', () => { if (waste.cards.length) tap(waste, waste.cards.length - 1); });
  found.forEach((f) => f.el.addEventListener('click', () => tap(f, f.cards.length - 1)));
  function paint() {
    stock.el.replaceChildren(stock.cards.length ? cardBtn(null) : h('span', { class: 'wx-empty' }, '↻'));
    waste.el.replaceChildren(top(waste) ? cardBtn(top(waste)!, sel?.p === waste) : h('span', { class: 'wx-empty' }));
    found.forEach((f) => f.el.replaceChildren(top(f) ? cardBtn(top(f)!) : h('span', { class: 'wx-empty' }, 'A')));
    tab.forEach((t) => {
      t.el.replaceChildren(...(t.cards.length ? t.cards.map((cd, i) => { const b = h('button', { type: 'button', class: 'wx-in' }, cardBtn(i < t.up ? null : cd, !!sel && sel.p === t && i >= sel.i)); b.addEventListener('click', () => tap(t, i)); return b; })
        : [(() => { const b = h('button', { type: 'button', class: 'wx-slot', 'aria-label': '빈 줄' }, h('span', { class: 'wx-empty' }, 'K')); b.addEventListener('click', () => tap(t, 0)); return b; })()]));
    });
  }
  const auto = btn('자동으로 올리기', 'btn btn--line', () => { let any = true; while (any) { any = false; for (const p of [waste, ...tab]) if (p.cards.length && autoFound(p, p.cards.length - 1)) any = true; } sel = null; paint(); if (won()) c.end(time()); });
  paint(); c.stage.append(hd.el, h('div', { class: 'wx-felt' }, h('div', { class: 'wx-row' }, stock.el, waste.el, h('span', {}), ...found.map((f) => f.el)), h('div', { class: 'wx-tab' }, ...tab.map((t) => t.el))), m, auto);
});

/* 3. 프리셀 */
const freecell = G('freecell', '프리셀', '빈칸 4개를 잘 써서 모든 카드를 올려요', 'cards', '초', 'low', (c) => {
  const d = deck(), tab: Pile[] = Array.from({ length: 8 }, () => ({ cards: [], up: 0, el: h('div', { class: 'wx-col' }), kind: 'tab' as const }));
  d.forEach((cd, i) => tab[i % 8]!.cards.push(cd));
  const cells: Pile[] = Array.from({ length: 4 }, (_, i) => ({ cards: [], up: 0, el: h('button', { type: 'button', class: 'wx-slot', 'aria-label': `빈칸 ${i + 1}` }), kind: 'cell' as const }));
  const found: Pile[] = Array.from({ length: 4 }, (_, i) => ({ cards: [], up: 0, el: h('button', { type: 'button', class: 'wx-slot wx-found', 'aria-label': `올리는 자리 ${i + 1}` }), kind: 'found' as const }));
  let sel: { p: Pile; i: number } | null = null, moves = 0;
  const hd = hud(), m = msg('카드를 누르고, 옮길 곳을 누르세요'), time = clock(c, (s) => hd.set(['시간', `${s}초`], ['옮김', moves]));
  const top = (p: Pile) => p.cards[p.cards.length - 1];
  const okRun = (run: Card[]) => run.every((x, k) => !k || (run[k - 1]!.r === x.r + 1 && isRed(run[k - 1]!.s) !== isRed(x.s)));
  const maxRun = (to: Pile) => (cells.filter((x) => !x.cards.length).length + 1) * 2 ** (tab.filter((x) => !x.cards.length && x !== to).length);
  const move = (from: Pile, i: number, to: Pile) => {
    const run = from.cards.slice(i), first = run[0]!; if (!okRun(run)) return false;
    if (to.kind === 'found' ? run.length !== 1 || !canFound(top(to), first) : to.kind === 'cell' ? run.length !== 1 || to.cards.length > 0 : run.length > maxRun(to) || (to.cards.length > 0 && !canStack(top(to), first))) return false;
    to.cards.push(...from.cards.splice(i)); moves++; c.sfx(to.kind === 'found' ? 'coin' : 'flip'); return true;
  };
  const won = () => found.every((f) => f.cards.length === 13);
  const tap = (p: Pile, i: number) => {
    if (sel) { const s = sel; sel = null; if (s.p !== p && move(s.p, s.i, p)) { paint(); if (won()) c.end(time()); return; } if (s.p === p && s.i === i && s.i === p.cards.length - 1) { for (const f of found) if (move(p, i, f)) break; paint(); if (won()) c.end(time()); return; } }
    if (p.cards.length && p.kind !== 'found') sel = { p, i: Math.max(0, Math.min(i, p.cards.length - 1)) }; paint();
  };
  [...cells, ...found].forEach((p) => p.el.addEventListener('click', () => tap(p, p.cards.length - 1)));
  function paint() {
    cells.forEach((p) => p.el.replaceChildren(top(p) ? cardBtn(top(p)!, sel?.p === p) : h('span', { class: 'wx-empty' })));
    found.forEach((f) => f.el.replaceChildren(top(f) ? cardBtn(top(f)!) : h('span', { class: 'wx-empty' }, 'A')));
    tab.forEach((t) => t.el.replaceChildren(...(t.cards.length ? t.cards.map((cd, i) => { const b = h('button', { type: 'button', class: 'wx-in' }, cardBtn(cd, !!sel && sel.p === t && i >= sel.i)); b.addEventListener('click', () => tap(t, i)); return b; })
      : [(() => { const b = h('button', { type: 'button', class: 'wx-slot', 'aria-label': '빈 줄' }, h('span', { class: 'wx-empty' })); b.addEventListener('click', () => tap(t, 0)); return b; })()])));
  }
  paint(); c.stage.append(hd.el, h('div', { class: 'wx-felt' }, h('div', { class: 'wx-row wx-row--8' }, ...cells.map((x) => x.el), ...found.map((x) => x.el)), h('div', { class: 'wx-tab wx-tab--8' }, ...tab.map((t) => t.el))), m);
});

/* 4. 요트 주사위 (전통 주사위 족보 게임) */
const yacht = G('yacht', '요트 주사위', '주사위 5개를 세 번까지 굴려 족보 12칸을 채워요', 'casino', '점', 'high', (c) => {
  let dice = [1, 2, 3, 4, 5], hold = [false, false, false, false, false], rolls = 0; const sc: (number | null)[] = new Array(12).fill(null);
  const hd = hud(), m = msg('굴리기를 누르세요');
  const dEls = dice.map((v, i) => { const e = dieEl(v); const b = h('button', { type: 'button', class: 'wx-die', 'aria-pressed': 'false', 'aria-label': `주사위 ${i + 1} 남기기` }, e); b.addEventListener('click', () => { if (!rolls) return; hold[i] = !hold[i]; c.sfx('tap'); paint(); }); return b; });
  const table = h('div', { class: 'wx-yt' });
  const total = () => sc.reduce<number>((a, b) => a + (b ?? 0), 0) + yachtBonus(sc);
  const roll = btn('굴리기', 'btn btn--lg', async () => {
    if (rolls >= 3) return; rolls++; roll.disabled = true; c.sfx('spin');
    for (let k = 0; k < 6; k++) { dice = dice.map((v, i) => hold[i] ? v : 1 + rand(6)); dEls.forEach((b, i) => setDie(b.firstElementChild as HTMLElement, dice[i]!)); await sleep(60, c); }
    roll.disabled = rolls >= 3; m.textContent = tr(rolls >= 3 ? '칸을 골라 점수를 적으세요' : `${3 - rolls}번 더 굴릴 수 있어요 · 남길 주사위를 누르세요`); paint();
  });
  function paint() {
    dEls.forEach((b, i) => { b.classList.toggle('is-hold', hold[i]!); b.setAttribute('aria-pressed', String(hold[i])); });
    table.replaceChildren(...YACHT_CATS.map((name, k) => { const v = sc[k], pv = rolls ? yachtScore(dice, k) : 0;
      const b = h('button', { type: 'button', class: `wx-yrow${v !== null ? ' is-done' : ''}`, disabled: v !== null || !rolls }, h('span', {}, name), h('b', { class: 'num' }, v !== null ? String(v) : rolls ? `+${pv}` : ''));
      b.addEventListener('click', () => { sc[k] = pv; rolls = 0; hold = hold.map(() => false); roll.disabled = false; c.sfx(pv ? 'coin' : 'tap'); m.textContent = tr('굴리기를 누르세요');
        if (sc.every((x) => x !== null)) { c.end(total(), `${total()}점${yachtBonus(sc) ? ' (보너스 +35)' : ''}`); } paint(); });
      return b; }));
    hd.set(['점수', total()], ['윗칸', `${sc.slice(0, 6).reduce<number>((a, b) => a + (b ?? 0), 0)}/63`], ['굴림', `${rolls}/3`]);
  }
  paint(); c.stage.append(hd.el, h('div', { class: 'wx-dice' }, ...dEls), roll, m, table);
});

/* 5. 해전 (배 찾기) */
const navy = G('navy', '해전', '바다에 숨은 컴퓨터의 배 5척을 먼저 모두 맞혀요', 'board', '발', 'low', (c) => {
  const N = 8, SHIPS = [4, 3, 3, 2, 2];
  const place = () => { const g = new Array<number>(N * N).fill(0); SHIPS.forEach((len, id) => { for (;;) { const hz = Math.random() < .5, x = rand(hz ? N - len + 1 : N), y = rand(hz ? N : N - len + 1); const cells = Array.from({ length: len }, (_, k) => (y + (hz ? 0 : k)) * N + x + (hz ? k : 0)); if (cells.every((i) => !g[i])) { cells.forEach((i) => (g[i] = id + 1)); break; } } }); return g; };
  const foe = place(), mine = place(), shotF = new Array<number>(N * N).fill(0), shotM = new Array<number>(N * N).fill(0);
  let shots = 0, busy = false, over = false; const targets: number[] = [];
  const m = msg('위 바다를 눌러 쏘세요'), hd = hud();
  const sunk = (g: number[], sh: number[], id: number) => g.every((v, i) => v !== id || sh[i]);
  const left = (g: number[], sh: number[]) => SHIPS.filter((_, id) => !sunk(g, sh, id + 1)).length;
  const foeEl = h('div', { class: 'gx-board wx-sea' }), mineEl = h('div', { class: 'gx-board wx-sea wx-sea--mine' });
  const paint = () => {
    foeEl.replaceChildren(...foe.map((v, i) => { const b = h('button', { type: 'button', class: shotF[i] ? (v ? (sunk(foe, shotF, v) ? 'is-sunk' : 'is-hit') : 'is-miss') : '', 'aria-label': `${Math.floor(i / N) + 1}행 ${i % N + 1}열` }); b.addEventListener('click', () => void fire(i)); return b; }));
    mineEl.replaceChildren(...mine.map((v, i) => h('span', { class: `${v ? 'is-ship' : ''}${shotM[i] ? (v ? ' is-hit' : ' is-miss') : ''}` })));
    hd.set(['쏜 횟수', shots], ['남은 적 배', left(foe, shotF)], ['내 배', left(mine, shotM)]);
  };
  const aiShot = () => { // 맞힌 곳 주변부터 (사냥·추적)
    let i = -1; while (targets.length && i < 0) { const t = targets.pop()!; if (!shotM[t]) i = t; }
    if (i < 0) { const free = shotM.map((v, k) => v ? -1 : k).filter((k) => k >= 0 && (Math.floor(k / N) + k) % 2 === 0); const any = shotM.map((v, k) => v ? -1 : k).filter((k) => k >= 0); const pool = free.length ? free : any; i = pool[rand(pool.length)]!; }
    shotM[i] = 1; if (mine[i]) { const x = i % N, y = Math.floor(i / N); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx!, yy = y + dy!; if (xx >= 0 && yy >= 0 && xx < N && yy < N) targets.push(yy * N + xx); } }
    return !!mine[i];
  };
  const fire = async (i: number) => {
    if (busy || over || shotF[i]) return; shotF[i] = 1; shots++; const hit = foe[i]; c.sfx(hit ? 'boom' : 'tap');
    m.textContent = tr(hit ? (sunk(foe, shotF, hit) ? `${SHIPS[hit - 1]}칸 배를 가라앉혔어요!` : '맞았어요!') : '빗나갔어요'); paint();
    if (!left(foe, shotF)) { over = true; c.end(shots, `${shots}발 만에 이겼어요`); return; }
    busy = true; await sleep(450, c); const h2 = aiShot(); c.sfx(h2 ? 'hit' : 'tap'); paint(); busy = false;
    if (!left(mine, shotM)) { over = true; m.textContent = tr('컴퓨터가 먼저 모두 맞혔어요'); c.sfx('lose'); later(c, () => c.end(0, '졌어요 · 다시 도전'), 900); }
  };
  paint(); c.stage.append(hd.el, h('small', { class: 'muted' }, '컴퓨터 바다'), foeEl, m, h('small', { class: 'muted' }, '내 바다'), mineEl);
});

/* 6. 네모 로직 (그림 퍼즐) */
const nono = G('nonogram', '네모 로직', '숫자 힌트대로 칸을 칠해 그림을 완성해요', 'board', '초', 'low', (c) => {
  const N = 8; let sol: number[] = [];
  do sol = Array.from({ length: N * N }, () => Math.random() < .58 ? 1 : 0); while (sol.every((v) => v) || !sol.some((v) => v));
  const cur = new Array<number>(N * N).fill(0); let mark = false; // mark: X 표시 모드
  const row = (a: number[], y: number) => a.slice(y * N, y * N + N).map((v) => v === 1 ? 1 : 0), col = (a: number[], x: number) => Array.from({ length: N }, (_, y) => a[y * N + x] === 1 ? 1 : 0);
  const same = (p: number[], q: number[]) => p.join() === q.join();
  const hd = hud(), m = msg(), time = clock(c, (s) => hd.set(['시간', `${s}초`]));
  const el = h('div', { class: 'wx-nono' });
  const solved = () => Array.from({ length: N }, (_, k) => k).every((k) => same(nonoClue(row(cur, k)), nonoClue(row(sol, k))) && same(nonoClue(col(cur, k)), nonoClue(col(sol, k))));
  const paint = () => {
    const kids: HTMLElement[] = [h('span', {})];
    for (let x = 0; x < N; x++) kids.push(h('span', { class: `wx-cl wx-cl--c${same(nonoClue(col(cur, x)), nonoClue(col(sol, x))) ? ' is-ok' : ''}` }, ...nonoClue(col(sol, x)).map((v) => h('i', {}, String(v)))));
    for (let y = 0; y < N; y++) {
      kids.push(h('span', { class: `wx-cl${same(nonoClue(row(cur, y)), nonoClue(row(sol, y))) ? ' is-ok' : ''}` }, nonoClue(row(sol, y)).join(' ')));
      for (let x = 0; x < N; x++) { const i = y * N + x, b = h('button', { type: 'button', class: cur[i] === 1 ? 'is-on' : cur[i] === 2 ? 'is-x' : '', 'aria-label': `${y + 1}행 ${x + 1}열` }); b.addEventListener('click', () => { cur[i] = mark ? (cur[i] === 2 ? 0 : 2) : (cur[i] === 1 ? 0 : 1); c.sfx('tap'); paint(); if (solved()) { c.sfx('win'); c.end(time(), '그림 완성!'); } }); kids.push(b); }
    }
    el.replaceChildren(...kids);
  };
  const mode = btn('칠하기', 'btn btn--line', () => { mark = !mark; mode.textContent = tr(mark ? 'X 표시' : '칠하기'); });
  paint(); hd.set(['시간', '0초']); c.stage.append(hd.el, el, mode, m);
});

export const WORLD: GameDef[] = [g2048, klondike, freecell, yacht, navy, nono];
