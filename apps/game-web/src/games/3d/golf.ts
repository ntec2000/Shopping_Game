/**
 * 3D 미니 골프 6홀 (직접 만든 코드·모델). 공을 뒤로 끌었다 놓으면 반대쪽으로 친다(새총 방식).
 * 코스는 글자 지도: # 벽, . 잔디, S 출발, H 구멍, o 범퍼, ~ 모래(느려짐), > < ^ v 경사(그쪽으로 밀림).
 */
import { THREE, world, mat, canvasTex, drag, free } from './core.ts';
import type { GameCtx } from '../kit.ts';

const HOLES: { par: number; map: string[] }[] = [
  { par: 2, map: ['#######', '#..H..#', '#.....#', '#.....#', '#.....#', '#..S..#', '#######'] },
  { par: 3, map: ['#########', '#S......#', '#######.#', '#.......#', '#.#######', '#......H#', '#########'] },
  { par: 3, map: ['#########', '#...H...#', '#.o...o.#', '#...o...#', '#.o...o.#', '#.......#', '#...S...#', '#########'] },
  { par: 3, map: ['#########', '#S..~~~.#', '#...~~~.#', '#.......#', '#.~~~...#', '#.~~~..H#', '#########'] },
  { par: 3, map: ['#########', '#H......#', '#>>>>>>.#', '#.......#', '#.<<<<<<#', '#......S#', '#########'] },
  { par: 4, map: ['###########', '#S.#.....H#', '#..#.o#...#', '#..#..#.o.#', '#.....#...#', '#.o...#~~.#', '#.....#...#', '###########'] },
];
const R = 0.09; // 공 반지름 (칸 1m)

export function run(c: GameCtx) {
  const w = world(c, '3D 미니 골프', { aspect: 3 / 4, bg: 0x87b7e0, fog: [18, 40] });
  w.scene.background = new THREE.Color(0x9cc6ea);
  const grassTex = canvasTex(128, (g, s) => { g.fillStyle = '#3f9d4a'; g.fillRect(0, 0, s, s); g.fillStyle = '#48aa53'; for (let i = 0; i < 8; i++) g.fillRect(0, i * s / 8, s, s / 16); g.globalAlpha = .15; g.fillStyle = '#1f5e28'; for (let i = 0; i < 400; i++) g.fillRect(Math.random() * s, Math.random() * s, 1, 3); });
  const grassM = mat(0xffffff, { map: grassTex, rough: .95 }), sandM = mat(0xe3c98a, { rough: 1 }), slopeM = mat(0x5fb86a, { rough: .9 });
  const wallM = mat(0x8a5a34, { rough: .7 }), bumperM = mat(0xff5f55, { rough: .35, metal: .1 }), cupM = mat(0x111111);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat(0x2d6b35, { rough: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -.05; ground.receiveShadow = true; w.scene.add(ground);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), mat(0xffffff, { rough: .3 })); ball.castShadow = true; w.scene.add(ball);
  const flag = new THREE.Group(); { const pole = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .9, 8), mat(0xdddddd, { metal: .8 })); pole.position.y = .45; const cloth = new THREE.Mesh(new THREE.PlaneGeometry(.3, .18), mat(0xd8f34e)); (cloth.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; cloth.position.set(.15, .8, 0); flag.add(pole, cloth); flag.traverse((x) => { x.castShadow = true; }); }
  w.scene.add(flag);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(.06, .5, 12), new THREE.MeshBasicMaterial({ color: 0xd8f34e, transparent: true, opacity: .85 })); arrow.visible = false; w.scene.add(arrow);

  let hole = -1, map: string[] = [], group = new THREE.Group(), strokes = 0, total = 0, par = 0, busy = false, wasMoving = false;
  const pos = new THREE.Vector2(), vel = new THREE.Vector2(), cup = new THREE.Vector2(), start = new THREE.Vector2(), bumpers: THREE.Vector2[] = [];
  const at = (x: number, z: number) => map[Math.round(z)]?.[Math.round(x)] ?? '#';
  function load() {
    hole++; strokes = 0; busy = false; w.scene.remove(group); free(group); group = new THREE.Group(); bumpers.length = 0;
    ({ map, par } = HOLES[hole]!);
    const H = map.length, W = map[0]!.length;
    map.forEach((row, z) => [...row].forEach((ch, x) => {
      if (ch === '#') { const m = new THREE.Mesh(new THREE.BoxGeometry(1, .18, 1), wallM); m.position.set(x, .04, z); m.castShadow = m.receiveShadow = true; group.add(m); return; }
      const tile = new THREE.Mesh(new THREE.BoxGeometry(1, .1, 1), ch === '~' ? sandM : '<>^v'.includes(ch) ? slopeM : grassM); tile.position.set(x, -.05, z); tile.receiveShadow = true; group.add(tile);
      if ('<>^v'.includes(ch)) { const a = new THREE.Mesh(new THREE.ConeGeometry(.12, .3, 3), mat(0x2f7d39)); a.rotation.x = -Math.PI / 2; a.rotation.z = { '>': -Math.PI / 2, '<': Math.PI / 2, '^': 0, v: Math.PI }[ch as '<']; a.position.set(x, .005, z); a.scale.y = .2; group.add(a); }
      if (ch === 'o') { const b = new THREE.Mesh(new THREE.CylinderGeometry(.22, .22, .25, 24), bumperM); b.position.set(x, .12, z); b.castShadow = true; group.add(b); bumpers.push(new THREE.Vector2(x, z)); }
      if (ch === 'S') start.set(x, z);
      if (ch === 'H') { cup.set(x, z); const cm = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, .011, 24), cupM); cm.position.set(x, .001, z); group.add(cm); flag.position.set(x, 0, z); }
    }));
    w.scene.add(group); pos.copy(start); vel.set(0, 0);
    const cx = (W - 1) / 2, cz = (H - 1) / 2, span = Math.max(W, H * 1.1);
    w.camera.position.set(cx, span * .9, cz + span * .78); w.camera.lookAt(cx, 0, cz - .3);
    w.sun.position.set(cx + 5, 12, cz + 4); w.sun.target.position.set(cx, 0, cz); w.scene.add(w.sun.target);
    const sc = w.sun.shadow.camera; sc.left = sc.bottom = -span; sc.right = sc.top = span; sc.updateProjectionMatrix();
    w.msg(`${hole + 1}번 홀 · 기준 ${par}타`); paint(); c.sfx('popup');
  }
  const paint = () => w.stat(['홀', `${hole + 1}/${HOLES.length}`], ['타수', strokes], ['기준', par], ['합계', total + strokes]);
  const moving = () => vel.lengthSq() > 1e-4;
  // 새총: 끈 반대 방향으로 친다
  let aimV = new THREE.Vector2();
  drag(c, w.cv, {
    move(dx, dy) { if (moving() || busy) return; aimV.set(-dx, -dy).multiplyScalar(1 / 40); if (aimV.length() > 4) aimV.setLength(4); const a = Math.atan2(aimV.y, aimV.x); arrow.visible = aimV.length() > .3; arrow.position.set(pos.x + Math.cos(a) * .4, .1, pos.y + Math.sin(a) * .4); arrow.rotation.set(-Math.PI / 2, 0, -a - Math.PI / 2); arrow.scale.set(1, .5 + aimV.length() * .4, 1); },
    up() { arrow.visible = false; if (moving() || busy || aimV.length() < .3) return; vel.copy(aimV).multiplyScalar(1.6); aimV = new THREE.Vector2(); strokes++; paint(); c.sfx('hit'); },
  });
  function collide() {
    const cx = Math.round(pos.x), cz = Math.round(pos.y);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (at(cx + dx, cz + dz) !== '#') continue;
      const nx = Math.max(cx + dx - .5, Math.min(pos.x, cx + dx + .5)), nz = Math.max(cz + dz - .5, Math.min(pos.y, cz + dz + .5));
      const ox = pos.x - nx, oz = pos.y - nz, d = Math.hypot(ox, oz);
      if (d < R && d > 1e-6) { pos.x += ox / d * (R - d); pos.y += oz / d * (R - d); const vn = (vel.x * ox + vel.y * oz) / d; if (vn < 0) { vel.x -= 1.75 * vn * ox / d; vel.y -= 1.75 * vn * oz / d; c.sfx('tap'); } }
    }
    for (const b of bumpers) { const ox = pos.x - b.x, oz = pos.y - b.y, d = Math.hypot(ox, oz); if (d < R + .22) { pos.x = b.x + ox / d * (R + .22); pos.y = b.y + oz / d * (R + .22); const vn = (vel.x * ox + vel.y * oz) / d; if (vn < 0) { vel.x -= 2.1 * vn * ox / d; vel.y -= 2.1 * vn * oz / d; c.sfx('combo'); } } }
  }
  load();
  w.run((dt) => {
    if (moving()) {
      const steps = Math.ceil(vel.length() * dt / .05) || 1;
      for (let i = 0; i < steps; i++) {
        const h = dt / steps, ch = at(pos.x, pos.y);
        if (ch === '>') vel.x += 2.2 * h; else if (ch === '<') vel.x -= 2.2 * h; else if (ch === '^') vel.y -= 2.2 * h; else if (ch === 'v') vel.y += 2.2 * h;
        vel.multiplyScalar(Math.pow(ch === '~' ? .05 : .45, h)); if (vel.length() < .08 && !'<>^v'.includes(ch)) vel.set(0, 0);
        pos.addScaledVector(vel, h); collide();
        const dc = pos.distanceTo(cup);
        if (dc < .12 && vel.length() < 3.2) { // 구멍 안으로
          vel.set(0, 0); pos.copy(cup); total += strokes; const diff = strokes - par;
          w.msg(strokes === 1 ? '홀인원!' : diff <= -1 ? '버디!' : diff === 0 ? '파' : `+${diff}`); c.sfx(strokes === 1 || diff < 0 ? 'win' : 'correct');
          if (hole === HOLES.length - 1) { paint(); c.end(total, `${total}타 (기준 ${HOLES.reduce((a, x) => a + x.par, 0)}타)`); return false; }
          busy = true; window.setTimeout(load, 900); break;
        }
      }
    }
    if (wasMoving && !moving() && !busy && strokes >= 8) { // 8타까지 못 넣으면 10타로 적고 다음 홀
      total += 10; busy = true; w.msg('8타 넘음 · 다음 홀'); c.sfx('wrong');
      if (hole === HOLES.length - 1) { c.end(total, `${total}타`); return false; } window.setTimeout(load, 900);
    }
    wasMoving = moving();
    ball.position.set(pos.x, R - (pos.distanceTo(cup) < .01 ? .12 : 0), pos.y); ball.rotation.x += vel.y * dt / R; ball.rotation.z -= vel.x * dt / R;
    flag.position.y = pos.distanceTo(cup) < .3 ? Math.min(.6, flag.position.y + dt * 2) : 0;
  });
}
