/** 아바타 부품(공개 자료 VRoid 견본, CC0)을 읽고 얼굴 모양을 다듬는다. 단위는 미터, 앞은 +z, 왼쪽은 +x */
import type { V3 } from './hair.ts';
export const DIR = `${import.meta.env?.BASE_URL ?? '/'}avatar3d/`;
/** 그림이나 모양 파일을 다시 만들면 올린다. 저장해 둔 옛 파일이 섞이지 않는다 */
export const VER = '?v=1';
type Sparse = readonly [number, number, number];
interface Info { n: number; count: number; lo: V3; k: V3; p: number; nor: number; uv: number; j: number; w: number; i: number; groups: [string, number, number][]; morph?: Record<string, Sparse>; alt?: Sparse[] }
interface Head { bones: string[]; rest: Record<string, V3[]>; morphs: string[]; meshes: Record<string, Info> }
export interface Part { pos: Float32Array; nor: Float32Array; uv: Float32Array; joints: Uint8Array; weights: Float32Array; idx: Uint16Array; groups: [string, number, number][]; info: Info }
export interface Model { bones: string[]; rest: Record<string, V3[]>; part(name: string): Part; morphs(p: Part): [string, Float32Array][]; alts(p: Part): Float32Array[] }

let loading: Promise<Model> | null = null;
export const loadModel = () => loading ??= read().catch((e) => { loading = null; throw e; });
const get = async (f: string) => { const r = await fetch(DIR + f + VER); if (!r.ok) throw new Error('avatar3d ' + r.status); return r; };
async function read(): Promise<Model> {
  const [h, b] = await Promise.all([get('parts.json').then((r) => r.json() as Promise<Head>), get('parts.bin').then((r) => r.arrayBuffer())]), had = new Map<string, Part>();
  const sparse = (n: number, [c, v, d]: Sparse) => { const o = new Float32Array(n * 3), at = new Uint16Array(b, v, c), x = new Int16Array(b, d, c * 3); for (let i = 0; i < c; i++) for (let k = 0; k < 3; k++) o[at[i]! * 3 + k] = x[i * 3 + k]! * 2e-6; return o; };
  return {
    bones: h.bones, rest: h.rest,
    part(name) {
      const old = had.get(name); if (old) return old; const m = h.meshes[name]!, n = m.n, q = new Uint16Array(b, m.p, n * 3), pos = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) pos[i] = m.lo[i % 3]! + q[i]! * m.k[i % 3]!;
      const p: Part = { pos, nor: Float32Array.from(new Int8Array(b, m.nor, n * 3), (x) => x / 127), uv: Float32Array.from(new Uint16Array(b, m.uv, n * 2), (x) => x / 65535), joints: new Uint8Array(b, m.j, n * 4), weights: whole(new Uint8Array(b, m.w, n * 4)), idx: new Uint16Array(b, m.i, m.count), groups: m.groups, info: m };
      had.set(name, p); return p;
    },
    morphs: (p) => h.morphs.flatMap((k) => (p.info.morph?.[k] ? [[k, sparse(p.info.n, p.info.morph[k]!)] as [string, Float32Array]] : [])),
    alts: (p) => (p.info.alt ?? []).map((s) => sparse(p.info.n, s)),
  };
}
/** 줄여 적은 무게의 합을 1로 맞춘다. 조금만 어긋나도 점이 튄다 */
function whole(w: Uint8Array): Float32Array { const o = new Float32Array(w.length); for (let i = 0; i < w.length; i += 4) { const s = w[i]! + w[i + 1]! + w[i + 2]! + w[i + 3]! || 1; for (let k = 0; k < 4; k++) o[i + k] = w[i + k]! / s; } return o; }
/** 한 부분(눈동자, 입 등)의 점 번호 */
export function points(p: Part, group: string): Set<number> { const g = p.groups.find((x) => x[0] === group)!; return new Set(p.idx.subarray(g[1], g[1] + g[2])); }
export function center(p: Part, group: string, right = false): V3 { const o: V3 = [0, 0, 0]; let n = 0; for (const i of points(p, group)) { if (right && p.pos[i * 3]! <= 0) continue; n++; for (let k = 0; k < 3; k++) o[k]! += p.pos[i * 3 + k]!; } return [o[0] / n, o[1] / n, o[2] / n]; }

/** 얼굴 막대. 모두 -1~1, 0이 기본 */
export const SHAPES = ['eyeW', 'eyeH', 'gap', 'tilt', 'browY', 'browTilt', 'noseW', 'noseH', 'mouthW', 'mouthY', 'jaw', 'chin', 'cheek', 'faceW'] as const;
export type Shape = (typeof SHAPES)[number];
export interface Marks { eye: V3; mouth: V3 }
/** 눈·코·입·턱을 자리마다 부드럽게 옮긴다. 표정 변화는 그대로 얹힌다 */
export function reshape(pos: Float32Array, at: Marks, s: Partial<Record<Shape, number>>, brow: ReadonlySet<number>): Float32Array {
  const o = pos.slice(), v = (k: Shape) => s[k] ?? 0, { eye, mouth } = at, tall = eye[1] - mouth[1], g = (d: number, r: number) => Math.exp(-(d * d) / (r * r));
  for (let i = 0; i < o.length; i += 3) {
    const x = pos[i]!, y = pos[i + 1]!, z = pos[i + 2]!, side = x >= 0 ? 1 : -1, dx = x - side * eye[0], dy = y - eye[1], e = g(dx, .034) * g(dy, .03), low = Math.min(1, Math.max(0, (eye[1] - y) / (tall + .025))), front = Math.min(1, Math.max(0, (z - eye[2] + .07) / .05));
    let nx = x, ny = y;
    nx += dx * v('eyeW') * .2 * e + side * v('gap') * .006 * e; ny += dy * v('eyeH') * .25 * e + dx * side * v('tilt') * .2 * e;
    const nose = g(x, .012) * g(y - (eye[1] - tall * .55), .016) * front; nx += x * v('noseW') * .45 * nose; ny += v('noseH') * .004 * nose;
    const m = g(x, .03) * g(y - mouth[1], .013) * front; nx += x * v('mouthW') * .3 * m; ny += v('mouthY') * .005 * m;
    nx *= 1 + v('faceW') * .06 * (1 - low * .3) + v('jaw') * .15 * low * low + v('cheek') * .08 * g(y - (eye[1] - tall * .75), .024); ny -= v('chin') * .014 * Math.max(0, low - .55) * 2.2;
    if (brow.has(i / 3)) { ny += v('browY') * .006; ny += (Math.abs(x) - eye[0]) * v('browTilt') * .16; }
    o[i] = nx; o[i + 1] = ny;
  }
  return o;
}

/** 몸 막대. 모두 -1~1, 0이 기본 */
export const FIGURES = ['tall', 'leg', 'build', 'wide', 'waist'] as const;
export type Figure = (typeof FIGURES)[number];
/** 뼈마다 늘리는 배율. 쉬는 자세에서 몸통과 다리는 y, 팔은 x를 따라 뻗어 있어 옷도 같은 배율로 함께 늘어난다 */
export function stretch(bone: string, f: Partial<Record<Figure, number>>): V3 {
  const v = (k: Figure) => f[k] ?? 0, b = v('build') * (v('build') < 0 ? .5 : 1), t = 1 + v('tall') * .07, leg = t + v('leg') * .09, n = bone.replace(/_[lr]$/, ''); // 마른 쪽은 덜 줄인다. 뼈만 남아 보이지 않게
  if (n === 'pelvis') return [1 + b * .3, t, 1 + b * .4];
  if (n === 'spine_01' || n === 'spine_02') return [1 + b * .32 + v('waist') * .2, t, 1 + b * .6 + v('waist') * .16];
  if (n === 'spine_03') return [1 + b * .22 + v('wide') * .08, t, 1 + b * .36];
  if (n === 'clavicle') return [1 + v('wide') * .28 + b * .1, 1 + b * .16, 1 + b * .2];
  if (n === 'neck_01') return [1 + b * .2, 1, 1 + b * .2];
  if (n === 'upperarm') return [t, 1 + b * .4, 1 + b * .4]; if (n === 'lowerarm') return [t, 1 + b * .26, 1 + b * .26];
  if (n === 'thigh') return [1 + b * .34, leg, 1 + b * .34]; if (n === 'calf') return [1 + b * .26, leg, 1 + b * .26];
  return [1, 1, 1];
}
