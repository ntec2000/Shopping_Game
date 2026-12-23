/** 머리카락을 가닥으로 길러 만든다. 가닥은 두피를 타고 내려오다가 떨어지고, 머리와 어깨 속으로 들어가지 않는다. 앞은 +z. */
export type V3 = [number, number, number];
export interface Ball { c: V3; r: V3 }
export interface Lock {
  /** 시작 자리: 정수리에서 벌어진 각도와 방향(도). 방향 0은 앞, 90은 왼쪽(+x), 180은 뒤 */
  at: readonly [number, number];
  /** 처음 뻗는 방향(도, at과 같은 기준) */
  to: number;
  /** 폭(머리 반지름 기준) */
  w: number;
  /** 끝나는 높이(머리 가운데가 0, 반지름 기준. 눈은 약 -.55, 턱은 -1.6). 없으면 len만큼 자란다 */
  end?: number; len?: number;
  /** 이 높이까지는 두피에 붙어 있다 */
  hold?: number;
  /** 두피에서 뜬 정도, 아래로 처지는 힘, 물결 크기와 수, 끝이 안(+)이나 밖(-)으로 말림 */
  lift?: number; fall?: number; wave?: number; waves?: number; curl?: number; seed?: number;
  /** 얼굴을 비워 둘 너비(머리 반지름 기준) */
  open?: number;
  /** 끝의 뾰족함. 1은 뾰족, 0은 뭉툭 */
  tip?: number;
  /** 두피의 이 자리로 빗어 모은다(묶은 머리) */
  pull?: readonly [number, number];
}
export interface Strands { pos: Float32Array; nor: Float32Array; uv: Float32Array; idx: Uint32Array }

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const RAD = Math.PI / 180;
const on = (b: Ball, th: number, ph: number, k: number): V3 =>
  [b.c[0] + b.r[0] * k * Math.sin(th) * Math.sin(ph), b.c[1] + b.r[1] * k * Math.cos(th), b.c[2] + b.r[2] * k * Math.sin(th) * Math.cos(ph)];
/** 공 밖으로 밀어낸 자리와 바깥 방향. 밖이면 null */
function out(b: Ball, p: V3, k: number): V3 | null {
  const d: V3 = [(p[0] - b.c[0]) / (b.r[0] * k), (p[1] - b.c[1]) / (b.r[1] * k), (p[2] - b.c[2]) / (b.r[2] * k)], l = Math.hypot(...d);
  return l >= 1 ? null : [b.c[0] + d[0] / l * b.r[0] * k, b.c[1] + d[1] / l * b.r[1] * k, b.c[2] + d[2] / l * b.r[2] * k];
}
const STEPS = 24, SIDES = 5;

export function grow(locks: readonly Lock[], head: Ball, body: readonly Ball[] = []): Strands {
  const ring = SIDES * 2 - 2, per = (STEPS + 1) * ring, R = head.r[0];
  const pos = new Float32Array(locks.length * per * 3), nor = new Float32Array(pos.length), uv = new Float32Array(locks.length * per * 2);
  const idx = new Uint32Array(locks.length * STEPS * ring * 6);
  let v = 0, f = 0;
  locks.forEach((l, li) => {
    const s0 = Math.sin((l.seed ?? li) * 127.1) * 43758.5, rnd = s0 - Math.floor(s0);
    const step = R * .07, th = l.at[0] * RAD, ph = l.at[1] * RAD, to = l.to * RAD, lift = l.lift ?? .06, hold = head.c[1] + (l.hold ?? -.1) * R;
    let p = on(head, th, ph, 1);
    const up = unit([(p[0] - head.c[0]) / head.r[0] ** 2, (p[1] - head.c[1]) / head.r[1] ** 2, (p[2] - head.c[2]) / head.r[2] ** 2]), go: V3 = [Math.sin(to), -.05, Math.cos(to)];
    let d = unit(add(go, up, -(go[0] * up[0] + go[1] * up[1] + go[2] * up[2])));
    const path: V3[] = [p], sx = Math.sign(Math.sin(to)) || 1, stop = l.end === undefined ? -9 : head.c[1] + l.end * R, most = l.end === undefined ? (l.len ?? 1) / .07 : 120;
    if (l.pull) { // 머리둘레에서 묶은 자리까지 두피를 따라 간다
      const dir = (a: number, b: number): V3 => [Math.sin(a) * Math.sin(b), Math.cos(a), Math.sin(a) * Math.cos(b)], front = Math.cos(ph) > 0 ? 1 : 1.75, A = dir(th * front, ph), B = dir(l.pull[0] * RAD, l.pull[1] * RAD), w = Math.acos(Math.min(1, Math.max(-1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))) || 1e-3;
      path.length = 0; for (let i = 0; i <= 24; i++) { const t = i / 24, a = Math.sin((1 - t) * w) / Math.sin(w), b = Math.sin(t * w) / Math.sin(w), k = 1.035 + lift * Math.sin(Math.min(1, t * 1.5) * Math.PI / 2) + rnd * .02; path.push([head.c[0] + (A[0] * a + B[0] * b) * head.r[0] * k, head.c[1] + (A[1] * a + B[1] * b) * head.r[1] * k, head.c[2] + (A[2] * a + B[2] * b) * head.r[2] * k]); }
    } else for (let i = 1; i <= most && p[1] > stop; i++) {
      const s = i * .07, stuck = p[1] > hold, fall = stuck ? l.fall ?? .05 : .3;
      d = unit(add([d[0] * (1 - fall), d[1] * (1 - fall), d[2] * (1 - fall)], [0, -1, 0], fall));
      let q = add(p, d, step);
      const k = 1.035 + lift * Math.min(1, s * 1.6);
      if (stuck) { const e: V3 = [(q[0] - head.c[0]) / head.r[0], (q[1] - head.c[1]) / head.r[1], (q[2] - head.c[2]) / head.r[2]], m = k / Math.hypot(...e); q = [head.c[0] + e[0] * m * head.r[0], head.c[1] + e[1] * m * head.r[1], head.c[2] + e[2] * m * head.r[2]]; }
      else for (const [b, m] of [[head, k] as const, ...body.map((b) => [b, 1.035 + lift * .5] as const)]) { const o = out(b, q, m); if (o) q = o; }
      if (l.open && q[2] > head.c[2] + R * .2) { const need = l.open * R * Math.min(1, Math.max(0, (head.c[1] + R * .85 - q[1]) / (R * .8))); if (q[0] * sx < need) q[0] += (need * sx - q[0]) * .16; }
      d = unit(add([d[0] * .3, d[1] * .3, d[2] * .3], unit(sub(q, p)), .7)); p = q; path.push(p);
    }
    const N = path.length - 1, total = N * .07;
    const line = Array.from({ length: STEPS + 1 }, (_, i): V3 => {
      const x = i / STEPS * N, a = Math.min(N, Math.floor(x)), b = path[Math.min(N, a + 1)]!, A = path[a]!, t = i / STEPS, s = t * total; let q = add(A, sub(b, A), x - a);
      const out1 = unit([q[0] - head.c[0], 0, q[2] - head.c[2]]), side = cross(out1, [0, 1, 0]);
      if (l.wave) { const g = Math.min(1, Math.max(0, s - (l.hold === -9 ? .25 : 1.1)) * .8), a2 = s * (l.waves ?? 2.6) + rnd * .5 + Math.floor(l.at[1] / 38) * 1.1; q = add(add(q, side, Math.cos(a2) * l.wave * R * g), out1, Math.sin(a2) * l.wave * R * g * .8); }
      if (l.curl) q = add(q, out1, -l.curl * R * Math.pow(Math.max(0, t - .5) * 2, 2) * .5);
      return q;
    });
    const base = v;
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS, c = line[i]!, tan = unit(sub(line[Math.min(STEPS, i + 1)]!, line[Math.max(0, i - 1)]!));
      const from: V3 = c[1] < head.c[1] - R * .6 ? [head.c[0], c[1], head.c[2]] : head.c;
      let n = unit(sub(c, from)); const s = unit(cross(tan, n)); n = unit(cross(s, tan));
      const w = l.w * R * (.62 + .38 * Math.sin(Math.min(1, t * 1.7) * Math.PI / 2)) * Math.pow(1 - Math.pow(t, 2.6 + (1 - (l.tip ?? 1)) * 10), .8) * .5 + R * .002, h = w * .3;
      for (let j = 0; j < ring; j++) {
        const a = j / ring * 6.2832, x = Math.cos(a), y = Math.sin(a), q = add(add(c, s, x * w), n, (y > 0 ? y : y * .45) * h - x * x * h * .55);
        const nn = unit(add([n[0] * (y + .9), n[1] * (y + .9), n[2] * (y + .9)], s, x * .55));
        pos.set(q, v * 3); nor.set(nn, v * 3); uv[v * 2] = rnd + (x * .5 + .5) * l.w * .45; uv[v * 2 + 1] = 1 - t; v++;
        if (i < STEPS) { const A = base + i * ring + j, B = base + i * ring + (j + 1) % ring; idx.set([A, A + ring, B, B, A + ring, B + ring], f); f += 6; }
      }
    }
  });
  return { pos, nor, uv, idx };
}

/** 고르게 늘어놓은 가닥 한 층. a~b는 방향(도), th는 정수리에서 벌어진 각도 */
interface Row extends Partial<Omit<Lock, 'at' | 'to'>> { n: number; a: number; b: number; th: number; w: number; to?: (a: number) => number; ragged?: number; /** 굵기의 들쭉날쭉함 */ vary?: number }
const row = ({ n, a, b, th, to, ragged = .1, ...rest }: Row): Lock[] => Array.from({ length: n }, (_, i) => {
  const t = n > 1 ? i / (n - 1) : .5, h = Math.sin(i * 12.9 + n * 7.7 + th) * 43758.5, j = h - Math.floor(h) - .5, x = a + (b - a) * t;
  const g = Math.sin(i * 45.3 + n + th) * 9731.7, q = g - Math.floor(g) - .5;
  return { ...rest, w: rest.w * (1 + q * (rest.vary ?? .55)), at: [th + j * 5, x] as const, to: to ? to(x) : x, seed: i * 3.7 + n + th, ...(rest.end !== undefined ? { end: rest.end + j * ragged * 2 } : { len: (rest.len ?? 1) * (1 + j * ragged) }) };
});
const both = (l: Lock[]): Lock[] => [...l, ...l.map((x) => ({ ...x, at: [x.at[0], -x.at[1]] as const, to: -x.to, seed: (x.seed ?? 0) + 50 }))];
/** 가르마에서 양옆으로 넘긴 앞머리. x는 가르마 자리(도) */
const swept = (n: number, x: number, end: number, w: number, o: Partial<Lock> = {}): Lock[] => [1, -1].flatMap((s) => Array.from({ length: n }, (_, i): Lock => {
  const t = i / Math.max(1, n - 1);
  return { ...o, at: [50 - t * 46, x * (1 - t * .3) + s * 2], to: s * (34 + t * 66), end: end - t * .12 + Math.sin(i * 7) * .05, w, seed: i * 5.3 + s * 9 + 20 };
}));
/** 짧은 머리의 옆과 뒤 */
const nape = (side: number, back: number, o: Partial<Row> = {}): Lock[] => [...both(row({ n: 9, a: 62, b: 108, th: 10, w: .27, end: side, lift: .07, hold: -.5, curl: .1, ...o })), ...row({ n: 22, a: 108, b: 252, th: 10, w: .3, end: back, lift: .07, hold: -.9, curl: .1, ...o }), ...row({ n: 22, a: 100, b: 260, th: 40, w: .26, end: back - .1, lift: .02, hold: -.9 })];
/** 긴 머리의 옆과 뒤 */
const long = (end: number, o: Partial<Row> = {}): Lock[] => [...row({ n: 44, a: 56, b: 304, th: 9, w: .29, end, lift: .08, open: .9, tip: .3, ragged: .06, ...o }), ...row({ n: 30, a: 80, b: 280, th: 38, w: .28, end: end + .1, lift: .03, tip: .3, ...o })];
/** 모두 뒤의 한 점으로 빗어 넘긴 머리 */
const tied = (th: number): Lock[] => Array.from({ length: 60 }, (_, i) => ({ at: [59 - i % 2, i * 6] as const, to: 0, w: .24, pull: [th, 180] as const, lift: .035, len: 3, seed: i * 3.1 }));
/** 이마를 덮는 앞머리 */
const bangs = (end: number, o: Partial<Row> = {}): Lock[] => [...row({ n: 17, a: -58, b: 58, th: 9, w: .24, lift: .1, hold: .05, curl: .12, tip: .5, ragged: .15, vary: 1.3, ...o, end }), ...row({ n: 13, a: -60, b: 60, th: 12, w: .26, end: end + .16, lift: .07, hold: .05, tip: .35, ragged: .12, vary: 1.1, ...(o.to && { to: o.to }) })];

export const HAIR = {
  /** 댄디컷 */
  dandy: () => [...nape(-.75, -1.35), ...bangs(-.12, { n: 15, w: .28, to: (a) => a + 8 }), ...bangs(-.2, { n: 9, w: .17, a: -46, b: 50, th: 16, lift: .14, to: (a) => a + 14, ragged: .25 })],
  /** 가르마 */
  part: () => [...nape(-.75, -1.35), ...swept(10, 14, -.4, .25, { lift: .16, open: .72, hold: .1 })],
  /** 앞머리를 올린 짧은 머리 */
  up: () => [...nape(-.55, -1.2, { lift: .04 }), ...row({ n: 19, a: -72, b: 72, th: 69, w: .27, len: 1.6, to: (a) => 180 + a * .5 + 16, lift: .16, fall: 0, hold: -9 }), ...row({ n: 13, a: -58, b: 58, th: 61, w: .22, len: 1.35, to: (a) => 180 + a * .5 + 24, lift: .22, fall: 0, hold: -9 })],
  /** 긴 생머리와 가벼운 앞머리 */
  straight: () => [...long(-3.3), ...bangs(-.14), ...bangs(-.2, { n: 9, w: .1, a: -40, b: 44, th: 15, lift: .13, to: (a) => a + 3, ragged: .2 }), ...both(row({ n: 4, a: 52, b: 66, th: 12, w: .17, end: -1.3, lift: .11, open: .92 }))],
  /** 가운데 가르마 긴 웨이브 */
  wave: () => [...long(-3.1, { wave: .13, lift: .11 }), ...swept(11, 5, -2.7, .24, { lift: .16, wave: .13, open: .92 })],
  /** 턱선 단발 */
  bob: () => [...long(-1.55, { curl: .3, lift: .1 }), ...swept(11, 18, -1.45, .23, { lift: .15, curl: .16, open: .92 })],
  /** 웨이브 단발 */
  cbob: () => [...long(-1.7, { wave: .1, waves: 3.2, lift: .15 }), ...swept(11, -12, -1.5, .23, { lift: .18, wave: .08, waves: 3.2, open: .9 })],
  /** 눈썹에서 자른 일자 앞머리와 긴 머리 */
  hime: () => [...long(-3.2), ...bangs(-.2, { n: 19, w: .21, ragged: .03, vary: .8, tip: .1 }), ...both(row({ n: 4, a: 54, b: 70, th: 12, w: .19, end: -1.45, lift: .12, open: .9, tip: 0, ragged: .02 }))],
  /** 굵은 펌 */
  curl: () => [...long(-2.7, { wave: .2, waves: 2.2, lift: .17 }), ...swept(10, -16, -2.2, .26, { lift: .2, wave: .17, waves: 2.2, open: .94 })],
  /** 어깨에 닿는 중단발과 비치는 앞머리 */
  mid: () => [...long(-2.15, { curl: -.25, lift: .1 }), ...bangs(-.22, { n: 11, w: .1, a: -46, b: 46, ragged: .16 }), ...both(row({ n: 4, a: 48, b: 66, th: 12, w: .17, end: -1.2, lift: .12, open: .9 }))],
  /** 높이 묶은 머리. 꼬리는 tail에서 그린다 */
  pony: () => [...tied(34), ...bangs(-.2, { n: 9, w: .1, a: -44, b: 44, ragged: .2 }), ...both(row({ n: 2, a: 58, b: 68, th: 14, w: .1, end: -1.3, lift: .1, open: .9 }))],
  low: () => [...tied(100), ...swept(11, 12, -.72, .24, { lift: .13, open: .93, hold: -.5 })],
  bun: () => [...tied(30), ...both(row({ n: 3, a: 52, b: 68, th: 14, w: .09, end: -1.25, lift: .1, open: .9, wave: .05 }))],
  twin: () => [...tied(100), ...bangs(-.2, { n: 15, w: .18, ragged: .06 }), ...both(row({ n: 3, a: 54, b: 68, th: 12, w: .13, end: -1.3, lift: .1, open: .9 }))],
  /** 짧은 머리 */
  pixie: () => [...nape(-.85, -1.45, { w: .22, ragged: .16 }), ...bangs(-.2, { n: 14, w: .22, to: (a) => a + 26, ragged: .2 }), ...both(row({ n: 6, a: 44, b: 76, th: 12, w: .2, end: -.8, lift: .1, open: .84 }))],
  center: () => [...nape(-.75, -1.35), ...swept(10, 0, -.45, .24, { lift: .2, open: .66, hold: .15, curl: .15 })],
  /** 이마가 조금 보이는 짧은 앞머리 */
  crop: () => [...nape(-.5, -1.15, { lift: .03, w: .22 }), ...bangs(.12, { n: 17, w: .22, lift: .07, ragged: .18 }), ...bangs(.26, { n: 11, w: .16, th: 18, lift: .11, to: (a) => a - 8, ragged: .2 })],
  /** 볼륨 펌 */
  perm: () => { const o = { wave: .085, waves: 5.2, hold: -9, tip: .4 }; return [...nape(-.72, -1.3, { lift: .14, wave: .05, waves: 5, w: .24 }), ...row({ n: 22, a: 70, b: 290, th: 8, w: .3, end: -.3, lift: .2, ragged: .2, ...o }), ...bangs(-.1, { n: 13, w: .27, lift: .19, ragged: .14, to: (a) => a + 16, ...o }), ...row({ n: 12, a: -76, b: 76, th: 14, w: .24, end: .12, lift: .25, ragged: .16, to: (a) => a - 18, ...o })]; },
  /** 한쪽으로 넘긴 머리 */
  side: () => [...nape(-.6, -1.25, { lift: .04 }), ...row({ n: 19, a: -56, b: 72, th: 68, w: .28, len: 1.9, to: () => -96, lift: .17, fall: 0, hold: -9 }), ...row({ n: 13, a: -40, b: 62, th: 57, w: .2, len: 1.6, to: () => -104, lift: .22, fall: 0, hold: -9 })],
  wolf: () => [...nape(-.9, -1.4, { lift: .1, ragged: .16 }), ...row({ n: 20, a: 128, b: 232, th: 30, w: .25, end: -1.75, lift: .05, curl: -.22, ragged: .16 }), ...bangs(-.18, { n: 14, w: .22, to: (a) => a + 10, ragged: .2 }), ...both(row({ n: 3, a: 56, b: 70, th: 12, w: .17, end: -1, lift: .11, open: .86 }))],
};
export type HairKey = keyof typeof HAIR;
/** 묶은 꼬리: 묶은 자리(공 기준 각도)와 길이. 0이면 동그랗게 만다 */
export const TAIL: Partial<Record<HairKey, { at: readonly (readonly [number, number])[]; len: number; w: number; wave?: number }>> = { pony: { at: [[34, 180]], len: 2.7, w: .62, wave: .08 }, low: { at: [[104, 180]], len: 1.9, w: .5 }, bun: { at: [[26, 180]], len: 0, w: .44 }, twin: { at: [[96, 118], [96, -118]], len: 1.9, w: .4, wave: .07 } };
/** 묶은 꼬리나 똥머리. 뒤통수의 한 점에서 뻗어 나온다 */
export function tail(k: HairKey, head: Ball, body: readonly Ball[]): Strands | null {
  const t = TAIL[k]; if (!t) return null; const R = head.r[0], all: Strands[] = t.at.map(([th, ph], n) => {
    const o = on(head, th * RAD, ph * RAD, 1.06), dir = unit(sub(o, head.c)), knot: V3 = t.len ? o : add(o, dir, t.w * R * .8), root: Ball = { c: knot, r: t.len ? [R * t.w * .42, R * t.w * .42, R * t.w * .42] : [R * t.w, R * t.w * .84, R * t.w] };
    if (!t.len) return grow(Array.from({ length: 34 }, (_, i): Lock => ({ at: [18 + (i * 47) % 150, i * 137], to: i * 137 + 100, w: .42, len: 1.7, lift: .04, fall: 0, hold: -9, seed: i })), root);
    const end = (o[1] - head.c[1]) / root.r[0] - t.len * R / root.r[0];
    return grow(Array.from({ length: 26 }, (_, i): Lock => ({ at: [40 + (i * 37) % 80, ph + (i * 83) % 200 - 100], to: ph + (i * 83) % 160 - 80, w: .95, end: end + Math.sin(i * 5) * .5 - (o[1] - head.c[1]) / root.r[0], lift: .22 + (i % 5) * .13, hold: .1, wave: (t.wave ?? 0) * 3, waves: .8, seed: i * 2.3 + n, tip: .7 })), root, [head, ...body]);
  });
  return join(all);
}
const join = (s: readonly Strands[]): Strands => { const cat = (k: 'pos' | 'nor' | 'uv') => { const o = new Float32Array(s.reduce((n, x) => n + x[k].length, 0)); let i = 0; for (const x of s) { o.set(x[k], i); i += x[k].length; } return o; }, idx = new Uint32Array(s.reduce((n, x) => n + x.idx.length, 0)); let i = 0, v = 0; for (const x of s) { for (const q of x.idx) idx[i++] = q + v; v += x.pos.length / 3; } return { pos: cat('pos'), nor: cat('nor'), uv: cat('uv'), idx }; };
