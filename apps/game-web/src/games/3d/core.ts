/**
 * 3D 게임 공통 바탕 (three.js, MIT). 이 파일과 three.js는 3D 게임을 열 때만 내려받는다(첫 화면 묶음에 안 들어감).
 * - 휴대폰: 픽셀 배율 최대 1.5, 그림자 1장(작은 지도), 화면이 숨으면 멈춤(kit.loop).
 * - 모델은 전부 기본 도형으로 직접 만든다(외부 그림·모델 파일 없음).
 */
import * as THREE from 'three';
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
}

const lowEnd = () => (navigator.hardwareConcurrency || 4) <= 4 || Math.min(screen.width, screen.height) < 400;

export function world(c: GameCtx, label: string, opt: { fov?: number; aspect?: number; bg?: number; fog?: [number, number] } = {}): World3D {
  const aspect = opt.aspect ?? 3 / 4;
  const renderer = new THREE.WebGLRenderer({ antialias: !lowEnd(), powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(lowEnd() ? 1.25 : 1.5, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputColorSpace = THREE.SRGBColorSpace;
  const cv = renderer.domElement; cv.classList.add('g3-cv'); cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', label);
  const scene = new THREE.Scene(); const bg = new THREE.Color(opt.bg ?? 0x101418); scene.background = bg;
  if (opt.fog) scene.fog = new THREE.Fog(bg, opt.fog[0], opt.fog[1]);
  const camera = new THREE.PerspectiveCamera(opt.fov ?? 55, aspect, 0.1, 400);
  scene.add(new THREE.HemisphereLight(0xdfefff, 0x2a2418, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(6, 14, 8); sun.castShadow = true;
  sun.shadow.mapSize.set(lowEnd() ? 512 : 1024, lowEnd() ? 512 : 1024); sun.shadow.bias = -0.0005; scene.add(sun);
  const hud = h('div', { class: 'gx-hud num g3-hud' });
  const note = h('p', { class: 'g3-msg', 'aria-live': 'polite' });
  const el = h('div', { class: 'g3-wrap' }, cv, note);
  const fit = () => { const w = el.clientWidth || 360; renderer.setSize(w, Math.round(w / aspect), false); cv.style.width = '100%'; cv.style.height = 'auto'; cv.style.aspectRatio = String(aspect); camera.aspect = aspect; camera.updateProjectionMatrix(); };
  const ro = new ResizeObserver(fit); ro.observe(el);
  c.stage.append(hud, el); fit();
  c.onDispose(() => { ro.disconnect(); renderer.dispose(); renderer.forceContextLoss(); free(scene); });
  let timer = 0, last = '';
  return {
    scene, camera, renderer, el, cv, sun, hud,
    msg(t) { note.textContent = tr(t); note.classList.add('is-on'); clearTimeout(timer); timer = window.setTimeout(() => note.classList.remove('is-on'), 1600); },
    stat(...kv) { const k = kv.map((x) => x.join(':')).join('|'); if (k === last) return; last = k; hud.replaceChildren(...kv.map(([a, b]) => h('span', {}, a, ' ', h('b', {}, String(b))))); },
    run(f) { loop(c, (dt) => { const r = f(dt); renderer.render(scene, camera); return r; }); },
  };
}

export const mat = (color: number, o: { rough?: number; metal?: number; emissive?: number; map?: THREE.Texture } = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.55, metalness: o.metal ?? 0.05, emissive: o.emissive ?? 0, map: o.map ?? null });
/** 다 쓴 물체의 도형·재질 정리 */
export function free(o: THREE.Object3D) { o.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); const mt = m.material; (Array.isArray(mt) ? mt : mt ? [mt] : []).forEach((y) => { (y as THREE.MeshStandardMaterial).map?.dispose(); y.dispose(); }); }); }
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
  el.style.touchAction = 'none';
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
