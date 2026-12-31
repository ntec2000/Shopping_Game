/** 흔들어 던지는 윷놀이: 컴퓨터와 한 판. 휴대폰을 흔들거나 단추로 던진다. 결과는 이 기기에서만 정하니 포인트·상품을 걸지 않는다 */
import { acts, h, set, tr } from '../ui/dom.ts';
import { play } from '../ui/sfx-game.ts';
import { drive } from '../ui/sfx-beat.ts';
import type { Page } from '../ui/shell.ts';
import { again, choices, DONE, HOME, landAt, move, newGame, pick, THROW_NAME, throwOf, won, type State, type Throw } from '../games/yut-rules.ts';

const XY: Record<number, [number, number]> = {};
for (let k = 0; k <= 5; k++) XY[k] = [100, 100 - 20 * k];
for (let k = 1; k <= 5; k++) { XY[5 + k] = [100 - 20 * k, 0]; XY[10 + k] = [0, 20 * k]; }
for (let k = 1; k <= 4; k++) XY[15 + k] = [20 * k, 100];
[[20, 83.3, 16.7], [21, 66.7, 33.3], [22, 50, 50], [23, 33.3, 66.7], [24, 16.7, 83.3], [25, 16.7, 16.7], [26, 33.3, 33.3], [27, 66.7, 66.7], [28, 83.3, 83.3]].forEach(([n, x, y]) => { XY[n!] = [x!, y!]; });
const NS = 'http://www.w3.org/2000/svg', svg = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };
const rand = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]! / 2 ** 32; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function yutPage(): Page {
  const el = h('div', { class: 'yt' }); let s: State = newGame(), queue: Throw[] = [], busy = false, done = false, off = () => {};
  const board = svg('svg', { viewBox: '-10 -10 120 120', class: 'yt-board', role: 'img', 'aria-label': tr('윷판') }) as SVGSVGElement;
  const sticks = h('div', { class: 'yt-sticks', 'aria-hidden': 'true' }, ...[0, 1, 2, 3].map(() => h('span', { class: 'yt-stick' })));
  const say = h('p', { class: 'yt-say', 'aria-live': 'polite' }), pickBox = h('div', { class: 'yt-pick' }), throwBtn = h('button', { type: 'button', class: 'btn btn--block' }, '윷 던지기');
  const homeOf = (who: 0 | 1) => s.pieces[who].filter((p) => p === HOME).length, doneOf = (who: 0 | 1) => s.pieces[who].filter((p) => p === DONE).length;
  const tally = h('p', { class: 'yt-tally' });
  function drawBoard(hint?: number) {
    board.replaceChildren();
    for (const [a, b] of [[0, 5], [5, 10], [10, 15], [15, 0], [5, 15], [10, 0]] as const) board.append(svg('line', { x1: XY[a]![0], y1: XY[a]![1], x2: XY[b]![0], y2: XY[b]![1], class: 'yt-line' }));
    for (const [n, [x, y]] of Object.entries(XY)) board.append(svg('circle', { cx: x, cy: y, r: [0, 5, 10, 15, 22].includes(Number(n)) ? 6 : 4, class: `yt-node${Number(n) === hint ? ' is-hint' : ''}` }));
    for (const who of [0, 1] as const) {
      const at = new Map<number, number>(); for (const p of s.pieces[who]) if (p !== HOME && p !== DONE) at.set(p, (at.get(p) ?? 0) + 1);
      for (const [p, n] of at) { const [x, y] = XY[p]!, dx = who ? 3 : -3; board.append(svg('circle', { cx: x + dx, cy: y + dx, r: 5, class: `yt-pc yt-pc--${who}` })); if (n > 1) { const t = svg('text', { x: x + dx, y: y + dx + 2, class: 'yt-n' }); t.textContent = String(n); board.append(t); } }
    }
    tally.textContent = `${tr('나')} ${tr('대기 {0} · 난 말 {1}').replace('{0}', String(homeOf(0))).replace('{1}', String(doneOf(0)))}   ${tr('컴퓨터')} ${tr('대기 {0} · 난 말 {1}').replace('{0}', String(homeOf(1))).replace('{1}', String(doneOf(1)))}`;
  }
  async function toss(): Promise<Throw> {
    const flats = [0, 1, 2, 3].map(() => rand() < 0.5); play('wood');
    sticks.childNodes.forEach((n, i) => { const e = n as HTMLElement; e.classList.remove('is-flat', 'is-toss'); void e.offsetWidth; e.classList.add('is-toss'); e.style.animationDelay = `${i * 60}ms`; setTimeout(() => e.classList.toggle('is-flat', flats[i]!), 600); });
    await wait(800); const t = throwOf(flats.filter(Boolean).length); play(again(t) ? 'combo' : 'wood'); if (again(t)) play('cheer'); return t;
  }
  async function myThrow() {
    if (busy || done) return; busy = true; throwBtn.disabled = true;
    const t = await toss(); queue.push(t); say.textContent = `${tr(THROW_NAME[t]!)}!${again(t) ? ` ${tr('한 번 더 던져요')}` : ''}`;
    busy = false; if (again(t)) { throwBtn.disabled = false; return; } offerMoves();
  }
  function offerMoves() {
    const t = queue[0]; if (!t) { set(pickBox); void computer(); return; }
    const opts = choices(s, 0); say.textContent = tr('{0}: 옮길 말을 고르세요').replace('{0}', tr(THROW_NAME[t]!));
    set(pickBox, ...opts.map((i) => { const from = s.pieces[0][i]!, to = landAt(from, t), n = from === HOME ? 1 : s.pieces[0].filter((p) => p === from).length;
      const b = h('button', { type: 'button', class: 'btn btn--line btn--sm' }, from === HOME ? tr('새 말 놓기') : n > 1 ? tr('업힌 말 {0}개').replace('{0}', String(n)) : tr('판 위의 말'), to === DONE ? ` → ${tr('남')}` : '');
      b.addEventListener('pointerenter', () => drawBoard(to)); b.addEventListener('focus', () => drawBoard(to));
      b.addEventListener('click', () => { queue.shift(); const r = move(s, 0, i, t); s = r.s; drawBoard(); if (r.caught) { play('boom'); say.textContent = tr('잡았어요! 한 번 더 던져요'); set(pickBox); throwBtn.disabled = false; return; } if (finish()) return; offerMoves(); });
      return b; }));
  }
  function finish() {
    for (const who of [0, 1] as const) if (won(s, who)) { done = true; play(who ? 'lose' : 'win'); void import('../talk/talk-points.ts').then((m) => m.evt('play', `play:${Date.now()}`)).catch(() => {}); set(pickBox, h('button', { type: 'button', class: 'btn btn--block', onclick: () => { s = newGame(); queue = []; done = false; throwBtn.disabled = false; say.textContent = tr('휴대폰을 흔들거나 단추를 눌러 던지세요'); drawBoard(); set(pickBox); } }, '한 판 더')); say.textContent = who ? tr('컴퓨터가 이겼어요') : tr('이겼어요! 🎉'); throwBtn.disabled = true; return true; }
    return false;
  }
  async function computer() {
    throwBtn.disabled = true; say.textContent = tr('컴퓨터 차례'); await wait(700);
    const q: Throw[] = []; for (;;) { const t = await toss(); q.push(t); say.textContent = `${tr('컴퓨터')}: ${tr(THROW_NAME[t]!)}`; if (!again(t)) break; await wait(500); }
    while (q.length && !done) {
      const t = q.shift()!, r = move(s, 1, pick(s, 1, t), t); s = r.s; drawBoard(); await wait(700);
      if (r.caught) { play('hit'); say.textContent = tr('컴퓨터가 잡았어요'); for (;;) { await wait(500); const x = await toss(); q.push(x); if (!again(x)) break; } }
      if (finish()) return;
    }
    say.textContent = tr('내 차례예요'); throwBtn.disabled = false;
  }
  throwBtn.addEventListener('click', () => void myThrow());
  // 흔들어 던지기: 아이폰은 처음 한 번 움직임 허락을 묻는다
  const shakeBtn = h('button', { type: 'button', class: 'btn btn--line btn--sm' }, '흔들어 던지기 켜기');
  shakeBtn.addEventListener('click', async () => {
    const D = DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> };
    if (D.requestPermission && (await D.requestPermission().catch(() => 'denied')) !== 'granted') { say.textContent = tr('움직임 허락이 없어 단추로 던져요'); return; }
    let lastShake = 0; const on = (e: DeviceMotionEvent) => { const a = e.accelerationIncludingGravity; if (!a) return; const g = Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0); if (g > 22 && Date.now() - lastShake > 1500 && !throwBtn.disabled) { lastShake = Date.now(); void myThrow(); } };
    addEventListener('devicemotion', on); off = () => removeEventListener('devicemotion', on); shakeBtn.hidden = true; say.textContent = tr('휴대폰을 흔들어 던지세요');
  });
  say.textContent = tr('휴대폰을 흔들거나 단추를 눌러 던지세요'); drawBoard();
  set(el, h('section', { class: 'sheet yt-stage' }, h('h2', {}, '윷놀이'), board, tally, sticks, say, acts(throwBtn, typeof DeviceMotionEvent === 'undefined' ? null : shakeBtn), pickBox,
    h('p', { class: 'muted' }, '컴퓨터와 하는 한 판이에요. 모서리와 가운데에 멈추면 지름길로 가고, 상대 말을 잡거나 윷·모가 나오면 한 번 더 던져요.')));
  const quiet = drive(el, 'luck');
  return { el, title: '윷놀이', dispose: () => { off(); quiet(); } };
}
