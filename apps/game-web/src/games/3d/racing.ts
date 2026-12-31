/**
 * 3D 네온 레이싱. 해 질 녘 도시 트랙 3바퀴, 컴퓨터 차 3대와 경주. 차·건물·나무는 Kenney 모델(CC0, models/racing.glb).
 * 저절로 달리고, 좌우만 조종(화면 왼쪽·오른쪽 누르기 / 끌기 / ←→ 키). 노란 발판을 밟으면 가속, 벽에 닿으면 느려짐.
 * HexGL과 같은 장르지만 코드는 전부 새로 만든 것(HexGL 핵심 코드는 비상업 라이선스라 쓰지 않음).
 */
import { THREE, world, mat, canvasTex, drag, keys, models, scatter, calm } from './core.ts';
import kitUrl from './models/racing.glb?url';
import type { GameCtx } from '../kit.ts';
import { engine } from '../../ui/sfx-beat.ts';

const HALF = 4.2, LAPS = 3, N = 600, GROUND = -2;
const SUN = new THREE.Vector3(-16, 22, 20), FAR = new THREE.Vector3(-170, 26, 205); // 해가 있는 쪽
const CTRL = [[0, 0], [60, -10], [110, 20], [120, 80], [70, 120], [20, 95], [-10, 130], [-70, 120], [-90, 60], [-50, 30], [-80, -20], [-40, -50]];

export async function run(c: GameCtx) {
  let gone = false; c.onDispose(() => { gone = true; });
  const kit = await models(kitUrl); if (gone) return;
  const w = world(c, '3D 네온 레이싱 트랙', { aspect: 3 / 4, bg: 0xf7b48c, fog: [60, 230], fov: 62, sky: ['#4b3270', '#5f3b7d', '#a9567f', '#f08a72', '#ffcf9c'], env: .75 });
  const key = keys(c), motor = engine(); c.onDispose(motor.stop); let slip = 0;
  const curve = new THREE.CatmullRomCurve3(CTRL.map(([x, z], i) => new THREE.Vector3(x!, Math.sin(i * 1.7) * 3 + 2, z!)), true, 'centripetal');
  const L = curve.getLength();
  const P: THREE.Vector3[] = [], T: THREE.Vector3[] = [], Sd: THREE.Vector3[] = [], K: number[] = [];
  for (let i = 0; i < N; i++) { const u = i / N; P.push(curve.getPointAt(u)); const t = curve.getTangentAt(u); T.push(t); Sd.push(new THREE.Vector3(-t.z, 0, t.x).normalize()); }
  for (let i = 0; i < N; i++) { const a = T[(i + N - 2) % N]!, b = T[(i + 2) % N]!; K.push((a.x * b.z - a.z * b.x) / (4 * L / N)); } // 굽은 정도(+는 왼쪽)
  const sample = (s: number) => { const f = ((s % 1) + 1) % 1 * N, i = Math.floor(f), j = (i + 1) % N, k = f - i; return { p: P[i]!.clone().lerp(P[j]!, k), t: T[i]!.clone().lerp(T[j]!, k).normalize(), side: Sd[i]!.clone().lerp(Sd[j]!, k).normalize(), kurv: K[i]! }; };

  // 띠 모양 만들기: 트랙을 따라 [옆으로 얼마, 높이] 두 점을 이어 붙인다
  const strip = (a: [number, number], b: [number, number], m: THREE.Material, ground = false) => {
    const g = new THREE.BufferGeometry(), v: number[] = [], uv: number[] = [], ix: number[] = [];
    for (let i = 0; i <= N; i++) { const p = P[i % N]!, s = Sd[i % N]!; v.push(p.x + s.x * a[0], p.y + a[1], p.z + s.z * a[0], p.x + s.x * b[0], ground ? GROUND : p.y + b[1], p.z + s.z * b[0]); uv.push(0, i / 4, 1, i / 4); if (i < N) { const q = i * 2; ix.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    const o = new THREE.Mesh(g, m); w.scene.add(o); return o;
  };
  const roadTex = canvasTex(256, (g, s) => {
    g.fillStyle = '#3a3640'; g.fillRect(0, 0, s, s); g.fillStyle = 'rgb(255 255 255 / .035)'; for (let i = 0; i < 1200; i++) g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    for (const x of [0, s - 18]) { g.fillStyle = '#f4f1ec'; g.fillRect(x, 0, 18, s); g.fillStyle = '#e8503a'; g.fillRect(x, 0, 18, s / 2); } // 빨강·하양 연석
    g.fillStyle = '#e9e4da'; g.fillRect(s / 2 - 4, 0, 8, s * .45);
  });
  const roadM = mat(0xffffff, { map: roadTex, rough: .75 }); roadM.side = THREE.DoubleSide; strip([-HALF, 0], [HALF, 0], roadM).receiveShadow = true;
  const bankM = mat(0x4f8a5b, { rough: 1 }); bankM.side = THREE.DoubleSide;
  for (const sgn of [-1, 1]) {
    strip([HALF * sgn, 0], [(HALF + 5) * sgn, 0], bankM, true).receiveShadow = true; // 길 옆 비탈
    const col = sgn < 0 ? 0xff5fa8 : 0x35e0d0;
    strip([HALF * sgn, .42], [HALF * sgn, .74], new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, toneMapped: false })); // 네온 난간
    strip([HALF * sgn, 0], [HALF * sgn, 1.5], new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: .13, depthWrite: false, blending: THREE.AdditiveBlending }));
  }
  const grass = new THREE.Mesh(new THREE.CircleGeometry(320, 48), mat(0x4f8a5b, { rough: 1 })); grass.rotation.x = -Math.PI / 2; grass.position.y = GROUND - .02; grass.receiveShadow = true; w.scene.add(grass);
  // 지는 해
  const sunTex = canvasTex(256, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, '#fff6dc'); gr.addColorStop(.3, '#ffe9b0'); gr.addColorStop(.34, 'rgb(255 200 120 / .45)'); gr.addColorStop(1, 'rgb(255 160 100 / 0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  const sunset = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, fog: false, toneMapped: false, depthWrite: false })); sunset.scale.setScalar(110); w.scene.add(sunset);
  // 길에서 떨어진 자리에만 건물·나무를 놓는다 (늘 같은 자리)
  const off = (x: number, z: number) => { let d = 1e9; for (let i = 0; i < N; i += 3) d = Math.min(d, (P[i]!.x - x) ** 2 + (P[i]!.z - z) ** 2); return Math.sqrt(d); };
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const spots = (n: number, lo: number, hi: number, size: () => number, square = false) => {
    const out: { x: number; y: number; z: number; r: number; s: number }[] = [];
    for (let k = 0; k < n * 40 && out.length < n; k++) { const i = Math.floor(rnd() * N), d = lo + rnd() * (hi - lo), g = rnd() < .5 ? -1 : 1, x = P[i]!.x + Sd[i]!.x * d * g, z = P[i]!.z + Sd[i]!.z * d * g, s = size(); if (off(x, z) < lo - .1 || out.some((o) => Math.hypot(o.x - x, o.z - z) < (o.s + s) * (square ? .55 : .35))) continue; out.push({ x, y: GROUND - .05, z, r: square ? Math.round(rnd() * 4) * Math.PI / 2 : rnd() * 6.28, s }); }
    return out;
  };
  for (let i = 0; i < 4; i++) w.scene.add(scatter(kit(`b${i}`), spots(18, 19, 48, () => 9 + rnd() * 5, true)));
  w.scene.add(scatter(kit('trees'), spots(70, 12, 30, () => 6 + rnd() * 4)));
  { const q = sample(0), a = kit('arch'); a.position.copy(q.p); a.rotation.y = Math.atan2(q.t.x, q.t.z); a.scale.setScalar(.92); w.scene.add(a); }
  // 가속 발판
  const FLIP = new THREE.Quaternion();
  const BOOST = [.08, .21, .37, .52, .68, .86].map((s, i) => ({ s, d: [-2, 1.8, 0, -2.4, 2, 0][i]! }));
  const padM = new THREE.MeshBasicMaterial({ map: canvasTex(64, (g, s) => { g.fillStyle = '#ffd23d'; g.fillRect(0, 0, s, s); g.strokeStyle = '#7a4b00'; g.lineWidth = 9; for (const y of [14, 36, 58]) { g.beginPath(); g.moveTo(10, y + 8); g.lineTo(s / 2, y - 8); g.lineTo(s - 10, y + 8); g.stroke(); } }), toneMapped: false });
  for (const b of BOOST) { const q = sample(b.s), m = new THREE.Mesh(new THREE.PlaneGeometry(2, 3.2), padM); m.position.copy(q.p).addScaledVector(q.side, b.d); m.position.y += .05; m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(q.side.clone().negate(), q.t.clone().negate(), q.t.clone().cross(q.side).normalize())).multiply(FLIP); w.scene.add(m); }
  // 출발선
  { const q = sample(0), m = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 1.86, 1.1), new THREE.MeshBasicMaterial({ map: canvasTex(128, (g, s) => { g.fillStyle = '#fff'; g.fillRect(0, 0, s, s); g.fillStyle = '#1b1b1e'; for (let i = 0; i < 16; i++) for (let k = 0; k < 2; k++) if ((i + k) % 2) g.fillRect(i * s / 16, k * s / 2, s / 16, s / 2); }) })); m.position.copy(q.p); m.position.y += .04; m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(q.t.x, q.t.z); w.scene.add(m); }

  // 차: 바퀴가 따로 있어 굴러가고 앞바퀴는 꺾인다
  const flameM = new THREE.MeshBasicMaterial({ color: 0xffa53d, transparent: true, opacity: .85, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false });
  const lampM = new THREE.MeshBasicMaterial({ map: canvasTex(64, (g, s) => { g.scale(.5, 1); const gr = g.createRadialGradient(s, s, 0, s, s, s); gr.addColorStop(0, 'rgb(255 236 180 / .7)'); gr.addColorStop(1, 'rgb(255 236 180 / 0)'); g.fillStyle = gr; g.fillRect(0, 0, s * 2, s); }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const car = (name: string) => {
    const g = new THREE.Group(), o = kit(name); o.position.set(0, 0, 0); g.add(o);
    const wheels: THREE.Object3D[] = [], front: THREE.Object3D[] = []; o.traverse((x) => { x.castShadow = true; if (x.name.includes('wheel')) { x.rotation.order = 'YXZ'; wheels.push(x); if (x.name.includes('front')) front.push(x); } });
    const lamp = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 6), lampM); lamp.rotation.x = -Math.PI / 2; lamp.rotation.z = Math.PI; lamp.position.set(0, .06, 4.4); g.add(lamp);
    w.scene.add(g); return { g, wheels, front, body: o.children.find((x) => x.name.includes('body'))! };
  };
  const me = { m: car('me'), s: 0, d: 0, v: 0, lap: 0, boost: 0 };
  const bots = ['red', 'green', 'purple'].map((n, i) => ({ m: car(n), s: .005 * (i + 1), d: [-2, 2, 0][i]!, v: 0, lap: 0, top: 49 + i * 2.5, ph: i * 2 }));
  const flames = [-.35, .35].map((x) => { const f = new THREE.Mesh(new THREE.ConeGeometry(.16, 1.1, 10), flameM); f.rotation.x = -Math.PI / 2; f.position.set(x, .4, -1.9); me.m.g.add(f); return f; });
  // 작은 지도: 트랙 모양 위에 차 네 대의 자리
  const map = document.createElement('canvas'); map.className = 'g3-map'; map.width = map.height = 168; map.setAttribute('aria-hidden', 'true'); w.el.append(map); const mg = map.getContext('2d')!;
  const lo = new THREE.Vector2(1e9, 1e9), hi = new THREE.Vector2(-1e9, -1e9); P.forEach((p) => { lo.min(new THREE.Vector2(p.x, p.z)); hi.max(new THREE.Vector2(p.x, p.z)); }); const mk = 140 / Math.max(hi.x - lo.x, hi.y - lo.y);
  const mx = (p: THREE.Vector3) => [84 + (p.x - (lo.x + hi.x) / 2) * mk, 84 + (p.z - (lo.y + hi.y) / 2) * mk] as const;
  const outline = new Path2D(); P.forEach((p, i) => { const [x, y] = mx(p); if (i) outline.lineTo(x, y); else outline.moveTo(x, y); }); outline.closePath(); let mapT = 0;
  const paintMap = () => { mg.clearRect(0, 0, 168, 168); mg.lineJoin = 'round'; mg.strokeStyle = 'rgb(20 16 26 / .55)'; mg.lineWidth = 13; mg.stroke(outline); mg.strokeStyle = '#fff'; mg.lineWidth = 6; mg.stroke(outline); [...bots.map((b, i) => [b.m.g, ['#e8503a', '#2f9e62', '#9a5cf0'][i]!, 6] as const), [me.m.g, '#ffc61a', 9] as const].forEach(([g, col, r]) => { const [x, y] = mx(g.position); mg.beginPath(); mg.arc(x, y, r, 0, 7); mg.fillStyle = col; mg.fill(); mg.strokeStyle = '#1b1b1e'; mg.lineWidth = 2; mg.stroke(); }); };
  const still = calm(), sparkAt = new THREE.Vector3(); let sparkT = 0, first = true;
  let t = -3, steer = 0, finished = false; // t<0: 출발 카운트다운
  // 조종: 누르고 있는 쪽으로
  let hold = 0;
  drag(c, w.cv, { down(x) { hold = x < .5 ? -1 : 1; }, move(dx, _dy, x) { hold = Math.abs(dx) > 12 ? Math.sign(dx) : x < .5 ? -1 : 1; }, up() { hold = 0; } });
  w.sun.color.set(0xffd2a0); w.sun.intensity = 2.6; const sc = w.sun.shadow.camera; sc.left = sc.bottom = -20; sc.right = sc.top = 20; sc.updateProjectionMatrix(); w.scene.add(w.sun.target);
  const place = (o: { m: ReturnType<typeof car>; s: number; d: number; v: number }, dt: number, turn = 0) => {
    const q = sample(o.s), { g, wheels, front, body } = o.m; g.position.copy(q.p).addScaledVector(q.side, o.d); g.position.y += .03;
    g.rotation.set(-Math.asin(q.t.y), Math.atan2(q.t.x, q.t.z) - turn * .16, 0, 'YXZ'); body.rotation.z = turn * .09; // 도는 쪽 반대로 차체가 기운다
    wheels.forEach((x) => { x.rotation.x += o.v * dt / .3; }); front.forEach((x) => { x.rotation.y = -turn * .4; }); return q;
  };
  const fmt = (x: number) => `${Math.floor(x / 60)}:${(x % 60).toFixed(1).padStart(4, '0')}`;
  let lastCount = 4;
  w.run((dt) => {
    t += dt;
    if (t < 0) { const n = Math.ceil(-t); if (n !== lastCount) { lastCount = n; w.msg(String(n)); c.sfx('tick'); } }
    else if (lastCount > 0) { lastCount = 0; w.msg('출발!'); c.sfx('go', 2); c.sfx('whoosh'); }
    const go = t >= 0 && !finished;
    // 내 차
    const input = (key('arrowleft', 'a') ? -1 : 0) + (key('arrowright', 'd') ? 1 : 0) || hold;
    steer += (input - steer) * Math.min(1, dt * 8);
    if (go) { const top = me.boost > 0 ? 72 : 55; me.v += (top - me.v) * dt * (me.v < top ? .55 : 2); me.boost = Math.max(0, me.boost - dt); }
    const q = sample(me.s);
    me.d += (steer * 9 - q.kurv * me.v * me.v * .55) * dt; // 원심력: 굽은 길에서 바깥으로 밀림
    if (Math.abs(me.d) > HALF - .9) { me.d = Math.sign(me.d) * (HALF - .9); if (me.v > 30) { me.v *= Math.pow(.25, dt); if ((sparkT -= dt) < 0) { sparkT = .09; sparkAt.copy(q.p).addScaledVector(q.side, Math.sign(me.d) * HALF); sparkAt.y += .5; w.burst(sparkAt, { n: 8, colors: [0xffe08a, 0xff9a3d], speed: 5, size: .16, life: .45 }); w.shake(.35); if (Math.random() < .4) c.sfx('hit'); } } }
    const prev = me.s; me.s += me.v * dt / L;
    if (Math.floor(me.s) > Math.floor(prev) && me.s > .5) { me.lap++; if (me.lap >= LAPS) { finished = true; const ft = t; const rank = 1 + bots.filter((b) => b.s > me.s).length; c.sfx(rank === 1 ? 'win' : 'correct'); w.burst(me.m.g.position.clone().addScaledVector(q.t, 9), { n: 120, colors: [0xffd23d, 0xff5fa8, 0x35e0d0, 0xffffff], speed: 7, size: .28, up: 1.4, life: 1.6, gravity: 6 }); w.msg(`${rank}등으로 들어왔어요`); window.setTimeout(() => c.end(Math.round(ft * 10) / 10, `${rank}등 · ${fmt(ft)}`), 900); } else { w.msg(`${me.lap + 1}바퀴째`); c.sfx('coin'); } }
    for (const b of BOOST) { const ds = ((me.s - b.s) % 1 + 1) % 1 * L; if (ds < 3 && Math.abs(me.d - b.d) < 1.3 && me.boost < 1.2) { me.boost = 1.5; me.v = Math.max(me.v, 62); c.sfx('power'); c.sfx('whoosh'); w.msg('가속!'); w.shake(.3); } }
    place(me, dt, steer);
    motor.set(finished ? me.v / 110 : t < 0 ? .12 : me.v / 72, me.boost > 0); if ((slip -= dt) < 0 && go && Math.abs(steer) > .85 && me.v > 45 && Math.abs(q.kurv) * me.v * me.v > 6) { slip = .3; c.sfx('skid'); } // 굽은 길에서 세게 꺾으면 바퀴가 미끄러지는 소리
    for (const f of flames) { f.visible = me.boost > 0; f.scale.setScalar(.8 + Math.random() * .5); }
    // 컴퓨터 차
    for (const b of bots) {
      if (go || finished) { b.v += (b.top + Math.sin(t * .7 + b.ph) * 4 - b.v) * dt * .5; }
      b.d += (Math.sin(t * .5 + b.ph) * 2.4 - b.d) * dt * .8; b.s += b.v * dt / L; place(b, dt, Math.cos(t * .5 + b.ph) * .4);
      // 부딪힘: 앞뒤 2.6m, 옆 1.5m 안이면 밀어냄
      const ds = (b.s - me.s) * L;
      if (Math.abs(ds) < 2.8 && Math.abs(b.d - me.d) < 1.5) { me.d += Math.sign(me.d - b.d || 1) * 3 * dt * 10; if (ds > 0) me.v *= .97; w.shake(.25); if (Math.random() < .25) { c.sfx('hit'); c.sfx('metal'); } }
    }
    // 카메라: 뒤에서 따라감
    const camQ = sample(me.s - 7 / L), camP = camQ.p.clone().addScaledVector(camQ.side, me.d * .8); camP.lerp(me.m.g.position.clone().addScaledVector(q.t, -7), .6); camP.y += 2.9;
    w.camera.position.lerp(camP, first ? 1 : Math.min(1, dt * 9)); first = false; const look = sample(me.s + 10 / L).p.clone().addScaledVector(q.side, me.d * .5); look.lerp(me.m.g.position, .45); look.y += .6; w.camera.lookAt(look);
    w.camera.fov += ((still ? 64 : 60 + (me.boost > 0 ? 10 : 0) + me.v * .08) - w.camera.fov) * Math.min(1, dt * 5); w.camera.updateProjectionMatrix();
    w.sun.target.position.copy(me.m.g.position); w.sun.position.copy(me.m.g.position).add(SUN); sunset.position.copy(w.camera.position).add(FAR);
    if ((mapT -= dt) < 0) { mapT = .1; paintMap(); }
    const rank = 1 + bots.filter((b) => b.s > me.s).length;
    w.stat(['바퀴', `${Math.min(LAPS, me.lap + 1)}/${LAPS}`], ['순위', `${rank}/4`], ['속도', Math.round(me.v * 3.6)], ['시간', fmt(Math.max(0, t))]);
  });
}
