/** 3D 아바타 무대: 고른 모습을 그물로 짜 맞추고 표정과 몸짓을 입혀 그린다. 아바타를 열 때만 받는 파일이다 */
import * as THREE from 'three';
import { center, loadModel, points, reshape, stretch, type Model, type Part } from './model.ts';
import { clothMap, material, shirtMap, texture, type DesignKey } from './paint.ts';
import { HAIR, grow, tail, type Ball, type Strands, type V3 } from './hair.ts';
import { UNDER, gear } from './gear.ts';
import { COLLAR, band, edgeMap } from './collar.ts';
import { poseAt, type Arm, type Face, type Pose } from './motion.ts';
import { BACK, DYE, EYE, HAIR_C, LIP, MOODS, OPEN, SKIN, type Avatar3 } from './recipe.ts';

export type Shot = 'face' | 'bust' | 'act' | 'full';
type Mat = THREE.Material;
/** 몸짓의 표정 이름을 모델의 표정으로 옮긴다 */
export function toMorph(f: Face): Record<string, number> {
  const g = (k: keyof Face) => f[k] ?? 0, two = (a: keyof Face, b: keyof Face) => (g(a) + g(b)) / 2, c = (x: number) => Math.min(1, Math.max(0, x)), smile = two('mouthSmileLeft', 'mouthSmileRight'), jaw = g('jawOpen'), joy = c(jaw * 2.2) * c(smile * 1.4), o: Record<string, number> = {};
  o.MTH_Joy = joy * .95; o.MTH_Fun = c(smile * .85) * (1 - joy); o.MTH_A = c(jaw * 1.1 + g('aa_02') * .6) * (1 - joy * .9); o.MTH_I = g('y_iy_ih_ix_06') * .7; o.MTH_U = g('w_uw_07'); o.MTH_E = g('ey_eh_uh_04') * .7; o.MTH_O = g('ow_08') * .8; o.MTH_Sorrow = c(two('mouthFrownLeft', 'mouthFrownRight'));
  for (const [s, l] of [['L', 'Left'], ['R', 'Right']] as const) { const b = c(g(`eyeBlink${l}`)), k = c(smile * 1.5 - .3); o[`EYE_Joy_${s}`] = b * k; o[`EYE_Close_${s}`] = b * (1 - k) + c(g(`eyeSquint${l}`)) * .12 * (1 - b); }
  o.EYE_Surprised = two('eyeWideLeft', 'eyeWideRight') * .7; o.BRW_Fun = c(g('browInnerUp') * .8) * c(smile * 2); o.BRW_Sorrow = c(g('browInnerUp')) * (1 - c(smile * 2)); o.BRW_Surprised = two('browOuterUpLeft', 'browOuterUpRight'); o.BRW_Angry = two('browDownLeft', 'browDownRight');
  return o;
}
/** 어깨를 자연스럽게 내린 각도 */
const SLOPE = .16;
export class Stage {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(18, 1, .1, 20);
  private model!: Model; private root = new THREE.Group(); private bones: THREE.Bone[] = []; private rest: V3[] = []; private kit: THREE.Object3D[] = []; private waste: { dispose(): void }[] = []; private faces: THREE.Mesh[] = []; private job = 0; private at = { eye: 1.48, top: 1.63, R: .1, lift: 0 };
  avatar: Avatar3 | null = null; turn = 0;
  constructor(size: number, transparent = false) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); this.renderer.setSize(size, size, false); if (!transparent) this.scene.background = new THREE.Color(BACK[0]); this.scene.add(this.root);
  }
  /** 고른 모습으로 바꾼다. 받는 동안 또 바뀌면 나중 것만 남는다 */
  async set(a: Avatar3): Promise<boolean> {
    const job = ++this.job, m = this.model ??= await loadModel(), s = a.man ? 'm' : 'f', names = [...['face', 'body', 'cap', 'mouth', 'white', 'line', 'lash', 'brow', 'iris', 'light', 'vest'].map((x) => `${s}_${x}`), 'm_vest', 'f_mouth', 'hair', 'hood', 'neck', 'pants', 'shoes'], t = new Map(await Promise.all(names.map(async (n) => [n, await texture(n)] as const)));
    if (job !== this.job) return false; this.avatar = a; this.build(m, a, (n) => t.get(n)!); if (this.scene.background instanceof THREE.Color) this.scene.background.set(BACK[a.back]!); return true;
  }
  private build(m: Model, a: Avatar3, map: (n: string) => THREE.Texture) {
    this.clear(); const s = a.man ? 'm' : 'f', face = m.part(`${s}_face`), body = m.part(`${s}_body`), rest = m.rest[s]!, at = (n: string) => rest[m.bones.indexOf(n)]!;
    const parent = (n: string) => n === 'pelvis' ? '' : n === 'spine_01' || n.startsWith('thigh') ? 'pelvis' : n === 'spine_02' ? 'spine_01' : n === 'spine_03' ? 'spine_02' : n === 'neck_01' || n.startsWith('clavicle') ? 'spine_03' : n === 'head' ? 'neck_01' : n.startsWith('eye') ? 'head' : n.replace(/^upperarm/, 'clavicle').replace(/^lowerarm/, 'upperarm').replace(/^hand/, 'lowerarm').replace(/^calf/, 'thigh').replace(/^foot/, 'calf').replace(/^ball/, 'foot').replace(/^\w+_01(?=_)/, 'hand').replace('_02_', '_01_').replace('_03_', '_02_');
    const up = (n: string) => { const p = parent(n); return p === n ? '' : p; };
    this.bones = m.bones.map((n) => { const o = new THREE.Bone(); o.name = n; return o; }); 
    // 체형: 뼈마다 늘리고, 이어진 뼈는 그만큼 옮긴다. 옷과 몸이 같은 뼈를 써서 함께 바뀐다
    const grown = m.bones.map((n) => stretch(n, a.body)), sole = ['thigh_l', 'calf_l'].reduce((d, n) => d + (at(n)[1] - at(n === 'thigh_l' ? 'calf_l' : 'foot_l')[1]) * (grown[m.bones.indexOf(n)]![1] - 1), (at('pelvis')[1] - at('thigh_l')[1]) * (grown[0]![1] - 1)), moved: V3[] = this.rest = [];
    m.bones.forEach((n, i) => { const p = up(n), o = this.bones[i]!, h = rest[i]!; if (p) { const j = m.bones.indexOf(p), q = rest[j]!, g = grown[j]!, d: V3 = [(h[0] - q[0]) * g[0], (h[1] - q[1]) * g[1], (h[2] - q[2]) * g[2]], b = moved[j]!; o.position.set(...d); moved[i] = [b[0] + d[0], b[1] + d[1], b[2] + d[2]]; this.bones[j]!.add(o); } else { moved[i] = [h[0], h[1] + sole, h[2]]; o.position.set(...moved[i]!); this.root.add(o); } });
    const skel = new Map<string, THREE.Skeleton>(), skeleton = (r: string) => { let k = skel.get(r); if (!k) { k = new THREE.Skeleton(this.bones, m.rest[r]!.map((h, i) => new THREE.Matrix4().makeScale(...grown[i]!).multiply(new THREE.Matrix4().makeTranslation(-h[0], -h[1], -h[2])))); skel.set(r, k); this.waste.push(k); } return k; };
    // 얼굴: 바탕을 섞고 막대로 다듬는다
    const eye0 = center(face, 'iris', true), mouth = center(face, 'mouth'); let pos = face.pos; const alt = a.man ? undefined : m.alts(face)[a.base - 1]; if (alt) { pos = pos.slice(); for (let i = 0; i < pos.length; i++) pos[i]! += alt[i]!; }
    const plump = { cheek: (a.shape.cheek ?? 0) + (a.body.build ?? 0) * .6, faceW: (a.shape.faceW ?? 0) + (a.body.build ?? 0) * .4 }; // 몸집에 얼굴 살도 맞춘다
    pos = reshape(pos, { eye: eye0, mouth }, a.man ? { ...a.shape, ...plump, browTilt: (a.shape.browTilt ?? 0) - .9, browY: (a.shape.browY ?? 0) + .3 } : { ...a.shape, ...plump, chin: (a.shape.chin ?? 0) + .7, eyeH: (a.shape.eyeH ?? 0) - .35, cheek: plump.cheek - .35, noseH: (a.shape.noseH ?? 0) - .3 }, // 어른 얼굴로: 턱은 길게, 눈과 볼은 작게
       points(face, 'brow')); const shaped = { ...face, pos }, eye = center(shaped, 'iris', true);
    const [tint, shade] = SKIN[a.skin]!, [hair, hairS, gloss] = HAIR_C[a.hairC]!, [eyeA, eyeB] = EYE[a.eye]!, line = a.hairC > 3 ? '#4a2c22' : '#2a1916', T = (n: string) => map(`${s}_${n}`);
    const mats: Record<string, () => Mat> = {
      skin: () => material({ map: T('face'), tint, shade, both: true, rim: .1, face: { lip: LIP[a.lip]!, lipAmount: a.lipAmount, blush: a.blush, stubble: a.stubble } }), mouth: () => material({ map: map('f_mouth'), shade: '#d8bcb8', both: true }), white: () => material({ map: T('white'), shade: '#d6cdd8' }),
      line: () => material({ map: T('line'), tint: line, clear: true, both: true }), lash: () => material({ map: T('lash'), tint: line, clear: true, both: true }), brow: () => material({ map: T('brow'), tint: hair, clear: true, both: true }), iris: () => material({ map: T('iris'), tint: eyeA, dark: eyeB, clear: true }), light: () => material({ map: T('light'), clear: true }),
    }, order: Record<string, number> = { iris: 2, light: 3, line: 4, lash: 4, brow: 5 };
    const flat = this.geometry(shaped);
    flat.morphAttributes.position = m.morphs(face).map(([k, d]) => { const b = new THREE.BufferAttribute(d, 3); b.name = k; return b; }); flat.morphTargetsRelative = true;
    // 머리 크기: 머리카락 바탕(cap)의 눈 위쪽에서 잰다
    const box = new THREE.Box3(), v = new THREE.Vector3(); for (const i of points(body, 'cap')) { v.fromArray(body.pos, i * 3); if (v.y > eye0[1]) box.expandByPoint(v); }
    const R = (box.max.x - box.min.x) / 2, head: Ball = { c: [0, box.max.y - R * 1.12, (box.max.z + box.min.z) / 2], r: [R, R * 1.12, (box.max.z - box.min.z) / 2] }, neck = at('neck_01'), arm = at('upperarm_l'), chest = at('spine_03');
    for (const i of points(face, 'skin')) { // 머리카락에 가리는 이마 위쪽은 두피 안으로 넣는다
      const q = [0, 1, 2].map((k) => (pos[i * 3 + k]! - head.c[k]!) / head.r[k]!), l = Math.hypot(...q), lim = q[2]! < 0 ? 1.25 : .92; if (l > .97 && Math.acos(q[1]! / l) < lim) for (let k = 0; k < 3; k++) pos[i * 3 + k] = head.c[k]! + q[k]! / l * .97 * head.r[k]!;
    }
    for (const g of face.groups) { if (g[0] === 'lash' && a.man) continue; const o = this.skin(this.slice(flat, face, g), mats[g[0]]!(), skeleton(s)); o.renderOrder = order[g[0]] ?? 0; this.faces.push(o); }
    const lift = moved[m.bones.indexOf('head')]![1] - at('head')[1]; this.at = { eye: eye[1] + lift, top: box.max.y + lift, R, lift };
    // 몸: 긴 옷에 가리는 팔은 그리지 않는다
    const tee = a.top === 'tee' || a.top === 'vest' || a.top === 'half', bi = m.bones.map((n) => (/^upperarm/.test(n) ? 1 : /^lowerarm/.test(n) ? 2 : /^(spine|clavicle|pelvis|thigh)/.test(n) ? 3 : 0)), kind = (i: number) => { let k = 0; for (let q = 1; q < 4; q++) if (body.weights[i * 4 + q]! > body.weights[i * 4 + k]!) k = q; return bi[body.joints[i * 4 + k]!]!; }, bg = this.geometry(body);
    for (const g of body.groups) { const cap = g[0] === 'cap', o = this.slice(bg, body, g); if (cap) o.setIndex([...o.index!.array].filter((_, i, all) => { const t = i - i % 3; return [0, 1, 2].every((q) => body.pos[all[t + q]! * 3 + 2]! < head.c[2] + R * .1); })); else { const src = o.index!.array, keep: number[] = [], under: number[] = [], turtle = a.inner === 'turtle' && (OPEN.has(a.top) || a.top === 'vest'); for (let i = 0; i < src.length; i += 3) { const t = [kind(src[i]!), kind(src[i + 1]!), kind(src[i + 2]!)], arm = t.every((x) => x === 1 || x === 2), hid = t.every((x) => x === 3 || x === 1) && (turtle || [0, 1, 2].every((q) => Math.abs(body.pos[src[i + q]! * 3]!) > .058 || body.pos[src[i + q]! * 3 + 1]! < neck[1] - .11)) && !(tee && t.every((x) => x === 1)); if (turtle && !arm && [0, 1, 2].every((q) => body.pos[src[i + q]! * 3 + 1]! < neck[1] + .04 && body.pos[src[i + q]! * 3 + 1]! > neck[1] - .3)) under.push(src[i]!, src[i + 1]!, src[i + 2]!); else if (!(arm && !tee) && !hid) keep.push(src[i]!, src[i + 1]!, src[i + 2]!); } o.setIndex(keep); if (under.length) { const u = this.slice(bg, body, g); u.setIndex(under); this.skin(u, material({ tint: DYE[a.innerC]!, shade: '#b9b0c4', both: true }), skeleton(s)); } } this.skin(o, cap ? material({ map: T('cap'), tint: hair, shade: hairS, cut: .5, both: true }) : material({ map: T('body'), skin: true, tint, shade, both: true, rim: .1 }), skeleton(s)); }
    this.dress(m, a, map, skeleton);
    // 머리카락
    const shoulder: Ball[] = [{ c: [0, neck[1] - .115, neck[2]], r: [arm[0] * 1.12, .105, .092] }, { c: [0, neck[1] + .01, neck[2]], r: [.056, .09, .058] }], hm = material({ map: map('hair'), tint: hair, shade: hairS, gloss, both: true, rim: .12 }), under = UNDER[a.hat];
    for (const st of [scalp(head, a.hair === 'up' || a.hair === 'side' ? 18 : a.man ? 26 : 30), grow(HAIR[a.hair](), head, shoulder), tail(a.hair, head, shoulder)]) if (st) { if (under !== undefined) press(st, head, under); this.hair(st, hm, m, skeleton(s), head, chest); }
    // 안경, 모자, 귀걸이
    let front = -9; for (let i = 0; i < pos.length; i += 3) if (Math.abs(Math.abs(pos[i]!) - eye[0]) < .02 && Math.abs(pos[i + 1]! - eye[1]) < .012) front = Math.max(front, pos[i + 2]!);
    const ears = [1, -1].map((k): V3 => { let b: V3 = [0, 9, 0]; for (const i of points(face, 'skin')) { const x = pos[i * 3]!, y = pos[i * 3 + 1]!, z = pos[i * 3 + 2]!; if (x * k > R * .74 && y < b[1] && y > mouth[1]) b = [x, y, z]; } return b[1] === 9 ? [k * R * .8, mouth[1] + .02, 0] : b; }), g = gear(a, head, eye, front, ears), hb = at('head');
    g.position.set(-hb[0], -hb[1], -hb[2]); this.bones[m.bones.indexOf('head')]!.add(g); this.kit.push(g);
    this.pose(poseAt('calm', 0, 1, false));
  }
  private dress(m: Model, a: Avatar3, map: (n: string) => THREE.Texture, skeleton: (r: string) => THREE.Skeleton) {
    const s = a.man ? 'm' : 'f', c1 = DYE[a.topA]!, c2 = DYE[a.topB]!, inC = DYE[a.innerC]!, own = <T extends { dispose(): void }>(x: T) => (this.waste.push(x), x), wear = (name: string, r: string, mat: Mat, groups?: string[], only?: (x: number, v: number, y: number) => boolean) => { const p = m.part(name), g = this.geometry(p); for (const q of p.groups) if (!groups || groups.includes(q[0])) { const c = this.slice(g, p, q); if (only) { const src = c.index!.array, keep: number[] = [], ok = (i: number) => only(Math.abs(p.pos[i * 3]!), p.uv[i * 2 + 1]!, p.pos[i * 3 + 1]!); for (let i = 0; i < src.length; i += 3) if (ok(src[i]!) && ok(src[i + 1]!) && ok(src[i + 2]!)) keep.push(src[i]!, src[i + 1]!, src[i + 2]!); c.setIndex(keep); } this.skin(c, mat, skeleton(r)); } };
    const shade = '#b9b0c4', painted = (k: DesignKey, x = c1, y = c2) => material({ map: map('hood'), cloth: own(clothMap(k, x, y)), shade, both: true, rim: .06 });
    wear('pants', 'm', material({ map: map('pants'), tint: DYE[a.pants]!, shade: '#8f8799', both: true })); wear('shoes', 'm', material({ map: map('shoes'), tint: DYE[a.shoes]!, shade: '#a79fae', both: true }));
    const nape = m.rest.hood![m.bones.indexOf('neck_01')]![1], inner = a.inner || (OPEN.has(a.top) ? a.top === 'shirt' ? 'shirt' : 'tee' : ''), vest = a.top === 'vest';
    if (vest || inner === 'shirt') wear(vest ? `${s}_vest` : 'm_vest', vest ? s : 'm', material({ map: own(shirtMap(map(vest ? `${s}_vest` : 'm_vest'), vest ? inC : a.top === 'shirt' ? c1 : inC, vest ? c1 : a.top === 'shirt' ? c1 : inC)), shade, both: true }), undefined, vest ? undefined : (x, v) => x < .1 && v < .35);
    else if (inner === 'turtle') wear('neck', 'neck', material({ tint: inC, shade, both: true }), undefined, (x) => x < .1), a.man && shrink(this.kit.at(-1) as THREE.SkinnedMesh, -.011); if (inner === 'tee' || inner === 'turtle' || (inner === 'shirt' && a.top !== 'shirt')) { wear('hood', 'hood', painted(inner === 'turtle' ? 'high' : inner === 'shirt' ? 'shirt' : 'sweat', inC, inC), ['cloth'], a.top === 'jacket' || a.top === 'denim' ? (x, _, y) => x < .055 || y < nape - .012 : undefined); shrink(this.kit.at(-1) as THREE.SkinnedMesh, inner === 'shirt' ? .001 : .006); }
    if (a.top !== 'vest') wear('hood', 'hood', a.top === 'hoodie' ? material({ map: map('hood'), tint: c1, shade, both: true, rim: .06 }) : painted(a.top), a.top === 'hoodie' ? undefined : ['cloth']);
    if (a.top in COLLAR) { const p = m.part('hood'), neck = m.rest.hood![m.bones.indexOf('neck_01')]!, c = a.top === 'hanbok' ? c2 : c1, tone = (k: number) => `#${new THREE.Color(c).lerp(new THREE.Color(a.top !== 'hanbok' && new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).l > .5 ? '#6d6470' : '#ffffff'), k).getHexString()}`; for (const b of COLLAR[a.top as keyof typeof COLLAR](tone)) this.skin(band(b, p, neck, [m.bones.indexOf('neck_01'), m.bones.indexOf('spine_03')]), material({ map: edgeMap(), tint: b.tint, shade, both: true }), skeleton('hood')); }
  }
  private geometry(p: Part) {
    const g = new THREE.BufferGeometry(), n = p.pos.length / 3, neck = this.model.rest[p === this.model.part('hood') ? 'hood' : 'f']![4]!, rest = new Float32Array(p.pos.length); for (let i = 0; i < n; i++) { rest[i * 3] = p.pos[i * 3]!; rest[i * 3 + 1] = p.pos[i * 3 + 1]! - neck[1]; rest[i * 3 + 2] = p.pos[i * 3 + 2]!; }
    g.setAttribute('position', new THREE.BufferAttribute(p.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.nor.slice(), 3)); g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2)); g.setAttribute('rest', new THREE.BufferAttribute(rest, 3)); g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(p.joints, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(p.weights, 4)); return g;
  }
  private slice(g: THREE.BufferGeometry, p: Part, [, o, n]: [string, number, number]) { const c = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(g.attributes)) c.setAttribute(k, v); c.morphAttributes = g.morphAttributes; c.morphTargetsRelative = g.morphTargetsRelative; c.setIndex(new THREE.BufferAttribute(p.idx.slice(o, o + n), 1)); return c; }
  private skin(g: THREE.BufferGeometry, mat: Mat, k: THREE.Skeleton) { const o = new THREE.SkinnedMesh(g, mat); o.frustumCulled = false; o.bind(k, new THREE.Matrix4()); this.root.add(o); this.kit.push(o); return o; }
  private hair(s: Strands, mat: Mat, m: Model, k: THREE.Skeleton, head: Ball, chest: V3) {
    const g = new THREE.BufferGeometry(), n = s.pos.length / 3, j = new Uint8Array(n * 4), w = new Float32Array(n * 4), hi = m.bones.indexOf('head'), ci = m.bones.indexOf('spine_03'), y0 = head.c[1] - head.r[0] * 1.5, y1 = chest[1] + .02;
    for (let i = 0; i < n; i++) { const t = Math.min(1, Math.max(0, (y0 - s.pos[i * 3 + 1]!) / (y0 - y1))) * .85; j[i * 4] = hi; j[i * 4 + 1] = ci; w[i * 4] = 1 - t; w[i * 4 + 1] = t; }
    g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(s.nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(j, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); g.setIndex(new THREE.BufferAttribute(s.idx, 1)); this.skin(g, mat, k);
  }
  /** mood를 쓰면 고른 표정이 기본 얼굴이 된다 */
  pose(p: Pose, mood = true) {
    const f = toMorph(p.face); if (mood && this.avatar) { const b = MOODS[this.avatar.mood][1] as Record<string, number>, blink = Math.max(f.EYE_Close_L ?? 0, f.EYE_Joy_L ?? 0) > .3 ? Math.max(f.EYE_Close_L ?? 0, f.EYE_Joy_L ?? 0) : 0; for (const k of Object.keys(f)) f[k] = 0; for (const [k, v] of Object.entries(b)) f[k] = v; if (this.avatar.man) { f.BRW_Fun = Math.max(f.BRW_Fun ?? 0, f.BRW_Joy ?? 0); f.BRW_Joy = 0; } if (blink) for (const s of ['L', 'R']) f[`EYE_Close_${s}`] = Math.max(f[`EYE_Close_${s}`] ?? 0, blink * (1 - (f[`EYE_Joy_${s}`] ?? 0))); }
    for (const o of this.faces) { const d = o.morphTargetDictionary!, x = o.morphTargetInfluences!; for (const [k, i] of Object.entries(d)) x[i] = f[k] ?? 0; }
    for (const o of this.bones) { const r = p.bones[o.name as keyof Pose['bones']]; const drop = o.name === 'clavicle_l' ? -SLOPE : o.name === 'clavicle_r' ? SLOPE : 0; o.rotation.set(r?.[0] ?? 0, r?.[1] ?? 0, (r?.[2] ?? 0) + drop, 'ZYX'); }
    for (const k of ['l', 'r'] as const) { const x = p[k]; if (x) this.arm(k, x); } this.root.rotation.y = this.turn; this.root.position.y = (p.lift ?? 0) * .1;
  }
  /** 손목을 원하는 자리로: 어깨와 팔꿈치 각도를 셈하고 손바닥과 손가락 방향을 맞춘다 */
  private arm(side: 'l' | 'r', a: Arm) {
    const no = (n: string) => this.model.bones.indexOf(`${n}_${side}`), at = (n: string) => new THREE.Vector3(...this.rest[no(n)]!), bone = (n: string) => this.bones[no(n)]!, sg = side === 'l' ? 1 : -1, v = (x: readonly [number, number, number]) => new THREE.Vector3(x[0] * sg, x[1], x[2]), Q = THREE.Quaternion;
    const S = at('upperarm'), E = at('lowerarm'), W = at('hand'), la = E.distanceTo(S), lb = W.distanceTo(E), to = v(a.to).multiplyScalar(la + lb), d = Math.min(to.length(), (la + lb) * .995), dir = to.normalize();
    const pole = v(a.pole ?? [1, -1, 0]), side1 = pole.addScaledVector(dir, -pole.dot(dir)).normalize(), c = (la * la + d * d - lb * lb) / (2 * la * d), up = dir.clone().multiplyScalar(c).addScaledVector(side1, Math.sqrt(Math.max(0, 1 - c * c))), low = dir.clone().multiplyScalar(d).addScaledVector(up, -la).normalize();
    const qu = new Q().setFromUnitVectors(E.clone().sub(S).normalize(), up), restLow = W.clone().sub(E).normalize(), ql = new Q().setFromUnitVectors(restLow.clone().applyQuaternion(qu), low).multiply(qu);
    // 손: 쉬는 자세의 손끝·손바닥 방향을 원하는 방향으로 돌린다
    const f0 = at('middle_01').clone().sub(W).normalize(), n0 = at('index_01').clone().sub(W).cross(at('pinky_01').clone().sub(W)).multiplyScalar(-sg).normalize(), basis = (f: THREE.Vector3, n: THREE.Vector3) => { const x = f.clone().normalize(), y = n.clone().addScaledVector(x, -n.dot(x)).normalize(); return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)); };
    const qh = new Q().setFromRotationMatrix(basis(v(a.fingers), v(a.palm)).multiply(basis(f0, n0).transpose()));
    // 손목의 비틀림 절반은 아래팔이 나눠 가진다
    const rel = qh.clone().multiply(ql.clone().invert()), pr = low.dot(new THREE.Vector3(rel.x, rel.y, rel.z)), tw = 2 * Math.atan2(pr, rel.w), t2 = ((tw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; ql.premultiply(new Q().setFromAxisAngle(low, t2 * .5));
    bone('upperarm').quaternion.copy(new Q().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sg * SLOPE).multiply(qu)); /* 내린 어깨만큼 되돌린다 */ bone('lowerarm').quaternion.copy(qu.clone().invert().multiply(ql)); bone('hand').quaternion.copy(ql.clone().invert().multiply(qh));
    const curl = typeof a.curl === 'number' || a.curl === undefined ? Array<number>(5).fill(a.curl ?? .2) : a.curl;
    ['thumb', 'index', 'middle', 'ring', 'pinky'].forEach((name, i) => { for (const k of [1, 2, 3]) { const o = bone(`${name}_0${k}`), p0 = at(`${name}_01`), dirF = at(`${name}_03`).clone().sub(p0).normalize(), axis = dirF.cross(n0).normalize(); o.quaternion.setFromAxisAngle(axis, curl[i]! * (i ? [1.35, 1.6, 1.1][k - 1]! : [.35, .7, .8][k - 1]!)); } });
  }
  /** 카메라: 인물 사진처럼 멀리서 좁게 */
  frame(shot: Shot, aspect = 1) {
    const { eye, top, R, lift } = this.at, hi = (shot === 'full' ? top + Math.max(0, .06 - lift) : top) + R * (this.avatar?.hat || this.avatar?.hair === 'bun' ? .62 : .4), /* 온몸은 같은 거리에서 봐야 키가 보인다 */ low = shot === 'full' ? -.03 : eye - R * { face: 1.75, bust: 2.35, act: 4.6 }[shot], tall = hi - low, y = (hi + low) / 2, c = this.camera, d = tall / 2 / Math.tan(THREE.MathUtils.degToRad(9)) / Math.min(1, aspect);
    c.aspect = aspect; c.position.set(0, y + d * .015, d); c.lookAt(0, y, 0); c.near = d * .4; c.far = d * 2; c.updateProjectionMatrix();
  }
  draw() { this.renderer.render(this.scene, this.camera); }
  /** 그리기가 정말 끝날 때까지 기다린다 */
  settle() { const g = this.renderer.getContext(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4)); }
  private clear() { for (const o of this.kit) { o.removeFromParent(); o.traverse((x) => { const q = x as THREE.Mesh; q.geometry?.dispose(); (q.material as Mat | undefined)?.dispose(); }); } this.kit = []; this.faces = []; this.waste.forEach((x) => x.dispose()); this.waste = []; const r = this.bones[0]; if (r) this.root.remove(r); }
  dispose() { this.job++; this.clear(); this.renderer.dispose(); this.renderer.forceContextLoss(); }
}
/** 머리카락 사이로 보이는 머리 바탕. 이마선은 앞이 높고 귀 앞으로 내려온다 */
function scalp(b: Ball, open: number): Strands {
  const N = 72, M = 14, pos = new Float32Array((N + 1) * (M + 1) * 3), nor = new Float32Array(pos.length), uv = new Float32Array((N + 1) * (M + 1) * 2), idx = new Uint32Array(N * M * 6); let f = 0;
  for (let i = 0; i <= N; i++) { const ph = i / N * Math.PI * 2, c = Math.cos(ph), end = (c > 0 ? 88 - c ** .7 * open : 88 - c * 30) * Math.PI / 180; for (let j = 0; j <= M; j++) { const t = j / M * end, v = i * (M + 1) + j, d = [Math.sin(t) * Math.sin(ph), Math.cos(t), Math.sin(t) * c], k = 1.045 - (j / M) ** 8 * .012; for (let q = 0; q < 3; q++) { pos[v * 3 + q] = b.c[q]! + d[q]! * b.r[q]! * k; nor[v * 3 + q] = d[q]!; } uv[v * 2] = i / N * 5; uv[v * 2 + 1] = 1 - j / M * .5; if (i < N && j < M) { idx.set([v, v + 1, v + M + 1, v + 1, v + M + 2, v + M + 1], f); f += 6; } } }
  return { pos, nor, uv, idx };
}
/** 안에 입은 옷은 살짝 안쪽으로 */
function shrink(o: THREE.SkinnedMesh, d: number) { const g = o.geometry, p = (g.attributes.position as THREE.BufferAttribute).clone(), n = g.attributes.normal as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - n.getX(i) * d, p.getY(i) - n.getY(i) * d, p.getZ(i) - n.getZ(i) * d); g.setAttribute('position', p); }
/** 모자 밑의 머리카락을 두피에 붙인다 */
function press(s: Strands, b: Ball, from: number) { for (let i = 0; i < s.pos.length; i += 3) { const q = [0, 1, 2].map((k) => (s.pos[i + k]! - b.c[k]!) / b.r[k]!), y = q[1]!, l = Math.hypot(...q), t = Math.min(1, Math.max(0, (y - from + .3) / .3)), m = 1.075 + (l - 1.075) * (1 - t); if (l > m) for (let k = 0; k < 3; k++) s.pos[i + k] = b.c[k]! + q[k]! / l * m * b.r[k]!; } }
