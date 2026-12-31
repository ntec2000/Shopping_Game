/**
 * 3D 다트 (직접 만든 코드·모델). 조준점이 살짝 흔들리고, 눌렀다 떼면 다트가 날아가 꽂힌다.
 * 8라운드 × 3발, 점수를 더하는 '카운트 업' 방식. 판 점수는 표준 규격 비율(rules.ts dartScore).
 */
import { APP_FONT } from '../../ui/font.ts';
import { THREE, world, mat, box, canvasTex, drag, calm } from './core.ts';
import { dartScore, DART_ORDER } from './rules.ts';
import type { GameCtx } from '../kit.ts';

const ROUNDS = 8, BOARD_R = 0.34; // 판 반지름(m, 더블 바깥)

export function run(c: GameCtx) {
  const w = world(c, '3D 다트 판', { aspect: 3 / 4, bg: 0x1a120d, fov: 40, env: .22 });
  // 판 그림 (캔버스)
  const S = 1024, tex = canvasTex(S, (g) => {
    const cx = S / 2, R = S * .5 * 170 / 225, rr = (v: number) => R * v / 170;
    g.fillStyle = '#121212'; g.fillRect(0, 0, S, S);
    const ring = (r0: number, r1: number, cols: [string, string]) => DART_ORDER.forEach((_, i) => { const a0 = (-90 - 9 + i * 18) * Math.PI / 180, a1 = a0 + 18 * Math.PI / 180; g.beginPath(); g.arc(cx, cx, rr(r1), a0, a1); g.arc(cx, cx, rr(r0), a1, a0, true); g.closePath(); g.fillStyle = cols[i % 2]!; g.fill(); });
    ring(107, 162, ['#141414', '#efe6cf']); ring(15.9, 99, ['#141414', '#efe6cf']);
    ring(162, 170, ['#d22b2b', '#1e8a4c']); ring(99, 107, ['#d22b2b', '#1e8a4c']);
    g.fillStyle = '#1e8a4c'; g.beginPath(); g.arc(cx, cx, rr(15.9), 0, 7); g.fill(); g.fillStyle = '#d22b2b'; g.beginPath(); g.arc(cx, cx, rr(6.35), 0, 7); g.fill();
    g.strokeStyle = '#b9b9b9'; g.lineWidth = 2; DART_ORDER.forEach((_, i) => { const a = (-90 - 9 + i * 18) * Math.PI / 180; g.beginPath(); g.moveTo(cx + Math.cos(a) * rr(15.9), cx + Math.sin(a) * rr(15.9)); g.lineTo(cx + Math.cos(a) * rr(170), cx + Math.sin(a) * rr(170)); g.stroke(); });
    [6.35, 15.9, 99, 107, 162, 170].forEach((v) => { g.beginPath(); g.arc(cx, cx, rr(v), 0, 7); g.stroke(); });
    g.fillStyle = '#f2f2f2'; g.font = `bold ${S * .05}px ${APP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    DART_ORDER.forEach((n, i) => { const a = (-90 + i * 18) * Math.PI / 180; g.fillText(String(n), cx + Math.cos(a) * rr(196), cx + Math.sin(a) * rr(196)); });
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.center.set(.5, .5); tex.rotation = Math.PI / 2; // 원기둥 뚜껑 UV 방향 보정: 20이 위로
  const boardR = BOARD_R * 225 / 170;
  const board = new THREE.Mesh(new THREE.CylinderGeometry(boardR, boardR, .04, 64), [mat(0x2a2a2a), mat(0xffffff, { map: tex, rough: .8 }), mat(0x2a2a2a)]);
  board.rotation.x = Math.PI / 2; board.position.set(0, 1.73, 0); board.castShadow = true; w.scene.add(board);
  // 펍 벽: 나무 판자, 벽 보호 고리, 둥근 조명, 점수 칠판
  const plank = canvasTex(512, (g, s) => { for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(${20 + i * 5 % 7} 42% ${23 + i * 29 % 8}%)`; g.fillRect(i * s / 8, 0, s / 8, s); g.fillStyle = 'rgb(0 0 0 / .45)'; g.fillRect(i * s / 8, 0, 3, s); } g.fillStyle = 'rgb(20 8 0 / .13)'; for (let i = 0; i < 420; i++) g.fillRect(Math.random() * s, Math.random() * s, 2, 30 + Math.random() * 90); }); plank.repeat.set(2, 1.6);
  w.scene.add(box(3.6, 3, .05, mat(0xffffff, { map: plank, rough: .6 }), 0, 1.6, -.05, false));
  const guard = new THREE.Mesh(new THREE.TorusGeometry(boardR + .065, .07, 18, 64), mat(0x7d1f1a, { rough: .75 })); guard.position.set(0, 1.73, 0); guard.scale.z = .6; guard.castShadow = guard.receiveShadow = true; w.scene.add(guard);
  const ringLight = new THREE.Mesh(new THREE.TorusGeometry(boardR + .17, .012, 10, 72), new THREE.MeshBasicMaterial({ color: 0xffe2ae, toneMapped: false })); ringLight.position.set(0, 1.73, .1); w.scene.add(ringLight);
  const glow = new THREE.PointLight(0xffd9a0, .5, 2.2); glow.position.set(0, 1.73, .55); w.scene.add(glow);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), mat(0x1c1c22)); floor.rotation.x = -Math.PI / 2; floor.position.z = 1.5; floor.receiveShadow = true; w.scene.add(floor);
  const spot = new THREE.SpotLight(0xfff1d8, 17, 6, .45, .4); spot.position.set(0, 3.2, 1.6); spot.target = board; spot.castShadow = true; w.scene.add(spot);
  const eye = new THREE.Vector3(.42, 1.98, 2.3), near = new THREE.Vector3(), look = new THREE.Vector3(0, 1.73, 0), lookTo = look.clone(), still = calm(); w.camera.position.copy(eye); w.camera.lookAt(look); let zoom = 0; // 살짝 비스듬히 봐야 꽂힌 다트가 보인다

  // 다트 모델
  const dartGeo = (() => { const gp = new THREE.Group(); const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.0075, .0075, .06, 12), mat(0xc0c4cc, { metal: .9, rough: .25 })); barrel.rotation.x = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(.0025, .03, 8), mat(0xdddddd, { metal: 1, rough: .2 })); tip.rotation.x = -Math.PI / 2; tip.position.z = -.045;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.003, .003, .05, 8), mat(0x1b1b1e)); shaft.rotation.x = Math.PI / 2; shaft.position.z = .055;
    const fl = mat(0xd8f34e, { rough: .6 }); fl.side = THREE.DoubleSide; for (let i = 0; i < 2; i++) { const f = new THREE.Mesh(new THREE.PlaneGeometry(.05, .045), fl); f.position.z = .075; f.rotation.set(0, Math.PI / 2, i * Math.PI / 2); f.rotation.order = 'ZYX'; gp.add(f); }
    gp.add(barrel, tip, shaft); return gp; })();
  const aim = new THREE.Mesh(new THREE.RingGeometry(.012, .018, 24), new THREE.MeshBasicMaterial({ color: 0xd8f34e })); aim.position.z = .03; w.scene.add(aim);

  let round = 1, shot = 0, total = 0, t = 0, flying: { d: THREE.Group; from: THREE.Vector3; to: THREE.Vector3; k: number; x: number; y: number } | null = null, roundScore = 0;
  const stuck: THREE.Group[] = [];
  let ox = 0, oy = 0; // 끌어서 옮긴 조준 위치
  const paint = () => w.stat(['라운드', `${round}/${ROUNDS}`], ['다트', `${3 - shot}발`], ['이번', roundScore], ['합계', total]);
  paint(); w.msg('끌어서 조준하고, 손을 떼면 던져요');
  let sx = 0, sy = 0;
  drag(c, w.cv, {
    down() { sx = ox; sy = oy; },
    move(dx, dy) { ox = Math.max(-1.2, Math.min(1.2, sx + dx / 220)); oy = Math.max(-1.2, Math.min(1.2, sy - dy / 220)); },
    up(dx, dy) { if (flying || Math.hypot(dx, dy) > 260) return; throwDart(); },
  });
  function throwDart() {
    const x = aim.position.x, y = aim.position.y - board.position.y;
    const d = dartGeo.clone(); d.scale.setScalar(1.8); d.traverse((o) => { o.castShadow = true; }); w.scene.add(d);
    flying = { d, from: new THREE.Vector3(x * .3 + .1, 1.45, 1.9), to: new THREE.Vector3(x, board.position.y + y, .045), k: 0, x, y }; c.sfx('whoosh');
  }
  w.run((dt) => {
    t += dt; zoom -= dt;
    // 꽂히면 잠깐 다가가 보여 준다
    const close = zoom > 0 && !still; if (!close) lookTo.set(0, 1.73, 0); near.copy(eye); if (close) near.lerp(lookTo, .28); w.camera.position.lerp(near, Math.min(1, dt * 7)); look.lerp(lookTo, Math.min(1, dt * 7)); w.camera.lookAt(look);
    // 흔들림: 라운드가 갈수록 조금 더
    const sway = .02 + round * .004;
    aim.position.set(ox * BOARD_R + Math.sin(t * 1.7) * sway + Math.sin(t * 3.1) * sway * .4, board.position.y + oy * BOARD_R + Math.cos(t * 1.3) * sway, .03);
    if (flying) {
      const f = flying; f.k = Math.min(1, f.k + dt * 3.2);
      const p = f.from.clone().lerp(f.to, f.k); p.y += Math.sin(f.k * Math.PI) * .12; f.d.position.copy(p); f.d.lookAt(p.x - (f.to.x - f.from.x) * .1, p.y + Math.cos(f.k * Math.PI) * .05, p.z + 1); // +z가 뒤(날개), 촉은 -z
      if (f.k >= 1) {
        const r = dartScore(f.x / BOARD_R, f.y / BOARD_R); f.d.position.z = .115; f.d.rotation.set(-.12, 0, 0); zoom = .75; lookTo.set(f.x * .6, board.position.y + f.y * .6, 0); w.shake(.12); if (r.score >= 25) w.burst(f.d.position, { n: r.score >= 50 ? 50 : 22, colors: [0xffd23d, 0xd8f34e, 0xffffff], speed: .9, size: .022, life: .7, gravity: 2 }); stuck.push(f.d); flying = null;
        total += r.score; roundScore += r.score; shot++; w.msg(r.score ? `${r.label} · ${r.score}점` : '빗나감'); c.sfx('wood'); if (r.score >= 50) c.sfx('cheer'); c.sfx(r.score >= 50 ? 'combo' : r.score >= 30 ? 'correct' : r.score ? 'hit' : 'wrong');
        if (shot === 3) {
          if (round === ROUNDS) { paint(); c.end(total, `${total}점`); return false; }
          window.setTimeout(() => { stuck.splice(0).forEach((x) => w.scene.remove(x)); }, 700); round++; shot = 0; roundScore = 0;
        }
        paint();
      }
    }
  });
}
