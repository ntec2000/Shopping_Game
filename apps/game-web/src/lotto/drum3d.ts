/**
 * 3D 로또 추첨기 (three.js, MIT). 로또 화면을 열 때만 내려받는다(첫 화면 묶음에 안 들어감).
 * - 투명한 공 통(유리 구 + 회전하는 금속 테)이 돌고, 안의 공 45개가 바람에 날려 서로 부딪히며 구른다.
 * - 공마다 번호가 그려져 있고 굴러가는 방향으로 실제로 돈다.
 * - 화면을 좌우로 밀면 통이 더 세게 돈다.
 * - 휴대폰: 픽셀 배율 최대 1.5, 저사양은 1.25·안티앨리어싱 끔, 화면에서 안 보이거나 탭이 숨으면 멈춤,
 *   가만히 있을 땐 30fps로 낮춤. 움직임 줄이기 설정이면 공을 흔들지 않는다.
 * 2D 추첨기(drum.ts)와 같은 Drum 모양이라 화면은 그대로 바꿔 끼운다. WebGL이 없으면 null.
 */
import { APP_FONT } from '../ui/font.ts';
import * as THREE from 'three';
import { play } from '../ui/sfx.ts';
import { prefersReducedMotion, tr } from '../ui/dom.ts';
import { drumCalm, hurryUp, type Drum } from './drum.ts';

const TONE = (n: number) => n <= 10 ? '#fbc400' : n <= 20 ? '#4fa8f0' : n <= 30 ? '#ff5f55' : n <= 40 ? '#a9a9a9' : '#6fcf5f';
const R = 1.6, r = 0.2, LIM = R - r, N = 45;
const lowEnd = () => (navigator.hardwareConcurrency || 4) <= 4 || Math.min(screen.width, screen.height) < 400;

interface Ball { n: number; mesh: THREE.Mesh; p: THREE.Vector3; v: THREE.Vector3; out: boolean }

/** 공 무늬: 바탕색 + 앞뒤 두 군데 흰 원에 번호 (정거원통 도법이라 적도의 원은 둥글게 보임) */
function ballTexture(n: number) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = TONE(n); g.fillRect(0, 0, 256, 128);
  for (const x of [64, 192]) {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, 64, 30, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#111'; g.font = `800 ${n < 10 ? 40 : 34}px ${APP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(n), x, 66);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2;
  return t;
}

export function webglOk(): boolean {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

/** 3D 추첨기를 만든다. 만들 수 없으면 null (그때는 2D를 그대로 쓴다) */
export function createDrum3d(): { drum: Drum; el: HTMLCanvasElement } | null {
  if (!webglOk()) return null;
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: !lowEnd(), alpha: true, powerPreference: 'high-performance' }); } catch { return null; }
  renderer.setPixelRatio(Math.min(lowEnd() ? 1.25 : 1.5, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const el = renderer.domElement; el.setAttribute('role', 'img'); el.setAttribute('aria-label', tr('번호 공 45개가 도는 3D 추첨기'));
  el.classList.add('lx-3d');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 360 / 400, 0.1, 50);
  camera.position.set(0, 1.1, 7.3); camera.lookAt(0, -0.45, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x30361a, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(3, 5, 4); scene.add(key);
  const rim = new THREE.PointLight(0xd8f34e, 6, 12); rim.position.set(-2.5, 1, -2.5); scene.add(rim);

  // ── 공 통: 유리 구(뒷면·앞면) + 돌아가는 테 ──
  const drumG = new THREE.Group(); scene.add(drumG);
  const back = new THREE.Mesh(new THREE.SphereGeometry(R + 0.02, 48, 32), new THREE.MeshPhongMaterial({ color: 0xd8f34e, transparent: true, opacity: 0.08, side: THREE.BackSide, depthWrite: false }));
  const front = new THREE.Mesh(new THREE.SphereGeometry(R + 0.03, 48, 32), new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.12, depthWrite: false }));
  front.renderOrder = 2; drumG.add(back, front);
  const cage = new THREE.Group(); drumG.add(cage);
  const metal = new THREE.MeshStandardMaterial({ color: 0xe9f5b0, metalness: 0.85, roughness: 0.25 });
  const ringGeo = new THREE.TorusGeometry(R + 0.04, 0.025, 8, 72);
  for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(ringGeo, metal); t.rotation.y = (i * Math.PI) / 4; cage.add(t); } // 세로 테 4개
  const belt = new THREE.Mesh(new THREE.TorusGeometry(R + 0.05, 0.045, 8, 96), metal); belt.rotation.x = Math.PI / 2; cage.add(belt); // 가운데 띠
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, R * 2 + 0.6, 12), metal); axle.rotation.z = Math.PI / 2; drumG.add(axle);
  // 받침대·공이 나오는 관
  const lime = new THREE.MeshStandardMaterial({ color: 0xd8f34e, metalness: 0.2, roughness: 0.45 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b3110, metalness: 0.4, roughness: 0.5 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.25, 0.32, 40), lime); base.position.y = -R - 0.55; scene.add(base);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.5, 24), dark); neck.position.y = -R - 0.2; scene.add(neck);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.55, 24, 1, true), new THREE.MeshPhongMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
  tube.position.set(0, -R - 0.05, 0.9); tube.rotation.x = Math.PI / 2; scene.add(tube);
  for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.1, 10), metal); leg.position.set(s * (R + 0.2), -R * 0.55, 0); leg.rotation.z = s * 0.25; scene.add(leg); }

  // ── 공 45개 ──
  const geo = new THREE.SphereGeometry(r, lowEnd() ? 16 : 22, lowEnd() ? 12 : 16);
  const balls: Ball[] = Array.from({ length: N }, (_, i) => {
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: ballTexture(i + 1), roughness: 0.28, metalness: 0.05 }));
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    scene.add(mesh);
    return { n: i + 1, mesh, p: new THREE.Vector3(), v: new THREE.Vector3(), out: false };
  });
  function fill() {
    balls.forEach((b, i) => { // 바닥에 소복이 쌓인 모양으로
      const a = i * 2.4, d = LIM * 0.75 * Math.sqrt((i + 1) / N);
      b.p.set(Math.cos(a) * d, -LIM * 0.55 + (i % 3) * r * 1.6, Math.sin(a) * d); b.v.set(0, 0, 0); b.out = false;
      b.mesh.visible = true; b.mesh.scale.setScalar(1); b.mesh.position.copy(b.p);
    });
  }
  fill();

  const gentle = prefersReducedMotion();
  let spinning = false, boost = 0, t = 0, raf = 0, last = 0, visible = true, alive = true, idleAcc = 0;
  let flying: Ball | null = null, flyT = 0, flyDone: (() => void) | null = null;
  const tmp = new THREE.Vector3(), axis = new THREE.Vector3(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);

  function step(dt: number) {
    const jet = spinning ? 26 + boost * 10 : 0, omega = spinning ? 3.2 + boost : 0.35; // 통이 도는 빠르기(라디안/초)
    t += dt;
    for (const b of balls) {
      if (b.out) continue;
      b.v.y -= 9.8 * dt;
      if (jet) { // 바닥에서 부는 바람 + 소용돌이
        const low = Math.max(0, -b.p.y / R);
        b.v.y += jet * (0.3 + low) * dt * (0.6 + Math.random() * 0.8);
        b.v.x += (Math.sin(t * 2.7 + b.n) * 9 - b.p.x * 1.5) * dt;
        b.v.z += (Math.cos(t * 2.3 + b.n * 1.7) * 9 - b.p.z * 1.5) * dt;
      }
      b.v.multiplyScalar(0.996);
      b.p.addScaledVector(b.v, dt);
      const d = b.p.length();
      if (d > LIM) { // 벽에 부딪힘. 도는 벽이 공을 같이 끌고 간다(가로축 회전)
        tmp.copy(b.p).divideScalar(d); b.p.copy(tmp).multiplyScalar(LIM);
        const vn = b.v.dot(tmp);
        if (vn > 0) { b.v.addScaledVector(tmp, -1.7 * vn); if (vn > 3.2 && spinning) play('tick'); }
        b.v.y += -b.p.z * omega * 0.9 * dt * 6; b.v.z += b.p.y * omega * 0.9 * dt * 6;
      }
    }
    const m = 2 * r, m2 = m * m;
    for (let i = 0; i < N; i++) { const p = balls[i]!; if (p.out) continue;
      for (let j = i + 1; j < N; j++) { const o = balls[j]!; if (o.out) continue;
        const dx = o.p.x - p.p.x, dy = o.p.y - p.p.y, dz = o.p.z - p.p.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= m2 || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, push = (m - d) / 2;
        p.p.x -= nx * push; p.p.y -= ny * push; p.p.z -= nz * push; o.p.x += nx * push; o.p.y += ny * push; o.p.z += nz * push;
        const rv = (o.v.x - p.v.x) * nx + (o.v.y - p.v.y) * ny + (o.v.z - p.v.z) * nz;
        if (rv < 0) { const k = -0.92 * rv; p.v.x -= k * nx; p.v.y -= k * ny; p.v.z -= k * nz; o.v.x += k * nx; o.v.y += k * ny; o.v.z += k * nz; }
      } }
  }

  function sync(dt: number) {
    for (const b of balls) {
      if (b.out) continue;
      b.mesh.position.copy(b.p);
      const sp = b.v.length();
      if (sp > 0.05) { axis.crossVectors(UP, b.v).normalize(); q.setFromAxisAngle(axis, (sp * dt) / r); b.mesh.quaternion.premultiply(q); } // 구르는 방향으로 돈다
    }
  }

  function frame(now: number) {
    raf = 0;
    if (!alive) return;
    const dt = Math.min(0.033, last ? (now - last) / 1000 : 0.016); last = now;
    const busy = spinning || !!flying || boost > 0.01;
    if (!busy) { idleAcc += dt; if (idleAcc < 1 / 30) { raf = requestAnimationFrame(frame); return; } } // 가만히 있을 땐 30fps
    const fdt = busy ? dt : idleAcc; idleAcc = 0;
    boost *= Math.pow(0.35, fdt);
    if (!drumCalm()) { step(fdt / 3); if (!gentle) { step(fdt / 3); step(fdt / 3); } cage.rotation.x += fdt * (spinning ? (gentle ? 1.4 : 3.2) + boost : 0.35 + boost); }
    drumG.rotation.y = Math.sin(t * 0.4) * 0.12;
    if (flying) { // 공이 관을 지나 앞으로 굴러 나온다
      flyT += fdt / 0.75; const k = Math.min(1, flyT), e = k * k * (3 - 2 * k);
      flying.mesh.position.set(0, -LIM * 0.9 - e * 0.35 + Math.sin(k * Math.PI) * 0.15, e * 2.2);
      flying.mesh.scale.setScalar(1 + e * 0.9); flying.mesh.rotation.x -= fdt * 10;
      if (k >= 1) { flying.mesh.visible = false; flying = null; const f = flyDone; flyDone = null; f?.(); }
    }
    sync(fdt);
    renderer.render(scene, camera);
    if (visible && !document.hidden) raf = requestAnimationFrame(frame); else last = 0;
  }
  const kick = () => { if (!raf && alive && visible) raf = requestAnimationFrame(frame); };

  const fit = () => { const w = el.parentElement?.clientWidth || 360, cw = Math.min(360, w); renderer.setSize(cw, Math.round((cw * 400) / 360), false); };
  const ro = new ResizeObserver(fit);
  const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; if (visible) kick(); });
  const onVis = () => { if (!document.hidden) kick(); };
  document.addEventListener('visibilitychange', onVis);
  queueMicrotask(() => { if (el.parentElement) ro.observe(el.parentElement); io.observe(el); fit(); kick(); });
  renderer.setSize(360, 400, false);

  // 손가락으로 밀면 통이 더 세게 돈다
  let px = 0, down = false;
  el.addEventListener('pointerdown', (e) => { down = true; px = e.clientX; });
  el.addEventListener('pointermove', (e) => { if (!down) return; boost = Math.min(4, boost + Math.abs(e.clientX - px) * 0.02); px = e.clientX; kick(); });
  const up = () => { down = false; };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);

  const rest = hurryUp();
  const drum: Drum = {
    spin(on) { spinning = on; if (on) play('whoosh'); kick(); },
    async draw(nums, onEach, gapMs = 1100) {
      spinning = true; rest.start(); play('whoosh'); kick();
      for (let i = 0; i < nums.length && alive; i++) {
        await rest.wait(drumCalm() ? 150 : gapMs);
        const b = balls.find((x) => x.n === nums[i] && !x.out);
        if (b) {
          b.out = true; flying = b; flyT = 0; kick();
          await new Promise<void>((res) => {
            // 통이 화면 밖이거나 그래픽이 느려 그림이 멈춰도 번호는 제때 나오게 한다
            const late = setTimeout(() => flyDone?.(), 1500);
            flyDone = () => { clearTimeout(late); b.mesh.visible = false; flying = null; flyDone = null; res(); };
            if (drumCalm() || rest.on) flyDone();
          });
        }
        if (!rest.on) play('popup');
        onEach?.(nums[i]!, i);
      }
      spinning = false; kick();
    },
    skip() { rest.now(); flyDone?.(); },
    reset() { flyDone?.(); fill(); kick(); },
    dispose() {
      alive = false; drum.skip(); if (raf) cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
      scene.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); const mt = m.material as THREE.MeshStandardMaterial | undefined; mt?.map?.dispose(); mt?.dispose?.(); });
      renderer.dispose(); renderer.forceContextLoss();
    },
  };
  return { drum, el };
}
