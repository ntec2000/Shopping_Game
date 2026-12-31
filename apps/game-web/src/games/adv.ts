/**
 * 고급 게임 10종 — 오래 붙잡고 할 수 있는 게임(단계·기록·점점 빨라짐). 모두 직접 만든 코드.
 * 블록 낙하·꼬리 뱀·벽돌 깨기·지뢰 찾기·스도쿠·날갯짓 비행·우주 방어·보석 맞추기·점프 러너·색 채우기.
 */
import { APP_FONT } from '../ui/font.ts';
import { h, tr } from '../ui/dom.ts';
import { later, btn, canvas, dirs, loop, loungeReward, pad, rand, shuffle, type GameCtx, type GameDef } from './kit.ts';

const G = (id: string, name: string, desc: string, art: string, unit: string, better: 'high' | 'low', run: (c: GameCtx) => void): GameDef => ({ id, cat: 'adv', name, desc, art, unit, better, run });
const hud = () => { const el = h('div', { class: 'gx-hud num' }); return { el, set: (...kv: [string, string | number][]) => el.replaceChildren(...kv.map(([k, v]) => h('span', {}, k, ' ', h('b', {}, String(v))))) }; };
const LIME = '#d8f34e', BG = '#141417';

/* 1. 블록 낙하 */
const SHAPES = [[[1, 1, 1, 1]], [[1, 1], [1, 1]], [[0, 1, 0], [1, 1, 1]], [[1, 0, 0], [1, 1, 1]], [[0, 0, 1], [1, 1, 1]], [[1, 1, 0], [0, 1, 1]], [[0, 1, 1], [1, 1, 0]]];
const COL = ['#4fd1e8', '#f8c630', '#b07cff', '#4f7cf0', '#ff9f43', '#6fcf5f', '#ff5f55'];
const blocks = G('blocks', '블록 낙하', '줄을 채우면 사라져요. 갈수록 빨라져요', 'game', '점', 'high', (c) => {
  const CW = 10, CH = 20, S = 16, { cv, g } = canvas(CW * S, CH * S, '블록 낙하 판'), hd = hud();
  const board = Array.from({ length: CH }, () => new Array<number>(CW).fill(-1));
  let piece = { m: SHAPES[0]!, k: 0, x: 3, y: 0 }, next = rand(7), score = 0, lines = 0, t = 0, over = false;
  const fits = (m: number[][], x: number, y: number) => m.every((r, i) => r.every((v, j) => !v || (x + j >= 0 && x + j < CW && y + i < CH && (y + i < 0 || board[y + i]![x + j] === -1))));
  const spawn = () => { piece = { m: SHAPES[next]!, k: next, x: 3, y: -1 }; next = rand(7); if (!fits(piece.m, piece.x, 0)) { over = true; c.end(score); } };
  const lock = () => { piece.m.forEach((r, i) => r.forEach((v, j) => { if (v && piece.y + i >= 0) board[piece.y + i]![piece.x + j] = piece.k; }));
    let n = 0; for (let y = CH - 1; y >= 0; y--) if (board[y]!.every((v) => v >= 0)) { board.splice(y, 1); board.unshift(new Array<number>(CW).fill(-1)); n++; y++; }
    if (n) { lines += n; score += [0, 100, 300, 500, 800][n]! * (1 + Math.floor(lines / 10)); c.sfx(n >= 2 ? 'combo' : 'correct'); if (n >= 4) { c.sfx('boom'); c.sfx('cheer'); } } else c.sfx('wood'); spawn(); };
  const rot = (m: number[][]) => m[0]!.map((_, j) => m.map((r) => r[j]!).reverse());
  const act = (d: string) => { if (over) return;
    if (d === 'left' && fits(piece.m, piece.x - 1, piece.y)) { piece.x--; c.sfx('step'); } else if (d === 'right' && fits(piece.m, piece.x + 1, piece.y)) { piece.x++; c.sfx('step'); }
    else if (d === 'down') { if (fits(piece.m, piece.x, piece.y + 1)) { piece.y++; score += 1; } }
    else if (d === 'up' || d === 'act') { const r = rot(piece.m); for (const k of [0, -1, 1, -2, 2]) if (fits(r, piece.x + k, piece.y)) { piece.m = r; piece.x += k; c.sfx('tap'); break; } } };
  const drop = () => { while (fits(piece.m, piece.x, piece.y + 1)) { piece.y++; score += 2; } c.sfx('hit'); lock(); };
  dirs(c, cv, act);
  loop(c, (dt) => {
    if (over) return false; t += dt; const speed = Math.max(.08, .7 - Math.floor(lines / 10) * .07);
    if (t > speed) { t = 0; if (fits(piece.m, piece.x, piece.y + 1)) piece.y++; else lock(); }
    g.fillStyle = BG; g.fillRect(0, 0, CW * S, CH * S);
    const cell = (x: number, y: number, k: number, a = 1) => { g.globalAlpha = a; g.fillStyle = COL[k]!; g.fillRect(x * S + 1, y * S + 1, S - 2, S - 2); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x * S + 1, y * S + 1, S - 2, 3); g.globalAlpha = 1; };
    board.forEach((r, y) => r.forEach((v, x) => { if (v >= 0) cell(x, y, v); }));
    let gy = piece.y; while (fits(piece.m, piece.x, gy + 1)) gy++;
    piece.m.forEach((r, i) => r.forEach((v, j) => { if (v) { cell(piece.x + j, gy + i, piece.k, .2); cell(piece.x + j, piece.y + i, piece.k); } }));
    hd.set(['점수', score], ['줄', lines], ['단계', 1 + Math.floor(lines / 10)]);
  });
  spawn();
  c.stage.replaceChildren(hd.el, cv, pad(act, '회전'), btn('바로 내리기', 'btn btn--line btn--block', drop));
});

/* 2. 꼬리 뱀 */
const snake = G('snake', '꼬리 뱀', '먹이를 먹을수록 길어지고 빨라져요', 'game', '점', 'high', (c) => {
  const N = 18, S = 18, { cv, g } = canvas(N * S, N * S, '뱀 게임 판'), hd = hud();
  let body = [[9, 9], [8, 9], [7, 9]], dir = [1, 0], nd = [1, 0], food = [13, 9], t = 0, score = 0, over = false, go = false;
  const place = () => { do food = [rand(N), rand(N)]; while (body.some(([x, y]) => x === food[0] && y === food[1])); };
  const turn = (d: string) => { go = true; const v = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[d as 'up']; if (v && (v[0] !== -dir[0]! || v[1] !== -dir[1]!)) nd = v; };
  dirs(c, cv, turn);
  loop(c, (dt) => {
    if (over) return false; if (go) t += dt;
    if (t > Math.max(.06, .16 - score * .002)) { t = 0; dir = nd; const hx = body[0]![0]! + dir[0]!, hy = body[0]![1]! + dir[1]!;
      if (hx < 0 || hy < 0 || hx >= N || hy >= N || body.some(([x, y]) => x === hx && y === hy)) { over = true; c.sfx('boom'); c.end(score); return false; }
      body.unshift([hx, hy]); if (hx === food[0] && hy === food[1]) { score++; c.sfx('coin'); place(); } else body.pop(); }
    g.fillStyle = BG; g.fillRect(0, 0, N * S, N * S);
    g.fillStyle = '#ff5f55'; g.beginPath(); g.arc(food[0]! * S + S / 2, food[1]! * S + S / 2, S / 2.4, 0, 7); g.fill();
    body.forEach(([x, y], i) => { g.fillStyle = i ? '#a9c43a' : LIME; g.beginPath(); g.roundRect(x! * S + 1, y! * S + 1, S - 2, S - 2, 5); g.fill(); });
    if (!go) { g.fillStyle = '#fff'; g.font = `800 16px ${APP_FONT}`; g.textAlign = 'center'; g.fillText('방향을 누르면 시작', N * S / 2, N * S / 2 + 50); }
    hd.set(['먹이', score], ['길이', body.length]);
  });
  c.stage.replaceChildren(hd.el, cv, pad(turn));
});

/* 3. 벽돌 깨기 */
const breakout = G('breakout', '벽돌 깨기', '공을 튕겨 벽돌을 모두 깨요', 'game', '점', 'high', (c) => {
  const W = 320, H = 420, { cv, g } = canvas(W, H, '벽돌 깨기 판'), hd = hud();
  let px = W / 2, bx = W / 2, by = H - 60, vx = 160, vy = -260, lives = 3, score = 0, level = 1, stuck = true; let t0b = performance.now();
  let bricks: { x: number; y: number; hp: number }[] = [];
  const build = () => { bricks = []; for (let r = 0; r < 5 + Math.min(3, level); r++) for (let i = 0; i < 8; i++) bricks.push({ x: 8 + i * 38, y: 40 + r * 18, hp: r < level - 1 ? 2 : 1 }); };
  build();
  const move = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); px = Math.max(30, Math.min(W - 30, ((e.clientX - r.left) / r.width) * W)); };
  cv.addEventListener('pointermove', move); cv.addEventListener('pointerdown', (e) => { move(e); stuck = false; }); cv.style.touchAction = 'pinch-zoom';
  dirs(c, h('div'), (d) => { if (d === 'left') px = Math.max(30, px - 30); if (d === 'right') px = Math.min(W - 30, px + 30); if (d === 'act') stuck = false; });
  loop(c, (dt) => {
    if (stuck) { bx = px; by = H - 40; } else { bx += vx * dt; by += vy * dt; }
    if (bx < 6 || bx > W - 6) { vx = -vx; bx = Math.max(6, Math.min(W - 6, bx)); c.sfx('tick'); } if (by < 6) { vy = Math.abs(vy); c.sfx('tick'); }
    if (by > H - 36 && by < H - 26 && Math.abs(bx - px) < 34 && vy > 0) { vy = -Math.abs(vy); vx = (bx - px) * 7; c.sfx('wood'); }
    if (by > H) { lives--; stuck = true; c.sfx('wrong'); if (lives === 1) c.sfx('heart'); if (!lives) { c.end(score); return false; } }
    for (const b of bricks) if (b.hp > 0 && bx > b.x && bx < b.x + 34 && by > b.y && by < b.y + 14) { b.hp--; vy = -vy; score += 10; c.sfx('hit'); break; }
    if (bricks.every((b) => b.hp <= 0)) { void loungeReward('breakout', level, performance.now() - t0b); t0b = performance.now(); level++; vy *= 1.08; vx *= 1.08; stuck = true; build(); c.sfx('win'); }
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    bricks.forEach((b, i) => { if (b.hp > 0) { g.fillStyle = b.hp > 1 ? '#fff' : COL[Math.floor(i / 8) % 7]!; g.fillRect(b.x, b.y, 34, 14); } });
    g.fillStyle = LIME; g.beginPath(); g.roundRect(px - 30, H - 30, 60, 10, 5); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, by, 6, 0, 7); g.fill();
    hd.set(['점수', score], ['목숨', '♥'.repeat(lives)], ['단계', level]);
  });
  c.stage.replaceChildren(hd.el, cv, h('p', { class: 'lx-fine' }, '화면을 누르거나 끌어서 받침을 움직여요'));
});

/* 4. 지뢰 찾기 */
const mines = G('mines', '지뢰 찾기', '숫자를 보고 지뢰를 피해 칸을 열어요', 'board', '초', 'low', (c) => {
  const N = 9, M = 10, hd = hud(); let grid: { m: boolean; o: boolean; f: boolean; n: number }[] = [], first = true, flag = false, t0 = 0, done = false, opened = 0;
  const box = h('div', { class: 'gx-mines' });
  const nb = (i: number) => { const x = i % N, y = Math.floor(i / N), r: number[] = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if ((dx || dy) && nx >= 0 && ny >= 0 && nx < N && ny < N) r.push(ny * N + nx); } return r; };
  const init = (safe: number) => { grid = Array.from({ length: N * N }, () => ({ m: false, o: false, f: false, n: 0 })); const ban = new Set([safe, ...nb(safe)]);
    shuffle(Array.from({ length: N * N }, (_, i) => i).filter((i) => !ban.has(i))).slice(0, M).forEach((i) => (grid[i]!.m = true)); grid.forEach((g2, i) => (g2.n = nb(i).filter((j) => grid[j]!.m).length)); };
  const open = (i: number) => { const s = grid[i]!; if (s.o || s.f) return; s.o = true; opened++; if (!s.n && !s.m) nb(i).forEach(open); };
  const paint = () => box.replaceChildren(...Array.from({ length: N * N }, (_, i) => { const s = grid[i];
    const b = h('button', { type: 'button', class: `gx-mc${s?.o ? ' is-o' : ''}${s?.o && s.m ? ' is-boom' : ''}`, 'data-n': s?.o ? String(s.n) : '', 'aria-label': `${Math.floor(i / N) + 1}줄 ${i % N + 1}칸, ${s?.f ? '깃발' : s?.o ? (s.m ? '지뢰' : `주변 지뢰 ${s.n}개`) : '닫힘'}` }, s?.f ? '🚩' : s?.o ? (s.m ? '💣' : s.n || '') : '');
    b.addEventListener('click', () => { if (done) return; if (first) { init(i); first = false; t0 = performance.now(); }
      const s2 = grid[i]!; if (flag) { if (!s2.o) { s2.f = !s2.f; c.sfx('tap'); } paint(); return; }
      if (s2.f) return; if (s2.m) { grid.forEach((x) => { if (x.m) x.o = true; }); done = true; c.sfx('boom'); paint(); later(c, () => c.end(0, '지뢰를 밟았어요'), 900); return; }
      open(i); c.sfx('flip'); paint(); if (opened === N * N - M) { done = true; c.end(Math.round((performance.now() - t0) / 100) / 10); } });
    return b; }));
  const fb = btn('🚩 깃발 꽂기: 꺼짐', 'btn btn--line btn--block', () => { flag = !flag; fb.textContent = tr(`🚩 깃발 꽂기: ${flag ? '켜짐' : '꺼짐'}`); fb.setAttribute('aria-pressed', String(flag)); });
  hd.set(['지뢰', M], ['판', `${N}×${N}`]); paint(); c.stage.replaceChildren(hd.el, box, fb);
});

/* 5. 스도쿠 */
function sudokuFull(): number[] {
  const g2 = new Array<number>(81).fill(0);
  const ok = (i: number, v: number) => { const r = Math.floor(i / 9), cc = i % 9, br = r - r % 3, bc = cc - cc % 3; for (let k = 0; k < 9; k++) if (g2[r * 9 + k] === v || g2[k * 9 + cc] === v || g2[(br + Math.floor(k / 3)) * 9 + bc + k % 3] === v) return false; return true; };
  const fill = (i: number): boolean => { if (i === 81) return true; for (const v of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])) if (ok(i, v)) { g2[i] = v; if (fill(i + 1)) return true; g2[i] = 0; } return false; };
  fill(0); return g2;
}
/** 풀이 개수 (최대 2까지만 셈) — 답이 하나뿐인 문제만 내기 위해 */
function sudokuCount(g: number[]): number {
  const ok = (i: number, v: number) => { const r = Math.floor(i / 9), cc = i % 9, br = r - r % 3, bc = cc - cc % 3; for (let k = 0; k < 9; k++) if (g[r * 9 + k] === v || g[k * 9 + cc] === v || g[(br + Math.floor(k / 3)) * 9 + bc + k % 3] === v) return false; return true; };
  let n = 0; const go = (i: number): void => { while (i < 81 && g[i]) i++; if (i === 81) { n++; return; } for (let v = 1; v <= 9 && n < 2; v++) if (ok(i, v)) { g[i] = v; go(i + 1); g[i] = 0; } };
  go(0); return n;
}
const sudoku = G('sudoku', '스도쿠', '가로·세로·3×3에 1~9를 한 번씩', 'quiz', '초', 'low', (c) => {
  const sol = sudokuFull(), cur = sol.map((v) => v), given = new Array<boolean>(81).fill(true), t0 = performance.now();
  let holes = 0; for (const i of shuffle(Array.from({ length: 81 }, (_, i) => i))) { if (holes >= 42) break; const v = cur[i]!; cur[i] = 0; if (sudokuCount(cur) === 1) { given[i] = false; holes++; } else cur[i] = v; }
  let sel = -1, mistakes = 0; const hd = hud(), box = h('div', { class: 'gx-sdk' });
  const paint = () => { hd.set(['실수', `${mistakes}/3`], ['남은 칸', cur.filter((v) => !v).length]);
    box.replaceChildren(...cur.map((v, i) => { const b = h('button', { type: 'button', class: `gx-sc${given[i] ? ' is-g' : ''}${i === sel ? ' is-sel' : ''}${sel >= 0 && v && v === cur[sel] ? ' is-same' : ''}`, 'data-r': String(Math.floor(i / 9)), 'data-c': String(i % 9), 'aria-label': `${Math.floor(i / 9) + 1}줄 ${i % 9 + 1}칸, ${v || '빈칸'}` }, v || '');
      b.addEventListener('click', () => { sel = i; c.sfx('tap'); paint(); }); return b; })); };
  const put = (v: number) => { if (sel < 0 || given[sel]) return; if (sol[sel] === v) { cur[sel] = v; given[sel] = true; c.sfx('correct'); if (cur.every((x, i) => x === sol[i])) { c.end(Math.round((performance.now() - t0) / 1000)); return; } }
    else { mistakes++; c.sfx('wrong'); if (mistakes >= 3) { c.end(0, '실수 3번이에요'); return; } } paint(); };
  paint(); c.stage.replaceChildren(hd.el, box, h('div', { class: 'gx-nums' }, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((v) => btn(String(v), 'btn btn--ghost', () => put(v)))));
});

/* 6. 날갯짓 비행 */
const flyer = G('flyer', '날갯짓 비행', '눌러서 날아올라 기둥 사이를 지나요', 'game', '점', 'high', (c) => {
  const W = 320, H = 440, { cv, g } = canvas(W, H, '비행 게임'), hd = hud();
  let y = H / 2, v = 0, score = 0, started = false, over = false, t = 0; const pipes: { x: number; gap: number; passed: boolean }[] = [];
  const flap = () => { if (over) return; started = true; v = -290; c.sfx('jump'); };
  cv.addEventListener('pointerdown', flap); dirs(c, h('div'), (d) => { if (d === 'act' || d === 'up') flap(); });
  loop(c, (dt) => {
    if (started) { v += 900 * dt; y += v * dt; t += dt; if (t > 1.5) { t = 0; pipes.push({ x: W, gap: 90 + rand(H - 260), passed: false }); } }
    g.fillStyle = '#10161f'; g.fillRect(0, 0, W, H); g.fillStyle = '#1c2a12'; g.fillRect(0, H - 30, W, 30);
    for (const p of pipes) { if (started) p.x -= 130 * dt; g.fillStyle = LIME; g.fillRect(p.x, 0, 50, p.gap); g.fillRect(p.x, p.gap + 130, 50, H); g.fillStyle = '#9fb52c'; g.fillRect(p.x - 3, p.gap - 14, 56, 14); g.fillRect(p.x - 3, p.gap + 130, 56, 14);
      if (!p.passed && p.x + 50 < 70) { p.passed = true; score++; c.sfx('coin'); }
      if (70 + 14 > p.x && 70 - 14 < p.x + 50 && (y - 12 < p.gap || y + 12 > p.gap + 130)) over = true; }
    while (pipes[0] && pipes[0].x < -60) pipes.shift();
    if (y > H - 42 || y < 0) over = true;
    g.save(); g.translate(70, y); g.rotate(Math.max(-.5, Math.min(1.2, v / 500))); g.fillStyle = '#f8c630'; g.beginPath(); g.ellipse(0, 0, 16, 12, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(6, -4, 4, 0, 7); g.fill(); g.fillStyle = '#ff9f43'; g.beginPath(); g.moveTo(14, 0); g.lineTo(24, 3); g.lineTo(14, 6); g.fill(); g.restore();
    if (!started) { g.fillStyle = '#fff'; g.font = `800 18px ${APP_FONT}`; g.textAlign = 'center'; g.fillText('화면을 눌러 시작', W / 2, H / 2 + 60); }
    hd.set(['점수', score]);
    if (over) { c.sfx('boom'); c.end(score); return false; }
  });
  c.stage.replaceChildren(hd.el, cv);
});

/* 7. 우주 방어 */
const shooter = G('shooter', '우주 방어', '움직이며 쏘아 몰려오는 적을 막아요', 'game', '점', 'high', (c) => {
  const W = 320, H = 440, { cv, g } = canvas(W, H, '우주 방어'), hd = hud();
  let x = W / 2, score = 0, hp = 3, t = 0, ft = 0, wave = 1; const shots: { x: number; y: number }[] = [], foes: { x: number; y: number; v: number; hp: number }[] = [];
  const stars = Array.from({ length: 40 }, () => ({ x: rand(W), y: rand(H), s: 1 + rand(3) }));
  const move = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); x = Math.max(16, Math.min(W - 16, ((e.clientX - r.left) / r.width) * W)); };
  cv.addEventListener('pointermove', move); cv.addEventListener('pointerdown', move); cv.style.touchAction = 'pinch-zoom';
  dirs(c, h('div'), (d) => { if (d === 'left') x = Math.max(16, x - 24); if (d === 'right') x = Math.min(W - 16, x + 24); });
  loop(c, (dt) => {
    t += dt; ft += dt; wave = 1 + Math.floor(score / 300);
    if (ft > .22) { ft = 0; shots.push({ x, y: H - 50 }); c.sfx('laser'); }
    if (t > Math.max(.3, 1.1 - wave * .1)) { t = 0; foes.push({ x: 20 + rand(W - 40), y: -20, v: 60 + wave * 15 + rand(40), hp: wave > 3 && !rand(3) ? 2 : 1 }); }
    g.fillStyle = '#07070b'; g.fillRect(0, 0, W, H); g.fillStyle = '#ffffff55'; for (const s of stars) { s.y = (s.y + s.s * 40 * dt) % H; g.fillRect(s.x, s.y, s.s, s.s); }
    for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i]!; s.y -= 420 * dt; g.fillStyle = LIME; g.fillRect(s.x - 2, s.y, 4, 12); if (s.y < -10) shots.splice(i, 1); }
    for (let i = foes.length - 1; i >= 0; i--) { const f = foes[i]!; f.y += f.v * dt;
      g.fillStyle = f.hp > 1 ? '#b07cff' : '#ff5f55'; g.beginPath(); g.moveTo(f.x, f.y + 14); g.lineTo(f.x - 14, f.y - 10); g.lineTo(f.x + 14, f.y - 10); g.fill();
      const hit = shots.findIndex((s) => Math.abs(s.x - f.x) < 14 && Math.abs(s.y - f.y) < 14);
      if (hit >= 0) { shots.splice(hit, 1); if (--f.hp <= 0) { foes.splice(i, 1); score += 10; c.sfx('hit'); } continue; }
      if (f.y > H - 40 && Math.abs(f.x - x) < 22 || f.y > H) { foes.splice(i, 1); hp--; c.sfx('boom'); if (hp <= 0) { c.end(score); return false; } } }
    g.fillStyle = '#e8e8ee'; g.beginPath(); g.moveTo(x, H - 54); g.lineTo(x - 16, H - 24); g.lineTo(x + 16, H - 24); g.fill(); g.fillStyle = LIME; g.fillRect(x - 3, H - 24, 6, 6);
    hd.set(['점수', score], ['방어막', '◆'.repeat(hp)], ['물결', wave]);
  });
  c.stage.replaceChildren(hd.el, cv, h('p', { class: 'lx-fine' }, '손가락으로 끌어 움직이면 자동으로 쏴요'));
});

/* 8. 보석 맞추기 */
const GEM = ['#ff5f55', '#f8c630', '#6fcf5f', '#4fa8f0', '#b07cff', '#ff9f43'];
const gems = G('gems', '보석 맞추기', '이웃 보석을 바꿔 3개 이상 맞춰요 (60초)', 'gift', '점', 'high', (c) => {
  const N = 8, hd = hud(); let b = Array.from({ length: N * N }, () => rand(6)), sel = -1, score = 0, left = 60, busy = false, combo = 0;
  const box = h('div', { class: 'gx-gems' });
  const runs = () => { const m = new Set<number>(); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, v = b[i]!; if (v < 0) continue;
    if (x < N - 2 && b[i + 1] === v && b[i + 2] === v) [i, i + 1, i + 2].forEach((k) => m.add(k)); if (y < N - 2 && b[i + N] === v && b[i + 2 * N] === v) [i, i + N, i + 2 * N].forEach((k) => m.add(k)); } return m; };
  while (runs().size) b = b.map(() => rand(6));
  const paint = () => box.replaceChildren(...b.map((v, i) => { const e = h('button', { type: 'button', class: `gx-gem${i === sel ? ' is-sel' : ''}`, 'aria-label': `보석 ${i + 1}` }, h('i', {})); (e.firstChild as HTMLElement).style.background = v >= 0 ? GEM[v]! : 'transparent';
    e.addEventListener('click', () => tap(i)); return e; }));
  const settle = async () => { busy = true; combo = 0; for (;;) { const m = runs(); if (!m.size) break; combo++; score += m.size * 10 * combo; c.sfx(combo > 1 ? 'combo' : 'correct'); if (combo > 2) c.sfx('boom'); m.forEach((k) => (b[k] = -1)); paint(); await new Promise<void>((r) => later(c, r, 180));
      for (let x = 0; x < N; x++) { const col = [] as number[]; for (let y = N - 1; y >= 0; y--) if (b[y * N + x]! >= 0) col.push(b[y * N + x]!); for (let y = N - 1, k = 0; y >= 0; y--, k++) b[y * N + x] = col[k] ?? rand(6); } paint(); await new Promise<void>((r) => later(c, r, 140)); } busy = false; };
  const tap = (i: number) => { if (busy || left <= 0) return; if (sel < 0) { sel = i; c.sfx('tap'); paint(); return; }
    const a = sel; sel = -1; const adj = Math.abs(a - i) === N || (Math.abs(a - i) === 1 && Math.floor(a / N) === Math.floor(i / N));
    if (!adj) { sel = i; paint(); return; } [b[a], b[i]] = [b[i]!, b[a]!];
    if (!runs().size) { [b[a], b[i]] = [b[i]!, b[a]!]; c.sfx('wrong'); paint(); return; } void settle(); };
  const tm = setInterval(() => { left--; if (left > 0 && left <= 10) c.sfx(left <= 5 ? 'heart' : 'tick'); hd.set(['점수', score], ['남은 시간', `${left}초`]); if (left <= 0) { clearInterval(tm); c.end(score); } }, 1000);
  c.onDispose(() => clearInterval(tm)); hd.set(['점수', 0], ['남은 시간', '60초']); paint(); c.stage.replaceChildren(hd.el, box);
});

/* 9. 점프 러너 */
const runner = G('runner', '점프 러너', '눌러서 장애물을 뛰어넘어요. 점점 빨라져요', 'game', 'm', 'high', (c) => {
  const W = 340, H = 220, { cv, g } = canvas(W, H, '점프 러너'), hd = hud(); const GY = H - 40;
  let y = GY, v = 0, dist = 0, speed = 220, t = 0, over = false, go = false; const obs: { x: number; w: number; h: number; fly: boolean }[] = [];
  const jump = () => { go = true; if (y >= GY - 1) { v = -470; c.sfx('jump'); } };
  cv.addEventListener('pointerdown', jump); dirs(c, h('div'), (d) => { if (d === 'act' || d === 'up') jump(); });
  loop(c, (dt) => {
    if (over) return false; if (!go) { g.fillStyle = '#121216'; g.fillRect(0, 0, W, H); g.fillStyle = LIME; g.beginPath(); g.roundRect(46, GY - 30, 28, 30, 8); g.fill(); g.fillStyle = '#fff'; g.font = `800 16px ${APP_FONT}`; g.textAlign = 'center'; g.fillText('점프를 누르면 시작', W / 2, H / 2); return; } speed += dt * 6; dist += speed * dt / 10; v += 1300 * dt; y = Math.min(GY, y + v * dt); t += dt;
    if (t > .9 + Math.random() * .9) { t = 0; const fly = dist > 150 && !rand(4); obs.push({ x: W + 10, w: 16 + rand(18), h: fly ? 16 : 24 + rand(26), fly }); }
    g.fillStyle = '#121216'; g.fillRect(0, 0, W, H); g.fillStyle = '#2c2c31'; g.fillRect(0, GY, W, 2);
    for (let i = obs.length - 1; i >= 0; i--) { const o = obs[i]!; o.x -= speed * dt; const oy = o.fly ? GY - 62 : GY - o.h; g.fillStyle = o.fly ? '#ff9f43' : '#ff5f55'; g.fillRect(o.x, oy, o.w, o.h);
      if (60 + 14 > o.x && 60 - 14 < o.x + o.w && y > oy && y - 30 < oy + o.h) { over = true; c.sfx('boom'); c.end(Math.floor(dist)); } if (o.x < -40) obs.splice(i, 1); }
    g.fillStyle = LIME; g.beginPath(); g.roundRect(46, y - 30, 28, 30, 8); g.fill(); g.fillStyle = '#101010'; g.fillRect(64, y - 22, 4, 4);
    hd.set(['거리', `${Math.floor(dist)}m`], ['속도', Math.floor(speed / 10)]);
  });
  c.stage.replaceChildren(hd.el, cv, btn('점프', 'btn btn--block btn--lg', jump));
});

/* 10. 색 채우기 */
const FC = ['#ff5f55', '#f8c630', '#6fcf5f', '#4fa8f0', '#b07cff', '#d8f34e'];
const flood = G('flood', '색 채우기', '왼쪽 위부터 같은 색으로 22번 안에 판 전체를', 'board', '번', 'low', (c) => {
  const N = 12, MAX = 22; let b = Array.from({ length: N * N }, () => rand(6)), moves = 0; const hd = hud();
  const cv = h('div', { class: 'gx-flood' });
  const paint = () => { cv.replaceChildren(...b.map((v) => { const e = h('i', {}); e.style.background = FC[v]!; return e; })); hd.set(['쓴 횟수', `${moves}/${MAX}`]); };
  const pick = (col: number) => { const from = b[0]!; if (col === from) return; moves++; const st = [0], seen = new Set<number>();
    while (st.length) { const i = st.pop()!; if (seen.has(i) || b[i] !== from) continue; seen.add(i); b[i] = col; const x = i % N; if (x > 0) st.push(i - 1); if (x < N - 1) st.push(i + 1); if (i >= N) st.push(i - N); if (i < N * N - N) st.push(i + N); }
    c.sfx('flip'); paint(); if (b.every((v) => v === b[0])) c.end(moves); else if (moves >= MAX) c.end(0, '횟수를 다 썼어요'); };
  paint(); c.stage.replaceChildren(hd.el, cv, h('div', { class: 'gx-fcs' }, ...FC.map((col, i) => { const e = btn('', 'gx-fc', () => pick(i)); e.style.background = col; e.setAttribute('aria-label', tr(`${['빨강', '노랑', '초록', '파랑', '보라', '라임'][i]}`)); return e; })));
});

export const ADV: GameDef[] = [blocks, snake, breakout, mines, sudoku, flyer, shooter, gems, runner, flood];
