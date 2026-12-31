/**
 * 3D 미니 골프 6홀 (나무·깃발·집은 Kenney 모델 CC0, models/golf.glb). 공을 뒤로 끌었다 놓으면 반대쪽으로 친다(새총 방식).
 * 코스는 글자 지도: # 벽, . 잔디, S 출발, H 구멍, o 범퍼, ~ 모래(느려짐), > < ^ v 경사(그쪽으로 밀림).
 */
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { THREE, world, mat, canvasTex, drag, models, scatter, calm } from './core.ts';
import kitUrl from './models/golf.glb?url';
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

export async function run(c: GameCtx) {
  let gone = false; c.onDispose(() => { gone = true; });
  const kit = await models(kitUrl); if (gone) return;
  const w = world(c, '3D 미니 골프', { aspect: 3 / 4, bg: 0x8fd07a, fov: 42, env: .4 });
  w.sun.color.set(0xfff3d6); w.sun.intensity = 2.7;
  const grassTex = canvasTex(128, (g, s) => { g.fillStyle = '#3f9d4a'; g.fillRect(0, 0, s, s); g.fillStyle = '#48aa53'; for (let i = 0; i < 8; i++) g.fillRect(0, i * s / 8, s, s / 16); g.globalAlpha = .15; g.fillStyle = '#1f5e28'; for (let i = 0; i < 400; i++) g.fillRect(Math.random() * s, Math.random() * s, 1, 3); });
  const grassM = mat(0xffffff, { map: grassTex, rough: .95 }), sandM = mat(0xe3c98a, { rough: 1 }), slopeM = mat(0x5fb86a, { rough: .9 });
  const wallM = mat(0xc98d52, { rough: .6 }), bumperM = mat(0xff5f55, { rough: .35, metal: .1 }), cupM = mat(0x111111);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(120, 40), mat(0x5fb257, { rough: 1 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -.16; ground.receiveShadow = true; w.scene.add(ground);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 16), mat(0xffffff, { rough: .3 })); ball.castShadow = true; w.scene.add(ball);
  const flag = kit('flag'); flag.rotation.y = Math.PI / 2; flag.scale.setScalar(.72); flag.traverse((x) => { x.castShadow = true; }); w.scene.add(flag);
  const deco = new THREE.Group(); w.scene.add(deco); // 둘레 나무와 집
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(.045, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, toneMapped: false }), 9); dots.count = 0; dots.frustumCulled = false; w.scene.add(dots);
  const tileG = new THREE.BoxGeometry(1, .1, 1), wallG = new RoundedBoxGeometry(1, .34, 1, 2, .07), bumpG = new THREE.CylinderGeometry(.22, .24, .26, 28), capG = new THREE.TorusGeometry(.19, .035, 10, 28).rotateX(Math.PI / 2), capM = mat(0xffffff, { rough: .3 });
  const m4 = new THREE.Matrix4();
  const many = (g: THREE.BufferGeometry, m: THREE.Material, at: [number, number, number][], cast = false) => { if (!at.length) return; const im = new THREE.InstancedMesh(g, m, at.length); at.forEach((p, k) => im.setMatrixAt(k, m4.makeTranslation(...p))); im.castShadow = cast; im.receiveShadow = true; group.add(im); };
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(.06, .5, 12), new THREE.MeshBasicMaterial({ color: 0xd8f34e, transparent: true, opacity: .85 })); arrow.visible = false; w.scene.add(arrow);

  const chevG = new THREE.ShapeGeometry(new THREE.Shape([[-.26, -.1], [0, .14], [.26, -.1], [.26, .04], [0, .28], [-.26, .04]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2), chevM = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .75 });
  const cupG = new THREE.CircleGeometry(.13, 28).rotateX(-Math.PI / 2), ringG = new THREE.RingGeometry(.13, .155, 28).rotateX(-Math.PI / 2), slopes: THREE.Object3D[] = [], still = calm();
  let hole = -1, map: string[] = [], group = new THREE.Group(), strokes = 0, total = 0, par = 0, busy = false, wasMoving = false;
  const camAt = new THREE.Vector3(), camTo = new THREE.Vector3(), boom = new THREE.Vector3();
  const pos = new THREE.Vector2(), vel = new THREE.Vector2(), cup = new THREE.Vector2(), start = new THREE.Vector2(), bumpers: THREE.Vector2[] = [];
  const at = (x: number, z: number) => map[Math.round(z)]?.[Math.round(x)] ?? '#';
  function load() {
    hole++; strokes = 0; busy = false; w.scene.remove(group); group.traverse((x) => (x as THREE.InstancedMesh).isInstancedMesh && (x as THREE.InstancedMesh).dispose()); slopes.length = 0; group = new THREE.Group(); bumpers.length = 0;
    ({ map, par } = HOLES[hole]!);
    const H = map.length, W = map[0]!.length;
    // 같은 모양끼리 모아 한 번에 그린다 (전에는 칸마다 따로 그려 100번 넘게 그렸다)
    const walls: [number, number, number][] = [], lawn: typeof walls = [], sand: typeof walls = [], slope: typeof walls = [], posts: typeof walls = [], caps: typeof walls = [];
    map.forEach((row, z) => [...row].forEach((ch, x) => {
      if (ch === '#') { walls.push([x, .04, z]); return; }
      (ch === '~' ? sand : '<>^v'.includes(ch) ? slope : lawn).push([x, -.05, z]);
      if ('<>^v'.includes(ch)) { const a = new THREE.Mesh(chevG, chevM); a.rotation.y = { '>': -Math.PI / 2, '<': Math.PI / 2, '^': 0, v: Math.PI }[ch as '<']; a.position.set(x, .006, z); group.add(a); slopes.push(a); }
      if (ch === 'o') { posts.push([x, .13, z]); caps.push([x, .26, z]); bumpers.push(new THREE.Vector2(x, z)); }
      if (ch === 'S') start.set(x, z);
      if (ch === 'H') { cup.set(x, z); const cm = new THREE.Mesh(cupG, cupM), ring = new THREE.Mesh(ringG, capM); cm.position.set(x, .003, z); ring.position.set(x, .005, z); group.add(cm, ring); flag.position.set(x, 0, z); }
    }));
    many(tileG, grassM, lawn); many(tileG, sandM, sand); many(tileG, slopeM, slope); many(wallG, wallM, walls, true); many(bumpG, bumperM, posts, true); many(capG, capM, caps);
    // 둘레 나무와 집 (홀마다 자리가 조금씩 다름)
    deco.traverse((x) => (x as THREE.InstancedMesh).isInstancedMesh && (x as THREE.InstancedMesh).dispose()); deco.clear(); let sd = 11 + hole * 7; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647;
    const trees = Array.from({ length: 34 }, () => { const side = rnd(), s = 1.7 + rnd() * 1.3; return side < .36 ? { x: -2 - rnd() * 5, z: rnd() * (H + 4) - 4, s, r: rnd() * 6 } : side < .72 ? { x: W + 1 + rnd() * 5, z: rnd() * (H + 4) - 4, s, r: rnd() * 6 } : { x: rnd() * (W + 12) - 6, z: -3 - rnd() * 7, s: s * 1.3, r: rnd() * 6 }; }).map((t) => ({ ...t, y: -.16 }));
    deco.add(scatter(kit('trees'), trees, true), scatter(kit('house'), [{ x: hole % 2 ? -2.6 : W + 1.6, y: -.16, z: -4.5, s: 2.6, r: hole % 2 ? .5 : -.5 }], true));
    w.scene.add(group); pos.copy(start); vel.set(0, 0);
    const cx = (W - 1) / 2, cz = (H - 1) / 2, span = Math.max(W, H * 1.1);
    camAt.set(cx, span * 1.18, cz + span * 1.2); camTo.set(cx, 0, cz - span * .1); if (!hole || still) w.camera.position.copy(camAt); w.camera.lookAt(camTo);
    w.sun.position.set(cx + 5, 12, cz + 4); w.sun.target.position.set(cx, 0, cz); w.scene.add(w.sun.target);
    const sc = w.sun.shadow.camera; sc.left = sc.bottom = -span; sc.right = sc.top = span; sc.updateProjectionMatrix();
    w.msg(`${hole + 1}번 홀 · 기준 ${par}타`); paint(); c.sfx('popup');
  }
  const paint = () => w.stat(['홀', `${hole + 1}/${HOLES.length}`], ['타수', strokes], ['기준', par], ['합계', total + strokes]);
  const moving = () => vel.lengthSq() > 1e-4;
  // 새총: 끈 반대 방향으로 친다
  let aimV = new THREE.Vector2(), clock = 0;
  drag(c, w.cv, {
    move(dx, dy) { if (moving() || busy) return; aimV.set(-dx, -dy).multiplyScalar(1 / 40); if (aimV.length() > 4) aimV.setLength(4); const a = Math.atan2(aimV.y, aimV.x); const on = aimV.length() > .3; arrow.visible = on; dots.count = on ? Math.ceil(aimV.length() / 4 * 9) : 0; for (let k = 0; k < dots.count; k++) dots.setMatrixAt(k, m4.makeTranslation(pos.x + Math.cos(a) * (.8 + k * .22), .02, pos.y + Math.sin(a) * (.8 + k * .22))); dots.instanceMatrix.needsUpdate = true; arrow.position.set(pos.x + Math.cos(a) * .4, .1, pos.y + Math.sin(a) * .4); arrow.rotation.set(-Math.PI / 2, 0, -a - Math.PI / 2); arrow.scale.set(1, .5 + aimV.length() * .4, 1); },
    up() { arrow.visible = false; dots.count = 0; if (moving() || busy || aimV.length() < .3) return; vel.copy(aimV).multiplyScalar(1.6); aimV = new THREE.Vector2(); strokes++; paint(); c.sfx('hit'); },
  });
  function collide() {
    const cx = Math.round(pos.x), cz = Math.round(pos.y);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (at(cx + dx, cz + dz) !== '#') continue;
      const nx = Math.max(cx + dx - .5, Math.min(pos.x, cx + dx + .5)), nz = Math.max(cz + dz - .5, Math.min(pos.y, cz + dz + .5));
      const ox = pos.x - nx, oz = pos.y - nz, d = Math.hypot(ox, oz);
      if (d < R && d > 1e-6) { pos.x += ox / d * (R - d); pos.y += oz / d * (R - d); const vn = (vel.x * ox + vel.y * oz) / d; if (vn < 0) { vel.x -= 1.75 * vn * ox / d; vel.y -= 1.75 * vn * oz / d; c.sfx('tap'); } }
    }
    for (const b of bumpers) { const ox = pos.x - b.x, oz = pos.y - b.y, d = Math.hypot(ox, oz); if (d < R + .22) { pos.x = b.x + ox / d * (R + .22); pos.y = b.y + oz / d * (R + .22); const vn = (vel.x * ox + vel.y * oz) / d; if (vn < 0) { vel.x -= 2.1 * vn * ox / d; vel.y -= 2.1 * vn * oz / d; c.sfx('combo'); w.burst(boom.set(b.x, .3, b.y), { n: 12, colors: [0xff5f55, 0xffffff], speed: 2, size: .09, life: .5 }); } } }
  }
  load();
  w.run((dt) => {
    clock += dt; w.camera.position.lerp(camAt, Math.min(1, dt * 4)); w.camera.lookAt(camTo);
    if (!still) slopes.forEach((o) => { o.scale.setScalar(.9 + Math.sin(clock * 5) * .1); });
    if (moving()) {
      const steps = Math.ceil(vel.length() * dt / .05) || 1;
      for (let i = 0; i < steps; i++) {
        const h = dt / steps, ch = at(pos.x, pos.y);
        if (ch === '>') vel.x += 2.2 * h; else if (ch === '<') vel.x -= 2.2 * h; else if (ch === '^') vel.y -= 2.2 * h; else if (ch === 'v') vel.y += 2.2 * h;
        vel.multiplyScalar(Math.pow(ch === '~' ? .05 : .45, h)); if (vel.length() < .08 && !'<>^v'.includes(ch)) vel.set(0, 0);
        pos.addScaledVector(vel, h); collide();
        const dc = pos.distanceTo(cup);
        if (dc < .12 && vel.length() < 3.2) { // 구멍 안으로
          vel.set(0, 0); pos.copy(cup); w.burst(boom.set(cup.x, .1, cup.y), { n: strokes <= par ? 70 : 24, colors: [0xffd23d, 0xff5f55, 0xd8f34e, 0xffffff], speed: 3, size: .12, up: 1.6, life: 1.3, gravity: 6 }); total += strokes; const diff = strokes - par;
          w.msg(strokes === 1 ? '홀인원!' : diff <= -1 ? '버디!' : diff === 0 ? '파' : `+${diff}`); c.sfx(strokes === 1 || diff < 0 ? 'win' : 'correct'); if (strokes > 1 && diff === 0) c.sfx('cheer');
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
