/** 3D 아바타의 재질: 살결, 머리카락, 눈. three.js 기본 재질에 빛 계산 몇 줄만 더한다 */
import * as THREE from 'three';
import { DIR } from './body.ts';

const imgs = new Map<string, Promise<ImageBitmap>>();
/** 그림 하나. 같은 것은 한 번만 받는다 */
export function image(name: string): Promise<ImageBitmap> {
  let p = imgs.get(name);
  if (!p) { p = fetch(`${DIR}${name}.webp`).then((r) => { if (!r.ok) throw new Error(`${r.status} ${name}`); return r.blob(); }).then((b) => createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none' })); imgs.set(name, p); p.catch(() => imgs.delete(name)); }
  return p;
}
export async function texture(name: string, srgb = true): Promise<THREE.Texture> {
  const t = new THREE.Texture(await image(name)); t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}
const LIGHT = THREE.ShaderChunk.lights_physical_pars_fragment;
/** 살은 빛이 속으로 조금 스며서 그늘 가장자리가 붉고 부드럽다 */
const SOFT = LIGHT.replace('reflectedLight.directDiffuse += irradiance *', `vec3 wrapN = saturate((dot(geometryNormal, directLight.direction) + SOFT_WRAP) / (1. + SOFT_WRAP));
  reflectedLight.directDiffuse += wrapN * directLight.color *`);
export interface SkinPaint { color: THREE.Color; lip: THREE.Color; lipAmount: number; blush: number; shadow: number; stubble: number; hair: THREE.Color; smooth: number }
export function skinMaterial(low: boolean) {
  const u = { uTone: { value: new THREE.Color() }, uMean: { value: new THREE.Color() }, uLip: { value: new THREE.Color() }, uHair: { value: new THREE.Color() }, uAmt: { value: new THREE.Vector4() }, uSmooth: { value: 0 }, uMask: { value: null as THREE.Texture | null }, uPore: { value: pores() }, uAge: { value: null as THREE.Texture | null }, uOld: { value: 0 }, uNose: { value: new THREE.Vector2() }, uCheek: { value: [new THREE.Vector2(), new THREE.Vector2()] } };
  const m = new THREE.MeshPhysicalMaterial({ roughness: .5, sheen: low ? 0 : .25, sheenRoughness: .5, sheenColor: 0xffd9c8, specularIntensity: .75, bumpScale: .9 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec3 uTone, uMean, uLip, uHair; uniform vec4 uAmt; uniform float uSmooth; uniform sampler2D uMask, uPore, uAge; uniform float uOld; uniform vec2 uCheek[2], uNose; vec3 kMask;
#define SOFT_WRAP vec3(.55, .32, .24)`)
      .replace('#include <map_fragment>', `vec4 kTex = texture2D(map, vMapUv); vec3 kSoft = texture2D(map, vMapUv, 4.5).rgb;
kMask = texture2D(uMask, vMapUv).rgb;
vec3 kSkin = mix(kTex.rgb, kSoft, uSmooth * .8) / uMean;
kSkin = pow(kSkin, vec3(mix(1., .72, uSmooth)));
kSkin = mix(vec3(dot(kSkin, vec3(.3, .59, .11))), kSkin, .8); diffuseColor.rgb *= uTone * kSkin;
float kLum = dot(kTex.rgb, vec3(.3, .59, .11)) / max(.02, dot(kSoft, vec3(.3, .59, .11)));
diffuseColor.rgb = mix(diffuseColor.rgb, uLip * (.55 + .45 * kLum) * (.7 + .5 * dot(uTone, vec3(.33))), kMask.g * uAmt.x);
float kLine = texture2D(uAge, vMapUv).r * uOld; diffuseColor.rgb *= mix(vec3(1.), vec3(.66, .5, .45), kLine * .75); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * kLum, uOld * .8);
float kCheek = max(smoothstep(.075, .0, distance(vMapUv, uCheek[0])), smoothstep(.075, .0, distance(vMapUv, uCheek[1])));
kCheek = min(1., kCheek * (uAmt.y + .16) + .1 * smoothstep(.034, .004, distance(vMapUv, uNose)));
diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .74, .70), kCheek);
diffuseColor.rgb *= mix(vec3(1.), vec3(.72, .5, .46), kMask.b * uAmt.z);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, uHair, .75), kMask.r * uAmt.w);`)
      .replace('#include <bumpmap_pars_fragment>', THREE.ShaderChunk.bumpmap_pars_fragment.replaceAll('texture2D( bumpMap,', 'kHeight(').replace('vec2 dHdxy_fwd()', 'float kHeightAt(vec2 v) { return texture2D(bumpMap, v).x * (1. - uSmooth) - texture2D(uAge, v).r * uOld * .9; }\n#define kHeight(v) vec4(kHeightAt(v))\n vec2 dHdxy_fwd()'))
      .replace('#include <roughnessmap_fragment>', `float kPore = texture2D(uPore, vMapUv * 34.).r; float roughnessFactor = clamp(roughness + (kPore - .5) * .22 * (1. - uSmooth) - kMask.g * (.1 + .12 * uAmt.x), .2, 1.);`)
      .replace('#include <lights_physical_pars_fragment>', SOFT);
  };
  return { m, u };
}
/** 눈: 흰자는 맑게, 눈동자는 고른 색으로, 위쪽은 눈꺼풀 그늘 */
export function eyeMaterial(map: THREE.Texture | null, color: string, big: number, cute = false) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: .28, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: .9 });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uIris: { value: new THREE.Color(color) }, uBig: { value: big }, uToy: { value: cute ? 1 : 0 } });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uIris; uniform float uBig, uToy;').replace('#include <map_fragment>', `vec2 kC = vMapUv.x < .5 ? vec2(.2925, .29) : vec2(.7075, .7025), kD = vMapUv - kC; float kR = length(kD), kI = .115 * uBig;
vec3 kE = texture2D(map, kC + kD * mix(1. / uBig, 1., smoothstep(kI, kI + .1, kR))).rgb; float kL = dot(kE, vec3(.3, .59, .11)), kIn = 1. - smoothstep(kI * .97, kI * 1.05, kR);
vec3 kWhite = mix(kE, vec3(.86, .85, .84), .55) * 1.12, kIris = uIris * (.35 + 3.6 * kL) * (1. + .9 * smoothstep(.02, -.09, kD.y) * step(kI * .42, kR)); kIris *= smoothstep(kI * .36, kI * .44, kR) * .96 + .04; kIris *= 1. - .6 * smoothstep(kI * .8, kI, kR);
diffuseColor.rgb = mix(kWhite, kIris, kIn) * mix(.5, 1., smoothstep(.17, .035, kD.y));`).replace('#include <emissivemap_fragment>', `vec3 kN = normalize(normal); float kDot = dot(kN, normalize(vec3(-.3, .34, 1.))), kDot2 = dot(kN, normalize(vec3(.26, -.24, 1.)));
totalEmissiveRadiance += vec3(1.) * (smoothstep(mix(.991, .978, uToy), mix(.995, .984, uToy), kDot) * .95 + uToy * .5 * smoothstep(.992, .996, kDot2));`); };
  return m;
}
/** 머리카락: 결을 따라 흐르는 윤기. 결의 방향은 위에서 아래로 본다 */
export function hairMaterial(pass: 'solid' | 'edge', gloss = 1, plain = false, grain = .7) {
  const m = new THREE.MeshStandardMaterial({ roughness: gloss ? .62 : 1, side: THREE.DoubleSide, ...(pass === 'solid' ? { alphaTest: .55 } : { transparent: true, depthWrite: false, alphaTest: .03 }) });
  m.envMapIntensity = .4 * gloss + .1;
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uPlain: { value: plain ? 1 : 0 }, uGloss: { value: gloss }, uGrain: { value: grain } });
    s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', LIGHT.replace('reflectedLight.directSpecular += irradiance *', `
  { vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz, tg = normalize(up - geometryNormal * dot(up, geometryNormal) + geometryNormal * (diffuseShift - .5) * .55), hv = normalize(directLight.direction + geometryViewDir);
  float th = dot(tg, hv), sn = sqrt(max(0., 1. - th * th)); reflectedLight.directSpecular += uGloss * irradiance * (pow(sn, 90.) * .055 + pow(sn, 18.) * material.diffuseColor * .9) * smoothstep(-.4, .6, dot(geometryNormal, geometryViewDir)); }
  reflectedLight.directSpecular += .35 * uGloss * irradiance *`)).replace('#include <common>', '#include <common>\nuniform float uPlain, uGrain, uGloss; float diffuseShift = .5;')
      .replace('#include <map_fragment>', `vec4 kT = texture2D(map, vMapUv); vec3 W3 = vec3(.3, .59, .11); float kB = dot(texture2D(map, vMapUv, 5.).rgb, W3), kH = dot(kT.rgb, W3) / max(.06, kB);
if (uPlain > .5) { float a = vMapUv.x * 260., f = fract(a), i = floor(a); kH = .8 + .4 * mix(fract(sin(i * 78.233) * 43758.5), fract(sin((i + 1.) * 78.233) * 43758.5), f * f * (3. - 2. * f)); }
kH = clamp(mix(.8, kH, smoothstep(.35, .95, kT.a)), .35, 1.7); diffuseColor *= vec4(vec3(.4 * mix(1., kH, uGrain)), kT.a); diffuseShift = clamp((kH - .35) / 1.35, 0., 1.);`);
  };
  return m;
}
let pore: THREE.Texture | null = null;
/** 살결의 잔무늬 (가까이서만 보인다). 이어 붙여도 표가 안 난다 */
function pores() {
  if (pore) return pore;
  const n = 128, d = new Uint8Array(n * n * 4), a = new Float32Array(n * n); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1500; i++) { const x = Math.floor(r() * n), y = Math.floor(r() * n); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) a[((y + dy + n) % n) * n + (x + dx + n) % n]! -= Math.exp(-(dx * dx + dy * dy) / 1.6) * .5; }
  for (let i = 0; i < n * n; i++) { const v = Math.max(0, Math.min(255, 175 + a[i]! * 90)); d.set([v, v, v, 255], i * 4); }
  pore = new THREE.DataTexture(d, n, n); pore.wrapS = pore.wrapT = THREE.RepeatWrapping; pore.magFilter = THREE.LinearFilter; pore.minFilter = THREE.LinearMipmapLinearFilter; pore.generateMipmaps = true; pore.needsUpdate = true; return pore;
}
/** 화장 자리(수염·입술·눈두덩)를 빨강·초록·파랑 한 장에 모은다 */
export async function makeupMask() {
  const n = 1024, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true })!, out = new Uint8Array(n * n * 4), list = await Promise.all(['mask_beard', 'mask_lips', 'mask_eyeshadow'].map(image));
  list.forEach((b, k) => { g.clearRect(0, 0, n, n); g.drawImage(b, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data; for (let i = 0; i < n * n; i++) { out[i * 4 + k] = d[i * 4]!; out[i * 4 + 3] = 255; } });
  const t = new THREE.DataTexture(out, n, n); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
/** 사진관 조명: 위의 큰 부드러운 불, 옆의 반사판, 뒤의 테두리 불 */
export function studio(r: THREE.WebGLRenderer) {
  const s = new THREE.Scene(), add = (c: number, i: number, w: number, h: number, x: number, y: number, z: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.background = new THREE.Color(0x8c8f94); add(0xfff4e8, 7, 3.2, 2.6, -3, 3, 4); add(0xe9f2ff, 3, 2, 4, 5, .5, 2); add(0xffffff, 5, 5, 1, 0, 5, -1); add(0xffffff, 6, 1, 4, -4.5, 1, -3); add(0xffffff, 5, 1, 4, 4.5, 1, -3.5); add(0x6a5a50, 1, 9, 9, 0, -4, 0);
  const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, .02); p.dispose(); s.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); return t;
}
