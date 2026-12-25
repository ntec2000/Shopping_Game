/** 한 그릇 라면집 화면: 계량컵에 물 → 불 → 위에서 본 냄비에 재료 → 그릇에 담아 채점 */
import './genre.css';
import { h, prefersReducedMotion, tr } from '../../ui/dom.ts';
import { APP_FONT } from '../../ui/font.ts';
import { canvas, loop, type GameCtx } from '../kit.ts';
import { big, hold } from './hold.ts';
import { BROTH, CHEESE, GREEN, GREEN_D, INK, KIMCHI, LIME, NOODLE_C, NOODLE_D, PAPER, RED, STEEL, WATER_C, YOLK, EGGSHELL, YOLK_HARD, ONION_IN, KIMCHI_RIB, DOUGH, DOUGH_D, BROTH_HOT, FLAKE, POURED } from './palette.ts';
import { eggState, EXTRAS, FULL, GUESTS, HEAT, Ramen, SAY, type Grade } from './ramen-rules.ts';
import { board, caller, intro, pic } from './ui.ts';

type G2 = CanvasRenderingContext2D; type Item = 'noodle' | 'soup' | 'chili' | 'egg' | (typeof EXTRAS)[number];
const ITEMS: [Item, string][] = [['noodle', '면'], ['soup', '스프 반 봉'], ['chili', '고춧가루'], ['egg', '계란'], ['onion', '대파'], ['cheese', '치즈'], ['kimchi', '김치'], ['dumpling', '만두']];
const mixC = (a: string, b: string, t: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
const shape = (g: G2, fill: string, f: () => void) => { g.beginPath(); f(); g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke(); };

/** 재료 하나(대략 40칸 크기, 가운데가 0). 냄비 속과 단추에서 같은 그림을 쓴다. raw는 넣기 전 모습 */
function item(g: G2, k: Item, raw = true, egg: 'soft' | 'hard' = 'soft') {
  if (k === 'noodle') { shape(g, NOODLE_C, () => g.roundRect(-18, -18, 36, 36, 7)); g.strokeStyle = NOODLE_D; g.lineWidth = 2; for (let i = 0; i < 5; i++) { const y = -12 + i * 6; g.beginPath(); g.moveTo(-14, y); for (let x = -14; x < 14; x += 7) g.quadraticCurveTo(x + 3.5, y + (x / 7 % 2 ? 4 : -4), x + 7, y); g.stroke(); } }
  else if (k === 'soup') { shape(g, RED, () => g.roundRect(-14, -18, 28, 36, 3)); g.fillStyle = PAPER; g.fillRect(-14, -12, 28, 3); g.beginPath(); g.arc(0, 4, 7, 0, 7); g.fill(); }
  else if (k === 'chili') { shape(g, PAPER, () => g.ellipse(0, 6, 19, 11, 0, 0, 7)); shape(g, KIMCHI, () => { g.moveTo(-13, 5); g.quadraticCurveTo(-3, -16, 1, -13); g.quadraticCurveTo(8, -9, 13, 5); g.quadraticCurveTo(0, 11, -13, 5); }); }
  else if (k === 'egg') { if (raw) shape(g, EGGSHELL, () => g.ellipse(0, 1, 13, 17, 0, 0, 7)); else { shape(g, PAPER, () => { g.moveTo(-19, 2); g.bezierCurveTo(-24, -14, -6, -20, 4, -16); g.bezierCurveTo(20, -18, 24, 2, 15, 10); g.bezierCurveTo(8, 22, -14, 18, -19, 2); }); shape(g, egg === 'soft' ? YOLK : YOLK_HARD, () => g.arc(0, -1, 8, 0, 7)); if (egg === 'soft') { g.fillStyle = PAPER; g.beginPath(); g.arc(-3, -4, 2, 0, 7); g.fill(); } } }
  else if (k === 'onion') for (const [x, y, r] of [[-9, -7, 8], [8, -9, 6], [0, 7, 9], [14, 6, 6], [-14, 10, 5]] as const) { shape(g, GREEN, () => g.arc(x, y, r, 0, 7)); g.fillStyle = ONION_IN; g.beginPath(); g.arc(x, y, r * .5, 0, 7); g.fill(); g.strokeStyle = GREEN_D; g.lineWidth = 1; g.stroke(); }
  else if (k === 'cheese') { g.save(); g.rotate(.2); shape(g, CHEESE, () => g.roundRect(-17, -17, 34, 34, raw ? 3 : 10)); g.restore(); }
  else if (k === 'kimchi') { shape(g, KIMCHI, () => { g.moveTo(-18, 6); g.bezierCurveTo(-20, -10, -8, -18, 2, -13); g.bezierCurveTo(12, -20, 22, -6, 17, 4); g.bezierCurveTo(18, 16, 2, 18, -4, 13); g.bezierCurveTo(-10, 18, -18, 14, -18, 6); }); g.strokeStyle = KIMCHI_RIB; g.lineWidth = 3; g.beginPath(); g.moveTo(-10, 6); g.quadraticCurveTo(0, 0, 10, -5); g.stroke(); }
  else { shape(g, DOUGH, () => { g.moveTo(-19, 7); g.quadraticCurveTo(-16, -15, 0, -15); g.quadraticCurveTo(16, -15, 19, 7); g.quadraticCurveTo(0, 15, -19, 7); }); g.strokeStyle = DOUGH_D; g.lineWidth = 1.5; g.beginPath(); for (let i = -2; i <= 2; i++) { g.moveTo(i * 6, -11 + Math.abs(i) * 2); g.lineTo(i * 7, -4 + Math.abs(i)); } g.stroke(); }
}
function icon(k: Item) { const { cv, g } = canvas(44, 44, ''); cv.className = 'gr-item'; cv.removeAttribute('role'); cv.setAttribute('aria-hidden', 'true'); g.translate(22, 22); item(g, k); return cv; }

const CW = 320, CH = 212;
/** 면발: 동심원을 물결치게. loose가 클수록 풀어진다 */
function strands(g: G2, cx: number, cy: number, r: number, loose: number) {
  g.lineCap = 'round'; for (const [w, col] of [[6.5, NOODLE_D], [4.2, NOODLE_C]] as const) { g.lineWidth = w; g.strokeStyle = col; for (let k = 0; k < 9; k++) { const q = r * (.16 + k * .1); g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 5.6 + k * 2.1, u = q + Math.sin(a * 6 + k * 1.7) * (1.5 + loose * 6); g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * u, cy + Math.sin(a) * u * .94); } g.stroke(); } }
}
function dish(g: G2, s: Ramen, now: number, bowl: boolean, calm: boolean) {
  const cx = CW / 2, cy = CH / 2, R = 92, str = Math.min(1, s.soup / 2.4 + s.chili * .12);
  if (!bowl) for (const d of [-1, 1]) shape(g, INK, () => g.roundRect(cx + d * 107 - 17, cy - 15, 34, 30, 9));
  shape(g, bowl ? INK : STEEL, () => g.arc(cx, cy, R + 9, 0, 7)); if (bowl) { g.strokeStyle = LIME; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, R + 4, 0, 7); g.stroke(); }
  shape(g, mixC(WATER_C, s.chili ? BROTH_HOT : BROTH, str), () => g.arc(cx, cy, R, 0, 7)); g.save(); g.beginPath(); g.arc(cx, cy, R - 1, 0, 7); g.clip();
  if (s.noodle >= 0) { const l = Math.min(1, s.noodle / 5); if (s.noodle < .7) { g.save(); g.translate(cx, cy); g.scale(2.5, 2.5); item(g, 'noodle'); g.restore(); } else strands(g, cx, cy, R * (.72 + l * .2), l); }
  if (s.boil && !bowl && !calm) for (let i = 0; i < 16; i++) { const a = i * 2.4, q = 26 + (i * 37 % 62), p = (now * 1.7 + i * .37) % 1; g.globalAlpha = 1 - p; g.strokeStyle = PAPER; g.lineWidth = 2; g.beginPath(); g.arc(cx + Math.cos(a) * q, cy + Math.sin(a) * q, 2 + p * 7, 0, 7); g.stroke(); } g.globalAlpha = 1;
  const at: [Item, number, number, number][] = []; if (s.extras.includes('cheese')) at.push(['cheese', -34, 20, 1.5]); if (s.extras.includes('kimchi')) at.push(['kimchi', 42, 28, 1.4]); if (s.extras.includes('dumpling')) at.push(['dumpling', -38, -30, 1.5]); if (s.egg >= 0) at.push(['egg', 26, -28, 1.7]); if (s.extras.includes('onion')) at.push(['onion', 0, 46, 1.2]);
  for (const [k, x, y, z] of at) { g.save(); g.translate(cx + x, cy + y + (s.boil && !bowl && !calm ? Math.sin(now * 6 + x) * 1.5 : 0)); g.scale(z, z); item(g, k, false, eggState(s.egg) === 'hard' ? 'hard' : 'soft'); g.restore(); }
  if (s.chili) { g.fillStyle = FLAKE; for (let i = 0; i < 26 * s.chili; i++) { const a = i * 2.39, q = 9 * Math.sqrt(i * 2.6 % 90); g.fillRect(cx + Math.cos(a) * q, cy + Math.sin(a) * q, 2.4, 2.4); } }
  g.restore();
}
/** 계량컵: 눈금을 보고 붓는다 */
function jug(g: G2, ml: number, pouring: boolean, now: number) {
  const x = 104, y = 24, w = 118, hgt = 168, top = y + 12, unit = (hgt - 18) / FULL, yy = y + hgt - 6 - ml * unit;
  shape(g, PAPER, () => g.roundRect(x + w - 8, y + 34, 38, 82, 18)); shape(g, PAPER, () => g.roundRect(x + w - 8, y + 48, 24, 54, 10)); shape(g, PAPER, () => { g.moveTo(x - 10, y); g.lineTo(x + w, y); g.lineTo(x + w, y + hgt - 10); g.quadraticCurveTo(x + w, y + hgt, x + w - 10, y + hgt); g.lineTo(x + 10, y + hgt); g.quadraticCurveTo(x, y + hgt, x, y + hgt - 10); g.lineTo(x, y + 14); g.closePath(); });
  if (ml > 0) { g.fillStyle = POURED; g.beginPath(); g.moveTo(x + 5, yy); for (let i = 0; i <= 10; i++) g.lineTo(x + 5 + (w - 10) * i / 10, yy + (pouring ? Math.sin(i * 1.6 + now * 16) * 2 : 0)); g.lineTo(x + w - 5, y + hgt - 5); g.lineTo(x + 5, y + hgt - 5); g.fill(); }
  if (pouring) { g.fillStyle = POURED; g.fillRect(x + w / 2 - 4, 0, 8, Math.max(top, yy) + 2); }
  g.strokeStyle = g.fillStyle = INK; g.lineWidth = 2; g.font = `700 13px ${APP_FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.beginPath(); for (let v = 100; v < FULL; v += 50) { const q = y + hgt - 6 - v * unit; g.moveTo(x + 6, q); g.lineTo(x + (v % 100 ? 16 : 26), q); if (v % 100 === 0) g.fillText(String(v), x + 32, q); } g.stroke(); g.textBaseline = 'alphabetic';
}

export function ramen(c: GameCtx) {
  const { cv, g } = canvas(CW, CH, '라면 한 그릇'); cv.className = 'gr-pot'; const demo = new Ramen(); Object.assign(demo, { soup: 2, noodle: 3, egg: 1, extras: ['onion', 'kimchi', 'dumpling'] }); dish(g, demo, 0, true, true);
  intro(c, cv, ['손님 말을 읽고 물을 알맞게 부어요', '물이 끓으면 면과 스프, 고명을 넣어요', '면이 알맞게 익었을 때 그릇에 담아요', '손님 다섯 분, 한 그릇에 100점이에요'], () => open(c));
}
function open(c: GameCtx) {
  const s = new Ramen(), hud = board(['손님', '점수']), { el: word, say } = caller(c), { cv, g } = canvas(CW, CH, '냄비'), calm = prefersReducedMotion(); cv.className = 'gr-pot'; let now = 0, was = '';
  const order = h('div', { class: 'gr-order' }), gauge = h('p', { class: 'gr-gauge num', role: 'timer', 'aria-live': 'off' }), tools = h('div', { class: 'gr-tools' });
  const water = big('누르고 있으면 물이 나와요', 'btn btn--line btn--lg'), fire = big('불 켜기'), out = big('그릇에 담기', 'btn btn--lg btn--block');
  hold(c, [water], () => { if (s.step === 'water') { s.pouring = true; c.sfx('whoosh'); } }, () => { s.pouring = false; });
  fire.addEventListener('click', () => { if (s.light()) { c.sfx('flip'); panel(); c.stage.scrollIntoView({ block: 'start' }); } else say('물을 먼저 부어 주세요'); });
  const shelf = ITEMS.map(([k, name]) => { const n = h('b', { class: 'gr-count num' }), b = h('button', { type: 'button', class: 'ark-item gr-in' }, icon(k), h('small', {}, name), n); b.addEventListener('click', () => { if (s.add(k)) { c.sfx('tap'); mark(); } else { c.sfx('wrong'); if (s.step === 'heat') say('물이 끓으면 넣어요'); } }); return { k, b, n }; });
  const mark = () => shelf.forEach(({ k, b, n }) => { const v = k === 'noodle' ? +(s.noodle >= 0) : k === 'egg' ? +(s.egg >= 0) : k === 'soup' ? s.soup : k === 'chili' ? s.chili : +s.extras.includes(k); n.textContent = v ? k === 'soup' || k === 'chili' ? String(v) : '✓' : ''; b.classList.toggle('is-in', v > 0); });
  out.addEventListener('click', () => { const r = s.serve(); if (!r) { say('면을 먼저 넣어 주세요'); c.sfx('wrong'); return; } c.sfx(r.total >= 80 ? 'win' : r.total >= 50 ? 'coin' : 'wrong'); paint(); result(r); });

  function seat() {
    const o = s.order; order.replaceChildren(pic(o.face, 56), h('ul', { class: 'gr-say', 'aria-label': '주문' }, h('li', {}, SAY.water[o.water]), h('li', {}, SAY.noodle[o.noodle]), h('li', {}, SAY.taste[o.taste]), h('li', {}, SAY.egg[o.egg]), ...o.extras.map((x) => h('li', {}, `${tr(SAY.extras[x])} ${tr('넣어서')}`))));
    hud.set(`${s.at + 1}/${GUESTS}`, s.score); c.sfx('popup'); panel();
  }
  function panel() {
    gauge.hidden = false; mark();
    if (s.step === 'water') tools.replaceChildren(h('div', { class: 'gr-two' }, water, fire), h('p', { class: 'ark-tip' }, '적게 450 · 보통 550 · 넉넉히 650ml'));
    else tools.replaceChildren(h('div', { class: 'gr-shelf', role: 'group', 'aria-label': '재료' }, ...shelf.map((x) => x.b)), out, h('p', { class: 'ark-tip' }, '꼬들 3분 · 알맞게 4분 · 푹 5분. 싱겁게는 스프 반 봉, 보통은 한 봉(두 번), 얼큰하게는 고춧가루도. 반숙은 담기 1~2분 전에 넣어요'));
  }
  function result(r: Grade) {
    gauge.hidden = true; const next = big(s.at + 1 < GUESTS ? '다음 손님' : '가게 닫기', 'btn btn--lg btn--block');
    next.addEventListener('click', () => { s.next(); if (s.over) c.end(s.score, `다섯 분께 ${s.score}점을 받았어요`, s.score < 150); else seat(); });
    const row = (name: string, v: number) => { const bar = h('i', {}); bar.style.transform = `scaleX(${v / 25})`; return h('li', {}, h('span', {}, name), h('span', { class: 'gr-bar' }, bar), h('b', { class: 'num' }, `${v}`)); };
    tools.replaceChildren(h('div', { class: 'gr-card', role: 'status' }, h('p', { class: 'gr-card__t' }, h('b', { class: 'num' }, `${r.total}점`), h('span', {}, r.say)), h('ul', {}, row('물', r.water), row('면', r.noodle), row('간', r.taste), row('고명', r.top))), next); hud.set(`${s.at + 1}/${GUESTS}`, s.score); next.focus({ preventScroll: true });
  }
  function paint() {
    g.clearRect(0, 0, CW, CH); if (s.step === 'water') jug(g, s.ml, s.pouring, now); else dish(g, s, now, s.step === 'done', calm);
    if (s.step === 'done') return;
    const m = Math.max(0, s.noodle), t = s.step === 'water' ? `${Math.round(s.ml / 10) * 10}ml` : s.step === 'heat' ? '물을 끓이는 중' : s.noodle < 0 ? '끓어요. 면을 넣어요' : `면 ${Math.floor(m)}분 ${String(Math.floor(m * 6 % 6) * 10).padStart(2, '0')}초`;
    if (t !== was) { was = t; gauge.textContent = tr(t); } gauge.style.setProperty('--p', String(s.step === 'heat' ? s.heat / HEAT : 0));
  }
  loop(c, (dt) => { now += dt; s.tick(dt); for (const e of s.events) c.sfx(e === 'boil' ? 'correct' : 'tick'); s.events.length = 0; if (s.step !== 'done') paint(); return s.over ? false : undefined; });
  c.stage.replaceChildren(hud.el, word, order, cv, gauge, tools); seat(); paint();
}
