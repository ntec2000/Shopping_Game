/** 종이학 편대 화면: 모눈종이 위에서 접은 종이들이 난다. 그림은 모두 캔버스 도형 */
import { h, prefersReducedMotion, tr } from '../../ui/dom.ts';
import { canvas, loop, type GameCtx } from '../kit.ts';
import { isGameKeyboardTarget, normalizeGameKey } from '../keyboard.ts';
import { APP_FONT } from '../../ui/font.ts';
import { FOLD, FOLD2, GRID, INK, LIME, LIME2, PAPER, RED } from './palette.ts';
import { board, intro } from './ui.ts';
import { Crane, H, PLANE_Y, W, type Kind } from './crane-rules.ts';

type G2 = CanvasRenderingContext2D;

function poly(g: G2, fill: string, pts: number[]) { g.beginPath(); g.moveTo(pts[0]!, pts[1]!); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i]!, pts[i + 1]!); g.closePath(); g.fillStyle = fill; g.fill(); g.stroke(); }
/** 접은 종이 하나. 머리가 오른쪽(+x)을 본다. flap은 날개 접힘(-1~1) */
function paper(g: G2, kind: Kind | 'me', flap: number) {
  g.lineWidth = 1.3; g.strokeStyle = INK; g.lineJoin = 'round';
  if (kind === 'me' || kind === 1) { // 종이비행기
    const [a, b, k] = kind === 'me' ? [LIME, LIME2, 1.35] : [PAPER, FOLD, 1];
    poly(g, a, [14 * k, 0, -10 * k, -11 * k, -6 * k, -2 * k]); poly(g, a, [14 * k, 0, -10 * k, 11 * k, -6 * k, 2 * k]); poly(g, b, [14 * k, 0, -6 * k, -2 * k, -9 * k, 0, -6 * k, 2 * k]);
    return;
  }
  const big = kind === 2, k = big ? 1.12 : 1, a = big ? LIME : PAPER, b = big ? LIME2 : FOLD, w = (12 + flap * 3) * k;
  // 위에서 본 학: 넓은 날개(앞쪽 밝은 면, 뒤쪽 접힌 면), 뾰족한 꼬리, 길게 뻗다 꺾인 목
  poly(g, big ? LIME2 : FOLD2, [-6 * k, -3 * k, -19 * k, 0, -6 * k, 3 * k]);
  for (const d of [-1, 1]) { poly(g, a, [7 * k, 0, 3 * k, d * w, -5 * k, d * (w + 5), -2 * k, 0]); poly(g, b, [-2 * k, 0, -5 * k, d * (w + 5), -9 * k, d * w * .55, -8 * k, 0]); }
  poly(g, a, [6 * k, -2.5 * k, 21 * k, -1.2 * k, 19 * k, 5 * k, 16 * k, 1 * k, 6 * k, 2.5 * k]);
}
function star(g: G2, x: number, y: number, r: number) {
  const p: number[] = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * .55 : r; p.push(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  g.lineWidth = 1.5; g.strokeStyle = INK; poly(g, LIME, p);
}
const put = (g: G2, x: number, y: number, dir: number, f: () => void) => { g.save(); g.translate(x, y); g.rotate(dir); f(); g.restore(); };

export function crane(c: GameCtx) {
  const { cv, g } = canvas(320, 150, '종이학 그림'); cv.classList.add('ark-cover');
  g.fillStyle = PAPER; g.fillRect(0, 0, 320, 150); grid(g, 150, 0);
  for (let i = 0; i < 6; i++) put(g, 50 + i * 44, 46 + Math.sin(i * 1.1) * 14, Math.PI / 2 + Math.cos(i * 1.1) * .3, () => { g.scale(1.25, 1.25); paper(g, i === 2 || i === 3 ? 2 : i % 2 ? 1 : 0, Math.sin(i)); });
  put(g, 160, 118, -Math.PI / 2, () => paper(g, 'me', 0));
  intro(c, cv, ['좌우로 밀어 움직여요. 쏘기는 저절로 돼요', '내려오는 학을 맞히면 점수가 두 배예요', '연두색 대장 학이 떨어뜨린 별을 받으면 여러 발이 나가요'], () => fly(c));
}
function grid(g: G2, hgt: number, off: number) {
  g.strokeStyle = GRID; g.lineWidth = 1; g.beginPath();
  for (let x = 10; x < W; x += 20) { g.moveTo(x + .5, 0); g.lineTo(x + .5, hgt); }
  for (let y = off % 20; y < hgt; y += 20) { g.moveTo(0, y + .5); g.lineTo(W, y + .5); }
  g.stroke();
}

function fly(c: GameCtx) {
  const s = new Crane(), { cv, g } = canvas(W, H, '게임 화면'), hud = board(['점수', '라운드', '남은 비행기']), calm = prefersReducedMotion();
  cv.classList.add('ark-cv');
  const bits: { x: number; y: number; vx: number; vy: number; a: number; life: number; color: string }[] = [], words: { t: string; y: number; life: number; big: boolean; x: number }[] = [];
  let off = 0, done = false, tilt = 0, last = s.x, from: { id: number; x: number; at: number } | null = null; const held = new Set<string>();
  // 손가락이 비행기를 가리지 않게, 누른 곳이 아니라 민 만큼 움직인다
  const px = (e: PointerEvent) => e.clientX * W / cv.getBoundingClientRect().width;
  cv.addEventListener('pointerdown', (e) => { if (!e.isPrimary) return; try { cv.setPointerCapture(e.pointerId); } catch { /* 없어도 된다 */ } from = { id: e.pointerId, x: px(e), at: s.x }; });
  cv.addEventListener('pointermove', (e) => { if (from?.id !== e.pointerId) return; const x = px(e), to = from.at + (x - from.x) * 1.25; s.move(to); if (s.x !== to) from = { id: e.pointerId, x, at: s.x }; });
  const up = () => { from = null; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  const key = (e: KeyboardEvent) => { if (!isGameKeyboardTarget(e.target)) return; const k = normalizeGameKey(e.key), d = k === 'ArrowLeft' || k === 'a' ? 'l' : k === 'ArrowRight' || k === 'd' ? 'r' : ''; if (!d) return; e.preventDefault(); if (e.type === 'keydown') held.add(d); else held.delete(d); };
  const clear = () => held.clear();
  window.addEventListener('keydown', key); window.addEventListener('keyup', key); window.addEventListener('blur', clear);
  c.onDispose(() => { window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); window.removeEventListener('blur', clear); });

  const scrap = (x: number, y: number, n: number, color: string) => { for (let i = 0; i < (calm ? 3 : n); i++) bits.push({ x, y, vx: (Math.random() - .5) * 190, vy: (Math.random() - .7) * 170, a: Math.random() * 6, life: .7, color }); };
  const say = (t: string, x: number, y: number, big = false) => words.push({ t: tr(t), x, y, life: big ? 1.3 : .6, big });
  const hear = () => {
    for (const e of s.events) {
      if (e.type === 'hit') { scrap(e.x, e.y, 3, LIME); c.sfx('tick'); }
      else if (e.type === 'down') { scrap(e.x, e.y, 9, e.kind === 2 ? LIME : PAPER); c.sfx('hit'); }
      else if (e.type === 'hurt') { scrap(e.x, e.y, 16, LIME); c.sfx('boom'); }
      else if (e.type === 'power') { say('여러 발!', e.x, e.y - 30); c.sfx('combo'); }
      else if (e.type === 'wave') { say(s.bonus ? '보너스 판' : `${s.wave}번째 판`, W / 2, H / 2, true); c.sfx('whoosh'); }
      else if (e.type === 'perfect') { say('모두 맞혔어요 +1000', W / 2, H / 2 + 34, true); c.sfx('win'); }
    }
    s.events.length = 0;
  };
  const draw = () => {
    g.fillStyle = PAPER; g.fillRect(0, 0, W, H); grid(g, H, off);
    for (const d of s.shots) { g.fillStyle = INK; g.fillRect(d.x - 1.5, d.y - 7, 3, 12); }
    for (const f of s.foes) if (f.state !== 'wait') put(g, f.x, f.y, f.dir, () => { if (f.hit) g.scale(1.2, 1.2); paper(g, f.kind, Math.sin(s.time * 9 + f.col)); });
    for (const d of s.darts) put(g, d.x, d.y, Math.atan2(d.vy, d.vx), () => { g.strokeStyle = INK; g.lineWidth = 1; poly(g, RED, [8, 0, -6, -4.5, -3, 0, -6, 4.5]); });
    for (const d of s.stars) star(g, d.x, d.y, 11);
    if (!s.over && (!s.safe || Math.floor(s.time * 8) % 2)) put(g, s.x, PLANE_Y, -Math.PI / 2 + tilt, () => paper(g, 'me', 0));
    for (const b of bits) { g.globalAlpha = Math.min(1, b.life * 2); put(g, b.x, b.y, b.a, () => { g.lineWidth = .8; g.strokeStyle = INK; poly(g, b.color, [4, 0, -3, -3, -2, 3]); }); }
    g.globalAlpha = 1; g.textAlign = 'center';
    for (const w of words) { g.globalAlpha = Math.min(1, w.life * 3); g.font = `${w.big ? '700 24px' : '700 14px'} ${APP_FONT}`; g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = PAPER; g.strokeText(w.t, Math.max(50, Math.min(W - 50, w.x)), w.y); g.fillStyle = INK; g.fillText(w.t, Math.max(50, Math.min(W - 50, w.x)), w.y); }
    g.globalAlpha = 1;
  };
  loop(c, (dt) => {
    if (held.size === 1) s.move(s.x + (held.has('l') ? -1 : 1) * 240 * dt);
    if (!s.over) s.step(dt);
    tilt += (Math.max(-.45, Math.min(.45, (s.x - last) * .09)) - tilt) * .2; last = s.x;
    if (!calm) off += 26 * dt;
    hear();
    for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 260 * dt; b.a += 5 * dt; b.life -= dt; } for (const w of words) { w.life -= dt; if (!w.big) w.y -= 24 * dt; }
    for (const l of [bits, words] as { life: number }[][]) for (let i = l.length - 1; i >= 0; i--) if (l[i]!.life <= 0) l.splice(i, 1);
    hud.set(s.score.toLocaleString('ko-KR'), s.wave, s.lives); draw();
    if (s.over && !done) { done = true; c.sfx('lose'); const t = setTimeout(() => c.end(s.score, `${s.wave}번째 판까지 갔어요`, s.wave < 2), 900); c.onDispose(() => clearTimeout(t)); }
  });
  c.stage.replaceChildren(hud.el, cv, h('p', { class: 'ark-tip' }, '판 위에서 좌우로 밀어요. 컴퓨터는 ← → 키로 움직여요'));
}
