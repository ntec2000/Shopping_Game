/**
 * 3D 공 굴리기 미로 — Astray(wwwtyro, 공공 도메인 Unlicense)의 놀이 방식을 참고해 three.js 최신판으로 새로 짰다.
 * 원작 코드·그림은 쓰지 않음(물리 엔진 Box2D 대신 칸 충돌을 직접 계산). 단계마다 미로가 커진다.
 */
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tr } from '../../ui/dom.ts';
import { THREE, world, mat, box, canvasTex, drag, keys, calm } from './core.ts';
import { makeMaze } from './rules.ts';
import type { GameCtx } from '../kit.ts';

export function run(c: GameCtx) {
  const w = world(c, '3D 미로', { aspect: 1, bg: 0x2a2019, fov: 45, env: .3 });
  const key = keys(c);
  const WALL = .62, R = 0.32; // 공 반지름 (칸 1)
  const ballMat = mat(0xd8f34e, { rough: 0.12, metal: 0.15, map: canvasTex(128, (g, s) => { g.fillStyle = '#d8f34e'; g.fillRect(0, 0, s, s); g.fillStyle = '#1b1b1e'; for (let i = 0; i < 8; i++) g.fillRect(i * s / 8, 0, s / 16, s); }) });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), ballMat); ball.castShadow = true; w.scene.add(ball);
  const grain = (base: string, dark: string, n: number) => canvasTex(256, (g, s) => { g.fillStyle = base; g.fillRect(0, 0, s, s); g.strokeStyle = dark; for (let i = 0; i < n; i++) { g.globalAlpha = .08 + Math.random() * .16; g.lineWidth = 1 + Math.random() * 2; const y = Math.random() * s; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(s * .3, y + 6, s * .6, y - 6, s, y); g.stroke(); } g.globalAlpha = 1; });
  // 나무 장난감 미로: 밝은 바닥에 진한 벽이라 길이 잘 보인다
  const wallMat = mat(0xffffff, { rough: .55, map: grain('#a8653a', '#5a2d14', 40) }), floorTex = grain('#f0d9b0', '#b98a52', 50), floorM = mat(0xffffff, { rough: .7, map: floorTex }), frameM = mat(0x6e3b1e, { rough: .5 });
  const goalMat = mat(0xff5f55, { emissive: 0x661410 });
  const goalG = new THREE.CylinderGeometry(.38, .38, .03, 32), wallG = new RoundedBoxGeometry(1, WALL, 1, 2, .06), glowG = new THREE.CylinderGeometry(.34, .42, 1.6, 24, 1, true), still = calm();
  const glowM = new THREE.MeshBasicMaterial({ color: 0xff6a4d, transparent: true, opacity: .28, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, map: canvasTex(64, (g, s) => { const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#fff'); g.fillStyle = gr; g.fillRect(0, 0, s, s); }), blending: THREE.AdditiveBlending });
  w.sun.color.set(0xfff0dc); w.sun.intensity = 2.1;
  const tilt = new THREE.Vector2(), at = new THREE.Vector3();
  let level = 0, grid: number[][] = [], group = new THREE.Group(), goal: THREE.Object3D = new THREE.Group(), t0 = 0, total = 0;
  const vel = new THREE.Vector2(), acc = new THREE.Vector2();

  function build() {
    w.scene.remove(group); group.traverse((x) => { const m = x as THREE.Mesh; if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose(); else if (m.isMesh && m.geometry !== goalG && m.geometry !== glowG) m.geometry.dispose(); }); group = new THREE.Group(); level++;
    const n = 3 + level * 2; grid = makeMaze(n); const S = grid.length;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(S, S), floorM); floor.rotation.x = -Math.PI / 2; floor.position.set(S / 2 - .5, 0, S / 2 - .5); floor.receiveShadow = true;
    floorTex.repeat.set(S / 4, S / 4); group.add(floor);
    for (const [x, z, a, b] of [[-1, S / 2 - .5, .6, S + 1.2], [S, S / 2 - .5, .6, S + 1.2], [S / 2 - .5, -1, S + 1.2, .6], [S / 2 - .5, S, S + 1.2, .6]] as const) group.add(box(a, WALL + .3, b, frameM, x + (x < 0 ? .2 : x === S ? -.2 : 0), WALL / 2 - .1, z + (z < 0 ? .2 : z === S ? -.2 : 0)));
    // 벽은 InstancedMesh 하나로 (휴대폰에서 가볍게)
    const cells: [number, number][] = []; grid.forEach((r, y) => r.forEach((v, x) => { if (v) cells.push([x, y]); }));
    const walls = new THREE.InstancedMesh(wallG, wallMat, cells.length); walls.castShadow = walls.receiveShadow = true;
    const m4 = new THREE.Matrix4(); cells.forEach(([x, y], i) => walls.setMatrixAt(i, m4.makeTranslation(x, WALL / 2, y))); group.add(walls);
    goal = new THREE.Group(); goal.add(new THREE.Mesh(goalG, goalMat)); { const g = new THREE.Mesh(glowG, glowM); g.position.y = .8; goal.add(g); } goal.position.set(S - 2, .02, S - 2); group.add(goal);
    w.scene.add(group);
    ball.position.set(1, R, 1); vel.set(0, 0);
    w.sun.position.set(S / 2 + 4, 14, S / 2 + 6); w.sun.target.position.set(S / 2, 0, S / 2); w.scene.add(w.sun.target);
    const sc = w.sun.shadow.camera; sc.left = sc.bottom = -S * .8; sc.right = sc.top = S * .8; sc.updateProjectionMatrix();
    t0 = performance.now(); w.msg(`${level}단계 · 빨간 구멍까지 굴려요`); c.sfx('popup');
  }
  const wall = (x: number, y: number) => grid[Math.round(y)]?.[Math.round(x)] !== 0;
  /** 공(원)과 칸 벽 충돌: 축마다 따로 밀어낸다 */
  function collide(p: THREE.Vector3) {
    const cx = Math.round(p.x), cz = Math.round(p.z);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!wall(cx + dx, cz + dz)) continue;
      const nx = Math.max(cx + dx - .5, Math.min(p.x, cx + dx + .5)), nz = Math.max(cz + dz - .5, Math.min(p.z, cz + dz + .5));
      const ox = p.x - nx, oz = p.z - nz, d = Math.hypot(ox, oz);
      if (d < R && d > 1e-6) { const k = (R - d) / d; p.x += ox * k; p.z += oz * k; const vn = (vel.x * ox + vel.y * oz) / d; if (vn < 0) { vel.x -= 1.5 * vn * ox / d; vel.y -= 1.5 * vn * oz / d; if (vn < -1.2) c.sfx('hit'); } }
    }
  }
  // 끌기 = 기울이기 (끈 방향으로 공이 굴러감)
  drag(c, w.cv, { move(dx, dy) { const m = Math.min(1, Math.hypot(dx, dy) / 60); const a = Math.atan2(dy, dx); acc.set(Math.cos(a) * m, Math.sin(a) * m); }, up() { acc.set(0, 0); } });
  build();
  w.run((dt) => {
    const kx = (key('arrowright', 'd') ? 1 : 0) - (key('arrowleft', 'a') ? 1 : 0), kz = (key('arrowdown', 's') ? 1 : 0) - (key('arrowup', 'w') ? 1 : 0);
    const ax = acc.x + kx, az = acc.y + kz;
    vel.x += ax * 14 * dt; vel.y += az * 14 * dt; vel.multiplyScalar(Math.pow(0.35, dt));
    const sp = vel.length(); if (sp > 7) vel.multiplyScalar(7 / sp);
    // 빠를 때는 잘게 나눠 움직여 벽을 뚫지 않게
    const steps = Math.ceil(sp * dt / 0.1) || 1;
    for (let i = 0; i < steps; i++) { ball.position.x += vel.x * dt / steps; ball.position.z += vel.y * dt / steps; collide(ball.position); }
    ball.rotation.z -= vel.x * dt / R; ball.rotation.x += vel.y * dt / R;
    // 판이 기우는 느낌: 카메라를 반대로 살짝 기울인다
    tilt.x += ((still ? 0 : Math.max(-1, Math.min(1, ax))) - tilt.x) * Math.min(1, dt * 7); tilt.y += ((still ? 0 : Math.max(-1, Math.min(1, az))) - tilt.y) * Math.min(1, dt * 7);
    const hi = 8.6 + level * .8; const S = grid.length, view = (v: number) => Math.max(2.6, Math.min(S - 3.6, v)); // 판 밖의 빈 곳이 덜 보이게
    at.set(view(ball.position.x) - tilt.x * hi * .12, hi, view(ball.position.z) + 2.6 - tilt.y * hi * .12);
    w.camera.position.lerp(at, Math.min(1, dt * 5)); w.camera.lookAt(w.camera.position.x, 0, w.camera.position.z - 2.8); w.camera.rotateY(-tilt.x * .12); w.camera.rotateX(-tilt.y * .12);
    if (!still) goal.scale.setScalar(1 + Math.sin(performance.now() / 220) * .08);
    const sec = (performance.now() - t0) / 1000;
    w.stat(['단계', `${level}/6`], ['시간', sec.toFixed(1)], ['누적', `${(total + sec).toFixed(0)}초`]);
    if (Math.hypot(ball.position.x - goal.position.x, ball.position.z - goal.position.z) < .3) {
      total += sec; c.sfx('win'); w.burst(goal.position, { n: 60, colors: [0xff6a4d, 0xffd23d, 0xd8f34e], speed: 3.4, size: .14, up: 1.8, life: 1.1 });
      if (level >= 6) { c.end(level, `6단계 모두 통과 · ${total.toFixed(0)}초`); return false; }
      build();
    }
  });
  // 포기하면 지금까지 깬 단계로 끝
  const quit = document.createElement('button'); quit.type = 'button'; quit.className = 'btn btn--line'; quit.textContent = tr('여기까지 하기');
  quit.addEventListener('click', () => c.end(level - 1, `${level - 1}단계 통과`)); c.stage.append(quit);
}
