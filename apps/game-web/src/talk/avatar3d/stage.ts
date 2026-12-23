/** 3D 아바타 무대: 고른 모습(Avatar3)을 그물로 만들고 표정과 몸짓을 입혀 그린다. 아바타를 열 때만 받는 파일이다 */
import * as THREE from 'three';
import { ageOf, carry, cube, faceDelta, fit, joints, loadBase, loadItem, morph, mouthAt, normals, push, refine, visible, type Base, type Item, type Look, type Mesh, type Skin } from './body.ts';
import { eyeMaterial, hairMaterial, image, makeupMask, skinMaterial, studio, texture } from './paint.ts';
import { poseAt, type Arm, type Pose } from './motion.ts';
import { BACK, EYE, HAIR_COLOR, LIP, PAINT, SKIN, oneSuit, type Avatar3 } from './recipe.ts';

export type Shot = 'face' | 'bust' | 'act' | 'full';
const ALWAYS = ['eyelashes01', 'low_poly', 'teeth_front', 'tongue01'], CLOTH_OFF: Record<string, number> = { top: .1, suit: .03, bottom: .01 };
const MIX: readonly (readonly [number, number, number])[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], RACE = ['asian', 'caucasian', 'african'];
const PLAIN_HAIR = new Set(['hair_05']);
const low = () => (navigator.hardwareConcurrency || 4) <= 4;
interface Worn { slot: string; item: Item; meshes: THREE.SkinnedMesh[] }

export class Stage {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(20, 1, .1, 60);
  private base!: Base; private root = new THREE.Group(); private skeleton!: THREE.Skeleton; private bones: THREE.Bone[] = []; private body: THREE.SkinnedMesh | null = null; private worn = new Map<string, Worn>();
  private skin = skinMaterial(low()); private env: THREE.WebGLRenderTarget; private key = new THREE.DirectionalLight(0xfff6ec, 1.9); private job = 0; private skinName = ''; private deltas = new Map<string, Float32Array>(); private at = { eye: new THREE.Vector3(), top: 0, floor: 0, unit: 1 }; private heads: THREE.Vector3[] = []; private index = new Map<string, number>();
  avatar: Avatar3 | null = null; turn = 0;
  constructor(size: number, transparent = false) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); const r = this.renderer;
    r.setSize(size, size, false); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.env = studio(r); this.scene.environment = this.env.texture; this.scene.environmentIntensity = .78; if (!transparent) this.scene.background = new THREE.Color(BACK[0]);
    const k = this.key; k.castShadow = true; k.shadow.mapSize.setScalar(low() ? 1024 : 2048); k.shadow.radius = 9; k.shadow.intensity = .5; k.shadow.bias = -.0004; k.shadow.normalBias = .012;
    const rim = new THREE.DirectionalLight(0xffffff, 1.5), rim2 = new THREE.DirectionalLight(0xf2f6ff, 1); rim.position.set(-3, 3, -4); rim2.position.set(4, 1.5, -3);
    this.scene.add(k, k.target, rim, rim2, this.root); this.root.scale.setScalar(.1);
  }
  /** 고른 모습으로 바꾼다. 받는 동안 또 바뀌면 나중 것만 남는다 */
  async set(a: Avatar3): Promise<boolean> {
    const job = ++this.job, b = this.base ??= await loadBase(); if (a.age !== 25 || a.cute) await b.more().catch(() => {});
    const old = a.age >= 60 ? 'old' : a.age >= 40 ? 'middleage' : 'young', name = `skin_${old}_${RACE[a.mix]}_${a.gender >= .5 ? 'male' : 'female'}`;
    const want: [string, string][] = ALWAYS.slice(a.cute && a.gender >= .5 ? 1 : 0).map((x) => [x, x]); const suit = oneSuit(a.top), add = (s: string, id: string) => { if (id) want.push([s, id]); };
    add('hair', a.hair); add('brow', a.brow); if (a.beard.startsWith('beard')) add('beard', a.beard); if (a.stache) add('stache', 'moustache_viking'); add('glasses', a.glasses); add('hat', a.hat); add(suit ? 'suit' : 'top', a.top); if (!suit) add('bottom', a.bottom); add('shoes', a.shoes);
    const [items, maps, map, mask, tone] = await Promise.all([Promise.all(want.map(([, id]) => loadItem(b, id))), Promise.all(want.map(([s, id]) => (s === 'low_poly' ? texture('eye') : b.info.items[id]!.tex ? texture(id) : null))), this.skinName === name ? null : texture(name), this.skin.u.uMask.value ?? makeupMask(), meanTone(name)]);
    if (job !== this.job) { maps.forEach((t) => t?.dispose()); map?.dispose(); return false; }
    this.avatar = a; this.skin.u.uMask.value = mask;
    if (map) { this.skin.m.map?.dispose(); this.skin.m.map = this.skin.m.bumpMap = map; this.skinName = name; this.skin.m.needsUpdate = true; }
    const u = this.skin.u; u.uTone.value.set(SKIN[a.skin]!); u.uMean.value.copy(tone); u.uLip.value.set(LIP[a.lip]!); u.uHair.value.set(HAIR_COLOR[a.hairColor]!); u.uAmt.value.set(a.lipAmount * .85, a.blush, a.shadow, a.beard === 'stubble' ? .3 : a.beard === 'paint' ? .85 : a.beard || a.stache ? .22 : 0); u.uSmooth.value = a.cute ? 1 : a.age < 18 ? .5 : .12;
    this.build(a, want.map(([slot], i) => ({ slot, item: items[i]!, map: maps[i]! })));
    if (this.scene.background instanceof THREE.Color) this.scene.background.set(BACK[a.back]!);
    return true;
  }
  private build(a: Avatar3, list: { slot: string; item: Item; map: THREE.Texture | null }[]) {
    const b = this.base; this.clear();
    const toy = a.cute ? 1 : .4, look: Look = { gender: a.cute ? .5 + (a.gender - .5) * .6 : a.gender, age: ageOf(a.cute ? 15 + (a.age - 20) * .3 : a.age), muscle: a.muscle, weight: a.weight, mix: MIX[a.mix]!, toy, shape: shapeOf(a) }, p = morph(b, look), n = normals(p, b.body), rig = joints(b, p);
    // 뼈: 쉬는 자세에서 회전이 없는 뼈대. 회전은 세상 축으로 준다
    this.heads = rig.map((j) => new THREE.Vector3(...j.head)); rig.forEach((j, i) => this.index.set(j.name, i));
    this.bones = rig.map((j, i) => { const o = new THREE.Bone(); o.name = j.name; o.position.copy(this.heads[i]!); if (j.parent >= 0) o.position.sub(this.heads[j.parent]!); return o; });
    rig.forEach((j, i) => { if (j.parent >= 0) this.bones[j.parent]!.add(this.bones[i]!); else this.root.add(this.bones[i]!); });
    this.skeleton = new THREE.Skeleton(this.bones, this.heads.map((h) => new THREE.Matrix4().makeTranslation(-h.x, -h.y, -h.z)));
    if (!this.deltas.size) for (const k of b.faces.keys()) this.deltas.set(k, faceDelta(b, k));
    const grow = 1 + .62 * toy, hides: Uint32Array[] = [], fitted = new Map<string, Float32Array>();
    for (const x of list) { if (x.slot === 'beard' || x.slot === 'stache') x.item = { ...x.item, off: x.item.off.map((v) => v * .5) }; const f = fit(x.item, p); if (x.slot === 'brow') raise(x.item, f, n, a.browY * .1 * grow, .075 * grow); const o = CLOTH_OFF[x.slot]; if (o) push(f, normals(f, x.item), o); fitted.set(x.slot, f); hides.push(x.item.hides.filter((v) => b.headW[v]! < .02)); }
    if (fitted.has('hair') && fitted.has('hat')) under(fitted.get('hair')!, fitted.get('hat')!);
    this.body = this.mesh({ ...b.body, indices: visible(b, hides) }, p, n, b.skin, [...this.deltas].map(([k, d]) => [k, d]), this.skin.m, grow); this.body.castShadow = this.body.receiveShadow = true;
    const eyeAt = cube(b, p, 'joint-l-eye'), eyeR = cube(b, p, 'joint-r-eye'), chin = mouthAt(b, p); let floor = Infinity, top = -Infinity; for (let i = 0; i < b.body.source.length; i++) { const y = p[b.body.source[i]! * 3 + 1]!; if (y < floor) floor = y; if (y > top) top = y; }
    this.at = { eye: new THREE.Vector3((eyeAt[0] + eyeR[0]) / 2, (eyeAt[1] + eyeR[1]) / 2, eyeAt[2]), top, floor, unit: eyeAt[1] - chin[1] };
    this.cheeks(p, eyeAt, eyeR, chin); const old = Math.min(1, Math.max(0, (a.age - 38) / 40)); this.skin.u.uOld.value = old; this.skin.u.uAge.value?.dispose(); this.skin.u.uAge.value = lines(b.body, p, eyeAt, chin, old > 0);
    for (const { slot, item, map } of list) {
      const f = fitted.get(slot)!, deltas = slot === 'hair' || slot === 'hat' || slot === 'glasses' || CLOTH_OFF[slot] || slot === 'shoes' ? [] : [...this.deltas].map(([k, d]) => [k, carry(item, d)] as [string, Float32Array]), nn = normals(f, item), hair = HAIR_COLOR[a.hairColor]!;
      const mats: THREE.Material[] = [], tint = (m: THREE.MeshStandardMaterial, c: string, k = 2.5) => { m.color.set(c).multiplyScalar(k); return m; };
      if (slot === 'hair' || slot === 'beard' || slot === 'stache') for (const pass of ['solid', 'edge'] as const) { const m = hairMaterial(pass, item.id === 'afro01' ? 0 : 1, PLAIN_HAIR.has(item.id), slot !== 'hair' ? .45 : item.id === 'afro01' ? .6 : .75); m.map = map; tint(m, hair, slot === 'hair' ? 2.5 : 1.7); if (slot !== 'hair' && pass === 'edge') m.opacity = .7; mats.push(m); }
      else if (slot === 'brow') { const m = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: .8, polygonOffset: true, polygonOffsetFactor: -2 }); mats.push(tint(m, hair, a.hairColor > 6 ? 1.6 : 2)); }
      else if (slot === 'eyelashes01') mats.push(new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, color: 0x120d0a, roughness: .7, side: THREE.DoubleSide }));
      else if (slot === 'low_poly') mats.push(eyeMaterial(map, EYE[a.eye]!, a.cute ? 1.5 : 1.06, a.cute));
      else if (slot === 'glasses') for (const pass of ['solid', 'edge'] as const) mats.push(new THREE.MeshPhysicalMaterial({ map, roughness: .25, metalness: .1, clearcoat: .6, side: THREE.DoubleSide, ...(pass === 'solid' ? { alphaTest: .8 } : { transparent: true, depthWrite: false, opacity: .4 }) }));
      else if (slot === 'teeth_front' || slot === 'tongue01') mats.push(new THREE.MeshStandardMaterial({ map, roughness: .3, color: slot === 'tongue01' ? 0x9a6f6c : 0xe9e4dc }));
      else { const c = slot === 'hat' ? a.hatColor : slot === 'bottom' ? a.bottomColor : slot === 'shoes' ? a.shoesColor : a.topColor, m = new THREE.MeshPhysicalMaterial({ map, roughness: slot === 'shoes' ? .45 : .86, sheen: .35, sheenRoughness: .6, side: THREE.DoubleSide, bumpMap: map, bumpScale: 1.5, alphaTest: item.info.cut ? .5 : 0 }); if (item.info.tint) { tint(m, PAINT[c]!); m.sheenColor.set(PAINT[c]!); } mats.push(m); }
      if (slot === 'hair' || slot === 'hat') for (let i = 1; i < f.length; i += 3) if (f[i]! > this.at.top) this.at.top = f[i]!;
      let g: Mesh = item, fp = f, fn = nn, fs = item.skin;
      if (slot === 'hair') { // 머리카락 면은 머리 한가운데에서 바깥을 보게 섞어 뭉치가 부드럽게 이어진다
        const c = [0, this.at.eye.y + grow * .35, this.at.eye.z - grow * .9]; if (item.indices.length < 60000) ({ mesh: g, p: fp, n: fn, skin: fs } = refine(item, f, nn, item.skin)); fn = blend(fp, fn, c);
      }
      const w: Worn = { slot, item, meshes: mats.map((m, i) => { const s = this.mesh(g, fp, fn, fs, deltas, m, grow); s.castShadow = i === 0 && !['brow', 'eyelashes01', 'low_poly', 'teeth_front', 'tongue01'].includes(slot); s.receiveShadow = true; s.renderOrder = i ? 2 : slot === 'brow' ? 1 : slot === 'eyelashes01' ? 3 : 0; return s; }) };
      this.worn.set(slot, w);
    }
    this.root.position.y = -this.at.floor * .1; this.pose(poseAt('calm', 0, 1, false));
  }
  private mesh(m: Mesh, p: Float32Array, n: Float32Array, skin: Skin, deltas: [string, Float32Array][], mat: THREE.Material, grow: number) {
    const g = new THREE.BufferGeometry(), s = m.source, len = s.length, take = (a: ArrayLike<number>, k: number, o: Float32Array | Uint16Array) => { for (let i = 0; i < len; i++) for (let c = 0; c < k; c++) o[i * k + c] = a[s[i]! * k + c]!; return new THREE.BufferAttribute(o, k); };
    g.setAttribute('position', take(p, 3, new Float32Array(len * 3))); g.setAttribute('normal', take(n, 3, new Float32Array(len * 3))); g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2)); g.setAttribute('skinIndex', take(skin.joints, 4, new Uint16Array(len * 4))); g.setAttribute('skinWeight', take(skin.weights, 4, new Float32Array(len * 4))); g.setIndex(new THREE.BufferAttribute(m.indices, 1));
    const list: THREE.BufferAttribute[] = []; for (const [k, d] of deltas) { const at = take(d, 3, new Float32Array(len * 3)); if (grow !== 1) for (let i = 0; i < at.array.length; i++) at.array[i]! *= grow; at.name = k; list.push(at); }
    if (list.length) { g.morphAttributes.position = list; g.morphTargetsRelative = true; }
    const o = new THREE.SkinnedMesh(g, mat); o.frustumCulled = false; o.bind(this.skeleton, new THREE.Matrix4()); this.root.add(o); return o;
  }
  /** 볼 터치 자리: 눈 아래 볼 한가운데의 그림 자리 */
  private cheeks(p: Float32Array, l: readonly number[], r: readonly number[], mouth: readonly number[]) {
    const { source: s, uv } = this.base.body, w = Math.abs(l[0]! - r[0]!); let tip = -1e9; for (let k = 0; k < s.length; k++) { const v = s[k]! * 3; if (Math.abs(p[v]!) < w * .15 && p[v + 1]! < l[1]! && p[v + 1]! > mouth[1]! + w * .12 && p[v + 2]! > tip) { tip = p[v + 2]!; this.skin.u.uNose.value.set(uv[k * 2]!, uv[k * 2 + 1]!); } } [l, r].forEach((e, i) => { const x = e[0]! * 1.28, y = e[1]! * .45 + mouth[1]! * .55; let best = 1e9; for (let k = 0; k < s.length; k++) { const v = s[k]! * 3; if (p[v + 2]! < e[2]! - w * .4) continue; const d = (p[v]! - x) ** 2 + (p[v + 1]! - y) ** 2; if (d < best) { best = d; this.skin.u.uCheek.value[i]!.set(uv[k * 2]!, uv[k * 2 + 1]!); } } });
  }
  pose(p: Pose) {
    const set = (m: THREE.SkinnedMesh) => { const d = m.morphTargetDictionary, f = m.morphTargetInfluences; if (d && f) { f.fill(0); for (const [k, v] of Object.entries(p.face)) if (k in d) f[d[k]!] = v; } };
    if (this.body) set(this.body); for (const w of this.worn.values()) w.meshes.forEach(set);
    for (const o of this.bones) { const r = p.bones[o.name as keyof Pose['bones']]; o.rotation.set(r?.[0] ?? 0, r?.[1] ?? 0, r?.[2] ?? 0, 'ZYX'); }
    for (const k of ['l', 'r'] as const) { const x = p[k]; if (x) this.arm(k, this.avatar?.cute && x.small ? x.small : x); }
    this.root.rotation.y = this.turn; this.root.position.y = -this.at.floor * .1 + (p.lift ?? 0);
  }
  /** 손목을 원하는 자리로: 어깨와 팔꿈치 각도를 셈하고 손바닥과 손가락 방향을 맞춘다 */
  private arm(side: 'l' | 'r', a: Arm) {
    const at = (n: string) => this.heads[this.index.get(`${n}_${side}`)!]!, bone = (n: string) => this.bones[this.index.get(`${n}_${side}`)!]!, sg = side === 'l' ? 1 : -1, v = (x: readonly [number, number, number]) => new THREE.Vector3(x[0] * sg, x[1], x[2]), Q = THREE.Quaternion;
    const S = at('upperarm'), E = at('lowerarm'), W = at('hand'), la = E.distanceTo(S), lb = W.distanceTo(E), big = a.touch && this.avatar?.cute ? .2 : 0, to = v([a.to[0] + big * .9, a.to[1] + big, a.to[2] + big]).multiplyScalar(la + lb), d = Math.min(to.length(), (la + lb) * .995), dir = to.normalize();
    const pole = v(a.pole ?? [1, -1, 0]), side1 = pole.addScaledVector(dir, -pole.dot(dir)).normalize(), c = (la * la + d * d - lb * lb) / (2 * la * d), up = dir.clone().multiplyScalar(c).addScaledVector(side1, Math.sqrt(Math.max(0, 1 - c * c))), low = dir.clone().multiplyScalar(d).addScaledVector(up, -la).normalize();
    const qu = new Q().setFromUnitVectors(E.clone().sub(S).normalize(), up), restLow = W.clone().sub(E).normalize(), ql = new Q().setFromUnitVectors(restLow.clone().applyQuaternion(qu), low).multiply(qu);
    // 손: 쉬는 자세의 손끝·손바닥 방향을 원하는 방향으로 돌린다
    const f0 = at('middle_01').clone().sub(W).normalize(), n0 = at('index_01').clone().sub(W).cross(at('pinky_01').clone().sub(W)).multiplyScalar(-sg).normalize(), basis = (f: THREE.Vector3, n: THREE.Vector3) => { const x = f.clone().normalize(), y = n.clone().addScaledVector(x, -n.dot(x)).normalize(); return new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)); };
    const qh = new Q().setFromRotationMatrix(basis(v(a.fingers), v(a.palm)).multiply(basis(f0, n0).transpose()));
    // 손목의 비틀림 절반은 아래팔이 나눠 가진다
    const rel = qh.clone().multiply(ql.clone().invert()), pr = low.dot(new THREE.Vector3(rel.x, rel.y, rel.z)), tw = 2 * Math.atan2(pr, rel.w), t2 = ((tw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; ql.premultiply(new Q().setFromAxisAngle(low, t2 * .5));
    bone('upperarm').quaternion.copy(qu); bone('lowerarm').quaternion.copy(qu.clone().invert().multiply(ql)); bone('hand').quaternion.copy(ql.clone().invert().multiply(qh));
    const curl = typeof a.curl === 'number' || a.curl === undefined ? Array<number>(5).fill(a.curl ?? .2) : a.curl;
    ['thumb', 'index', 'middle', 'ring', 'pinky'].forEach((name, i) => { for (const k of [1, 2, 3]) { const o = bone(`${name}_0${k}`), p0 = at(`${name}_01`), dirF = at(`${name}_03`).clone().sub(p0).normalize(), axis = dirF.cross(n0).normalize(); o.quaternion.setFromAxisAngle(axis, curl[i]! * (i ? [1.35, 1.6, 1.1][k - 1]! : [.35, .7, .8][k - 1]!)); } });
  }
  /** 카메라: 인물 사진처럼 멀리서 좁게 */
  frame(shot: Shot, aspect = 1) {
    const { eye, top, floor, unit } = this.at, y0 = -floor, [over, under] = { face: [2.9, 3], bust: [3.15, 3.9], act: [3.4, 7.6], full: [0, 0] }[shot] as [number, number], cute = this.avatar?.cute ? .86 : 1, up = Math.max(eye.y + over * unit * cute, top + unit * .35), low = eye.y - under * unit * (shot === 'act' && cute < 1 ? .72 : cute), c = this.camera;
    const tall = shot === 'full' ? (top - floor) * 1.12 : up - low, mid = shot === 'full' ? (top - floor) / 2 : y0 + (up + low) / 2;
    c.aspect = aspect; c.fov = 18; const dist = tall * .1 / 2 / Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) / Math.min(1, aspect), y = mid * .1; c.position.set(0, y + dist * .02, dist); c.lookAt(0, y, 0); c.near = dist * .3; c.far = dist * 2.5; c.updateProjectionMatrix();
    const k = this.key, r = tall * .1 * .75, h = (eye.y + y0) * .1; k.target.position.set(0, shot === 'full' ? y : h - r * .4, 0); k.position.set(-r * 1.5, k.target.position.y + r * 2.3, r * 2.6); const s = k.shadow.camera; s.left = s.bottom = -r; s.right = s.top = r; s.near = .01; s.far = r * 7; s.updateProjectionMatrix();
  }
  draw() { this.renderer.render(this.scene, this.camera); }
  private clear() { for (const w of this.worn.values()) for (const m of w.meshes) { this.root.remove(m); m.geometry.dispose(); const x = m.material as THREE.MeshStandardMaterial; x.map?.dispose(); x.dispose(); } this.worn.clear(); if (this.body) { this.root.remove(this.body); this.body.geometry.dispose(); this.body = null; } const r = this.bones[0]; if (r) this.root.remove(r); this.skeleton?.dispose(); }
  dispose() { this.job++; this.clear(); this.skin.m.map?.dispose(); this.skin.m.dispose(); this.skin.u.uMask.value?.dispose(); this.env.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); }
}
function blend(p: Float32Array, n: Float32Array, c: readonly number[]) {
  const o = new Float32Array(n.length); for (let i = 0; i < n.length; i += 3) { const d = [0, 1, 2].map((k) => p[i + k]! - c[k]!), l = Math.hypot(...d) || 1, s = d[0]! * n[i]! + d[1]! * n[i + 1]! + d[2]! * n[i + 2]! < 0 ? -1 : 1, q = [0, 1, 2].map((k) => n[i + k]! * s * .5 + d[k]! / l * .6), m = Math.hypot(...q) || 1; for (let k = 0; k < 3; k++) o[i + k] = q[k]! / m; } return o;
}
/** 얼굴형과 막대, 그림체를 합친 값 */
function shapeOf(a: Avatar3): Partial<Record<string, number>> {
  const s: Partial<Record<string, number>> = { [a.face]: .75, ...a.shape }, add = (k: string, v: number) => { s[k] = (s[k] ?? 0) + v; };
  if (a.age > 45) { const o = (a.age - 45) / 40; add('laugh', o * .9); add('bag', o * .5); add('double', o * .35); add('cheek', -o * .3); }
  if (!a.cute) { add('eyeS', .5); add('eyeH', .22); add('noseS', -.6); add('noseW', -.5); add('faceW', -.3); add('chinW', -.2); add('fat', -.15); add('laugh', -.5); add('corner', .2); add('lips', a.gender < .5 ? .1 : -.25); }
  if (a.cute) { add('eyeS', .8); add('eyeH', .45); add('fold', -.6); add('bag', -.8); add('laugh', -1); add('noseS', -1); add('noseW', -.8); add('noseZ', -.6); add('mouthW', -.6); add('round', .6); add('chinW', -.1); add('chinH', -.3); add('fat', .3); add('cheek', .3); add('neck', -.5); add('earS', -.3); add('gap', .2); }
  return s;
}
const tones = new Map<string, THREE.Color>();
/** 얼굴 살 그림의 평균 색. 고른 살색은 이 평균과 바꿔치기한다 */
async function meanTone(name: string) {
  const had = tones.get(name); if (had) return had; const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d')!; g.drawImage(await image(name), 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k]! += d[i + k]! / 256 / 255;
  const t = new THREE.Color().setRGB(s[0]!, s[1]!, s[2]!, THREE.SRGBColorSpace); tones.set(name, t); return t;
}
/** 눈썹은 살을 따라 위아래로 옮긴다. 안쪽을 조금 올려 순한 인상으로 */
function raise(it: Item, f: Float32Array, n: Float32Array, up: number, soft: number) {
  let far = 0; for (let v = 0; v < it.info.n; v++) far = Math.max(far, Math.abs(f[v * 3]!));
  for (let v = 0; v < it.info.n; v++) { let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { const w = it.w[v * 3 + k]!, r = it.refs[v * 3 + k]! * 3; x += w * n[r]!; y += w * n[r + 1]!; z += w * n[r + 2]!; } const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; const t = Math.hypot(y * x, 1 - y * y, y * z) || 1, h = up + soft * (.75 - 1.3 * Math.abs(f[v * 3]!) / far); f[v * 3]! += h * -y * x / t; f[v * 3 + 1]! += h * (1 - y * y) / t; f[v * 3 + 2]! += h * -y * z / t; }
}
/** 모자 밑의 머리카락을 모자 안쪽으로 누른다 */
function under(hair: Float32Array, hat: Float32Array) {
  const N = 24, n = hat.length / 3; let cx = 0, cz = 0, top = -Infinity; for (let i = 0; i < n; i++) { cx += hat[i * 3]! / n; cz += hat[i * 3 + 2]! / n; top = Math.max(top, hat[i * 3 + 1]!); }
  const sec = (x: number, z: number) => (Math.round(Math.atan2(x - cx, z - cz) / (2 * Math.PI) * N) + N) % N, brim = new Float32Array(N).fill(Infinity), rad = new Float32Array(N * 8).fill(Infinity);
  for (let i = 0; i < n; i++) { const s = sec(hat[i * 3]!, hat[i * 3 + 2]!); brim[s] = Math.min(brim[s]!, hat[i * 3 + 1]!); } const lowest = Math.min(...brim); for (let s = 0; s < N; s++) if (!Number.isFinite(brim[s]!)) brim[s] = lowest;
  const lv = (s: number, y: number) => Math.min(7, Math.max(0, Math.floor((y - brim[s]!) / (top - brim[s]!) * 8)));
  for (let i = 0; i < n; i++) { const x = hat[i * 3]!, y = hat[i * 3 + 1]!, z = hat[i * 3 + 2]!, s = sec(x, z); if (y < brim[s]! + .15 * (top - brim[s]!)) continue; const k = s * 8 + lv(s, y); rad[k] = Math.min(rad[k]!, Math.hypot(x - cx, z - cz)); }
  for (let s = 0; s < N; s++) { for (let l = 6; l >= 0; l--) if (!Number.isFinite(rad[s * 8 + l]!)) rad[s * 8 + l] = rad[s * 8 + l + 1]!; for (let l = 1; l < 8; l++) if (!Number.isFinite(rad[s * 8 + l]!)) rad[s * 8 + l] = rad[s * 8 + l - 1]!; }
  for (let v = 0; v < hair.length; v += 3) { const x = hair[v]!, z = hair[v + 2]!, s = sec(x, z), y = hair[v + 1]!, w = Math.min(1, Math.max(0, (y - brim[s]! + .06) / .06)); if (!w) continue; if (y > top - .3) hair[v + 1] = y - w * (y - top + .3); const r = Math.hypot(x - cx, z - cz), m = .88 * rad[s * 8 + lv(s, hair[v + 1]!)]!; if (Number.isFinite(m) && r > m) { const k = 1 - w * (1 - m / r); hair[v] = cx + (x - cx) * k; hair[v + 2] = cz + (z - cz) * k; } }
}
/** 나이 든 얼굴의 잔주름을 얼굴 그림 자리에 그린다. 이마, 눈가, 팔자, 입가 */
function lines(m: Mesh, p: Float32Array, eye: readonly number[], mouth: readonly number[], on: boolean): THREE.Texture {
  const c = document.createElement('canvas'), n = on ? 1024 : 4; c.width = c.height = n; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
  if (on) {
    const e = Math.abs(eye[0]!), y0 = eye[1]!, f = y0 - mouth[1]!, front: number[] = []; for (let i = 0; i < m.source.length; i++) { const v = m.source[i]! * 3; if (p[v + 2]! > eye[2]! - e * 1.6 && p[v + 1]! > mouth[1]! - f && p[v + 1]! < y0 + f * 1.6 && m.uv[i * 2]! > .64) front.push(i); }
    const uv = (x: number, y: number) => { const near: [number, number][] = []; for (const i of front) { const v = m.source[i]! * 3, d = (p[v]! - x) ** 2 + (p[v + 1]! - y) ** 2; if (near.length < 4) { near.push([d, i]); near.sort((a, b) => a[0] - b[0]); } else if (d < near[3]![0]) { near[3] = [d, i]; near.sort((a, b) => a[0] - b[0]); } } let s = 0, u = 0, w = 0; for (const [d, i] of near) { const k = 1 / (d + 1e-5); s += k; u += m.uv[i * 2]! * k; w += m.uv[i * 2 + 1]! * k; } return [u / s * n, (1 - w / s) * n] as const; };
    g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    const line = (pts: [number, number][], w: number, a: number) => { const q = pts.map(([x, y]) => uv(x, y)); for (const [k, o] of [[3.2, .16], [1.7, .3], [.8, .6]] as const) { g.globalAlpha = a * o; g.lineWidth = w * k; g.beginPath(); q.forEach(([x, y], i) => { const l = q[i - 1]; if (!l) g.moveTo(x, y); else g.quadraticCurveTo(l[0], l[1], (l[0] + x) / 2, (l[1] + y) / 2); }); g.stroke(); } };
    const curve = (a: [number, number], b: [number, number], bend: number, k = 9) => Array.from({ length: k }, (_, i): [number, number] => { const t = i / (k - 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + Math.sin(t * Math.PI) * bend]; });
    [.62, .8, .97].forEach((h, i) => line(curve([-e * (1.25 - i * .12), y0 + f * h], [e * (1.2 - i * .1), y0 + f * h], f * .05, 15), 3.4, .5));
    for (const s of [-1, 1]) {
      [-.24, -.03, .17].forEach((d) => line(curve([s * e * 1.55, y0 + f * d * .25], [s * e * 1.98, y0 + f * d], f * .02, 5), 2.6, .55));
      line(curve([s * e * .5, y0 - f * .2], [s * e * 1.45, y0 - f * .17], -f * .1), 3, .45); line([[s * e * .5, mouth[1]! + f * .42], [s * e * .72, mouth[1]! + f * .28], [s * e * .88, mouth[1]! + f * .06], [s * e * .92, mouth[1]! - f * .12]], 5, .75); line([[s * e * .8, mouth[1]! - f * .08], [s * e * .84, mouth[1]! - f * .3]], 3.6, .4);
      line(curve([s * e * .16, y0 + f * .12], [s * e * .2, y0 + f * .38], 0, 4), 3, .4);
    }
  }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
