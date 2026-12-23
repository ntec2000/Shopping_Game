/** 사진 같은 몽타주 얼굴. 얼굴형 그림 위에 눈·눈썹·코·입 그림을 이어 붙이고 옷·머리·안경을 겹친다.
 * 그림은 모두 그림 모델로 만든 가상 인물이고(docs/아바타_자료_출처.md) 같은 틀(턱 끝과 얼굴 너비)에 맞춰 두었다. 만드는 법: scripts/avatar-photo.py */
import { FACES, HAIR_AT, SIZE, type Box, type Face, type Part } from './face-mix-data.ts';
import type { Ratio } from './app/look-alike.ts';
import { HAIR_TONES, MOLES, SIZES, TONES, type Mix, type Piece, type Size } from './avatar-photo.ts';
import { h, tr } from '../ui/dom.ts';
import { APP_FONT } from '../ui/font.ts';

const DIR = './avatar-mix/', got = new Map<string, Promise<ImageBitmap>>();
/** 고른 그림만 받는다. 많이 바꿔 봐도 메모리가 넘치지 않게 가장 오래된 것부터 버린다 */
function load(name: string): Promise<ImageBitmap> {
  let p = got.get(name); if (p) { got.delete(name); got.set(name, p); return p; }
  p = fetch(`${DIR}${name}.webp`).then((r) => { if (!r.ok) throw new Error(`avatar-mix ${r.status}`); return r.blob(); }).then((b) => createImageBitmap(b)); p.catch(() => got.delete(name)); got.set(name, p);
  if (got.size > 40) { const [old, img] = got.entries().next().value!; got.delete(old); void img.then((b) => b.close(), () => {}); } return p;
}
const board = (w: number, t: number) => { const c = h('canvas', { width: w, height: t }), g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; return g; };
const lum = (r: number, g: number, b: number) => .3 * r + .59 * g + .11 * b;
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

const ease = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const GROW: Record<Part, readonly [number, number]> = { eyeR: [1.8, 2.6], eyeL: [1.8, 2.6], browR: [1.4, 1.65], browL: [1.4, 1.65], nose: [1.5, 1.2], mouth: [1.6, 1.9] };
interface Move { sx: number; sy: number; turn: number }
/** 부위를 옮겨 붙인다. 그림마다 '부위를 지운 밑얼굴'이 있어서 둘의 차이만 떼어 다른 밑얼굴에 입히면 이음매가 생기지 않는다. 어두워진 곳은 비율로 곱하고 밝아진 곳은 더해서 피부색이 달라도 자연스럽다 */
export function add(under: Uint8ClampedArray, face: Uint8ClampedArray, bare: Uint8ClampedArray, w: number, h: number): void {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const v = Math.abs((i + .5) / w * 2 - 1) ** 2.4 + Math.abs((j + .5) / h * 2 - 1) ** 2.4; if (v >= 1) continue; const m = ease((1 - v) / .6), e = (j * w + i) * 4;
    for (let c = 0; c < 3; c++) { const u = under[e + c]!, f = face[e + c]!, b = bare[e + c]!; under[e + c] = u + (f < b ? u * (f / b - 1) : f - b) * m; }
  }
}
function put(g: CanvasRenderingContext2D, [face, bare]: readonly [ImageBitmap, ImageBitmap], at: Box, from: Box, { sx, sy, turn }: Move, part: Part, k: number) {
  const [cx, cy] = at, [dx, dy, dw, dh] = from, rx = (dw * GROW[part][0] + 5) * sx * k, ry = (dh * GROW[part][1] + 5) * sy * k, x = Math.round(cx * k - rx), y = Math.round(cy * k - ry), w = Math.ceil(rx * 2), t = Math.ceil(ry * 2);
  const cut = (img: ImageBitmap) => { const s = board(w, t); s.translate(cx * k - x, cy * k - y); s.rotate(turn); s.scale(sx * k, sy * k); s.translate(-dx, -dy); s.drawImage(img, 0, 0, SIZE, SIZE); return s.getImageData(0, 0, w, t).data; };
  const under = g.getImageData(x, y, w, t); add(under.data, cut(face), cut(bare), w, t); g.putImageData(under, x, y);
}
const shift = (b: Box, x: number, y: number): Box => [b[0] + x, b[1] + y, b[2], b[3]];

/** 0에서 1로 올랐다가 다시 내려온다 */
const hill = (y: number, mid: number, wide: number) => { const t = Math.abs(y - mid) / wide; return t < 1 ? (1 - t * t) ** 2 : 0; };
/** 얼굴 너비·광대뼈·볼살·턱·귀. 얼굴 가운데 세로줄에서 멀수록 옆으로 밀고, 얼굴 바깥은 천천히 제자리로 돌아온다. 턱 길이는 입 아래만 세로로 늘인다 */
function mold(g: CanvasRenderingContext2D, f: Face, z: (s: Size) => number, k: number) {
  const face = z('faceW') * .08, bone = z('bone') * .085, cheek = z('cheek') * .09, jaw = z('jaw') * .13, ear = z('ear') * .1, chin = z('chinL') * 13; if (!face && !bone && !cheek && !jaw && !ear && !chin) return;
  const w = g.canvas.width, t = g.canvas.height, out = g.createImageData(w, t), a = g.getImageData(0, 0, w, t).data, b = out.data, eye = f.eyeL[1], lip = f.mouth[1], half = f.half * k, mid = f.mid * k, low = lip + f.mouth[3] + 4;
  for (let y = 0; y < t; y++) {
    const Y = y / k, inout = ease((Y - f.brow + f.half * 1.15) / (f.half * .7)) * (1 - ease((Y - f.chin + 6) / (f.half * .42)));
    const push = (face + bone * hill(Y, eye + (lip - eye) * .42, f.half * .5) + cheek * hill(Y, lip - 6, f.half * .55) + jaw * hill(Y, lip + (f.chin - lip) * .42, f.half * .62)) * inout, lug = ear * hill(Y, eye + f.half * .22, f.half * .5);
    // 턱 끝까지 늘인 만큼을 목에서 되돌린다
    const down = !chin || Y < low ? 0 : Y < f.chin ? chin * ease((Y - low) / (f.chin - low)) : chin * (1 - ease((Y - f.chin) / 70)), sy = Math.max(0, Math.min(t - 2, y - down * k)), j = Math.floor(sy), v = sy - j;
    for (let x = 0; x < w; x++) {
      const u = Math.abs(x - mid) / half, wgt = u < 1 ? u : Math.max(0, (1.7 - u) / .7), far = lug ? lug * hill(u, 1.12, .3) : 0, sx = Math.max(0, Math.min(w - 2, x - Math.sign(x - mid) * (wgt * push + far) * half)), i = Math.floor(sx), q = sx - i, e = (y * w + x) * 4, o = (j * w + i) * 4, p = o + w * 4;
      for (let c = 0; c < 4; c++) b[e + c] = (a[o + c]! * (1 - q) + a[o + 4 + c]! * q) * (1 - v) + (a[p + c]! * (1 - q) + a[p + 4 + c]! * q) * v;
    }
  }
  g.putImageData(out, 0, 0);
}
/** 속눈썹. 눈꺼풀 선(바깥에서 안쪽으로 9점)을 따라 한 올씩 그린다. 길이, 올 수, 굵기, 눈꼬리 선, 아래 속눈썹 */
const LASH = [null, [7, 24, .9, 0, 0], [10, 30, 1, 0, 0], [9, 46, 1.25, 0, 0], [12, 30, 1.1, 9, 0], [9, 28, 1, 0, 1], [0, 0, 0, 11, 0]] as const;
function lashes(g: CanvasRenderingContext2D, up: readonly number[], low: readonly number[], side: number, kind: number, k: number) {
  const L = LASH[kind]; if (!L) return; const [len, count, thick, wing, under] = L, P = (a: readonly number[], t: number) => { const i = Math.min(7, Math.floor(t * 8)), q = t * 8 - i; return [a[i * 2]! * (1 - q) + a[i * 2 + 2]! * q, a[i * 2 + 1]! * (1 - q) + a[i * 2 + 3]! * q] as const; };
  g.save(); g.scale(k, k); g.lineCap = 'round'; g.strokeStyle = 'rgb(24 17 15 / .82)';
  const row = (a: readonly number[], n: number, long: number, dir: number, w: number) => { for (let i = 0; i < n; i++) { const t = (i + .5) / n * .92, [x, y] = P(a, t), out = 1 - t, r = long * (.55 + .45 * out) * (.85 + .3 * Math.abs(Math.sin(i * 7.3))), dx = side * (out * 1.05 - .28) * r, dy = dir * r * (.78 + .1 * Math.sin(i * 3.1)); g.lineWidth = w * .62; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + dx * .35, y + dy * .75, x + dx, y + dy); g.stroke(); } };
  if (count) row(up, count, len, -1, thick); if (under) row(low, 14, 5, 1, .8);
  g.lineWidth = wing ? 1.9 : 1.1; g.beginPath(); for (let i = 0; i <= 8; i++) g.lineTo(up[i * 2]!, up[i * 2 + 1]! - .6); g.stroke();
  if (wing) { const [x, y] = [up[0]!, up[1]!]; g.fillStyle = 'rgb(24 17 15 / .86)'; g.beginPath(); g.moveTo(up[4]!, up[5]! - 1.4); g.quadraticCurveTo(x, y - 2.4, x + side * wing, y - wing * .62); g.quadraticCurveTo(x + side * 1.5, y + .6, up[2]!, up[3]! + .6); g.fill(); }
  g.restore();
}
/** 밑얼굴에서 머리로 보이는 만큼(0~1). 눈썹과 눈이 없어서 어둡고 붉지 않은 곳이 곧 머리다 */
const hairy = (a: Uint8ClampedArray, e: number) => Math.max(0, Math.min(1, (150 - lum(a[e]!, a[e + 1]!, a[e + 2]!)) / 60)) * Math.max(0, Math.min(1, (74 - a[e]! + a[e + 2]!) / 24));
const each = (g: CanvasRenderingContext2D, f: (a: Uint8ClampedArray, e: number) => void) => { const im = g.getImageData(0, 0, g.canvas.width, g.canvas.height), a = im.data; for (let e = 0; e < a.length; e += 4) if (a[e + 3]) f(a, e); g.putImageData(im, 0, 0); };
/** 피부색: 기준 피부와 고른 색의 비율을 피부에만 곱한다. 옷 그림에서는 붉은 기가 뚜렷한 목만 물들인다 */
const skin = (tone: number, cloth: boolean) => { const base = rgb(TONES[1]), r = rgb(TONES[tone]!).map((v, i) => v / base[i]!); return (a: Uint8ClampedArray, e: number, hair = 0) => { const m = cloth ? Math.max(0, Math.min(1, (a[e]! - a[e + 2]! - 28) / 12)) : 1 - hair; if (m) for (let c = 0; c < 3; c++) a[e + c] = a[e + c]! * (1 + (r[c]! - 1) * m); }; };
/** 검은 머리에 색을 입힌다. 밝기의 결은 남긴다 */
const dye = (tone: number, base: boolean) => { const to = rgb(HAIR_TONES[tone]!), up = Math.min(1, lum(...to) / 60); return (a: Uint8ClampedArray, e: number, m = 1) => { if (!m) return; const l = Math.min(base ? .1 + .16 * m ** 4 : 1, lum(a[e]!, a[e + 1]!, a[e + 2]!) / 255), k = .42 + 2.3 * l, hi = Math.max(0, l - .45) * 90 * up; for (let c = 0; c < 3; c++) a[e + c] = a[e + c]! * (1 - m) + Math.min(255, to[c]! * k + hi) * m; }; };
/** 안경: 알 모양, 너비, 높이, 테 굵기, 테 색, 알 색, 위쪽 테만, 비치는 테 */
const FRAMES: readonly (readonly [shape: 'round' | 'square' | 'soft' | 'cat' | 'pilot', w: number, h: number, thick: number, color: string, lens: string, half?: boolean, clear?: boolean])[] = [
  ['round', 45, 42, 2.4, '#b8924a', ''], ['square', 49, 33, 7, '#17171a', ''], ['soft', 47, 38, 6, '#d9d6cf', '', false, true], ['soft', 47, 39, 7, '#5a3420', ''], ['square', 47, 31, 3, '#9a9da3', '', true], ['square', 51, 38, 6.5, '#141416', 'rgb(22 22 26 / .93)'],
  ['round', 44, 41, 5.5, '#1b1b1e', ''], ['cat', 49, 35, 6.5, '#2a1a1c', ''], ['pilot', 52, 46, 2.6, '#a98a4e', 'rgb(46 52 48 / .82)'], ['square', 46, 30, 1.2, '#b9bcc0', ''], ['round', 46, 42, 6, '#7a4a28', 'rgb(84 52 30 / .7)'],
];
/** 안경은 그림 대신 그려서 얼굴 너비와 두 눈 사이에 꼭 맞춘다. 살에 지는 그림자, 테, 위쪽 빛 순서 */
function specs(g: CanvasRenderingContext2D, f: Face, i: number, k: number) {
  const [shape, W, H, thick, color, lens, half, clear] = FRAMES[i]!, gap = f.eyeL[0] - f.eyeR[0], u = Math.max(.9, Math.min(1.12, gap / 124)), w = W * u * 1.06, t = H * u * 1.06, mx = (f.eyeL[0] + f.eyeR[0]) / 2, my = (f.eyeL[1] + f.eyeR[1]) / 2 + 3, dx = Math.max(gap / 2 * 1.02, w + 9 * u);
  const one = (c: CanvasRenderingContext2D, s: number) => { // 안쪽(-x)에서 바깥쪽(+x)으로 본 한 알
    const X = (x: number) => mx + s * (dx + x * w), Y = (y: number) => my + y * t, P = (a: readonly number[]) => { c.moveTo(X(a[0]!), Y(a[1]!)); for (let j = 2; j < a.length; j += 6) c.bezierCurveTo(X(a[j]!), Y(a[j + 1]!), X(a[j + 2]!), Y(a[j + 3]!), X(a[j + 4]!), Y(a[j + 5]!)); };
    if (shape === 'round') { c.moveTo(X(0) + w, Y(0)); c.ellipse(X(0), Y(0), w, t, 0, 0, 7); } else P(shape === 'square' ? [0, -1, .7, -1, 1, -1, 1, -.62, 1, .5, .86, 1, .3, 1, -.4, 1, -.78, 1, -.88, .3, -.98, -.5, -1, -1, 0, -1] : shape === 'soft' ? [0, -1, .74, -1, 1, -.8, 1, -.22, 1, .56, .58, 1, .04, 1, -.56, 1, -.96, .5, -.98, -.16, -1, -.8, -.7, -1, 0, -1] : shape === 'cat' ? [0, -.86, .6, -.98, 1.06, -1.34, 1.1, -1, 1.06, .3, .7, 1, .02, 1, -.6, 1, -.96, .5, -.98, -.1, -1, -.72, -.6, -.8, 0, -.86] : [0, -.92, .72, -.96, 1.02, -.8, 1, -.3, .96, .5, .5, 1.02, .06, 1, -.56, .98, -.9, .3, -.96, -.3, -1, -.86, -.6, -.9, 0, -.92]);
  };
  const lenses = (c: CanvasRenderingContext2D) => { c.beginPath(); one(c, 1); c.closePath(); one(c, -1); c.closePath(); };
  const frame = (c: CanvasRenderingContext2D) => {
    c.lineWidth = thick; c.save(); if (half) { c.beginPath(); c.rect(0, my - t * 2, SIZE, t * 2.1); c.clip(); } lenses(c); c.stroke(); c.restore();
    const by = shape === 'round' ? my - t * .28 : my - t * .5, bx = dx - w * (shape === 'round' ? .95 : .97); c.lineWidth = Math.max(2.2, thick * .85); c.beginPath(); c.moveTo(mx - bx, by + 3); c.quadraticCurveTo(mx, by - 9 * u, mx + bx, by + 3); if (shape === 'pilot') { c.moveTo(mx - bx - 4, my - t * .86); c.lineTo(mx + bx + 4, my - t * .86); } c.stroke();
    for (const s of [-1, 1]) { const x = mx + s * (dx + w * .98), y = my - t * (shape === 'round' ? .1 : .55), end = f.mid + s * f.half * 1.02; if (s * (end - x) > 2) { c.lineWidth = Math.max(2.4, thick * .9); c.beginPath(); c.moveTo(x, y); c.lineTo(end, y + 4); c.stroke(); } }
  };
  const layer = (paint: (c: CanvasRenderingContext2D) => void) => { const c = board(g.canvas.width, g.canvas.height); c.scale(k, k); c.lineJoin = c.lineCap = 'round'; paint(c); return c.canvas; };
  const rim = layer((c) => { c.strokeStyle = color; frame(c); c.globalCompositeOperation = 'source-atop'; const l = c.createLinearGradient(0, my - t, 0, my + t); l.addColorStop(0, 'rgb(255 255 255 / .16)'); l.addColorStop(.3, 'rgb(255 255 255 / 0)'); l.addColorStop(1, 'rgb(0 0 0 / .22)'); c.fillStyle = l; c.fillRect(0, 0, SIZE, SIZE); c.translate(-thick * .12, -thick * .3); c.strokeStyle = 'rgb(255 255 255 / .2)'; c.lineWidth = Math.max(.7, thick * .16); lenses(c); c.stroke(); });
  g.save(); g.globalAlpha = .3; g.filter = `blur(${3.2 * k}px)`; g.drawImage(layer((c) => { c.strokeStyle = '#3a1c10'; frame(c); }), 0, 7 * k); g.restore();
  g.save(); g.scale(k, k); lenses(g); if (lens) { g.fillStyle = lens; g.fill(); } g.clip(); const s = g.createLinearGradient(mx - dx - w, my - t, mx - dx + w, my + t); s.addColorStop(0, 'rgb(255 255 255 / .2)'); s.addColorStop(.42, 'rgb(255 255 255 / .03)'); s.addColorStop(1, 'rgb(255 255 255 / .09)'); g.fillStyle = s; g.fillRect(0, 0, SIZE, SIZE); g.restore();
  g.save(); if (clear) g.globalAlpha = .62; g.drawImage(rim, 0, 0); g.restore();
}
/** 그림이 시작되는 높이 */
const peak = (cv: HTMLCanvasElement) => { const s = board(8, cv.height); s.drawImage(cv, 0, 0, 8, cv.height); const a = s.getImageData(0, 0, 8, cv.height).data; for (let i = 3; i < a.length; i += 4) if (a[i]! > 60) return i >> 5; return cv.height; };
const id = (man: boolean, k: string, n: number) => `${man ? 'm' : 'w'}${k}${n}`;

/** 그림은 얼굴 너비를 맞춰 두었으니, 원래 갸름하거나 넓적했던 만큼 되돌리고 조금 더 뚜렷하게 한다 */
const lean = (man: boolean, f: Face): Partial<Record<Size, number>> => {
  const list = FACES[man ? 'm' : 'w'], off = (r: Ratio, k: number) => Math.max(-.8, Math.min(.8, (f.shape[r] - list.reduce((n, x) => n + x.shape[r], 0) / list.length) * k));
  return { faceW: off('faceW', 3), jaw: off('jaw', 2) };
};
/** 옷 그림의 가장자리가 보이지 않게 가운데만 보여 준다 */
const VIEW = 672;
/** 고른 대로 size×size 그림을 만든다 */
export async function drawMix(m: Mix, size: number, back: string): Promise<HTMLCanvasElement> {
  const n = Math.round(size * SIZE / VIEW), list = FACES[m.man ? 'm' : 'w'], f = list[m.face]!, k = n / SIZE, born = lean(m.man, f), z = (s: Size) => Math.max(-1.6, Math.min(1.6, (m.size[s] ?? 0) + (born[s] ?? 0))), name = (i: number) => id(m.man, '', i + 1), part = (i: number) => (i < 0 ? null : Promise.all([load(name(i)), load(`${name(i)}b`)] as const));
  const [whole, bare, eyes, brows, nose, mouth, top, hair, hat] = await Promise.all([load(name(m.face)), load(`${name(m.face)}b`), part(m.eyes), part(m.brows), part(m.nose), part(m.mouth), load(id(m.man, 'c', m.top)), m.hat ? null : m.hair ? load(id(m.man, 'h', m.hair)) : null, m.hat ? load(id(m.man, 't', m.hat)) : null]);
  const g = board(n, n), of = (i: number, p: Part) => list[i]![p], both = (p: 'eye' | 'brow') => [[`${p}R`, -1], [`${p}L`, 1]] as const;
  // 손대지 않은 얼굴은 원래 그림 그대로, 하나라도 바꾸면 밑얼굴을 물들인 다음 모두 다시 얹는다
  const own = m.tone === 1 && !m.hairC && !(['eyes', 'brows', 'nose', 'mouth'] as const).some((p) => m[p] !== m.face || SIZES[p].some(([s]) => z(s))); g.drawImage(own ? whole : bare, 0, 0, n, n);
  if (!own) {
    // 물들이기 전의 색으로 머리인지 피부인지 가른다. 코 아래의 어두운 곳은 머리가 아니라 턱 밑 그늘이다
    if (m.tone !== 1 || m.hairC) { const s = skin(m.tone, false), d = dye(m.hairC, true), low = Math.round(f.nose[1] * k) * n * 4, w = 40 * k * n * 4; each(g, (a, e) => { const t = hairy(a, e) * Math.max(0, Math.min(1, (low - e) / w)); if (m.tone !== 1) s(a, e, t); if (m.hairC) d(a, e, t); }); }
    if (nose) put(g, nose, shift(f.nose, 0, z('noseY') * 8), of(m.nose, 'nose'), { sx: 1 + z('noseW') * .22, sy: 1 + z('noseL') * .16, turn: 0 }, 'nose', k);
    if (mouth) put(g, mouth, shift(f.mouth, 0, z('mouthY') * 10), of(m.mouth, 'mouth'), { sx: 1 + z('mouthW') * .2, sy: 1 + z('mouthH') * .28, turn: 0 }, 'mouth', k);
    if (brows) for (const [p, s] of both('brow')) put(g, brows, shift(f[p], s * z('browGap') * 8, -z('browY') * 10), of(m.brows, p), { sx: 1, sy: 1 + z('browH') * .3, turn: -s * z('browTilt') * .16 }, p, k);
  }
  if (eyes) for (const [p, s] of both('eye')) {
    const to = shift(f[p], s * z('gap') * 9, -z('eyeY') * 8), from = of(m.eyes, p), mv = { sx: 1 + z('eyeW') * .18, sy: 1 + z('eyeH') * .3, turn: -s * z('tilt') * .13 }; if (!own) put(g, eyes, to, from, mv, p, k);
    const c = Math.cos(mv.turn), q = Math.sin(mv.turn), lid = (a: readonly number[]) => a.map((_, i) => { const o = i - i % 2, X = (a[o]! - from[0]) * mv.sx, Y = (a[o + 1]! - from[1]) * mv.sy; return i % 2 ? to[1] + X * q + Y * c : to[0] + X * c - Y * q; }), who = list[m.eyes]!;
    lashes(g, lid(s < 0 ? who.upR : who.upL), lid(s < 0 ? who.lowR : who.lowL), s, m.lash, k);
  }
  mold(g, f, z, k);
  const dot = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x * k, y * k, r * k, 0, 7); g.fill(); };
  if (m.freckle) for (let i = 0; i < 46; i++) { const a = Math.sin(i * 12.9898) * 43758.5453, b = Math.sin(i * 78.233) * 12543.123, u = a - Math.floor(a), v = b - Math.floor(b); dot(f.nose[0] + (u * 2 - 1) * f.half * .72, f.nose[1] + (v - .45) * f.half * .34 + Math.abs(u * 2 - 1) * 3, .7 + v * .7, `rgb(150 88 58 / ${(.18 + u * .22).toFixed(2)})`); }
  for (const i of m.moles) { const [, at, x, y] = MOLES[i]!, b = f[at]; dot(b[0] + x * f.half, b[1] + y * f.half, 2.4, 'rgb(62 36 28 / .85)'); }
  const c = board(n, n); c.drawImage(top, 0, 0, n, n); if (m.tone !== 1) each(c, skin(m.tone, true)); g.drawImage(c.canvas, 0, 0);
  if (m.glasses) specs(g, f, m.glasses - 1, k); // 머리보다 먼저 그려 안경다리가 머리 밑으로 들어간다
  let lift = 40; const over = hat ?? hair, at = HAIR_AT[m.man ? 'm' : 'w'];
  if (over) { // 이마 높이가 얼굴마다 달라 이마와 정수리만 세로로 늘이고 줄인다
    const s = board(n, n), H = over.height / SIZE, W = over.width, crown = Math.min(1, f.top / at.top), rows = [[0, at.top, f.top - at.top * crown, f.top], [at.top, at.brow, f.top, f.brow], [at.brow, SIZE, f.brow, SIZE]] as const;
    for (const [y0, y1, t0, t1] of rows) s.drawImage(over, 0, y0 * H, W, (y1 - y0) * H, 0, Math.round(t0 * k), n, Math.round(t1 * k) - Math.round(t0 * k)); if (!hat && m.hairC) each(s, dye(m.hairC, false)); g.drawImage(s.canvas, 0, 0);
    // 얼굴과 머리 사이로 바탕이 비치지 않게, 머리를 안쪽으로 조금씩 밀어 얼굴 뒤에 깐다
    g.globalCompositeOperation = 'destination-over'; const h2 = n / 2; for (const d of [10, 22, 36]) for (const q of [0, 1]) { g.save(); g.beginPath(); g.rect(q * h2, f.brow * k, h2, n); g.clip(); g.drawImage(s.canvas, (q ? -d : d) * k, 0); g.restore(); } g.globalCompositeOperation = 'source-over';
    lift = peak(s.canvas) / k;
  }
  const out = board(size, size); out.fillStyle = back; out.fillRect(0, 0, size, size); out.drawImage(g.canvas, (size - n) / 2, Math.max(-8, 14 - lift) * k); return out.canvas;
}
/** 그림 안에 '가상 인물' 표시를 새긴다. 둥글게 잘려도 남도록 아래 가운데에 둔다 */
export async function mixJpeg(m: Mix, back: string): Promise<string> {
  const n = 720, cv = await drawMix(m, n, back), g = cv.getContext('2d')!, text = tr('가상 인물');
  g.font = `700 34px ${APP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(text).width + 44, y = n - 62; g.fillStyle = 'rgb(0 0 0 / .72)'; g.beginPath(); g.roundRect((n - w) / 2, y - 28, w, 56, 28); g.fill(); g.fillStyle = '#fff'; g.fillText(text, n / 2, y + 2);
  return cv.toDataURL('image/jpeg', .92);
}
const LOOK: Record<Piece, readonly Ratio[]> = { face: ['faceW', 'jaw', 'chin'], eyes: ['eyeW', 'eyeH', 'tilt'], brows: ['browY'], nose: ['noseW', 'noseH'], mouth: ['mouthW'] };
/** 셀카에서 잰 비율과 가장 비슷한 부위. 잰 값은 남기지 않는다 */
export function likely(shape: Record<Ratio, number>, man: boolean): Record<Piece, number> {
  const list = FACES[man ? 'm' : 'w'], best = (k: Piece) => list.map((f, i) => [LOOK[k].reduce((n, r) => n + (f.shape[r]! - shape[r]) ** 2, 0), i] as const).sort((a, b) => a[0] - b[0])[0]![1];
  return { face: best('face'), eyes: best('eyes'), brows: best('brows'), nose: best('nose'), mouth: best('mouth') };
}
