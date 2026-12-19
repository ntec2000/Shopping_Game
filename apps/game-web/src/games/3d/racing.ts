/**
 * 3D 네온 레이싱 (직접 만든 코드·모델). 미래형 트랙 3바퀴, 컴퓨터 차 3대와 경주.
 * 저절로 달리고, 좌우만 조종(화면 왼쪽·오른쪽 누르기 / 끌기 / ←→ 키). 노란 발판을 밟으면 가속, 벽에 닿으면 느려짐.
 * HexGL과 같은 장르지만 코드·모델은 전부 새로 만든 것(HexGL 핵심 코드는 비상업 라이선스라 쓰지 않음).
 */
import { THREE, world, mat, drag, keys } from './core.ts';
import type { GameCtx } from '../kit.ts';

const HALF = 4.2, LAPS = 3, N = 600;
const CTRL = [[0, 0], [60, -10], [110, 20], [120, 80], [70, 120], [20, 95], [-10, 130], [-70, 120], [-90, 60], [-50, 30], [-80, -20], [-40, -50]];

export function run(c: GameCtx) {
  const w = world(c, '3D 네온 레이싱 트랙', { aspect: 3 / 4, bg: 0x070712, fog: [60, 220], fov: 62 });
  const key = keys(c);
  const curve = new THREE.CatmullRomCurve3(CTRL.map(([x, z], i) => new THREE.Vector3(x!, Math.sin(i * 1.7) * 3 + 2, z!)), true, 'centripetal');
  const L = curve.getLength();
  const P: THREE.Vector3[] = [], T: THREE.Vector3[] = [], Sd: THREE.Vector3[] = [], K: number[] = [];
  for (let i = 0; i < N; i++) { const u = i / N; P.push(curve.getPointAt(u)); const t = curve.getTangentAt(u); T.push(t); Sd.push(new THREE.Vector3(-t.z, 0, t.x).normalize()); }
  for (let i = 0; i < N; i++) { const a = T[(i + N - 2) % N]!, b = T[(i + 2) % N]!; K.push((a.x * b.z - a.z * b.x) / (4 * L / N)); } // 굽은 정도(+는 왼쪽)
  const sample = (s: number) => { const f = ((s % 1) + 1) % 1 * N, i = Math.floor(f), j = (i + 1) % N, k = f - i; return { p: P[i]!.clone().lerp(P[j]!, k), t: T[i]!.clone().lerp(T[j]!, k).normalize(), side: Sd[i]!.clone().lerp(Sd[j]!, k).normalize(), kurv: K[i]! }; };

  // 트랙 리본 + 양쪽 네온 띠
  const road = new THREE.BufferGeometry(), rp: number[] = [], ruv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) { const p = P[i % N]!, s = Sd[i % N]!; rp.push(p.x - s.x * HALF, p.y, p.z - s.z * HALF, p.x + s.x * HALF, p.y, p.z + s.z * HALF); ruv.push(0, i / 4, 1, i / 4); if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  road.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); road.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2)); road.setIndex(idx); road.computeVertexNormals();
  const roadTexCv = document.createElement('canvas'); roadTexCv.width = 64; roadTexCv.height = 64; { const g = roadTexCv.getContext('2d')!; g.fillStyle = '#1a1c24'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#262a36'; g.fillRect(0, 0, 64, 2); g.fillStyle = '#3c4152'; g.fillRect(30, 0, 4, 28); g.fillStyle = '#d8f34e'; g.fillRect(0, 0, 3, 64); g.fillRect(61, 0, 3, 64); }
  const roadTex = new THREE.CanvasTexture(roadTexCv); roadTex.wrapT = THREE.RepeatWrapping; roadTex.colorSpace = THREE.SRGBColorSpace; roadTex.anisotropy = 4;
  const roadMesh = new THREE.Mesh(road, mat(0xffffff, { map: roadTex, rough: .4, metal: .3 })); (roadMesh.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; roadMesh.receiveShadow = true; w.scene.add(roadMesh);
  for (const sgn of [-1, 1]) {
    const g = new THREE.BufferGeometry(), v: number[] = [], ix: number[] = [];
    for (let i = 0; i <= N; i++) { const p = P[i % N]!, s = Sd[i % N]!; const x = p.x + s.x * HALF * sgn, z = p.z + s.z * HALF * sgn; v.push(x, p.y, z, x, p.y + .7, z); if (i < N) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix);
    w.scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: sgn < 0 ? 0xb07cff : 0x30d1b4, transparent: true, opacity: .55, side: THREE.DoubleSide })));
  }
  // 바닥 격자 + 기둥
  const grid = new THREE.GridHelper(500, 100, 0x2a1f55, 0x15122e); grid.position.y = -2; w.scene.add(grid);
  const pillars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0x1a1a2e, { emissive: 0x2a1650 }), 60); const m4 = new THREE.Matrix4();
  for (let i = 0; i < 60; i++) { const p = P[(i * 10) % N]!, s = Sd[(i * 10) % N]!, side = i % 2 ? 1 : -1, hh = 6 + (i * 37 % 14); m4.compose(new THREE.Vector3(p.x + s.x * (HALF + 6 + (i % 3) * 4) * side, hh / 2 - 2, p.z + s.z * (HALF + 6 + (i % 3) * 4) * side), new THREE.Quaternion(), new THREE.Vector3(1.4, hh, 1.4)); pillars.setMatrixAt(i, m4); }
  w.scene.add(pillars);
  // 가속 발판
  const BOOST = [.08, .21, .37, .52, .68, .86].map((s, i) => ({ s, d: [-2, 1.8, 0, -2.4, 2, 0][i]! }));
  const padM = new THREE.MeshBasicMaterial({ color: 0xf8e84e, transparent: true, opacity: .85 });
  for (const b of BOOST) { const q = sample(b.s), m = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 3), padM); m.position.copy(q.p).addScaledVector(q.side, b.d); m.position.y += .02; m.lookAt(m.position.clone().add(new THREE.Vector3(0, 1, 0))); m.rotateZ(Math.atan2(q.t.x, q.t.z)); w.scene.add(m); }
  // 출발선
  { const q = sample(0), m = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, .8), new THREE.MeshBasicMaterial({ color: 0xffffff })); m.position.copy(q.p); m.position.y += .02; m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(q.t.x, q.t.z); w.scene.add(m); }

  // 차 모델 (기본 도형)
  const car = (col: number) => {
    const g = new THREE.Group(), body = mat(col, { metal: .6, rough: .3 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.5, .35, 3), body); hull.position.y = .35;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(.75, 1.4, 4), body); nose.rotation.set(Math.PI / 2, Math.PI / 4, 0); nose.scale.set(1, 1, .45); nose.position.set(0, .35, 2.1);
    const cab = new THREE.Mesh(new THREE.SphereGeometry(.45, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x0a0a14, { metal: .9, rough: .1 })); cab.scale.set(1, .7, 1.6); cab.position.set(0, .5, .1);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.8, .08, .4), body); wing.position.set(0, .75, -1.35);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(1.1, .2, .05), new THREE.MeshBasicMaterial({ color: 0xff3b6b })); glow.position.set(0, .35, -1.52);
    const jet = new THREE.Mesh(new THREE.ConeGeometry(.25, 1.2, 12), new THREE.MeshBasicMaterial({ color: 0x6fe3ff, transparent: true, opacity: .6 })); jet.rotation.x = -Math.PI / 2; jet.position.set(0, .35, -2.1); jet.name = 'jet';
    g.add(hull, nose, cab, wing, glow, jet); g.traverse((x) => { x.castShadow = true; }); w.scene.add(g); return g;
  };
  const me = { m: car(0xd8f34e), s: 0, d: 0, v: 0, lap: 0, boost: 0 };
  const bots = [0xff5f55, 0x4f7cf0, 0xb07cff].map((col, i) => ({ m: car(col), s: .005 * (i + 1), d: [-2, 2, 0][i]!, v: 0, lap: 0, top: 49 + i * 2.5, ph: i * 2 }));
  let t = -3, steer = 0, finished = false; // t<0: 출발 카운트다운
  // 조종: 누르고 있는 쪽으로
  let hold = 0;
  drag(c, w.cv, { down(x) { hold = x < .5 ? -1 : 1; }, move(dx, _dy, x) { hold = Math.abs(dx) > 12 ? Math.sign(dx) : x < .5 ? -1 : 1; }, up() { hold = 0; } });
  w.sun.position.set(40, 80, 30); const sc = w.sun.shadow.camera; sc.left = sc.bottom = -20; sc.right = sc.top = 20; sc.updateProjectionMatrix(); w.scene.add(w.sun.target);
  const place = (o: { m: THREE.Group; s: number; d: number }, tilt = 0) => { const q = sample(o.s); o.m.position.copy(q.p).addScaledVector(q.side, o.d); o.m.position.y += .15; o.m.rotation.set(0, Math.atan2(q.t.x, q.t.z), tilt); return q; };
  const fmt = (x: number) => `${Math.floor(x / 60)}:${(x % 60).toFixed(1).padStart(4, '0')}`;
  let lastCount = 4;
  w.run((dt) => {
    t += dt;
    if (t < 0) { const n = Math.ceil(-t); if (n !== lastCount) { lastCount = n; w.msg(String(n)); c.sfx('tick'); } }
    else if (lastCount > 0) { lastCount = 0; w.msg('출발!'); c.sfx('whoosh'); }
    const go = t >= 0 && !finished;
    // 내 차
    const input = (key('arrowleft', 'a') ? -1 : 0) + (key('arrowright', 'd') ? 1 : 0) || hold;
    steer += (input - steer) * Math.min(1, dt * 8);
    if (go) { const top = me.boost > 0 ? 72 : 55; me.v += (top - me.v) * dt * (me.v < top ? .55 : 2); me.boost = Math.max(0, me.boost - dt); }
    const q = sample(me.s);
    me.d += (steer * 9 - q.kurv * me.v * me.v * .55) * dt; // 원심력: 굽은 길에서 바깥으로 밀림
    if (Math.abs(me.d) > HALF - .9) { me.d = Math.sign(me.d) * (HALF - .9); if (me.v > 30) { me.v *= Math.pow(.25, dt); if (Math.random() < .2) c.sfx('hit'); } }
    const prev = me.s; me.s += me.v * dt / L;
    if (Math.floor(me.s) > Math.floor(prev) && me.s > .5) { me.lap++; if (me.lap >= LAPS) { finished = true; const ft = t; const rank = 1 + bots.filter((b) => b.s > me.s).length; c.sfx(rank === 1 ? 'win' : 'correct'); w.msg(`${rank}등으로 들어왔어요`); window.setTimeout(() => c.end(Math.round(ft * 10) / 10, `${rank}등 · ${fmt(ft)}`), 900); } else { w.msg(`${me.lap + 1}바퀴째`); c.sfx('coin'); } }
    for (const b of BOOST) { const ds = ((me.s - b.s) % 1 + 1) % 1 * L; if (ds < 3 && Math.abs(me.d - b.d) < 1.3 && me.boost < 1.2) { me.boost = 1.5; me.v = Math.max(me.v, 62); c.sfx('combo'); w.msg('가속!'); } }
    place(me, -steer * .25);
    (me.m.getObjectByName('jet') as THREE.Mesh).scale.set(1, 1 + (me.boost > 0 ? 1.2 : 0) + me.v / 80, 1);
    // 컴퓨터 차
    for (const b of bots) {
      if (go || finished) { b.v += (b.top + Math.sin(t * .7 + b.ph) * 4 - b.v) * dt * .5; }
      b.d += (Math.sin(t * .5 + b.ph) * 2.4 - b.d) * dt * .8; b.s += b.v * dt / L; place(b);
      // 부딪힘: 앞뒤 2.6m, 옆 1.5m 안이면 밀어냄
      const ds = (b.s - me.s) * L;
      if (Math.abs(ds) < 2.8 && Math.abs(b.d - me.d) < 1.5) { me.d += Math.sign(me.d - b.d || 1) * 3 * dt * 10; if (ds > 0) me.v *= .97; c.sfx('hit'); }
    }
    // 카메라: 뒤에서 따라감
    const camQ = sample(me.s - 7 / L), camP = camQ.p.clone().addScaledVector(camQ.side, me.d * .6); camP.y += 3.2;
    w.camera.position.lerp(camP, Math.min(1, dt * 6)); const look = sample(me.s + 10 / L).p.clone().addScaledVector(q.side, me.d * .5); look.y += .5; w.camera.lookAt(look);
    w.camera.fov = 62 + (me.boost > 0 ? 8 : 0) + me.v * .06; w.camera.updateProjectionMatrix();
    w.sun.target.position.copy(me.m.position); w.sun.position.copy(me.m.position).add(new THREE.Vector3(10, 30, 8));
    const rank = 1 + bots.filter((b) => b.s > me.s).length;
    w.stat(['바퀴', `${Math.min(LAPS, me.lap + 1)}/${LAPS}`], ['순위', `${rank}/4`], ['속도', Math.round(me.v * 3.6)], ['시간', fmt(Math.max(0, t))]);
  });
}
