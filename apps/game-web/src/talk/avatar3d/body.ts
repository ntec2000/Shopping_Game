/**
 * 3D 아바타의 몸: MakeHuman 기본 몸을 나이·체형·얼굴 막대로 바꾸고 머리·옷을 맞춰 입힌다. 화면(three.js)은 모른다.
 * 맞추는 방법은 vrm-avatar-maker(MIT, © 2026 Flemming Funch)의 avatar-core.js를 옮긴 것. 자료는 모두 CC0(MakeHuman).
 */
type Chunk = [number, number, string, string?];
type Layout = Record<string, Chunk>;
interface Sparse { idx: Uint32Array; d: Int16Array }
interface End { cube?: string; mean?: number[] }
interface Info {
  q: number; base: { n: number; layout: Layout }; macro: { targets: string[]; layout: Layout; more: Layout; parts: Record<string, { lowest: number; highest: number; low: string; high: string }[]> };
  faces: { targets: string[]; layout: Layout }; rig: { bones: { name: string; parent: number; head: End; tail: End }[]; cubes: Record<string, number[]>; layout: Layout };
  shape: { keys: string[]; layout: Layout }; items: Record<string, ItemInfo>;
}
interface ItemInfo { n: number; cut: boolean; scale: Partial<Record<'x' | 'y' | 'z', [number, number, number]>>; layout: Layout; tint: boolean; tex: boolean }
export interface Skin { joints: Uint16Array; weights: Float32Array }
/** 몸이나 옷 하나의 그물. source는 그리는 점 → 원래 점 */
export interface Mesh { source: Uint32Array; uv: Float32Array; indices: Uint32Array }
export interface Item extends Mesh { id: string; info: ItemInfo; refs: Uint32Array; w: Float32Array; off: Float32Array; hides: Uint32Array; skin: Skin }
export interface Look { gender: number; age: number; muscle: number; weight: number; mix: readonly [number, number, number]; shape: Partial<Record<string, number>>; /** 그림체: 0 실제 비율 ~ 1 인형 */ toy: number }

export const DIR = `${import.meta.env?.BASE_URL ?? '/'}avatar3d/`;
const TYPED = { f: Float32Array, I: Uint32Array, h: Int16Array, H: Uint16Array } as const;
const view = <T>(b: ArrayBuffer, [o, n, k]: Chunk) => new TYPED[k as keyof typeof TYPED](b, o, n) as T;

async function bin(name: string, layout: Layout): Promise<ArrayBuffer> {
  const r = await fetch(`${DIR}${name}.bin`); if (!r.ok) throw new Error(`${r.status} ${name}`);
  let b = await r.arrayBuffer(); const head = new Uint8Array(b, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  // 잘 압축되게 낮은 자리와 높은 자리를 따로 모아 둔 것을 되돌린다
  for (const [o, n, , flag] of Object.values(layout)) {
    if (!flag) continue;
    const u = new Uint8Array(b, o, n * 2), c = u.slice(), m = n / 3;
    if (flag === 'planes') for (let i = 0; i < n; i++) { u[i * 2] = c[i]!; u[i * 2 + 1] = c[n + i]!; }
    else for (let k = 0; k < 3; k++) for (let i = 0; i < m; i++) { const f = k * m + i, t = (i * 3 + k) * 2; u[t] = c[f]!; u[t + 1] = c[n + f]!; }
  }
  return b;
}
function sparse(b: ArrayBuffer, l: Layout, name: string): Sparse | null {
  if (!l[name + ':g']) return null;
  const g = view<Uint16Array>(b, l[name + ':g']!), idx = new Uint32Array(g.length);
  for (let i = 0, v = -1; i < g.length; i++) idx[i] = v += g[i]!;
  return { idx, d: view<Int16Array>(b, l[name + ':d']!) };
}

export interface Base { info: Info; n: number; rest: Float32Array; body: Mesh; skin: Skin; targets: Map<string, Sparse>; faces: Map<string, Sparse>; headW: Float32Array; more(): Promise<void> }
let loading: Promise<Base> | null = null;
export const loadBase = () => loading ??= read().catch((e) => { loading = null; throw e; });
async function read(): Promise<Base> {
  const info = await (await fetch(DIR + 'avatar.json')).json() as Info;
  const [b, m, f, s, sh] = await Promise.all([bin('base', info.base.layout), bin('macros', info.macro.layout), bin('faces', info.faces.layout), bin('skin', info.rig.layout), bin('shape', info.shape.layout)]);
  const targets = new Map<string, Sparse>(), faces = new Map<string, Sparse>();
  const add = (map: Map<string, Sparse>, buf: ArrayBuffer, l: Layout, names: string[]) => { for (const n of names) { const t = sparse(buf, l, n); if (t) map.set(n, t); } };
  add(targets, m, info.macro.layout, info.macro.targets); add(targets, sh, info.shape.layout, info.shape.keys.flatMap((k) => [k + '-', k + '+'])); add(faces, f, info.faces.layout, info.faces.targets);
  const L = info.base.layout, skin = { joints: view<Uint16Array>(s, info.rig.layout.joints!), weights: view<Float32Array>(s, info.rig.layout.weights!) };
  // 머리에 딸린 정도(0~1). 귀여운 그림체에서 머리만 키울 때 쓴다
  const heads = new Set(['head', 'eye_l', 'eye_r'].map((x) => info.rig.bones.findIndex((y) => y.name === x))), headW = new Float32Array(info.base.n);
  for (let v = 0; v < headW.length; v++) for (let k = 0; k < 4; k++) if (heads.has(skin.joints[v * 4 + k]!)) headW[v]! += skin.weights[v * 4 + k]!;
  let more: Promise<void> | null = null;
  return {
    info, n: info.base.n, rest: view(b, L.positions!), body: { source: view(b, L.source!), uv: view(b, L.uv!), indices: view(b, L.indices!) }, skin, targets, faces, headW,
    // 어린이와 노년의 몸은 파일이 커서 필요할 때만 받는다
    more: () => more ??= bin('more', info.macro.more).then((x) => add(targets, x, info.macro.more, info.macro.targets)).catch((e) => { more = null; throw e; }),
  };
}

/** 나이(살) ↔ 0~1 */
export const ageOf = (years: number) => (years < 25 ? .1875 + (years - 11) / 14 * .3125 : .5 + (years - 25) / 65 * .5);
function mixes(b: Base, name: string, value: number): [string, number][] {
  const out: [string, number][] = [];
  for (const p of b.info.macro.parts[name]!) if (value > p.lowest && value < p.highest) { const t = (value - p.lowest) / (p.highest - p.lowest); if (p.low) out.push([p.low, 1 - t]); if (p.high) out.push([p.high, t]); }
  return out;
}
const RACES = ['asian', 'caucasian', 'african'] as const;
/** 고른 모습대로 바뀐 몸의 점 (데시미터, 위가 +y, 앞이 +z) */
export function morph(b: Base, look: Look): Float32Array {
  const out = b.rest.slice(), add = (name: string, w: number) => {
    const t = b.targets.get(name); if (!t || Math.abs(w) < .004) return;
    const s = w * b.info.q, { idx, d } = t;
    for (let i = 0; i < idx.length; i++) { const v = idx[i]! * 3; out[v]! += d[i * 3]! * s; out[v + 1]! += d[i * 3 + 1]! * s; out[v + 2]! += d[i * 3 + 2]! * s; }
  };
  const c = { g: mixes(b, 'gender', look.gender), a: mixes(b, 'age', look.age), m: mixes(b, 'muscle', look.muscle), w: mixes(b, 'weight', look.weight) }, sum = look.mix[0] + look.mix[1] + look.mix[2] || 1;
  RACES.forEach((r, i) => { for (const [a, aw] of c.a) for (const [g, gw] of c.g) add(`${r}-${g}-${a}`, look.mix[i]! / sum * gw * aw); });
  for (const [g, gw] of c.g) for (const [a, aw] of c.a) for (const [m, mw] of c.m) for (const [w, ww] of c.w) add(`universal-${g}-${a}-${m}-${w}`, gw * aw * mw * ww);
  for (const [k, v] of Object.entries(look.shape)) if (v) add(k + (v < 0 ? '-' : '+'), Math.abs(v));
  if (look.toy) stylize(b, out, look.toy);
  return out;
}
/** 그림체(k가 클수록 인형 쪽): 얼굴의 자잘한 굴곡을 펴서 인형처럼 매끈하게 하고, 눈을 키우고 코와 입을 모은 뒤, 머리는 크게 몸은 작게 */
function stylize(b: Base, p: Float32Array, k: number) {
  const neck = cube(b, p, 'joint-neck'), el = cube(b, p, 'joint-l-eye'), er = cube(b, p, 'joint-r-eye'), mouth = mouthAt(b, p), HEAD = 1 + .62 * k, BODY = 1 - .16 * k, face = el[1] - mouth[1];
  polish(b, p, [el, er, mouth], face, Math.min(1, k * 1.5));
  const pull = (c: readonly number[], r: number, kx: number, ky: number, kz: number) => { for (let v = 0; v < b.n; v++) { if (b.headW[v]! < .5) continue; const i = v * 3, x = p[i]! - c[0]!, y = p[i + 1]! - c[1]!, z = p[i + 2]! - c[2]!, d = Math.hypot(x, y, z) / r; if (d >= 1) continue; const q = (1 - d * d) ** 2; p[i] = c[0]! + x * (1 + kx * q); p[i + 1] = c[1]! + y * (1 + ky * q); p[i + 2] = c[2]! + z * (1 + kz * q); } };
  pull(mouth, face * 1.3, -.2 * k, 0, 0); for (const e of [el, er]) pull(e, face * 1.2, .46 * k, .52 * k, .24 * k);
  for (let v = 0; v < b.n; v++) {
    const w = b.headW[v]!, e = w * w * (3 - 2 * w), i = v * 3, t = Math.max(0, (el[1] - p[i + 1]!) / face), down = Math.min(1.7, t * t / (t + .8)) * e;
    p[i + 1]! += (down * face * .22 - Math.max(0, (p[i + 1]! - el[1]) / face - 1) * face * .2 * e) * k;
    const s = BODY + (HEAD - BODY) * e, sx = s * (1 - .3 * k * (1 - e) * near(p[i + 1]! - .25, neck[1]));
    p[i] = neck[0] + (p[i]! - neck[0]) * sx; p[i + 1] = neck[1] + (p[i + 1]! - neck[1]) * s - e * .46 * k; p[i + 2] = neck[2] + (p[i + 2]! - neck[2]) * (s * .5 + sx * .5);
  }
}
/** 이웃 점의 가운데로 조금씩 옮겨 굴곡을 편다. 눈과 입술 둘레는 남긴다 */
function polish(b: Base, p: Float32Array, keep: readonly (readonly number[])[], face: number, amount: number) {
  const { source: s, indices: t } = b.body, k = new Float32Array(b.n);
  for (let v = 0; v < b.n; v++) { if (b.headW[v]! < .6) continue; const far = Math.hypot(p[v * 3]! * .8, p[v * 3 + 1]! - keep[2]![1]! - face * .35, (p[v * 3 + 2]! - keep[2]![2]!) * .7) / face; let m = Math.min(1, Math.max(0, (1.45 - far) * 2.5)); keep.forEach((c, i) => { const d = Math.hypot(p[v * 3]! - c[0]!, p[v * 3 + 1]! - c[1]!, p[v * 3 + 2]! - c[2]!) / face; m *= Math.min(1, Math.max(i < 2 ? 0 : .12, (d - (i < 2 ? .42 : .3)) * 4)); }); k[v] = m * .6 * amount; }
  for (let r = 0; r < 14; r++) {
    const sum = new Float32Array(p.length), n = new Float32Array(b.n);
    for (let i = 0; i < t.length; i += 3) for (let e = 0; e < 3; e++) { const x = s[t[i + e]!]!, y = s[t[i + (e + 1) % 3]!]!; if (!k[x] && !k[y]) continue; n[x]!++; n[y]!++; for (let c = 0; c < 3; c++) { sum[x * 3 + c]! += p[y * 3 + c]!; sum[y * 3 + c]! += p[x * 3 + c]!; } }
    for (let v = 0; v < b.n; v++) if (k[v] && n[v]) for (let c = 0; c < 3; c++) p[v * 3 + c]! += (sum[v * 3 + c]! / n[v]! - p[v * 3 + c]!) * k[v]!;
  }
}
/** 머리카락 그물을 한 번 더 잘게 나누고 곡면으로 부풀린다. 각진 면이 사라진다 */
export function refine(m: Mesh, p: Float32Array, n: Float32Array, skin: Skin): { mesh: Mesh; p: Float32Array; n: Float32Array; skin: Skin } {
  const P = [...p], N = [...n], S = [...m.source], U = [...m.uv], J = [...skin.joints], W = [...skin.weights], I: number[] = [], pts = new Map<string, number>(), corners = new Map<string, number>();
  const point = (a: number, c: number) => { const key = a < c ? `${a},${c}` : `${c},${a}`; let v = pts.get(key); if (v !== undefined) return v; v = P.length / 3; pts.set(key, v);
    const mid = [0, 1, 2].map((k) => (p[a * 3 + k]! + p[c * 3 + k]!) / 2), proj = (q: number) => { let d = 0; for (let k = 0; k < 3; k++) d += (mid[k]! - p[q * 3 + k]!) * n[q * 3 + k]!; return d; }, da = proj(a), dc = proj(c), nn = [0, 1, 2].map((k) => n[a * 3 + k]! + n[c * 3 + k]!), l = Math.hypot(...nn) || 1;
    for (let k = 0; k < 3; k++) { P.push(mid[k]! - (da * n[a * 3 + k]! + dc * n[c * 3 + k]!) * .36); N.push(nn[k]! / l); }
    const src = skin.weights[a * 4]! >= skin.weights[c * 4]! ? a : c; for (let k = 0; k < 4; k++) { J.push(skin.joints[src * 4 + k]!); W.push(skin.weights[src * 4 + k]!); } return v; };
  const corner = (a: number, c: number) => { const key = a < c ? `${a},${c}` : `${c},${a}`; let v = corners.get(key); if (v !== undefined) return v; v = S.length; corners.set(key, v); S.push(point(m.source[a]!, m.source[c]!)); U.push((m.uv[a * 2]! + m.uv[c * 2]!) / 2, (m.uv[a * 2 + 1]! + m.uv[c * 2 + 1]!) / 2); return v; };
  for (let i = 0; i < m.indices.length; i += 3) { const [a, c, d] = [m.indices[i]!, m.indices[i + 1]!, m.indices[i + 2]!], x = corner(a, c), y = corner(c, d), z = corner(d, a); I.push(a, x, z, x, c, y, z, y, d, x, y, z); }
  return { mesh: { source: Uint32Array.from(S), uv: Float32Array.from(U), indices: Uint32Array.from(I) }, p: Float32Array.from(P), n: Float32Array.from(N), skin: { joints: Uint16Array.from(J), weights: Float32Array.from(W) } as Skin };
}
const near = (y: number, c: number) => Math.max(0, 1 - Math.abs(y - c) / 1.2);
export function cube(b: Base, p: Float32Array, name: string): [number, number, number] { return mean(p, b.info.rig.cubes[name]!); }
/** 입 한가운데: 입술 모양이 움직이는 점들의 평균 */
export const mouthAt = (b: Base, p: Float32Array) => mean(p, b.targets.get('lips+')!.idx);
function mean(p: Float32Array, list: ArrayLike<number> & Iterable<number>): [number, number, number] {
  const o: [number, number, number] = [0, 0, 0]; for (const i of list) for (let k = 0; k < 3; k++) o[k]! += p[i * 3 + k]! / list.length; return o;
}
/** 뼈마다 시작점과 끝점 */
export const joints = (b: Base, p: Float32Array) => b.info.rig.bones.map((x) => ({ name: x.name, parent: x.parent, head: mean(p, x.head.cube ? b.info.rig.cubes[x.head.cube]! : x.head.mean!), tail: mean(p, x.tail.cube ? b.info.rig.cubes[x.tail.cube]! : x.tail.mean!) }));

const cache = new Map<string, Promise<Item>>();
export function loadItem(b: Base, id: string): Promise<Item> {
  const had = cache.get(id); if (had) return had;
  const info = b.info.items[id]!, L = info.layout;
  const p = bin(id, L).then((x): Item => {
    const refs = view<Uint32Array>(x, L.refs!), w = view<Float32Array>(x, L.weights!);
    return { id, info, source: view(x, L.source!), uv: view(x, L.uv!), indices: view(x, L.indices!), refs, w, off: view(x, L.offsets!), hides: view(x, L.delete!), skin: skinOf(b, refs, w) };
  });
  cache.set(id, p); p.catch(() => cache.delete(id)); return p;
}
/** 옷의 점은 몸의 점 세 개를 따라간다. 뼈도 그 세 점에서 물려받는다 */
export function skinOf(b: Base, refs: Uint32Array, w: Float32Array): Skin {
  const n = refs.length / 3, joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const acc = new Map<number, number>();
    for (let r = 0; r < 3; r++) { const a = w[v * 3 + r]!, i = refs[v * 3 + r]!; if (a) for (let k = 0; k < 4; k++) { const x = b.skin.weights[i * 4 + k]!; if (x) { const j = b.skin.joints[i * 4 + k]!; acc.set(j, (acc.get(j) ?? 0) + x * a); } } }
    const top = [...acc].filter(([, x]) => x > .001).sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((s, [, x]) => s + x, 0) || 1;
    top.forEach(([j, x], k) => { joints[v * 4 + k] = j; weights[v * 4 + k] = x / sum; }); if (!top.length) weights[v * 4] = 1;
  }
  return { joints, weights };
}
/** 옷을 몸에 맞춘다: 몸의 세 점 + 몸 크기만큼 늘린 간격 */
export function fit(it: Item, p: Float32Array): Float32Array {
  const out = new Float32Array(it.info.n * 3), s = (['x', 'y', 'z'] as const).map((a, k) => { const c = it.info.scale[a]; return c ? Math.abs(p[c[0] * 3 + k]! - p[c[1] * 3 + k]!) / c[2] : 1; });
  for (let i = 0; i < it.info.n; i++) for (let k = 0; k < 3; k++) {
    let x = it.off[i * 3 + k]! * s[k]!; for (let r = 0; r < 3; r++) x += it.w[i * 3 + r]! * p[it.refs[i * 3 + r]! * 3 + k]!;
    out[i * 3 + k] = x;
  }
  return out;
}
/** 이은 자리가 보이지 않게 원래 점에서 구한 면의 방향 */
export function normals(p: Float32Array, m: Mesh): Float32Array {
  const n = new Float32Array(p.length), { source: s, indices: t } = m;
  for (let i = 0; i < t.length; i += 3) {
    const a = s[t[i]!]! * 3, b = s[t[i + 1]!]! * 3, c = s[t[i + 2]!]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const v of [a, b, c]) { n[v]! += x; n[v + 1]! += y; n[v + 2]! += z; }
  }
  for (let v = 0; v < n.length; v += 3) { const l = Math.hypot(n[v]!, n[v + 1]!, n[v + 2]!) || 1; n[v]! /= l; n[v + 1]! /= l; n[v + 2]! /= l; }
  return n;
}
/** 표정 하나가 옮기는 양 (원래 점마다) */
export function faceDelta(b: Base, name: string): Float32Array {
  const { idx, d } = b.faces.get(name)!, out = new Float32Array(b.n * 3);
  for (let i = 0; i < idx.length; i++) for (let k = 0; k < 3; k++) out[idx[i]! * 3 + k] = d[i * 3 + k]! * b.info.q;
  return out;
}
export function carry(it: { refs: Uint32Array; w: Float32Array }, d: Float32Array): Float32Array {
  const n = it.refs.length, out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const w = it.w[i]!; if (w) for (let k = 0; k < 3; k++) out[Math.floor(i / 3) * 3 + k]! += w * d[it.refs[i]! * 3 + k]!; }
  return out;
}
/** 옷에 가려지는 살은 그리지 않는다 */
export function visible(b: Base, hidden: Iterable<number>[]): Uint32Array {
  const h = new Uint8Array(b.n), out: number[] = [], { source: s, indices: t } = b.body; for (const l of hidden) for (const v of l) h[v] = 1;
  for (let i = 0; i < t.length; i += 3) if (!h[s[t[i]!]!] && !h[s[t[i + 1]!]!] && !h[s[t[i + 2]!]!]) out.push(t[i]!, t[i + 1]!, t[i + 2]!);
  return Uint32Array.from(out);
}
export const push = (p: Float32Array, n: Float32Array, d: number) => { for (let i = 0; i < p.length; i++) p[i]! += n[i]! * d; };
