/**
 * 보드·카드 게임 10종 (컴퓨터와 대결). 체스 규칙만 chess.js(BSD-2-Clause, github.com/jhlywa/chess.js)를 쓰고 나머지는 직접 만든 코드.
 * 오목·리버시·사목 잇기·체커·점 잇기·만칼라·바둑 9줄·맞고(고스톱)·텍사스 홀덤·체스. 돈·포인트를 걸지 않는다.
 */
import { h, tr } from '../ui/dom.ts';
import { updateGameRecord } from './storage.ts';
import { btn, cardEl, deck, shuffle, sleep, type Card, type GameCtx, type GameDef } from './kit.ts';

const G = (id: string, name: string, desc: string, art: string, run: (c: GameCtx) => void, credit?: string): GameDef => ({ id, cat: 'board', name, desc, art, unit: '승', better: 'high', run, credit });
const status = () => h('p', { class: 'gx-msg', 'aria-live': 'polite' });
const winRec = (id: string, win: boolean) => { const k = `kkb-gx-w-${id}`; return updateGameRecord(() => localStorage.getItem(k), (value) => localStorage.setItem(k, value), win); };
const grid = (cls: string, n: number, cell: (i: number) => HTMLElement) => { const el = h('div', { class: `gx-board ${cls}` }, ...Array.from({ length: n }, (_, i) => cell(i))); return el; };
const finish = (c: GameCtx, id: string, win: boolean | null, text: string) => { const [w] = win === null ? [0] : winRec(id, win); c.sfx(win ? 'win' : win === null ? 'tap' : 'lose'); setTimeout(() => c.end(w, text), 900); };

/* 1. 오목 (15줄, 다섯 개 먼저) */
const gomoku = G('gomoku', '오목', '흑돌로 다섯 개를 먼저 이어요', 'board', (c) => {
  const N = 15, b = new Array<number>(N * N).fill(0), st = status(); let over = false, busy = false;
  const D = [[1, 0], [0, 1], [1, 1], [1, -1]];
  const line = (i: number, p: number, dx: number, dy: number) => { let n = 0, x = i % N + dx, y = Math.floor(i / N) + dy; while (x >= 0 && y >= 0 && x < N && y < N && b[y * N + x] === p) { n++; x += dx; y += dy; } return n; };
  const five = (i: number, p: number) => D.some(([dx, dy]) => 1 + line(i, p, dx!, dy!) + line(i, p, -dx!, -dy!) >= 5);
  const score = (i: number, p: number) => D.reduce((s, [dx, dy]) => { const n = line(i, p, dx!, dy!) + line(i, p, -dx!, -dy!); return s + [0, 4, 30, 400, 10000][Math.min(4, n)]!; }, 0);
  const ai = () => { let best = -1, bv = -1; for (let i = 0; i < N * N; i++) if (!b[i]) { const v = score(i, 2) * 1.1 + score(i, 1) + (7 - Math.abs(7 - i % N)) * .1 + (7 - Math.abs(7 - Math.floor(i / N))) * .1; if (v > bv) { bv = v; best = i; } } return best; };
  const el = grid('gx-go gx-go--15', N * N, (i) => { const x = h('button', { type: 'button', 'aria-label': `${Math.floor(i / N) + 1}행 ${i % N + 1}열` }); x.addEventListener('click', () => move(i)); return x; });
  const paint = (last = -1) => el.querySelectorAll('button').forEach((x, i) => { x.className = b[i] === 1 ? 'is-b' : b[i] === 2 ? 'is-w' : ''; if (i === last) x.classList.add('is-last'); });
  const move = (i: number) => { if (over || busy || b[i]) return; b[i] = 1; c.sfx('tap'); paint(i);
    if (five(i, 1)) { over = true; st.textContent = tr('이겼어요!'); finish(c, 'gomoku', true, '오목 승리'); return; }
    busy = true; st.textContent = tr('컴퓨터가 생각 중…'); setTimeout(() => { busy = false; if (over) return; const j = ai(); b[j] = 2; c.sfx('flip'); paint(j); st.textContent = tr('내 차례 (흑)');
      if (five(j, 2)) { over = true; st.textContent = tr('컴퓨터가 이겼어요'); finish(c, 'gomoku', false, '아쉬워요'); } }, 300); };
  st.textContent = tr('내 차례 (흑)'); c.stage.replaceChildren(el, st);
});

/* 2. 리버시 */
const reversi = G('reversi', '리버시', '상대 돌을 끼워 뒤집어요. 많은 쪽이 이겨요', 'board', (c) => {
  const b = new Array<number>(64).fill(0), st = status(); let busy = false, ended = false; b[27] = b[36] = 2; b[28] = b[35] = 1;
  const wt = (i: number) => { const x = i % 8, y = Math.floor(i / 8), e = (v: number) => v === 0 || v === 7, n = (v: number) => v === 1 || v === 6; if (e(x) && e(y)) return 100; if ((n(x) && (e(y) || n(y))) || (n(y) && e(x))) return -20; return e(x) || e(y) ? 10 : 0; };
  const flips = (i: number, p: number) => { if (b[i]) return []; const out: number[] = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { let x = i % 8 + dx!, y = Math.floor(i / 8) + dy!; const run: number[] = [];
      while (x >= 0 && y >= 0 && x < 8 && y < 8 && b[y * 8 + x] === 3 - p) { run.push(y * 8 + x); x += dx!; y += dy!; }
      if (run.length && x >= 0 && y >= 0 && x < 8 && y < 8 && b[y * 8 + x] === p) out.push(...run); } return out; };
  const moves = (p: number) => Array.from({ length: 64 }, (_, i) => i).filter((i) => flips(i, p).length);
  const el = grid('gx-rv', 64, (i) => { const x = h('button', { type: 'button', 'aria-label': `${Math.floor(i / 8) + 1}행 ${i % 8 + 1}열` }); x.addEventListener('click', () => play(i)); return x; });
  const paint = () => { const mv = new Set(moves(1)); el.querySelectorAll('button').forEach((x, i) => { x.className = b[i] === 1 ? 'is-b' : b[i] === 2 ? 'is-w' : mv.has(i) ? 'is-hint' : ''; });
    const n1 = b.filter((v) => v === 1).length, n2 = b.filter((v) => v === 2).length; st.textContent = tr(`나(흑) ${n1} : ${n2} 컴퓨터(백)`); };
  const end = () => { ended = true; const n1 = b.filter((v) => v === 1).length, n2 = b.filter((v) => v === 2).length; finish(c, 'reversi', n1 === n2 ? null : n1 > n2, `${n1} : ${n2}`); };
  const put = (i: number, p: number) => { flips(i, p).forEach((k) => (b[k] = p)); b[i] = p; };
  const aiTurn = async () => { busy = true; await sleep(400); for (;;) { const mv = moves(2); if (!mv.length) break; const pick = mv.sort((a, z) => (wt(z) + flips(z, 2).length) - (wt(a) + flips(a, 2).length))[0]!; put(pick, 2); c.sfx('flip'); paint(); if (moves(1).length) { busy = false; return; } if (!moves(2).length) break; await sleep(400); } busy = false; if (!moves(1).length) end(); };
  const play = (i: number) => { if (busy || ended) return; if (!flips(i, 1).length) { c.sfx('wrong'); return; } put(i, 1); c.sfx('tap'); paint(); if (!moves(2).length && !moves(1).length) end(); else void aiTurn(); };
  paint(); c.stage.replaceChildren(el, st);
});

/* 3. 사목 잇기 (7×6, 떨어뜨려 넷) */
const four = G('four', '사목 잇기', '칸에 돌을 떨어뜨려 네 개를 이어요', 'board', (c) => {
  const C = 7, R = 6, b = new Array<number>(C * R).fill(0), st = status(); let over = false, busy = false;
  const drop = (col: number, p: number) => { for (let r = R - 1; r >= 0; r--) if (!b[r * C + col]) { b[r * C + col] = p; return r * C + col; } return -1; };
  const win = (p: number) => { for (let r = 0; r < R; r++) for (let x = 0; x < C; x++) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) { let k = 0; for (; k < 4; k++) { const xx = x + dx! * k, yy = r + dy! * k; if (xx < 0 || yy < 0 || xx >= C || yy >= R || b[yy * C + xx] !== p) break; } if (k === 4) return true; } return false; };
  const evalB = () => { let s = 0; for (let r = 0; r < R; r++) if (b[r * C + 3] === 2) s += 3; else if (b[r * C + 3] === 1) s -= 3; return s; };
  const mm = (d: number, p: number, a: number, z: number): number => { if (win(2)) return 1000 + d; if (win(1)) return -1000 - d; if (!d || b.every((v) => v)) return evalB();
    let best = p === 2 ? -1e9 : 1e9; for (const col of [3, 2, 4, 1, 5, 0, 6]) { const i = drop(col, p); if (i < 0) continue; const v = mm(d - 1, 3 - p, a, z); b[i] = 0;
      if (p === 2) { best = Math.max(best, v); a = Math.max(a, v); } else { best = Math.min(best, v); z = Math.min(z, v); } if (z <= a) break; } return best; };
  const el = grid('gx-c4', C * R, (i) => { const x = h('button', { type: 'button', 'aria-label': `${i % C + 1}번째 줄에 넣기` }); x.addEventListener('click', () => go(i % C)); return x; });
  const paint = (last = -1) => el.querySelectorAll('button').forEach((x, i) => { x.className = b[i] === 1 ? 'is-r' : b[i] === 2 ? 'is-y' : ''; if (i === last) x.classList.add('is-drop'); });
  const go = (col: number) => { if (over || busy) return; const i = drop(col, 1); if (i < 0) return; c.sfx('tap'); paint(i);
    if (win(1)) { over = true; st.textContent = tr('이겼어요!'); return finish(c, 'four', true, '네 개 완성'); }
    busy = true; st.textContent = tr('컴퓨터 차례…'); setTimeout(() => { busy = false; let bc = 3, bv = -1e9; for (const cc of [3, 2, 4, 1, 5, 0, 6]) { const j = drop(cc, 2); if (j < 0) continue; const v = mm(4, 1, -1e9, 1e9); b[j] = 0; if (v > bv) { bv = v; bc = cc; } }
      const j = drop(bc, 2); c.sfx('flip'); paint(j); st.textContent = tr('내 차례 (빨강)'); if (win(2)) { over = true; st.textContent = tr('컴퓨터가 이겼어요'); finish(c, 'four', false, '아쉬워요'); } else if (b.every((v) => v)) { over = true; finish(c, 'four', null, '비겼어요'); } }, 250); };
  st.textContent = tr('내 차례 (빨강) · 줄을 눌러 떨어뜨려요'); c.stage.replaceChildren(el, st);
});

/* 4. 체커 (8×8, 잡을 수 있으면 꼭 잡기) */
const checkers = G('checkers', '체커', '대각선으로 뛰어넘어 상대 말을 잡아요', 'board', (c) => {
  const b = new Array<number>(64).fill(0), st = status(); let sel = -1, over = false, busy = false; // 1 나, 2 컴, 3 내 왕, 4 컴 왕
  for (let i = 0; i < 64; i++) if ((Math.floor(i / 8) + i % 8) % 2) { if (i < 24) b[i] = 2; else if (i >= 40) b[i] = 1; }
  const mine = (v: number, p: number) => v === p || v === p + 2;
  const mv = (p: number) => { const caps: [number, number, number][] = [], steps: [number, number, number][] = [];
    for (let i = 0; i < 64; i++) if (mine(b[i]!, p)) { const king = b[i]! > 2, ys = king ? [-1, 1] : p === 1 ? [-1] : [1];
      for (const dy of ys) for (const dx of [-1, 1]) { const x = i % 8 + dx, y = Math.floor(i / 8) + dy; if (x < 0 || y < 0 || x > 7 || y > 7) continue; const j = y * 8 + x;
        if (!b[j]) steps.push([i, j, -1]); else if (mine(b[j]!, 3 - p)) { const x2 = x + dx, y2 = y + dy; if (x2 >= 0 && y2 >= 0 && x2 < 8 && y2 < 8 && !b[y2 * 8 + x2]) caps.push([i, y2 * 8 + x2, j]); } } }
    return caps.length ? caps : steps; };
  const apply = ([f, t, cap]: [number, number, number]) => { b[t] = b[f]!; b[f] = 0; if (cap >= 0) b[cap] = 0; if (b[t] === 1 && t < 8) b[t] = 3; if (b[t] === 2 && t >= 56) b[t] = 4; };
  const el = grid('gx-ck', 64, (i) => { const x = h('button', { type: 'button', 'aria-label': `${Math.floor(i / 8) + 1}행 ${i % 8 + 1}열` }); x.addEventListener('click', () => tap(i)); return x; });
  const paint = () => { const legal = sel >= 0 ? mv(1).filter((m) => m[0] === sel).map((m) => m[1]) : []; el.querySelectorAll('button').forEach((x, i) => { x.className = `${(Math.floor(i / 8) + i % 8) % 2 ? 'is-dark' : ''} ${b[i] === 1 ? 'is-r' : b[i] === 2 ? 'is-k' : b[i] === 3 ? 'is-r is-king' : b[i] === 4 ? 'is-k is-king' : ''} ${i === sel ? 'is-sel' : ''} ${legal.includes(i) ? 'is-hint' : ''}`; }); };
  const check = () => { if (!mv(2).length) { over = true; finish(c, 'checkers', true, '체커 승리'); return true; } if (!mv(1).length) { over = true; finish(c, 'checkers', false, '아쉬워요'); return true; } return false; };
  const ai = async () => { busy = true; await sleep(400); let m = mv(2); let chain = true;
    while (chain && m.length) { const pick = m.sort((a, z) => (z[2] >= 0 ? 10 : 0) + Math.floor(z[1] / 8) - ((a[2] >= 0 ? 10 : 0) + Math.floor(a[1] / 8)))[0]!; apply(pick); c.sfx(pick[2] >= 0 ? 'hit' : 'flip'); paint();
      chain = pick[2] >= 0 && mv(2).some((x) => x[0] === pick[1] && x[2] >= 0); m = chain ? mv(2).filter((x) => x[0] === pick[1] && x[2] >= 0) : []; if (chain) await sleep(350); }
    busy = false; st.textContent = tr('내 차례 (빨강)'); check(); };
  const tap = (i: number) => { if (over || busy) return; if (mine(b[i]!, 1)) { sel = i; c.sfx('tap'); paint(); return; } const m = mv(1).find((x) => x[0] === sel && x[1] === i); if (!m) return;
    apply(m); c.sfx(m[2] >= 0 ? 'hit' : 'tap'); sel = -1; if (m[2] >= 0 && mv(1).some((x) => x[0] === i && x[2] >= 0)) { sel = i; paint(); st.textContent = tr('한 번 더 잡을 수 있어요'); return; } paint(); if (!check()) { st.textContent = tr('컴퓨터 차례…'); void ai(); } };
  paint(); st.textContent = tr('내 차례 (빨강) · 말을 누르고 갈 곳을 눌러요'); c.stage.replaceChildren(el, st);
});

/* 5. 점 잇기 상자 */
const dots = G('dots', '점 잇기', '선을 그어 상자를 닫으면 내 칸, 한 번 더', 'board', (c) => {
  const N = 4, st = status(); // 상자 N×N
  const H2 = new Array<number>((N + 1) * N).fill(0), V = new Array<number>(N * (N + 1)).fill(0), box = new Array<number>(N * N).fill(0); let over = false, busy = false;
  const sides = (bx: number) => { const x = bx % N, y = Math.floor(bx / N); return [H2[y * N + x], H2[(y + 1) * N + x], V[y * (N + 1) + x], V[y * (N + 1) + x + 1]].filter(Boolean).length; };
  const take = (p: number) => { let got = 0; box.forEach((v, i) => { if (!v && sides(i) === 4) { box[i] = p; got++; } }); return got; };
  const wrap = h('div', { class: 'gx-dots' });
  const paint = () => { wrap.replaceChildren(); for (let y = 0; y <= 2 * N; y++) for (let x = 0; x <= 2 * N; x++) {
    if (y % 2 === 0 && x % 2 === 0) wrap.append(h('i', { class: 'd' }));
    else if (y % 2 === 0) { const k = (y / 2) * N + (x - 1) / 2, e = h('button', { type: 'button', class: `hl${H2[k] ? ` p${H2[k]}` : ''}`, 'aria-label': '가로선' }); e.addEventListener('click', () => mine('h', k)); wrap.append(e); }
    else if (x % 2 === 0) { const k = ((y - 1) / 2) * (N + 1) + x / 2, e = h('button', { type: 'button', class: `vl${V[k] ? ` p${V[k]}` : ''}`, 'aria-label': '세로선' }); e.addEventListener('click', () => mine('v', k)); wrap.append(e); }
    else { const k = ((y - 1) / 2) * N + (x - 1) / 2; wrap.append(h('span', { class: `bx${box[k] ? ` p${box[k]}` : ''}` }, box[k] === 1 ? '나' : box[k] === 2 ? '컴' : '')); } }
    st.textContent = tr(`나 ${box.filter((v) => v === 1).length} : ${box.filter((v) => v === 2).length} 컴퓨터`); };
  const done = () => { if (box.every(Boolean)) { over = true; const a = box.filter((v) => v === 1).length, b2 = N * N - a; finish(c, 'dots', a === b2 ? null : a > b2, `${a} : ${b2}`); return true; } return false; };
  const lines = () => [...H2.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0).map((i) => ['h', i] as const), ...V.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0).map((i) => ['v', i] as const)];
  const set = (t: 'h' | 'v', k: number, p: number) => { (t === 'h' ? H2 : V)[k] = p; };
  const ai = async () => { busy = true; try { for (;;) { await sleep(350); const all = lines(); if (!all.length) return;
    const score = (t: 'h' | 'v', k: number) => { set(t, k, 2); const g2 = box.map((v, i) => (!v && sides(i) === 4 ? 1 : 0)).reduce((a: number, b2) => a + b2, 0), bad = box.map((v, i) => (!v && sides(i) === 3 ? 1 : 0)).reduce((a: number, b2) => a + b2, 0); set(t, k, 0); return g2 * 10 - bad * 3 + Math.random(); };
    const [t, k] = all.sort((a, z) => score(z[0], z[1]) - score(a[0], a[1]))[0]!; set(t, k, 2); c.sfx('tick'); const got = take(2); paint(); if (done() || !got) return; } } finally { busy = false; } };
  const mine = (t: 'h' | 'v', k: number) => { if (over || busy || (t === 'h' ? H2 : V)[k]) return; set(t, k, 1); c.sfx('tap'); const got = take(1); paint(); if (got) c.sfx('coin'); if (done()) return; if (!got) void ai(); };
  paint(); c.stage.replaceChildren(wrap, st);
});

/* 6. 만칼라 (칼라) */
const mancala = G('mancala', '만칼라', '구멍의 씨앗을 나눠 담아 내 창고에 많이', 'board', (c) => {
  const p = [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0], st = status(); let over = false, busy = false; // 0~5 내 구멍, 6 내 창고, 7~12 컴, 13 컴 창고
  const sow = (i: number, me: boolean) => { let n = p[i]!; p[i] = 0; let k = i; while (n) { k = (k + 1) % 14; if (k === (me ? 13 : 6)) continue; p[k]!++; n--; }
    const own = me ? k <= 5 : k >= 7 && k <= 12; if (own && p[k] === 1 && p[12 - k]) { p[me ? 6 : 13]! += p[12 - k]! + 1; p[k] = 0; p[12 - k] = 0; c.sfx('hit'); }
    return k === (me ? 6 : 13); };
  const end = () => { if (p.slice(0, 6).every((v) => !v) || p.slice(7, 13).every((v) => !v)) { for (let i = 0; i < 6; i++) { p[6]! += p[i]!; p[i] = 0; p[13]! += p[i + 7]!; p[i + 7] = 0; } over = true; paint(); finish(c, 'mancala', p[6] === p[13] ? null : p[6]! > p[13]!, `${p[6]} : ${p[13]}`); return true; } return false; };
  const el = h('div', { class: 'gx-kalah' });
  const paint = () => { const pit = (i: number) => { const b = h('button', { type: 'button', class: 'pit', disabled: i > 6 || !p[i] || over, 'aria-label': `${p[i]}개` }, h('b', {}, String(p[i])), h('span', { class: 'seeds', 'aria-hidden': 'true' }, ...Array.from({ length: Math.min(12, p[i]!) }, () => h('i', {})))); b.addEventListener('click', () => go(i)); return b; };
    el.replaceChildren(h('div', { class: 'store' }, h('small', {}, '컴퓨터'), h('b', {}, String(p[13]))), h('div', { class: 'row top' }, ...[12, 11, 10, 9, 8, 7].map(pit)), h('div', { class: 'row' }, ...[0, 1, 2, 3, 4, 5].map(pit)), h('div', { class: 'store me' }, h('small', {}, '나'), h('b', {}, String(p[6])))); };
  const ai = async () => { busy = true; try { for (;;) { await sleep(500); const opts = [7, 8, 9, 10, 11, 12].filter((i) => p[i]); if (!opts.length) return;
    const pick = opts.find((i) => (i + p[i]!) === 13) ?? opts.sort((a, z) => p[z]! - p[a]!)[0]!; const again = sow(pick, false); c.sfx('flip'); paint(); if (end() || !again) { st.textContent = tr('내 차례 · 아래 구멍을 골라요'); return; } } } finally { busy = false; } };
  const go = (i: number) => { if (over || busy || !p[i]) return; const again = sow(i, true); c.sfx('tap'); paint(); if (end()) return; if (again) { st.textContent = tr('창고에 끝났어요! 한 번 더'); return; } st.textContent = tr('컴퓨터 차례…'); void ai(); };
  paint(); st.textContent = tr('내 차례 · 아래 구멍을 골라요 (반시계 방향)'); c.stage.replaceChildren(el, st);
});

/* 7. 바둑 9줄 (따내기 규칙, 두 번 연속 넘기면 끝 · 집+따낸 돌로 셈) */
const go9 = G('go9', '바둑 9줄', '상대 돌을 둘러싸 따내고 집을 넓혀요', 'board', (c) => {
  const N = 9, b = new Array<number>(81).fill(0), st = status(); const cap = [0, 0, 0]; let passes = 0, over = false, busy = false, ko = -1;
  const nb = (i: number) => { const x = i % N, r: number[] = []; if (x) r.push(i - 1); if (x < N - 1) r.push(i + 1); if (i >= N) r.push(i - N); if (i < 72) r.push(i + N); return r; };
  const group = (i: number) => { const p = b[i], seen = new Set([i]), st2 = [i]; let lib = 0; const libs = new Set<number>(); while (st2.length) { const k = st2.pop()!; for (const n of nb(k)) { if (!b[n]) libs.add(n); else if (b[n] === p && !seen.has(n)) { seen.add(n); st2.push(n); } } } lib = libs.size; return { stones: [...seen], lib }; };
  const place = (i: number, p: number, dry = false) => { if (b[i] || i === ko) return -1; b[i] = p; let took: number[] = [];
    const tk = new Set<number>(); for (const n of nb(i)) if (b[n] === 3 - p && !tk.has(n)) { const g2 = group(n); if (!g2.lib) g2.stones.forEach((k) => tk.add(k)); } took = [...tk];
    if (!took.length && !group(i).lib) { b[i] = 0; return -1; }
    if (dry) { b[i] = 0; return took.length; } took.forEach((k) => (b[k] = 0)); cap[p]! += took.length; ko = took.length === 1 ? took[0]! : -1; return took.length; };
  const el = grid('gx-go gx-go--9', 81, (i) => { const x = h('button', { type: 'button', 'aria-label': `${Math.floor(i / N) + 1}행 ${i % N + 1}열` }); x.addEventListener('click', () => me(i)); return x; });
  const paint = () => { el.querySelectorAll('button').forEach((x, i) => { x.className = b[i] === 1 ? 'is-b' : b[i] === 2 ? 'is-w' : ''; }); };
  const score = () => { const terr = [0, 0, 0], seen = new Set<number>(); for (let i = 0; i < 81; i++) if (!b[i] && !seen.has(i)) { const area = [i], st2 = [i], owners = new Set<number>(); seen.add(i);
    while (st2.length) { const k = st2.pop()!; for (const n of nb(k)) { if (!b[n] && !seen.has(n)) { seen.add(n); area.push(n); st2.push(n); } else if (b[n]) owners.add(b[n]!); } } if (owners.size === 1) terr[[...owners][0]!]! += area.length; }
    return [terr[1]! + cap[1]!, terr[2]! + cap[2]! + 6.5]; };
  const end = () => { over = true; const [a, z] = score(); st.textContent = tr(`나 ${a} : ${z} 컴퓨터 (덤 6.5)`); finish(c, 'go9', a! > z!, `${a} : ${z}`); };
  const ai = () => { busy = false; if (over) return; let best = -1, bv = -1e9; for (let i = 0; i < 81; i++) { if (b[i]) continue; const t = place(i, 2, true); if (t < 0) continue;
      b[i] = 2; const self = group(i).lib; let threat = 0; for (const n of nb(i)) if (b[n] === 1 && group(n).lib === 1) threat++; let eye = nb(i).every((n) => b[n] === 2) ? -50 : 0; b[i] = 0;
      const v = t * 30 + threat * 8 + Math.min(self, 4) * 2 - (self === 1 ? 20 : 0) + eye + (4 - Math.abs(4 - i % N)) + (4 - Math.abs(4 - Math.floor(i / N))) + Math.random() * 2;
      if (v > bv) { bv = v; best = i; } }
    if (best < 0 || bv < -5) { passes++; st.textContent = tr('컴퓨터가 넘겼어요'); if (passes >= 2) end(); return; } passes = 0; place(best, 2); c.sfx('flip'); paint(); st.textContent = tr(`내 차례 (흑) · 따낸 돌 ${cap[1]} : ${cap[2]}`); };
  const me = (i: number) => { if (over || busy) return; const t = place(i, 1); if (t < 0) { c.sfx('wrong'); return; } passes = 0; c.sfx(t ? 'hit' : 'tap'); paint(); busy = true; setTimeout(ai, 250); };
  paint(); st.textContent = tr('내 차례 (흑)'); c.stage.replaceChildren(el, st, btn('한 수 쉬기', 'btn btn--line btn--block', () => { if (over || busy) return; passes++; if (passes >= 2) end(); else ai(); }));
});

/* 8. 맞고 (2인 고스톱, 간단 규칙) — 화투 그림은 직접 그린 단순 카드 */
type HT = { m: number; t: 'g' | 'y' | 't' | 'p'; i: number }; // 광·열끗·띠·피, i: 그 달 안 순서(그림 파일)
const HWATU: HT[] = []; { const T: HT['t'][][] = [['g', 't', 'p', 'p'], ['y', 't', 'p', 'p'], ['g', 't', 'p', 'p'], ['y', 't', 'p', 'p'], ['y', 't', 'p', 'p'], ['y', 't', 'p', 'p'], ['y', 't', 'p', 'p'], ['g', 'y', 'p', 'p'], ['y', 't', 'p', 'p'], ['y', 't', 'p', 'p'], ['g', 'p', 'p', 'p'], ['g', 'y', 't', 'p']]; T.forEach((r, m) => r.forEach((t, i) => HWATU.push({ m: m + 1, t, i }))); }
/** 화투 그림: 위키미디어 공용 Hwatu SVG (Louie Mantia Jr.·Spenĉjo, CC BY-SA 4.0) — public/hwatu/<월>-<순서>.svg */
const htEl = (x: HT | null) => x ? h('span', { class: `gx-ht t-${x.t}`, role: 'img', 'aria-label': `${x.m}월 ${{ g: '광', y: '열끗', t: '띠', p: '피' }[x.t]}` }, h('img', { src: `hwatu/${x.m}-${x.i}.svg`, alt: '', width: '103', height: '168', decoding: 'async', draggable: 'false' })) : h('span', { class: 'gx-ht is-back' });
const htScore = (pile: HT[]) => { const n = (t: HT['t']) => pile.filter((x) => x.t === t).length; const g2 = n('g'); return (g2 >= 3 ? g2 : 0) + (n('y') >= 5 ? n('y') - 4 : 0) + (n('t') >= 5 ? n('t') - 4 : 0) + (n('p') >= 10 ? n('p') - 9 : 0); };
const matgo = G('matgo', '맞고', '같은 달 화투를 맞춰 가져와 점수를 내요', 'cards', (c) => {
  const d = shuffle([...HWATU]); const me = d.splice(0, 10), cpu = d.splice(0, 10), floor = d.splice(0, 8), pile: [HT[], HT[]] = [[], []]; const st = status(); let busy = false;
  const view = h('div', { class: 'gx-mg' });
  const take = (who: 0 | 1, card: HT) => { const i = floor.findIndex((x) => x.m === card.m); if (i >= 0) { pile[who].push(card, floor.splice(i, 1)[0]!); return true; } floor.push(card); return false; };
  const turn = (who: 0 | 1, card: HT) => { const a = take(who, card), top = d.pop(); let b2 = false; if (top) b2 = take(who, top); c.sfx(a || b2 ? 'hit' : 'flip'); };
  const paint = () => view.replaceChildren(
    h('div', { class: 'gx-mg__row' }, h('small', {}, `컴퓨터 ${htScore(pile[1])}점`), ...cpu.map(() => htEl(null))),
    h('div', { class: 'gx-mg__floor' }, ...floor.map(htEl), h('span', { class: 'gx-mg__deck num' }, `더미 ${d.length}`)),
    h('div', { class: 'gx-mg__pile' }, h('small', {}, `내 점수 ${htScore(pile[0])}점 · 광 ${pile[0].filter((x) => x.t === 'g').length} 열 ${pile[0].filter((x) => x.t === 'y').length} 띠 ${pile[0].filter((x) => x.t === 't').length} 피 ${pile[0].filter((x) => x.t === 'p').length}`)),
    h('div', { class: 'gx-mg__row is-me' }, ...me.map((x, i) => { const b = h('button', { type: 'button', class: floor.some((f) => f.m === x.m) ? 'is-match' : '' }, htEl(x)); b.addEventListener('click', () => void play(i)); return b; })));
  const done = () => { const a = htScore(pile[0]), z = htScore(pile[1]); st.textContent = tr(`나 ${a}점 : ${z}점 컴퓨터`); finish(c, 'matgo', a === z ? null : a > z, `${a} : ${z}`); };
  const play = async (i: number) => { if (busy) return; busy = true; turn(0, me.splice(i, 1)[0]!); paint(); await sleep(600);
    if (cpu.length) { const k = Math.max(0, cpu.findIndex((x) => floor.some((f) => f.m === x.m))); turn(1, cpu.splice(k, 1)[0]!); paint(); }
    busy = false; if (!me.length) done(); };
  paint(); st.textContent = tr('같은 달(숫자) 카드를 내면 가져와요. 광 3장·열끗 5장·띠 5장·피 10장부터 점수'); c.stage.replaceChildren(view, st);
}, '화투 그림: Louie Mantia Jr.·Spenĉjo, 위키미디어 공용 CC BY-SA 4.0');

/* 9. 텍사스 홀덤 (컴퓨터 1명과, 재미 점수만) */
function best5(cards: Card[]): number { let best = 0; const n = cards.length;
  for (let a = 0; a < n; a++) for (let b2 = a + 1; b2 < n; b2++) { const five = cards.filter((_, i) => i !== a && i !== b2); if (five.length === 5) best = Math.max(best, rank5(five)); }
  return n === 5 ? rank5(cards) : best; }
function rank5(cs: Card[]): number { const r = cs.map((x) => (x.r === 0 ? 14 : x.r + 1)).sort((a, b) => b - a), cnt = new Map<number, number>(); r.forEach((v) => cnt.set(v, (cnt.get(v) ?? 0) + 1));
  const groups = [...cnt].sort((a, b) => b[1] - a[1] || b[0] - a[0]), flush = cs.every((x) => x.s === cs[0]!.s), uniq = [...new Set(r)];
  let straight = uniq.length === 5 && r[0]! - r[4]! === 4 ? r[0]! : uniq.join() === '14,5,4,3,2' ? 5 : 0;
  const k = (cat: number, ...v: number[]) => cat * 1e10 + v.reduce((a, x, i) => a + x * 15 ** (4 - i), 0);
  if (straight && flush) return k(8, straight); if (groups[0]![1] === 4) return k(7, groups[0]![0], groups[1]![0]); if (groups[0]![1] === 3 && groups[1]![1] === 2) return k(6, groups[0]![0], groups[1]![0]);
  if (flush) return k(5, ...r); if (straight) return k(4, straight); if (groups[0]![1] === 3) return k(3, ...groups.map((g2) => g2[0]));
  if (groups[0]![1] === 2 && groups[1]![1] === 2) return k(2, ...groups.map((g2) => g2[0])); if (groups[0]![1] === 2) return k(1, ...groups.map((g2) => g2[0])); return k(0, ...r); }
const HN = ['하이카드', '원 페어', '투 페어', '트리플', '스트레이트', '플러시', '풀하우스', '포카드', '스트레이트 플러시'];
const holdem = G('holdem', '텍사스 홀덤', '두 장과 바닥 다섯 장으로 족보 대결', 'cards', (c) => {
  let stack = [500, 500], pot = 0, d: Card[] = [], mine: Card[] = [], cpu: Card[] = [], board: Card[] = [], street = 0, toCall = 0, hand = 0;
  const st = status(), table = h('div', { class: 'gx-felt' }), ctl = h('div', { class: 'lx-ctl' });
  const strength = (cs: Card[]) => { const v = best5(cs.length >= 5 ? cs : cs); return Math.floor(v / 1e10) + (cs.length < 5 ? (cs[0]!.r === cs[1]!.r ? 1.5 : Math.max(...cs.map((x) => (x.r === 0 ? 13 : x.r))) / 13) : 0); };
  const paint = (show = false) => table.replaceChildren(
    h('div', { class: 'gx-hand' }, h('small', {}, `컴퓨터 ${stack[1]}`), ...cpu.map((x) => cardEl(show ? x : null, true))),
    h('div', { class: 'gx-hand' }, h('small', {}, `판돈 ${pot}`), ...board.map((x) => cardEl(x, true)), ...Array.from({ length: 5 - board.length }, () => h('span', { class: 'gx-card is-empty is-sm' }))),
    h('div', { class: 'gx-hand' }, h('small', {}, `나 ${stack[0]}`), ...mine.map((x) => cardEl(x))));
  const bet = (who: 0 | 1, n: number) => { const v = Math.min(n, stack[who]!); stack[who]! -= v; pot += v; return v; };
  const showdown = () => { const a = best5([...mine, ...board]), z = best5([...cpu, ...board]); paint(true);
    const w = a > z ? 0 : z > a ? 1 : -1; if (w < 0) { stack[0]! += pot / 2; stack[1]! += pot / 2; } else stack[w]! += pot;
    st.textContent = tr(`나 ${HN[Math.floor(a / 1e10)]} · 컴퓨터 ${HN[Math.floor(z / 1e10)]} → ${w === 0 ? '이겼어요' : w === 1 ? '졌어요' : '비겼어요'}`); c.sfx(w === 0 ? 'win' : 'lose'); pot = 0; next(); };
  const nextStreet = async () => { street++; if (street === 1) board.push(d.pop()!, d.pop()!, d.pop()!); else if (street <= 3) board.push(d.pop()!); else return showdown(); c.sfx('flip'); paint(); toCall = 0; buttons(); };
  const cpuAct = async (raised: boolean) => { await sleep(500); const s = strength([...cpu, ...board]);
    if (raised) { if (s < 1 && Math.random() < .55) { stack[0]! += pot; pot = 0; st.textContent = tr('컴퓨터가 접었어요. 판돈을 가져와요'); c.sfx('coin'); return next(); } bet(1, toCall); st.textContent = tr('컴퓨터가 따라왔어요'); }
    else if (s >= 2 || (s >= 1 && Math.random() < .4)) { toCall = bet(1, 40); st.textContent = tr(`컴퓨터가 ${toCall} 올렸어요`); return buttons(); } else st.textContent = tr('컴퓨터가 넘겼어요');
    void nextStreet(); };
  const buttons = () => ctl.replaceChildren(...(toCall
    ? [btn(`따라가기 ${toCall}`, 'btn', () => { bet(0, toCall); toCall = 0; c.sfx('coin'); void nextStreet(); }), btn('접기', 'btn btn--line', () => { stack[1]! += pot; pot = 0; st.textContent = tr('접었어요'); c.sfx('lose'); next(); })]
    : [btn('넘기기', 'btn btn--line', () => void cpuAct(false)), btn('40 올리기', 'btn', () => { toCall = bet(0, 40); c.sfx('bid'); void cpuAct(true); })]));
  const next = () => { paint(true); if (stack[0]! <= 0 || stack[1]! <= 0) { const win = stack[0]! > 0; ctl.replaceChildren(); return finish(c, 'holdem', win, win ? '상대 칩을 모두 땄어요' : '칩을 모두 잃었어요'); }
    ctl.replaceChildren(btn('다음 판', 'btn btn--block', deal)); };
  function deal() { hand++; d = deck(); mine = [d.pop()!, d.pop()!]; cpu = [d.pop()!, d.pop()!]; board = []; street = 0; pot = 0; bet(0, hand % 2 ? 10 : 20); bet(1, hand % 2 ? 20 : 10); toCall = 0; st.textContent = tr(`${hand}번째 판 · 내 패를 보고 정해요`); c.sfx('flip'); paint(); buttons(); }
  deal(); c.stage.replaceChildren(table, ctl, st, h('p', { class: 'lx-fine' }, '판돈은 이 게임 안에서만 쓰는 점수예요. 포인트·현금과 관계없어요.'));
});

/* 10. 체스 (chess.js 규칙 + 간단한 두 수 앞 보기) */
const chess = G('chess', '체스', '컴퓨터와 체스 한 판 (규칙: chess.js)', 'board', (c) => {
  const st = status(), el = h('div', { class: 'gx-chess' }); let sel: string | null = null, gone = false;
  c.onDispose(() => { gone = true; });
  void import('chess.js').then(({ Chess }) => { if (gone) return;
    const g2 = new Chess(); const P: Record<string, string> = { p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚' }; const V: Record<string, number> = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 0 };
    const sq = (i: number) => 'abcdefgh'[i % 8]! + (8 - Math.floor(i / 8));
    const evalB = () => g2.board().flat().reduce((a, x) => a + (x ? (x.color === 'b' ? 1 : -1) * V[x.type]! : 0), 0);
    const aiMove = () => { const ms = g2.moves({ verbose: true }); let best = ms[0]!, bv = -1e9;
      for (const m of shuffle(ms)) { g2.move(m); let worst = 1e9; const rs = g2.moves({ verbose: true }); if (g2.isCheckmate()) worst = 1e6; else if (!rs.length) worst = 0; else for (const r of rs) { g2.move(r); worst = Math.min(worst, g2.isCheckmate() ? -1e6 : evalB()); g2.undo(); } g2.undo(); if (worst > bv) { bv = worst; best = m; } }
      g2.move(best); c.sfx(best.captured ? 'hit' : 'flip'); };
    const paint = () => { const legal = sel ? g2.moves({ square: sel as never, verbose: true }).map((m) => m.to) : [];
      el.replaceChildren(...g2.board().flat().map((x, i) => { const s = sq(i), b = h('button', { type: 'button', class: `${(Math.floor(i / 8) + i % 8) % 2 ? 'is-dark' : ''}${s === sel ? ' is-sel' : ''}${legal.includes(s as never) ? ' is-hint' : ''}${x ? (x.color === 'w' ? ' is-w' : ' is-k') : ''}`, 'aria-label': `${s}${x ? ` ${x.color === 'w' ? '흰' : '검은'} ${x.type}` : ''}` }, x ? P[x.type]! : '');
        b.addEventListener('click', () => tap(s)); return b; }));
      st.textContent = tr(g2.isCheckmate() ? (g2.turn() === 'w' ? '체크메이트 · 졌어요' : '체크메이트 · 이겼어요!') : g2.isDraw() ? '비겼어요' : g2.inCheck() ? '체크!' : g2.turn() === 'w' ? '내 차례 (흰색)' : '컴퓨터 생각 중…'); };
    const over = () => { if (g2.isGameOver()) { finish(c, 'chess', g2.isCheckmate() ? g2.turn() === 'b' : null, st.textContent ?? ''); return true; } return false; };
    const tap = (s: string) => { if (g2.turn() !== 'w' || g2.isGameOver()) return; const p = g2.get(s as never);
      if (p && p.color === 'w') { sel = s; c.sfx('tap'); paint(); return; } if (!sel) return;
      try { g2.move({ from: sel, to: s, promotion: 'q' }); } catch { c.sfx('wrong'); return; } sel = null; c.sfx('tap'); paint(); if (over()) return;
      setTimeout(() => { aiMove(); paint(); over(); }, 200); };
    paint(); });
  c.stage.replaceChildren(el, st, h('p', { class: 'lx-fine' }, '체스 규칙 엔진: chess.js (BSD-2-Clause) · 말 그림은 유니코드 글자'));
}, 'chess.js — BSD-2-Clause, Copyright (c) Jeff Hlywa');

export const BOARD: GameDef[] = [gomoku, reversi, four, checkers, dots, mancala, go9, matgo, holdem, chess];
