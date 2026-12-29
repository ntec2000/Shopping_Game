/**
 * 3D 게임 공통 바탕 (three.js, MIT). 이 파일과 three.js는 3D 게임을 열 때만 내려받는다(첫 화면 묶음에 안 들어감).
 * - 휴대폰: 프레임이 밀리면 환경 반사를 끄고 선명도를 차례로 낮춤(rules.ts qualityGovernor), 그림자 1장, 화면이 숨으면 멈춤(kit.loop).
 * - 빛: 방 환경 반사(RoomEnvironment)를 한 번 구워 재질마다 비친다. 뒤처리(블룸 등)는 휴대폰에서 무거워 쓰지 않는다.
 * - 모델: 기본 도형 + Kenney 모델 묶음(CC0, models/*.glb, scripts/games3d/pack.py). 그림 파일은 없다.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { qualityGovernor } from './rules.ts';
import { h, tr } from '../../ui/dom.ts';
import { loop, type GameCtx } from '../kit.ts';

export { THREE };
export interface World3D {
  scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer;
  el: HTMLElement; cv: HTMLCanvasElement; sun: THREE.DirectionalLight;
  hud: HTMLElement; msg(t: string): void;
  /** 위 점수줄 (바뀔 때만 다시 그림) */
  stat(...kv: [string, string | number][]): void;
  /** 매 프레임 (dt 초). false를 돌려주면 멈춤 */
  run(f: (dt: number) => boolean | void): void;
  /** 알갱이 튀기기 (충돌 불꽃·색종이). 동시에 최대 160개 */
  burst(at: THREE.Vector3, o: { n?: number; colors: number[]; speed?: number; size?: number; up?: number; life?: number; gravity?: number }): void;
  /** 화면 흔들기 (0~1). 움직임 줄이기 설정이면 안 함 */
  shake(v: number): void;
}
/** 움직임 줄이기 설정 */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const lowEnd = () => (navigator.hardwareConcurrency || 4) <= 4 || Math.min(screen.width, screen.height) < 400;

export function world(c: GameCtx, label: string, opt: { fov?: number; aspect?: number; bg?: number; fog?: [number, number]; /** 위에서 지평선까지 하늘 색 */ sky?: string[]; /** 환경 반사 세기 */ env?: number } = {}): World3D {
  const aspect = opt.aspect ?? 3 / 4;
  const renderer = new THREE.WebGLRenderer({ antialias: !lowEnd(), powerPreference: 'high-performance' });
  const top = Math.min(lowEnd() ? 1.5 : 2, window.devicePixelRatio || 1), SHARP = [top, top, top * .8, top * .64, Math.min(top, .8)], gov = qualityGovernor(SHARP.length - 1);
  renderer.setPixelRatio(top);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const cv = renderer.domElement; cv.classList.add('g3-cv'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', label);
  const scene = new THREE.Scene(); const bg = new THREE.Color(opt.bg ?? 0x101418); scene.background = bg;
  if (opt.fog) scene.fog = new THREE.Fog(bg, opt.fog[0], opt.fog[1]);
  const camera = new THREE.PerspectiveCamera(opt.fov ?? 55, aspect, 0.1, 400);
  const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(), env = pm.fromScene(room, 0.04);
  scene.environment = env.texture; scene.environmentIntensity = opt.env ?? 0.6; room.dispose(); pm.dispose();
  const plain = new THREE.HemisphereLight(0xffffff, 0xb8a890, (opt.env ?? 0.6) * 3.2); plain.visible = false; scene.add(plain); // 반사를 끈 단계에서 대신 켜는 빛
  let sky: THREE.Mesh | null = null;
  if (opt.sky) {
    const cs = opt.sky, t = canvasTex(256, (g, s) => { const gr = g.createLinearGradient(0, 0, 0, s * .5); cs.forEach((x, i) => gr.addColorStop(i / (cs.length - 1), x)); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
    sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false })); sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);
  }
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(6, 14, 8); sun.castShadow = true;
  sun.shadow.mapSize.set(lowEnd() ? 512 : 1024, lowEnd() ? 512 : 1024); sun.shadow.bias = -0.0005; scene.add(sun);
  const hud = h('div', { class: 'gx-hud num g3-hud' });
  const note = h('p', { class: 'g3-msg', 'aria-live': 'polite' });
  const el = h('div', { class: 'g3-wrap' }, cv, note);
  const fit = () => { const w = el.clientWidth || 360; renderer.setSize(w, Math.round(w / aspect), false); cv.style.width = '100%'; cv.style.height = 'auto'; cv.style.aspectRatio = String(aspect); camera.aspect = aspect; camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(fit); ro.observe(el);
  // 게임 화면이 위 막대와 아래 메뉴 사이에 다 들어오게 크기를 맞추고 그 자리로 옮긴다 (화면을 끌면 공이 움직여서 아래로 내리기 어렵다)
  el.style.maxWidth = `min(520px, calc((100dvh - 225px) * ${aspect}))`;
  c.stage.append(hud, el); fit(); const settle = () => { if (!touched) hud.scrollIntoView({ block: 'start' }); }; let touched = false;
  cv.addEventListener('pointerdown', () => { touched = true; }, { once: true }); requestAnimationFrame(settle);
  const later = window.setTimeout(settle, 700); c.onDispose(() => clearTimeout(later)); // 위쪽 소식 줄이 늦게 나와 밀리면 한 번 더 맞춘다
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (el.isConnected) { note.textContent = tr('그래픽 연결이 끊겼어요. 게임을 다시 열어 주세요.'); note.classList.add('is-on'); clearTimeout(timer); } });
  // 알갱이: 점 하나로 그려 한 번에 그린다
  const MAX = 160, pPos = new Float32Array(MAX * 3).fill(-999), pCol = new Float32Array(MAX * 3), vel = new Float32Array(MAX * 3), left = new Float32Array(MAX), fall = new Float32Array(MAX);
  const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const pMat = new THREE.PointsMaterial({ size: .1, vertexColors: true, transparent: true, toneMapped: false }), pts = new THREE.Points(pGeo, pMat); pts.frustumCulled = false; pts.visible = false; scene.add(pts);
  let pi = 0, jolt = 0; const col = new THREE.Color(), still = calm();
  const particles = (dt: number) => {
    let live = false;
    for (let i = 0; i < MAX; i++) { if (left[i]! <= 0) continue; const k = i * 3; left[i]! -= dt; if (left[i]! <= 0) { pPos[k + 1] = -999; continue; } live = true; vel[k + 1]! -= fall[i]! * dt; for (let a = 0; a < 3; a++) pPos[k + a]! += vel[k + a]! * dt; }
    if (live || pts.visible) pGeo.attributes.position!.needsUpdate = true; pts.visible = live;
  };
  c.onDispose(() => { env.dispose(); ro.disconnect(); renderer.dispose(); renderer.forceContextLoss(); free(scene); });
  let timer = 0, last = '';
  c.onDispose(() => clearTimeout(timer));
  return {
    scene, camera, renderer, el, cv, sun, hud,
    msg(t) { note.textContent = tr(t); note.classList.add('is-on'); clearTimeout(timer); timer = window.setTimeout(() => note.classList.remove('is-on'), 1600); },
    stat(...kv) { const k = kv.map((x) => x.join(':')).join('|'); if (k === last) return; last = k; hud.replaceChildren(...kv.map(([a, b]) => h('span', {}, a, ' ', h('b', {}, String(b))))); },
    run(f) {
      let seen = 0;
      loop(c, (dt) => {
        const now = performance.now(); if (seen && gov.push(now - seen)) { scene.environment = gov.level ? null : env.texture; plain.visible = gov.level > 0; renderer.setPixelRatio(SHARP[gov.level]!); fit(); } seen = now;
        const r = f(dt); particles(dt); sky?.position.copy(camera.position);
        if (jolt > .01) { const a = jolt * .06; camera.position.x += (Math.random() - .5) * a; camera.position.y += (Math.random() - .5) * a; jolt *= Math.pow(.004, dt); }
        renderer.render(scene, camera); return r;
      });
    },
    burst(at, o) {
      pMat.size = o.size ?? .1; const sp = o.speed ?? 3;
      for (let i = 0; i < (still ? 8 : o.n ?? 24); i++) {
        const k = pi * 3; pPos.set([at.x, at.y, at.z], k); const a = Math.random() * 6.283, v = sp * (.35 + Math.random() * .65); vel.set([Math.cos(a) * v, (o.up ?? 1) * sp * (.3 + Math.random() * .7), Math.sin(a) * v], k);
        col.set(o.colors[i % o.colors.length]!); pCol.set([col.r, col.g, col.b], k); left[pi] = (o.life ?? .8) * (.6 + Math.random() * .4); fall[pi] = o.gravity ?? 9; pi = (pi + 1) % MAX;
      }
      pGeo.attributes.color!.needsUpdate = true;
    },
    shake(v) { if (!still) jolt = Math.min(1, Math.max(jolt, v)); },
  };
}

export const mat = (color: number, o: { rough?: number; metal?: number; emissive?: number; map?: THREE.Texture } = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0.05, emissive: o.emissive ?? 0, map: o.map ?? null });
/** 모델 묶음(GLB) 받기. 맨 위 이름으로 꺼내 쓴다. 재질은 하나를 같이 쓴다 */
export async function models(url: string) { const g = await new GLTFLoader().loadAsync(url); g.scene.updateMatrixWorld(true); return (name: string) => { const o = g.scene.getObjectByName(name); if (!o) throw new Error(name); return o; }; }
/** 같은 모델을 여러 자리에 한 번에 그리기 (그리기 호출 1번) */
export function scatter(src: THREE.Object3D, at: { x: number; y?: number; z: number; r?: number; s: number }[], shadow = false) {
  let one: THREE.Mesh | null = null; src.traverse((x) => { if ((x as THREE.Mesh).isMesh) one ??= x as THREE.Mesh; }); const m = one! as THREE.Mesh;
  const im = new THREE.InstancedMesh(m.geometry, m.material, at.length), o = new THREE.Object3D(), inner = m.matrixWorld;
  at.forEach((p, i) => { o.position.set(p.x, p.y ?? 0, p.z); o.rotation.y = p.r ?? 0; o.scale.setScalar(p.s); o.updateMatrix(); im.setMatrixAt(i, o.matrix.multiply(inner)); });
  im.castShadow = shadow; im.receiveShadow = true; return im;
}
/** 다 쓴 물체의 도형(과 재질) 정리. 재질을 다음 판에도 쓰면 geoOnly */
export function free(o: THREE.Object3D, geoOnly = false) { o.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); if (geoOnly) return; const mt = m.material; (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((y) => { (y as THREE.MeshStandardMaterial).map?.dispose(); y.dispose(); }); }); }
export function box(w: number, hh: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m); b.position.set(x, y, z); b.castShadow = shadow; b.receiveShadow = true; return b;
}
/** 캔버스로 그린 무늬 텍스처 (나무 결·체크 등) */
export function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, repeat = 1) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; draw(cv.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4; return t;
}
/** 화면 끌기 입력: 시작점 대비 이동(픽셀)과 놓을 때 콜백 */
export function drag(c: GameCtx, el: HTMLElement, on: { move?(dx: number, dy: number, x: number, y: number): void; up?(dx: number, dy: number, ms: number): void; down?(x: number, y: number): void }) {
  let sx = 0, sy = 0, t0 = 0, id = -1;
  const rel = (e: PointerEvent) => { const r = el.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const; };
  const dn = (e: PointerEvent) => { id = e.pointerId; sx = e.clientX; sy = e.clientY; t0 = performance.now(); el.setPointerCapture(id); const [x, y] = rel(e); on.down?.(x, y); };
  const mv = (e: PointerEvent) => { if (e.pointerId !== id) return; const [x, y] = rel(e); on.move?.(e.clientX - sx, e.clientY - sy, x, y); };
  const up = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; on.up?.(e.clientX - sx, e.clientY - sy, performance.now() - t0); };
  el.addEventListener('pointerdown', dn); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.style.touchAction = 'pinch-zoom';
  c.onDispose(() => { el.removeEventListener('pointerdown', dn); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); });
}
/** 눌린 키 상태 */
export function keys(c: GameCtx) {
  const down = new Set<string>();
  const kd = (e: KeyboardEvent) => { if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); down.add(e.key.toLowerCase()); };
  const ku = (e: KeyboardEvent) => down.delete(e.key.toLowerCase());
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
  c.onDispose(() => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); });
  return (...k: string[]) => k.some((x) => down.has(x));
}
