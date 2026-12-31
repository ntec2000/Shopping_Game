import { fmtNum, fmtWon, h, prefersReducedMotion, tr } from '../ui/dom.ts';
import { play as sfx } from '../ui/sfx-game.ts';
import { haptic } from '../bridge.ts';
import { pickSet, pickLine } from '../lotto/lotto.ts';
import { chance, emptyTally, play, PRIZE, spent, won, type Tally } from '../lotto/sim.ts';
import { DIGITS, scratchCard, SCRATCH_ODDS, tail, ticket, ticketRank, type Scratch, type Ticket } from '../lotto/mini.ts';
import { hurryUp } from '../lotto/drum.ts';
import { xball } from './home-top.ts';

export interface Part { el: HTMLElement; dispose(): void }
const btn = (label: string, cls: string, on: () => void) => h('button', { type: 'button', class: `btn ${cls}`, onclick: on }, label);

/** 모의 추첨 여러 번: 매주 같은 번호로 샀다면 어떻게 되는지 확률과 돈으로 보여 준다 */
export function simPart(drawn: readonly number[][]): Part {
  let t: Tally = emptyTally(), raf = 0, lines: number[][] = [];
  const size = h('select', { 'aria-label': '한 주에 사는 게임 수' }, ...[1, 5, 10, 30].map((n) => h('option', { value: n, selected: n === 5 }, `${n}게임`)));
  const sum = h('p', { class: 'lt-sum' }), net = h('b', { class: 'lt-net' }), kpis = h('div', { class: 'lx-grid2 lt-money' });
  const cells = [1, 2, 3, 4, 5].map(() => [h('td'), h('td')] as const);
  const table = h('table', { class: 'lt-table' },
    h('thead', {}, h('tr', {}, ...['등수', '나온 횟수', '이번 결과', '이론 확률'].map((x) => h('th', { scope: 'col' }, x)))),
    h('tbody', {}, ...cells.map(([c, a], i) => h('tr', {}, h('th', { scope: 'row' }, `${i + 1}등`), c, a, h('td', {}, `1/${fmtNum(Math.round(1 / chance(i + 1)))}`)))));
  const kpi = (k: string, v: string) => h('div', { class: 'lx-kpi' }, h('p', {}, k), h('b', {}, v));

  function paint() {
    const paid = spent(t), back = won(t), diff = back - paid, years = Math.floor(t.draws / 52), weeks = t.draws % 52;
    sum.textContent = tr(!t.draws ? '아직 돌리지 않았어요' : years ? `${fmtNum(years)}년 ${weeks}주 동안 샀다면` : `${weeks}주 동안 샀다면`);
    net.textContent = `${diff > 0 ? '+' : ''}${fmtWon(diff)}`;
    kpis.replaceChildren(kpi('쓴 돈', fmtWon(paid)), kpi('받은 돈', fmtWon(back)),
      kpi('산 게임', tr(`${fmtNum(t.games)}게임`)), kpi('1,000원마다 돌려받은 돈', fmtWon(t.games ? Math.round(back / t.games) : 0)));
    cells.forEach(([c, a], i) => { const n = t.hits[i + 1]!; c.textContent = tr(`${fmtNum(n)}번`); a.textContent = n ? `1/${fmtNum(Math.round(t.games / n))}` : '-'; });
  }
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; until.textContent = tr('1등이 나올 때까지 돌리기'); };
  const reset = () => {
    stop(); t = emptyTally();
    // 위에서 뽑은 줄이 있으면 그 번호부터 쓰고, 모자란 만큼 새로 뽑는다
    const n = Number(size.value), mine = drawn.slice(0, n);
    lines = [...mine, ...pickSet(n - mine.length, () => pickLine()).lines]; paint();
  };
  const go = (weeks: number) => { stop(); play(t, lines, weeks); sfx('tick'); paint(); };
  // 한 화면(약 16ms)마다 10ms만 셈해서 휴대폰이 멈추지 않게 한다
  const loop = () => {
    const end = performance.now() + 10;
    let hit = false;
    while (!hit && performance.now() < end) hit = play(t, lines, 500, true);
    paint();
    if (hit) { stop(); sfx('win'); haptic('success', false); } else raf = requestAnimationFrame(loop);
  };
  const until = btn('1등이 나올 때까지 돌리기', 'btn--block', () => { if (raf) { stop(); return; } until.textContent = tr('멈추기'); raf = requestAnimationFrame(loop); });
  size.addEventListener('change', reset);
  reset();
  const el = h('div', { class: 'sheet' },
    h('h3', { class: 'x-h' }, '매주 샀다면 얼마가 남을까'),
    h('label', { class: 'lt-field' }, h('span', {}, '한 주에'), size),
    sum, net, kpis,
    h('div', { class: 'lt-run' }, btn('1년 돌리기', 'btn--line', () => go(52)), btn('10년 돌리기', 'btn--line', () => go(520)), until),
    table, btn('처음부터', 'btn--ghost btn--block', reset),
    h('p', { class: 'lx-fine' }, `실제 돈이나 포인트가 아니에요. 1~3등 금액은 판매액의 절반을 나누는 규칙으로 셈한 평균(1등 약 ${fmtNum(Math.round(PRIZE[1]! / 1e8))}억 원)이라 실제와 달라요. 세금은 빼지 않았어요.`));
  return { el, dispose: stop };
}

/** 9칸 긁기: 손가락으로 긁은 자리를 칸마다 세어 다 긁으면 저절로 연다 */
function scratchPart(): Part {
  const GRID = 8; // 한 칸을 8×8로 나눠 긁은 넓이를 잰다
  let card: Scratch = scratchCard(), open = false, down = false, last: [number, number] | null = null, seen = new Uint8Array(9 * GRID * GRID);
  const cells = h('div', { class: 'lt-cells' }), cv = h('canvas', { 'aria-hidden': 'true' }), box = h('div', { class: 'lt-scratch' }, cells, cv);
  const say = h('p', { class: 'lt-say', role: 'status' }), g = cv.getContext('2d')!;

  function cover() {
    const w = cv.width = 660, css = getComputedStyle(document.documentElement);
    cv.height = w; g.globalCompositeOperation = 'source-over';
    g.fillStyle = css.getPropertyValue('--lime'); g.fillRect(0, 0, w, w);
    g.strokeStyle = css.getPropertyValue('--on-lime'); g.globalAlpha = .14; g.lineWidth = 4;
    for (const k of [1, 2]) { g.beginPath(); g.moveTo(k * w / 3, 0); g.lineTo(k * w / 3, w); g.moveTo(0, k * w / 3); g.lineTo(w, k * w / 3); g.stroke(); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = 92;
  }
  function fresh() {
    card = scratchCard(); open = false; last = null; seen = new Uint8Array(9 * GRID * GRID);
    // 다 긁기 전에는 화면 낭독기가 답을 먼저 읽지 않게 한다
    cells.setAttribute('aria-hidden', 'true'); cells.replaceChildren(...card.cells.map((n) => h('span', {}, xball(n))));
    box.classList.remove('is-open'); cover(); say.textContent = tr('같은 공 3개를 찾아보세요'); action.textContent = tr('한 번에 열기');
  }
  function reveal() {
    if (open) return;
    open = true; down = false; box.classList.add('is-open'); cells.removeAttribute('aria-hidden');
    if (card.hit) [...cells.children].forEach((c, i) => c.classList.toggle('is-hit', card.cells[i] === card.hit));
    say.textContent = tr(card.hit ? `성공! ${card.hit}번 공이 3개예요` : '이번에는 같은 공이 2개까지만 나왔어요');
    action.textContent = tr('새 카드 긁기'); sfx(card.hit ? 'win' : 'flip'); if (card.hit) haptic('success', false);
  }
  function rub(e: PointerEvent) {
    if (!down || open) return;
    const r = cv.getBoundingClientRect(), k = cv.width / r.width, x = (e.clientX - r.left) * k, y = (e.clientY - r.top) * k, [fx, fy] = last ?? [x, y];
    g.beginPath(); g.moveTo(fx, fy); g.lineTo(x + .1, y); g.stroke(); last = [x, y];
    const side = 3 * GRID, step = cv.width / side, rad = g.lineWidth / 2, len = Math.max(1, Math.ceil(Math.hypot(x - fx, y - fy) / (rad / 2)));
    for (let s = 0; s <= len; s++) {
      const px = fx + (x - fx) * s / len, py = fy + (y - fy) * s / len;
      for (let v = Math.max(0, Math.floor((py - rad) / step)); v < Math.min(side, (py + rad) / step); v++) for (let u = Math.max(0, Math.floor((px - rad) / step)); u < Math.min(side, (px + rad) / step); u++)
        if (Math.hypot((u + .5) * step - px, (v + .5) * step - py) < rad) seen[(Math.floor(v / GRID) * 3 + Math.floor(u / GRID)) * GRID * GRID + (v % GRID) * GRID + u % GRID] = 1;
    }
    const need = GRID * GRID * .45;
    for (let c = 0; c < 9; c++) { let n = 0; for (let i = 0; i < GRID * GRID; i++) n += seen[c * GRID * GRID + i]!; if (n < need) return; }
    reveal();
  }
  cv.addEventListener('pointerdown', (e) => { down = true; last = null; cv.setPointerCapture(e.pointerId); rub(e); });
  cv.addEventListener('pointermove', rub);
  for (const k of ['pointerup', 'pointercancel'] as const) cv.addEventListener(k, () => { down = false; last = null; });
  const action = btn('한 번에 열기', 'btn--block', () => { if (open) fresh(); else reveal(); });
  fresh();
  return { el: h('section', {}, h('h3', { class: 'x-h' }, '9칸 긁기'), box, say, action,
    h('p', { class: 'lx-fine' }, `${SCRATCH_ODDS}장에 한 장꼴로 성공해요.`)), dispose() { down = false; } };
}

/** 조·번호 뽑기: 숫자가 한 자리씩 멈추고, 끝자리부터 맞춰 본다 */
function ticketPart(): Part {
  let mine: Ticket = ticket(), busy = false, alive = true, timer = 0;
  const rest = hurryUp(), say = h('p', { class: 'lt-say', role: 'status' });
  const row = () => h('div', { class: 'lt-digits' }, ...Array.from({ length: DIGITS + 1 }, () => h('span')));
  const top = row(), low = row();
  const write = (el: HTMLElement, x: Ticket | null) => [...el.children].forEach((c, i) => { c.className = ''; c.textContent = i ? String(x?.digits[i - 1] ?? '·') : x ? tr(`${x.group}조`) : '·'; });
  const fresh = () => { mine = ticket(); write(top, mine); write(low, null); say.textContent = tr('끝자리부터 이어서 맞으면 등수가 올라가요'); };
  async function run() {
    if (busy) { rest.now(); return; }
    busy = true; rest.start(); again.disabled = true; write(top, mine); write(low, null); go.textContent = tr('바로 보기'); say.textContent = tr('추첨하고 있어요');
    const result = ticket(), spots = [...low.children], still = prefersReducedMotion();
    let stopped = 0;
    if (!still) timer = window.setInterval(() => spots.forEach((s, i) => { if (i >= stopped) s.textContent = String(i ? Math.floor(Math.random() * 10) : 1 + Math.floor(Math.random() * 5)); }), 70);
    for (; stopped <= DIGITS && alive;) {
      await rest.wait(still ? 150 : 650);
      spots[stopped]!.textContent = stopped ? String(result.digits[stopped - 1]) : tr(`${result.group}조`); stopped++;
      if (!rest.on) sfx('tick');
    }
    clearInterval(timer);
    if (!alive) return;
    const k = tail(mine.digits, result.digits), r = ticketRank(mine, result);
    for (const el of [top, low]) [...el.children].forEach((c, i) => c.classList.toggle('is-hit', i ? i > DIGITS - k : r === 1));
    say.textContent = tr(r ? `끝 ${k}자리가 맞았어요 · ${r}등` : '이번에는 끝자리가 달라요');
    sfx(r ? 'win' : 'lose'); busy = false; again.disabled = false; go.textContent = tr('다시 추첨하기');
  }
  const go = btn('추첨하기', 'btn--block', () => void run()), again = btn('내 번호 바꾸기', 'btn--ghost btn--block', fresh);
  fresh();
  return { el: h('section', { class: 'lt-split' }, h('h3', { class: 'x-h' }, '조·번호 뽑기'),
    h('div', { class: 'lt-ticket' }, h('span', {}, '내 번호'), top, h('span', {}, '추첨'), low), say, go, again,
    h('p', { class: 'lx-fine' }, '1~5조와 숫자 6자리예요. 조까지 모두 맞을 확률은 1/5,000,000이에요.')), dispose() { alive = false; clearInterval(timer); rest.now(); } };
}

export function miniPart(): Part {
  const a = scratchPart(), b = ticketPart();
  return { el: h('div', { class: 'sheet' }, h('p', { class: 'muted' }, '값도 상품도 없는 놀이예요. 몇 번이든 할 수 있어요.'), a.el, b.el), dispose() { a.dispose(); b.dispose(); } };
}
