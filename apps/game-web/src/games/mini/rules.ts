/**
 * 포인트 미니게임 5종의 규칙. 서버 Services/MiniPlay.php가 같은 규칙으로 처음부터 다시 돌려 점수를 정한다.
 * - 정수만 쓴다(브라우저와 PHP의 결과가 한 칸도 다르면 안 된다). 무작위는 서버가 준 씨앗에서만 나온다.
 * - 시간은 1초에 60번 도는 '박자'. 기록은 [박자, 동작]의 목록이고, 화면이 계산한 점수는 서버로 보내지 않는다.
 * - 규칙이나 숫자를 바꾸면 PHP도 바꾸고 `node scripts/mini-cases.mjs`로 시험 자료(data/mini-cases.json)를 다시 만든다.
 */
export const MINI_IDS = ['pmcross', 'pmcandle', 'pmpop', 'pmjuice', 'pmtiles'] as const;
export type MiniId = (typeof MINI_IDS)[number];
export type Log = [tick: number, act: number][];
/** 사람이 누를 수 있는 빠르기: 동작 사이는 5박자(약 0.08초) 이상 */
export const GAP = 5;
export const MAX_LOG = 1500;

/** 곱셈 합동 난수(MINSTD). 곱이 2^47 아래라 브라우저와 PHP에서 똑같이 정확하다 */
export class Rng {
  s: number;
  constructor(seed: number) { this.s = seed; }
  next(n: number) { this.s = (this.s * 48271) % 2147483647; return this.s % n; }
  shuffle(a: number[]) { for (let i = a.length - 1; i > 0; i--) { const j = this.next(i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; } }
}
const mod = (a: number, n: number) => ((a % n) + n) % n;

export abstract class Sim {
  over = false;
  cleared = false;
  score = 0;
  last = -GAP;
  /** 이 박자 수를 넘기면 끝난다 */
  max = 60 * 600;
  /** 한 박자 흐른다 */
  step(t: number) { if (t >= this.max) this.over = true; }
  /** 할 수 없는 동작이면 아무것도 바꾸지 않고 false */
  act(t: number, a: number): boolean {
    if (this.over || t - this.last < GAP || !this.move(t, a)) return false;
    this.last = t; return true;
  }
  protected abstract move(t: number, a: number): boolean;
  /** 포인트를 받을 만큼 했는지 */
  abstract passed(): boolean;
  protected win() { this.cleared = true; this.over = true; }
}

/* 1. 길 건너기: 9칸 너비, 40줄. 동작 0 위 1 아래 2 왼쪽 3 오른쪽. 한 칸 = 100 */
export const CROSS = { cols: 9, goal: 40, pass: 12 };
export interface Row { road: boolean; trees: number[]; dir: number; speed: number; len: number; period: number; off: number }
export class Cross extends Sim {
  rows: Row[] = []; x = 4; y = 0;
  constructor(r: Rng) {
    super(); this.max = 60 * 120;
    for (let y = 0; y <= CROSS.goal; y++) {
      const road = y > 1 && y < CROSS.goal && y % 4 !== 0, row: Row = { road, trees: [], dir: 1, speed: 0, len: 0, period: 1, off: 0 };
      if (road) {
        row.dir = r.next(2) ? 1 : -1; row.speed = 2 + r.next(3) + Math.trunc(y / 12); row.len = r.next(3) ? 110 : 190;
        row.period = row.len + 270 + r.next(180) - y * 2; row.off = r.next(row.period);
      } else if (y > 1 && y < CROSS.goal) row.trees = [r.next(9), r.next(9), r.next(9)];
      this.rows.push(row);
    }
  }
  /** 차 앞머리가 그 줄에서 있는 자리(0 이상 period 미만). 같은 차가 period마다 되풀이된다 */
  carAt(row: Row, t: number) { return mod(row.off + row.dir * row.speed * t, row.period); }
  hit(t: number) { const row = this.rows[this.y]!; if (!row.road) return false; const rel = mod(this.x * 100 + 20 - this.carAt(row, t), row.period); return rel < row.len || rel + 60 > row.period; }
  override step(t: number) { super.step(t); if (this.hit(t)) this.over = true; }
  protected move(t: number, a: number) {
    const x = this.x + (a === 3 ? 1 : a === 2 ? -1 : 0), y = this.y + (a === 0 ? 1 : a === 1 ? -1 : 0);
    if (a > 3 || x < 0 || x >= CROSS.cols || y < 0 || this.rows[y]!.trees.includes(x)) return false;
    this.x = x; this.y = y; this.score = Math.max(this.score, y);
    if (y === CROSS.goal) this.win(); else if (this.hit(t)) this.over = true;
    return true;
  }
  passed() { return this.score >= CROSS.pass; }
}

/* 2. 초 꽂기: 도는 케이크의 아래쪽에 초를 꽂는다. 한 바퀴 = 3600. 동작 0 던지기 */
export const CANDLE = { stages: 8, fly: 6, near: 130, pass: 13, rest: 40 };
export class Candle extends Sim {
  r: Rng; stage = -1; need = 0; put: number[] = []; ang = 0; from = 0; turn = 0; dir = 1; base = 0; land = 0; fail = -1;
  constructor(r: Rng) { super(); this.r = r; this.max = 60 * 240; this.next(0); }
  private next(t: number) {
    const s = ++this.stage, pre = Math.min(s, 4);
    this.need = 6 + Math.min(s, 6); this.from = t; this.ang = 0; this.base = 18 + 3 * s; this.dir = this.r.next(2) ? 1 : -1; this.turn = s < 2 ? 0 : 150 + this.r.next(90);
    this.put = Array.from({ length: pre }, (_, i) => Math.trunc((3600 / pre) * i) + this.r.next(300));
  }
  /** 두 번째 케이크 다음부터는 천천히 멈췄다가 반대로 돈다 */
  speed(t: number) {
    if (!this.turn) return this.dir * this.base;
    const u = t - this.from, w = u % this.turn, back = Math.trunc(u / this.turn) % 2 ? -1 : 1;
    return this.dir * back * Math.trunc((this.base * Math.min(10, Math.trunc(w / 2), Math.trunc((this.turn - w) / 2))) / 10);
  }
  override step(t: number) {
    super.step(t);
    if (t < this.from) return;
    this.ang = mod(this.ang + this.speed(t), 3600);
    if (!this.land || t < this.land) return;
    this.land = 0; const a = mod(900 - this.ang, 3600);
    if (this.put.some((p) => { const d = mod(p - a, 3600); return Math.min(d, 3600 - d) < CANDLE.near; })) { this.fail = a; this.over = true; return; }
    this.put.push(a); this.score++;
    if (--this.need) return;
    if (this.stage + 1 >= CANDLE.stages) this.win(); else this.next(t + CANDLE.rest);
  }
  protected move(t: number, a: number) { if (a !== 0 || this.land || t < this.from) return false; this.land = t + CANDLE.fly; return true; }
  passed() { return this.score >= CANDLE.pass; }
}

/* 3. 묶음 팡: 8칸 10줄, 4가지. 이어진 같은 그림 둘 이상을 누르면 사라진다. 동작 = 칸 번호(왼쪽 위 0) */
export const POP = { w: 8, h: 10, kinds: 4, pass: 230, bonus: 200 };
export class Pop extends Sim {
  b: number[];
  constructor(r: Rng) { super(); this.b = Array.from({ length: POP.w * POP.h }, () => r.next(POP.kinds)); }
  group(i: number): number[] {
    const k = this.b[i]; if (k === undefined || k < 0) return [];
    const out = [i];
    for (let n = 0; n < out.length; n++) {
      const c = out[n]!, x = c % POP.w;
      for (const d of [x > 0 ? c - 1 : -1, x < POP.w - 1 ? c + 1 : -1, c - POP.w, c + POP.w]) if (d >= 0 && this.b[d] === k && !out.includes(d)) out.push(d);
    }
    return out;
  }
  /** 사라진 자리를 메운다: 아래로 떨어지고, 빈 줄은 왼쪽으로 당긴다. 돌려주는 값은 새 자리마다 원래 있던 자리 */
  protected settle(): number[] {
    const { w, h } = POP, cols: number[][] = [];
    for (let x = 0; x < w; x++) { const c: number[] = []; for (let y = h - 1; y >= 0; y--) if (this.b[y * w + x]! >= 0) c.push(y * w + x); if (c.length) cols.push(c); }
    const from = new Array<number>(w * h).fill(-1), nb = from.slice();
    cols.forEach((c, x) => c.forEach((i, k) => { const to = (h - 1 - k) * w + x; from[to] = i; nb[to] = this.b[i]!; }));
    this.b = nb; return from;
  }
  from: number[] = [];
  protected move(_t: number, a: number) {
    const g = this.group(a); if (g.length < 2) return false;
    for (const i of g) this.b[i] = -1;
    this.score += g.length * (g.length - 1); this.from = this.settle();
    if (this.b.every((v) => v < 0)) { this.score += POP.bonus; this.win(); } else if (!this.b.some((v, i) => v >= 0 && this.group(i).length > 1)) this.over = true;
    return true;
  }
  passed() { return this.over && this.score >= POP.pass; }
}

/* 4. 주스 나누기: 7가지 색 네 칸씩, 빈 컵 둘. 동작 = 보내는 컵*10+받는 컵, 99 = 빈 컵 하나 더(한 번) */
export const JUICE = { kinds: 7, cap: 4, extra: 99 };
export class Juice extends Sim {
  cups: number[][]; extra = false;
  constructor(r: Rng) {
    super(); const a = Array.from({ length: JUICE.kinds * JUICE.cap }, (_, i) => Math.trunc(i / JUICE.cap)); r.shuffle(a);
    this.cups = [...Array.from({ length: JUICE.kinds }, (_, i) => a.slice(i * JUICE.cap, (i + 1) * JUICE.cap)), [], []];
  }
  /** 옮길 수 있는 칸 수 (맨 위 같은 색만, 받을 자리만큼) */
  pour(a: number, b: number) {
    const A = this.cups[a], B = this.cups[b]; if (!A?.length || !B || a === b) return 0;
    const k = A[A.length - 1]!; if (B.length && B[B.length - 1] !== k) return 0;
    let n = 0; while (n < A.length && A[A.length - 1 - n] === k) n++;
    return Math.min(n, JUICE.cap - B.length);
  }
  protected move(_t: number, a: number) {
    if (a === JUICE.extra) { if (this.extra) return false; this.extra = true; this.cups.push([]); return true; }
    const f = Math.trunc(a / 10), to = a % 10, n = this.pour(f, to); if (!n) return false;
    for (let i = 0; i < n; i++) this.cups[to]!.push(this.cups[f]!.pop()!);
    this.score++;
    if (this.cups.every((c) => !c.length || (c.length === JUICE.cap && c.every((v) => v === c[0])))) this.win();
    return true;
  }
  passed() { return this.cleared; }
}

/* 5. 그림 짝 잇기: 8칸 10줄, 그림 20가지 네 장씩. 두 번까지 꺾인 길로 이어지면 사라진다. 동작 = 칸*100+칸 */
export const TILES = { w: 8, h: 10, kinds: 20 };
export class Tiles extends Sim {
  r: Rng; b: number[]; left = TILES.w * TILES.h; shuffled = 0;
  constructor(r: Rng) {
    super(); this.max = 60 * 360; this.r = r;
    this.b = Array.from({ length: this.left }, (_, i) => Math.trunc(i / 4)); r.shuffle(this.b); this.mix();
  }
  /** 테두리 바깥 한 줄까지 지날 수 있는 빈 칸인지 */
  private free(x: number, y: number) { return x < 0 || y < 0 || x >= TILES.w || y >= TILES.h || this.b[y * TILES.w + x]! < 0; }
  private line(x1: number, y1: number, x2: number, y2: number) { // 사이 칸만 본다. 같은 줄이거나 같은 칸줄일 때만 부른다
    const dx = Math.sign(x2 - x1), dy = Math.sign(y2 - y1);
    for (let x = x1 + dx, y = y1 + dy; x !== x2 || y !== y2; x += dx, y += dy) if (!this.free(x, y)) return false;
    return true;
  }
  /** 두 칸을 잇는 길의 꼭짓점들. 없으면 null */
  path(a: number, c: number): [number, number][] | null {
    const { w, h } = TILES; if (a === c || (this.b[a] ?? -1) < 0 || this.b[a] !== this.b[c]) return null;
    const ax = a % w, ay = Math.trunc(a / w), cx = c % w, cy = Math.trunc(c / w);
    if ((ax === cx || ay === cy) && this.line(ax, ay, cx, cy)) return [[ax, ay], [cx, cy]];
    for (let x = -1; x <= w; x++) if ((x === ax || (this.free(x, ay) && this.line(ax, ay, x, ay))) && (x === cx || (this.free(x, cy) && this.line(x, cy, cx, cy))) && (ay === cy || this.line(x, ay, x, cy)) && (x !== ax || x !== cx)) return [[ax, ay], [x, ay], [x, cy], [cx, cy]];
    for (let y = -1; y <= h; y++) if ((y === ay || (this.free(ax, y) && this.line(ax, ay, ax, y))) && (y === cy || (this.free(cx, y) && this.line(cx, y, cx, cy))) && (ax === cx || this.line(ax, y, cx, y)) && (y !== ay || y !== cy)) return [[ax, ay], [ax, y], [cx, y], [cx, cy]];
    return null;
  }
  hint(): [number, number] | null {
    for (let a = 0; a < this.b.length; a++) if (this.b[a]! >= 0) for (let c = a + 1; c < this.b.length; c++) if (this.b[c] === this.b[a] && this.path(a, c)) return [a, c];
    return null;
  }
  /** 이을 짝이 없으면 남은 그림끼리 자리를 바꾼다 */
  private mix() {
    for (let n = 0; n < 50 && !this.hint(); n++) {
      const at = this.b.flatMap((v, i) => (v >= 0 ? [i] : [])), k = at.map((i) => this.b[i]!); this.r.shuffle(k);
      at.forEach((i, j) => { this.b[i] = k[j]!; }); this.shuffled++;
    }
  }
  override step(t: number) { super.step(t); this.score = Math.trunc(t / 60); }
  protected move(t: number, a: number) {
    const x = Math.trunc(a / 100), y = a % 100; if (!this.path(x, y)) return false;
    this.b[x] = this.b[y] = -1; this.left -= 2; this.score = Math.trunc(t / 60);
    if (this.left) this.mix(); else this.win();
    return true;
  }
  passed() { return this.cleared; }
}

export function create(id: MiniId, seed: number): Sim {
  const r = new Rng(seed);
  switch (id) { case 'pmcross': return new Cross(r); case 'pmcandle': return new Candle(r); case 'pmpop': return new Pop(r); case 'pmjuice': return new Juice(r); case 'pmtiles': return new Tiles(r); }
}
/** 기록을 처음부터 다시 돌린다. 있을 수 없는 동작이 하나라도 있으면 null */
export function replay(id: MiniId, seed: number, log: Log, end: number): Sim | null {
  const s = create(id, seed); let i = 0;
  for (let t = 1; t <= end && !s.over; t++) {
    s.step(t);
    if (i < log.length && log[i]![0] === t && !s.act(t, log[i++]![1])) return null;
  }
  return i === log.length ? s : null;
}
