/** 몽타주 얼굴(실사와 3D 카툰). 얼굴형 그림 위에 눈·눈썹·코·입 그림을 이어 붙이고 옷·머리·안경을 겹친다.
 * 그림은 모두 그림 모델로 만든 가상 인물이고(docs/아바타_자료_출처.md) 같은 틀(턱 끝과 얼굴 너비)에 맞춰 두었다. 만드는 법: scripts/avatar-photo/, scripts/avatar-toon/ */
import { FACES, HAIR_AT, SIZE, type Box, type Face, type Part } from './face-mix-data.ts';
import { TOON_FACES, TOON_HAIR_AT } from './face-toon-data.ts';
import { FLAT } from './avatar-flat-data.ts';
import type { Ratio } from './app/look-alike.ts';
import { ART, HAIR_TONES, MOLES, SIZES, TONES, type Line, type Mix, type Piece, type Size } from './avatar-photo.ts';
import { h, tr } from '../ui/dom.ts';
import { APP_FONT } from '../ui/font.ts';

const FOLDER = (m: Mix) => (m.toon ? 'avatar-toon/' : 'avatar-mix/'), facesOf = (toon: boolean, man: boolean) => (toon ? TOON_FACES : FACES)[man ? 'm' : 'w'], got = new Map<string, Promise<ImageBitmap>>();
/** 고른 그림만 받는다. 많이 바꿔 봐도 메모리가 넘치지 않게 가장 오래된 것부터 버린다 */
function load(name: string): Promise<ImageBitmap> {
  let p = got.get(name); if (p) { got.delete(name); got.set(name, p); return p; }
  p = fetch(`./${name}.webp${ART}`).then((r) => { if (!r.ok) throw new Error(`avatar-mix ${r.status}`); return r.blob(); }).then((b) => createImageBitmap(b)); p.catch(() => got.delete(name)); got.set(name, p);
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
/** 귀 모양마다 위쪽과 아래쪽을 바깥으로 미는 정도, 귓불을 내리는 정도(EAR_SHAPES 차례) */
const LUG = [[0, 0, 0], [.07, .06, -3], [-.05, -.05, 5], [.11, -.05, 0], [-.01, .08, 9], [-.09, -.08, 0], [.13, .06, 0]] as const;
/** 얼굴 너비·광대뼈·볼살·턱·귀. 얼굴 가운데 세로줄에서 멀수록 옆으로 밀고, 얼굴 바깥은 천천히 제자리로 돌아온다. 턱 길이는 입 아래만 세로로 늘인다 */
function mold(g: CanvasRenderingContext2D, f: Face, z: (s: Size) => number, k: number, shape: number) {
  const [up, low2, lobe] = LUG[shape]!, smile = z('smile') * 9, face = z('faceW') * .08, bone = z('bone') * .085, cheek = z('cheek') * .09, jaw = z('jaw') * .13, ear = z('ear') * .1, chin = z('chinL') * 13; if (!face && !bone && !cheek && !jaw && !ear && !chin && !shape && !smile) return;
  const w = g.canvas.width, t = g.canvas.height, out = g.createImageData(w, t), a = g.getImageData(0, 0, w, t).data, b = out.data, eye = f.eyeL[1], lip = f.mouth[1], half = f.half * k, mid = f.mid * k, low = lip + f.mouth[3] + 4;
  for (let y = 0; y < t; y++) {
    const Y = y / k, inout = ease((Y - f.brow + f.half * 1.15) / (f.half * .7)) * (1 - ease((Y - f.chin + 6) / (f.half * .42)));
    const push = (face + bone * hill(Y, eye + (lip - eye) * .42, f.half * .5) + cheek * hill(Y, lip - 6, f.half * .55) + jaw * hill(Y, lip + (f.chin - lip) * .42, f.half * .62)) * inout, lug = ear * hill(Y, eye + f.half * .22, f.half * .5) + up * hill(Y, eye - f.half * .02, f.half * .34) + low2 * hill(Y, eye + f.half * .42, f.half * .3), drop = lobe * hill(Y, eye + f.half * .5, f.half * .34), grin = smile * hill(Y, lip, f.half * .3);
    // 턱 끝까지 늘인 만큼을 목에서 되돌린다
    const tuck = !chin || Y < low ? 0 : Y < f.chin ? chin * ease((Y - low) / (f.chin - low)) : chin * (1 - ease((Y - f.chin) / 70)), still = !drop && !grin;
    for (let x = 0; x < w; x++) {
      const u = Math.abs(x - mid) / half, wgt = u < 1 ? u : Math.max(0, (1.7 - u) / .7), far = lug ? lug * hill(u, 1.12, .3) : 0, sx = Math.max(0, Math.min(w - 2, x - Math.sign(x - mid) * (wgt * push + far) * half)), i = Math.floor(sx), q = sx - i, down = still ? tuck : tuck + drop * hill(u, 1.1, .24) - grin * hill(Math.abs(x - f.mouth[0] * k) / (f.mouth[2] * k), 1, .62), sy = Math.max(0, Math.min(t - 2, y - down * k)), j = Math.floor(sy), v = sy - j, e = (y * w + x) * 4, o = (j * w + i) * 4, p = o + w * 4;
      for (let c = 0; c < 4; c++) b[e + c] = (a[o + c]! * (1 - q) + a[o + 4 + c]! * q) * (1 - v) + (a[p + c]! * (1 - q) + a[p + 4 + c]! * q) * v;
    }
  }
  g.putImageData(out, 0, 0);
}
/** 속눈썹. 눈꺼풀 선(바깥에서 안쪽으로 9점)을 따라 한 올씩 그린다. 길이, 올 수, 굵기, 눈꼬리 선, 아래 속눈썹 */
const LASH = [null, [7, 24, .9, 0, 0], [10, 30, 1, 0, 0], [9, 46, 1.25, 0, 0], [12, 30, 1.1, 9, 0], [9, 28, 1, 0, 1], [0, 0, 0, 11, 0]] as const;
function lashes(g: CanvasRenderingContext2D, up: readonly number[], low: readonly number[], side: number, kind: number, k: number, bold: number) {
  const L = LASH[kind]; if (!L) return; const [len, count, thick, wing, under] = [L[0] * bold, Math.round(L[1] / bold), L[2] * bold, L[3] * bold, L[4]], // 카툰은 눈꺼풀 선이 굵어서 길고 굵게
    P = (a: readonly number[], t: number) => { const i = Math.min(7, Math.floor(t * 8)), q = t * 8 - i; return [a[i * 2]! * (1 - q) + a[i * 2 + 2]! * q, a[i * 2 + 1]! * (1 - q) + a[i * 2 + 3]! * q] as const; };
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
const flesh = (a: Uint8ClampedArray, e: number) => Math.max(0, Math.min(1, (a[e]! - a[e + 2]! - 28) / 12));
const skin = (tone: number, cloth: boolean) => { const base = rgb(TONES[1]), r = rgb(TONES[tone]!).map((v, i) => v / base[i]!); return (a: Uint8ClampedArray, e: number, hair = 0) => { const m = cloth ? flesh(a, e) : 1 - hair; if (m) for (let c = 0; c < 3; c++) a[e + c] = a[e + c]! * (1 + (r[c]! - 1) * m); }; };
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
const id = (m: Mix, k: string, n: number) => `${FOLDER(m)}${m.man ? 'm' : 'w'}${k}${n}`;

/** 그림은 얼굴 너비를 맞춰 두었으니, 원래 갸름하거나 넓적했던 만큼 되돌리고 조금 더 뚜렷하게 한다. 평균은 처음 49명으로 고정한다. 얼굴을 더해도 전에 만든 아바타가 달라지지 않는다 */
const lean = (m: Mix, f: Face): Partial<Record<Size, number>> => {
  const list = facesOf(m.toon, m.man).slice(0, 49), off = (r: Ratio, k: number) => Math.max(-.8, Math.min(.8, (f.shape[r] - list.reduce((n, x) => n + x.shape[r], 0) / list.length) * k));
  return { faceW: off('faceW', 3), jaw: off('jaw', 2) };
};
const METAL = { gold: ['#8a6420', '#e9c670', '#fff3cf'], silver: ['#767b83', '#d3d7dc', '#ffffff'], pearl: ['#b9ab9b', '#f3ece2', '#ffffff'], stone: ['#8d99a6', '#eef6fb', '#ffffff'] } as const;
/** 알 하나: 가장자리가 어둡고 왼쪽 위가 밝다 */
const bead = (g: CanvasRenderingContext2D, x: number, y: number, r: number, [dark, body, shine]: readonly [string, string, string]) => { const c = g.createRadialGradient(x - r * .35, y - r * .4, r * .05, x, y, r); c.addColorStop(0, shine); c.addColorStop(.42, body); c.addColorStop(1, dark); g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
/** 귓불 자리: 귀 높이에서 바깥 테두리가 안쪽으로 가장 크게 꺾이는 곳 */
function lobes(g: CanvasRenderingContext2D, f: Face, k: number): (readonly [number, number])[] {
  const w = g.canvas.width, y0 = Math.round((f.eyeL[1] + f.half * .3) * k), y1 = Math.round((f.mouth[1] + f.half * .12) * k), a = g.getImageData(0, y0, w, y1 - y0).data, mid = Math.round(f.mid * k), step = Math.max(2, Math.round(7 * k));
  return [-1, 1].map((s) => {
    const edge: number[] = []; for (let y = 0; y < y1 - y0; y++) { let x = s < 0 ? 0 : w - 1; while (x !== mid && a[(y * w + x) * 4 + 3]! < 128) x -= s; edge.push(Math.abs(x - mid)); }
    let at = 0, most = -1; for (let y = step; y < edge.length - step; y++) { const d = edge[y - step]! - edge[y + step]!; if (d > most) { most = d; at = y; } }
    return [f.mid + s * (edge[Math.max(0, at - step)]! / k - 6.5), (y0 + at) / k - 6] as const;
  });
}
/** 귀걸이. 머리보다 먼저 그려서 긴 머리에는 가려진다 */
function rings(g: CanvasRenderingContext2D, f: Face, kind: number, k: number) {
  const at = lobes(g, f, k); g.save(); g.scale(k, k); g.lineCap = 'round'; g.shadowColor = 'rgb(60 30 18 / .45)'; g.shadowBlur = 3 * k; g.shadowOffsetY = 2 * k;
  for (const [x, y] of at) {
    if (kind < 5) bead(g, x, y, [0, 4, 4, 5.6, 4.6][kind]!, METAL[(['gold', 'gold', 'silver', 'pearl', 'stone'] as const)[kind]!]);
    else if (kind < 7) { const c = METAL[kind === 5 ? 'gold' : 'silver'], r = 12, l = g.createLinearGradient(x - r, y, x + r, y + r * 2); l.addColorStop(0, c[1]); l.addColorStop(.35, c[2]); l.addColorStop(.6, c[1]); l.addColorStop(1, c[0]); g.strokeStyle = l; g.lineWidth = 2.8; g.beginPath(); g.ellipse(x, y + r, r * .78, r, 0, -1.2, 4.3); g.stroke(); }
    else { g.strokeStyle = METAL.gold[1]; g.lineWidth = kind === 7 ? 1.3 : 2.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + (kind === 7 ? 17 : 25)); g.stroke(); bead(g, x, y, 2.6, METAL.gold); if (kind === 7) bead(g, x, y + 21, 5.8, METAL.pearl); }
  }
  g.restore();
}
/** 코걸이. 그림에서 왼쪽 콧방울에 단다 */
function stud(g: CanvasRenderingContext2D, f: Face, kind: number, z: (s: Size) => number, k: number) {
  const [cx, cy, w, t] = f.nose, x = cx - w * (.6 + z('noseW') * .12), y = cy + t * (.6 + z('noseL') * .1) + z('noseY') * 8, c = METAL[(['stone', 'gold', 'silver', 'gold', 'silver'] as const)[kind - 1]!];
  g.save(); g.scale(k, k); g.shadowColor = 'rgb(60 30 18 / .5)'; g.shadowBlur = 2 * k; g.shadowOffsetY = 1.2 * k;
  if (kind < 4) bead(g, x, y, 2.9, c); else { g.lineCap = 'round'; g.strokeStyle = c[1]; g.lineWidth = 2; g.beginPath(); g.ellipse(x - 1, y + 4, 4.6, 5.6, 0, -.6, 4.2); g.stroke(); g.strokeStyle = c[2]; g.lineWidth = .8; g.beginPath(); g.ellipse(x - 1, y + 4, 4.6, 5.6, 0, 1.4, 2.8); g.stroke(); }
  g.restore();
}
/** 목걸이. 살에 닿는 짧은 것은 옷깃에 가려지고, 긴 것(7)만 옷 위에 그린다 */
function chain(g: CanvasRenderingContext2D, f: Face, kind: number, k: number) {
  const long = kind === 7, half = long ? 104 : 116, y0 = f.chin + (long ? 14 : 2), low = long ? 178 : [0, 82, 82, 76, 78, 80, 60][kind]!, P = (t: number) => { const u = t * 2 - 1; return [f.mid + u * half, y0 + low * (1 - Math.abs(u) ** (long ? 1.6 : 2.2))] as const; };
  const c = METAL[(['gold', 'gold', 'silver', 'pearl', 'gold', 'silver', 'gold', 'gold'] as const)[kind]!]; g.save(); g.scale(k, k); g.shadowColor = 'rgb(60 30 18 / .5)'; g.shadowBlur = 3 * k; g.shadowOffsetY = 2 * k; g.lineJoin = 'round';
  if (kind === 3) for (let i = 0; i <= 26; i++) { const [x, y] = P(i / 26); bead(g, x, y, 4.1, c); }
  else {
    const line = () => { g.beginPath(); for (let i = 0; i <= 40; i++) g.lineTo(...P(i / 40)); g.stroke(); }; g.strokeStyle = kind === 6 ? '#1b1a1c' : c[1]; g.lineWidth = kind === 6 ? 4 : long ? 2 : 1.5; line();
    if (kind !== 6) { g.shadowColor = 'transparent'; g.setLineDash([1.6, 1.7]); g.strokeStyle = c[0]; g.lineWidth *= .7; line(); g.setLineDash([]); }
    const [x, y] = P(.5); if (kind === 4) { g.fillStyle = c[1]; g.beginPath(); g.moveTo(x, y + 13); g.bezierCurveTo(x - 13, y + 4, x - 6, y - 4, x, y + 2); g.bezierCurveTo(x + 6, y - 4, x + 13, y + 4, x, y + 13); g.fill(); } else if (kind === 5) bead(g, x, y + 4, 4.6, METAL.stone); else if (long) bead(g, x, y + 8, 8, c);
  }
  g.restore();
}
/** 옷 그림의 가장자리가 보이지 않게 가운데만 보여 준다 */
const VIEW = 672;
/** 만드는 화면의 가로세로 비율. 옷 그림이 옆에서 잘린 자리는 가장자리를 뒤집어 어깨선처럼 내려가게 이어 그린다. 그림은 g의 (x, y)에 n×n으로 놓여 있다 */
export const WIDE = 1.25;
function arms(g: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, n: number) {
  const s = img.width / n, k = n / SIZE; g.save(); g.beginPath(); g.rect(x - n, y + n / 2, n * 3, n / 2); g.clip();
  for (let d = 0, end = 90 * k; d < end; d++) { const v = d / k, low = y + (1.1 * v + .012 * v * v) * k; g.drawImage(img, (d + 2) * s, 0, s, img.height, Math.round(x) - d, low, 1, n); g.drawImage(img, img.width - (d + 3) * s, 0, s, img.height, Math.round(x + n) + d - 1, low, 1, n); }
  g.restore();
}
/** 얼굴(안경과 귀걸이까지)과 그 앞의 머리를 n×n 그림 두 장으로 만든다. 옷은 그 사이에 들어간다 */
async function headOf(m: Mix, n: number, body = false) {
  const list = facesOf(m.toon, m.man), f = list[m.face]!, k = n / SIZE, born = lean(m, f), z = (s: Size) => Math.max(-1.6, Math.min(1.6, (m.size[s] ?? 0) + (born[s] ?? 0))), name = (i: number) => id(m, '', i + 1), part = (i: number) => (i < 0 ? null : Promise.all([load(name(i)), load(`${name(i)}b`)] as const));
  const [whole, bare, eyes, brows, nose, mouth, hair, hat] = await Promise.all([load(name(m.face)), load(`${name(m.face)}b`), part(m.eyes), part(m.brows), part(m.nose), part(m.mouth), m.hat ? null : m.hair ? load(id(m, 'h', m.hair)) : null, m.hat ? load(id(m, 't', m.hat)) : null]);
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
    lashes(g, lid(s < 0 ? who.upR : who.upL), lid(s < 0 ? who.lowR : who.lowL), s, m.lash, k, m.toon ? 1.9 : 1);
  }
  mold(g, f, z, k, m.lug);
  if (body) { // 전신에서는 어깨살과 목 아래를 지워 몸 그림의 맨살에 이어지게 한다
    const im = g.getImageData(0, 0, n, n), a = im.data, s = f.half * k / BODY.half, wide = m.man ? 40 : 33;
    for (let y = Math.floor(f.chin * k - 14 * s); y < n; y++) for (let x = 0, v = (y - f.chin * k) / s, half = wide + (v < 4 ? Math.max(0, 1 - v) : 12 * Math.min(1, (v - 4) / 16) ** 2), soft = 1.5 + 8 * ease((v - 16) / 8); x < n; x++) a[(y * n + x) * 4 + 3]! *= (1 - ease((v - 24) / 18)) * (1 - ease((Math.abs(x - f.mid * k) / s - half + soft) / soft));
    g.putImageData(im, 0, 0);
  }
  const dot = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x * k, y * k, r * k, 0, 7); g.fill(); };
  if (m.freckle) for (let i = 0; i < 46; i++) { const a = Math.sin(i * 12.9898) * 43758.5453, b = Math.sin(i * 78.233) * 12543.123, u = a - Math.floor(a), v = b - Math.floor(b); dot(f.nose[0] + (u * 2 - 1) * f.half * .72, f.nose[1] + (v - .45) * f.half * .34 + Math.abs(u * 2 - 1) * 3, .7 + v * .7, `rgb(150 88 58 / ${(.18 + u * .22).toFixed(2)})`); }
  for (const i of m.moles) { const [, at, x, y] = MOLES[i]!, b = f[at]; dot(b[0] + x * f.half, b[1] + y * f.half, 2.4, 'rgb(62 36 28 / .85)'); }
  if (m.stud && m.nose >= 0) stud(g, f, m.stud, z, k);
  if (m.ring) rings(g, f, m.ring, k);
  if (m.glasses) specs(g, f, m.glasses - 1, k); // 머리보다 먼저 그려 안경다리가 머리 밑으로 들어간다
  let lift = 40, front: HTMLCanvasElement | null = null; const over = hat ?? hair, at = (m.toon ? TOON_HAIR_AT : HAIR_AT)[m.man ? 'm' : 'w'];
  if (over) { // 이마 높이가 얼굴마다 달라 이마와 정수리만 세로로 늘이고 줄인다
    const s = board(n, n), H = over.height / SIZE, W = over.width, crown = Math.min(1, f.top / at.top), rows = [[0, at.top, f.top - at.top * crown, f.top], [at.top, at.brow, f.top, f.brow], [at.brow, SIZE, f.brow, SIZE]] as const;
    for (const [y0, y1, t0, t1] of rows) s.drawImage(over, 0, y0 * H, W, (y1 - y0) * H, 0, Math.round(t0 * k), n, Math.round(t1 * k) - Math.round(t0 * k)); if (!hat && m.hairC) each(s, dye(m.hairC, false));
    // 얼굴과 머리 사이로 바탕이 비치지 않게, 머리를 안쪽으로 조금씩 밀어 얼굴 뒤에 깐다
    g.globalCompositeOperation = 'destination-over'; const h2 = n / 2; for (const d of [10, 22, 36]) for (const q of [0, 1]) { g.save(); g.beginPath(); g.rect(q * h2, f.brow * k, h2, body ? (f.chin - f.brow + f.half * .4) * k : n); g.clip(); g.drawImage(s.canvas, (q ? -d : d) * k, 0); g.restore(); } g.globalCompositeOperation = 'source-over';
    lift = peak(s.canvas) / k; front = s.canvas;
  }
  return { face: g.canvas, front, lift, f };
}
/** 고른 대로 size×size 상체 그림을 만든다. wide면 옷까지 다 보이게 옆으로 넓힌다 */
export async function drawMix(m: Mix, size: number, back: string, wide = false): Promise<HTMLCanvasElement> {
  const n = Math.round(size * SIZE / (wide ? SIZE - 8 : VIEW)), k = n / SIZE, [{ face, front, lift, f }, top] = await Promise.all([headOf(m, n), load(id(m, 'c', m.top))]), g = board(n, n);
  g.drawImage(face, 0, 0); const c = board(n, n), at = m.neck ? board(n, n) : null; c.drawImage(top, 0, 0, n, n); if (at) { chain(at, f, m.neck, k); if (m.neck !== 7) { const q = board(n, n); q.drawImage(top, 0, 0, n, n); each(q, (a, e) => { a[e + 3]! *= 1 - flesh(a, e); }); at.globalCompositeOperation = 'destination-out'; at.drawImage(q.canvas, 0, 0); } }
  if (m.tone !== 1) each(c, skin(m.tone, true)); g.drawImage(c.canvas, 0, 0); if (at) { at.globalCompositeOperation = 'destination-in'; at.drawImage(g.canvas, 0, 0); g.drawImage(at.canvas, 0, 0); } if (front) g.drawImage(front, 0, 0);
  const w = wide ? size * WIDE : size, out = board(w, size), x = (w - n) / 2, y = Math.max(-8, 14 - lift) * k; out.fillStyle = back; out.fillRect(0, 0, w, size); if (wide) arms(out, c.canvas, x, y, n); out.drawImage(g.canvas, x, y); return out.canvas;
}
/** 2D 평면 그림. 완성된 사람 위에 안경만 그린다 */
export async function drawLine(l: Line, size: number, back: string, wide = false): Promise<HTMLCanvasElement> {
  const w = wide ? size * WIDE : size, g = board(w, size), s = l.man ? 'm' : 'w', img = await load(`avatar-flat/${s}${l.who + 1}`); g.fillStyle = back; g.fillRect(0, 0, w, size); if (wide) { arms(g, img, (w - size) / 2, 0, size); g.translate((w - size) / 2, 0); } g.drawImage(img, 0, 0, size, size); if (l.glasses) specs(g, FLAT[s][l.who]!, l.glasses - 1, size / SIZE); return g.canvas;
}
/** 전신 그림의 틀: 너비, 높이, 얼굴 가운데, 턱 끝, 얼굴 너비의 반, 발끝. scripts/avatar-photo/body.py와 같은 값 */
export const BODY = { w: 720, h: 1280, x: 360, chin: 232, half: 50, foot: 1236 } as const;
/** 전신. 몸 그림 위에 만든 얼굴을 맞춰 얹는다. 키와 체형은 목 아래만 늘이고 줄인다 */
export async function drawFull(m: Mix, w: number, back: string): Promise<HTMLCanvasElement> {
  const u = w / BODY.w, t = Math.round(BODY.h * u), n = Math.round(Math.min(SIZE, SIZE * BODY.half / 138 * u * 2)), file = id(m, 'f', m.body + 1), [{ face, front, f }, wear, bare] = await Promise.all([headOf(m, n, true), load(file), load(`${file}s`)]);
  const out = board(w, t), wide = 1 + (m.size.build ?? 0) * .09, long = 1 + (m.size.tall ?? 0) * .045, top = BODY.foot - (BODY.foot - BODY.chin) * long, s = BODY.half / f.half, X = BODY.x - f.mid * s, Y = top - f.chin * s; out.scale(u, u); out.fillStyle = back; out.fillRect(0, 0, BODY.w, BODY.h);
  const body = (o: CanvasRenderingContext2D, img: CanvasImageSource) => { o.save(); o.translate(BODY.x, top); o.scale(wide, long); o.drawImage(img, -BODY.x, -BODY.chin, BODY.w, BODY.h); o.restore(); }, head = (o: CanvasRenderingContext2D, img: HTMLCanvasElement) => o.drawImage(img, X, Y, SIZE * s, SIZE * s);
  // 발밑 그림자
  out.save(); out.translate(BODY.x, BODY.foot - 8); out.scale(1, .1); const g = out.createRadialGradient(0, 0, 20, 0, 0, 190 * wide); g.addColorStop(0, 'rgb(0 0 0 / .3)'); g.addColorStop(1, 'rgb(0 0 0 / 0)'); out.fillStyle = g; out.fillRect(-220, -220, 440, 440); out.restore();
  const c = board(BODY.w, BODY.h); c.drawImage(bare, 0, 0, BODY.w, BODY.h); if (m.tone !== 1) each(c, skin(m.tone, false)); const all = board(w, t); all.scale(u, u); body(all, c.canvas); head(all, face);
  // 목걸이는 사람 안쪽에만 그린다. 긴 것은 옷 위, 나머지는 옷 밑
  const hang = () => { all.save(); all.globalCompositeOperation = 'source-atop'; all.translate(X, Y); chain(all, f, m.neck, s); all.restore(); };
  if (m.neck && m.neck !== 7) hang(); body(all, wear); if (m.neck === 7) hang(); out.drawImage(all.canvas, 0, 0, BODY.w, BODY.h);
  if (front) { // 긴 머리는 상체 그림의 아래 끝에서 잘려 있으므로 끝을 가늘고 들쭉날쭉하게 마무리한다
    const q = front.getContext('2d')!, im = q.getImageData(0, 0, n, n), a = im.data, e = n / SIZE; const wave = (v: number) => Math.sin(v * 1.3) * 2 + Math.sin(v * .31 + 2) * 4 + Math.sin(v * .083) * 9; for (let x = 0; x < n; x++) { const v = x / e, end = 668 + wave(v) - Math.max(0, Math.abs(v - f.mid) - 150) ** 1.3 * .3 - Math.max(0, 120 - Math.abs(v - f.mid)) * .7; for (let y = Math.floor(400 * e); y < n; y++) a[(y * n + x) * 4 + 3]! *= 1 - ease((y / e - end + 46) / 50); } q.putImageData(im, 0, 0); head(out, front);
  }
  return out.canvas;
}
/** 전신 그림에서 얼굴과 가슴께만 크게 */
export async function drawNear(m: Mix, size: number, back: string, wide = false): Promise<HTMLCanvasElement> {
  const side = 400, cv = await drawFull(m, Math.round(size * BODY.w / side), back), r = wide ? WIDE : 1, g = board(size * r, size), q = cv.width / BODY.w; g.drawImage(cv, (BODY.x - side * r / 2) * q, 36 * q, side * r * q, side * q, 0, 0, size * r, size); return g.canvas;
}
/** 그림 안에 '가상 인물' 표시를 새긴다. 둥글게 잘려도 남도록 아래 가운데에 둔다 */
function sign(cv: HTMLCanvasElement, toon = false): string {
  if (toon) return cv.toDataURL('image/jpeg', .92); // 만화 그림은 실제 사람으로 오해할 일이 없다
  const g = cv.getContext('2d')!, n = cv.width, text = tr('가상 인물'); g.setTransform(1, 0, 0, 1, 0, 0);
  g.font = `700 34px ${APP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(text).width + 44, y = cv.height - (cv.height > n ? 38 : 62); g.fillStyle = 'rgb(0 0 0 / .72)'; g.beginPath(); g.roundRect((n - w) / 2, y - 28, w, 56, 28); g.fill(); g.fillStyle = '#fff'; g.fillText(text, n / 2, y + 2);
  return cv.toDataURL('image/jpeg', .92);
}
/** 프로필 사진(정사각형). 전신으로 만들었으면 가슴께까지 보이게 자른다 */
export async function mixJpeg(m: Mix, back: string): Promise<string> {
  if (!m.full) return sign(await drawMix(m, 720, back), m.toon);
  return sign(await drawNear(m, 720, back));
}
/** 전신 사진(9:16) */
export const fullJpeg = async (m: Mix, back: string): Promise<string> => sign(await drawFull(m, 1080, back));
const LOOK: Record<Piece, readonly Ratio[]> = { face: ['faceW', 'jaw', 'chin'], eyes: ['eyeW', 'eyeH', 'tilt'], brows: ['browY'], nose: ['noseW', 'noseH'], mouth: ['mouthW'] };
/** 셀카에서 잰 비율과 가장 비슷한 부위. 잰 값은 남기지 않는다 */
export function likely(shape: Record<Ratio, number>, man: boolean, toon = false): Record<Piece, number> {
  const list = facesOf(toon, man), best = (k: Piece) => list.map((f, i) => [LOOK[k].reduce((n, r) => n + (f.shape[r]! - shape[r]) ** 2, 0), i] as const).sort((a, b) => a[0] - b[0])[0]![1];
  return { face: best('face'), eyes: best('eyes'), brows: best('brows'), nose: best('nose'), mouth: best('mouth') };
}
/** 셀카의 비율과 가장 비슷한 2D 사람 */
export const likelyLine = (shape: Record<Ratio, number>, man: boolean): number => FLAT[man ? 'm' : 'w'].map((f, i) => [(Object.keys(f.shape) as Ratio[]).reduce((n, r) => n + (f.shape[r] - shape[r]) ** 2, 0), i] as const).sort((a, b) => a[0] - b[0])[0]![1];
