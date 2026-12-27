/** 카드·포스터 그리기. 화면에 보이는 것과 저장한 그림이 같도록 둘 다 이 함수로 그린다. 모두 기기 안에서만 돈다 */
import { LETTER_FACES } from './font.ts';
import { chip, LUX, lux, METALS, paint, type Lux } from './card-lux.ts';

export const SIZES = { card: ['카드', 1080, 1350], wallet: ['멤버십 카드', 1080, 680], square: ['정사각', 1080, 1080], story: ['세로 화면', 1080, 1920], a4: ['A4 포스터', 1240, 1754] } as const;
export type Size = keyof typeof SIZES;
export const LAYOUTS = { top: '그림 위', mid: '그림 가운데', poster: '포스터', full: '사진 가득', pass: '멤버십' } as const;
export type Layout = keyof typeof LAYOUTS;
export const SHAPES = { round: '둥근 네모', rect: '네모', circle: '동그라미', heart: '하트', arch: '아치', cut: '사람만' } as const;
export type Shape = keyof typeof SHAPES;
export type Face = keyof typeof LETTER_FACES;
export type Deco = 'none' | 'confetti' | 'snow' | 'petals' | 'rays' | 'frame' | 'dots' | 'hearts' | 'leaves' | 'stripe' | Lux;
export const DECOS: Record<Deco, string> = { none: '없음', confetti: '종이 가루', snow: '눈', petals: '꽃잎', rays: '햇살', frame: '테두리', dots: '물방울', hearts: '하트', leaves: '잎', stripe: '줄무늬', ...LUX };
/** 배경: 두 색 또는 public/bg-photos의 번호(출처는 credits.json). light는 밝은 사진이라 어두운 막을 깔지 않는다 */
export type Bg = { a: string; b: string } | { photo: string; light?: true };
export interface Sticker { id: number; pic: string; x: number; y: number; size: number; rot: number }
export interface CardState { size: Size; layout: Layout; bg: Bg; deco: Deco; art: string; shape: Shape; zoom: number; px: number; py: number; title: string; body: string; date: string; place: string; face: Face; ink: string; point: string; big: number; stickers: Sticker[] }
export interface Pics { photo: HTMLCanvasElement | null; cut: HTMLCanvasElement | null; get(src: string): HTMLImageElement | null }
type G = CanvasRenderingContext2D;
export interface Box { x: number; y: number; w: number; h: number }

const isPhoto = (b: Bg): b is { photo: string } => 'photo' in b;
export const artSrc = (n: string) => `./greet/${n}.svg`, bgSrc = (n: string) => `./bg-photos/${n}.webp`, picSrc = (n: string) => `./3d/${n}.webp`;
/** 이 상태를 그리는 데 필요한 그림 주소 */
export const needs = (s: CardState, photo: boolean) => [isPhoto(s.bg) ? bgSrc(s.bg.photo) : '', s.art && !photo ? artSrc(s.art) : '', ...s.stickers.map((k) => picSrc(k.pic))].filter(Boolean);
/** 바탕이 어두운지: 사진 바탕과 사진 가득은 위에 어두운 막을 깔아 늘 밝은 글자가 읽힌다 */
export const onDark = (s: CardState, photo: boolean) => (isPhoto(s.bg) && !s.bg.light) || (s.layout === 'full' && photo);

/** 줄바꿈: 낱말 사이에서 나누고, 한 낱말이 너무 길면 글자에서 나눈다 */
export function wrap(width: (t: string) => number, text: string, max: number): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    let now = '';
    for (const word of line.split(' ')) {
      const next = now ? `${now} ${word}` : word; if (width(next) <= max) { now = next; continue; }
      if (now) out.push(now); now = '';
      for (const ch of word) { if (now && width(now + ch) > max) { out.push(now); now = ch; } else now += ch; }
    }
    out.push(now);
  }
  return out;
}
const rnd = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
function path(g: G, shape: Shape, b: Box) {
  const { x, y, w, h } = b; g.beginPath();
  if (shape === 'circle') g.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, 7);
  else if (shape === 'heart') { const s = Math.min(w, h) / 2, cx = x + w / 2, cy = y + h / 2; g.moveTo(cx, cy + s * .95); g.bezierCurveTo(cx - s * 1.5, cy, cx - s * .95, cy - s * 1.15, cx, cy - s * .45); g.bezierCurveTo(cx + s * .95, cy - s * 1.15, cx + s * 1.5, cy, cx, cy + s * .95); }
  else if (shape === 'arch') { const r = w / 2; g.moveTo(x, y + h); g.lineTo(x, y + r); g.arc(x + r, y + r, r, Math.PI, 0); g.lineTo(x + w, y + h); }
  else g.roundRect(x, y, w, h, shape === 'round' ? w * .045 : 0);
  g.closePath();
}
function cover(g: G, img: CanvasImageSource, iw: number, ih: number, b: Box, zoom = 1, px = 0, py = 0) {
  const k = Math.max(b.w / iw, b.h / ih) * zoom, w = iw * k, h = ih * k; g.drawImage(img, b.x + (b.w - w) / 2 + px * (w - b.w) / 2, b.y + (b.h - h) / 2 + py * (h - b.h) / 2, w, h);
}
function deco(g: G, kind: Deco, W: number, H: number, point: string, ink: string) {
  g.save(); const bright = ['hsl(8 90% 68%)', 'hsl(46 95% 60%)', 'hsl(160 45% 52%)', 'hsl(330 85% 78%)', 'hsl(204 80% 66%)'];
  const edge = (i: number): [number, number] => { const x = rnd(i, 1), y = rnd(i, 2); return [(x < .5 ? x * .28 : 1 - (1 - x) * .28) * W, y * H]; }; // 가운데 글은 비워 두고 가장자리에 몰아 그린다
  if (kind === 'confetti') for (let i = 0; i < 70; i++) { const [x, y] = edge(i); g.save(); g.translate(x, y); g.rotate(rnd(i, 3) * 6); g.fillStyle = bright[i % 5]!; if (i % 3) g.fillRect(-W * .009, -W * .004, W * .018, W * .008); else { g.beginPath(); g.arc(0, 0, W * .005, 0, 7); g.fill(); } g.restore(); }
  if (kind === 'snow') { g.fillStyle = 'white'; for (let i = 0; i < 90; i++) { const [x, y] = edge(i); g.globalAlpha = .35 + rnd(i, 4) * .6; g.beginPath(); g.arc(x, y, W * (.002 + rnd(i, 5) * .006), 0, 7); g.fill(); } }
  if (kind === 'petals') for (let i = 0; i < 26; i++) { const [x, y] = edge(i), r = W * (.012 + rnd(i, 5) * .012); g.save(); g.translate(x, y); g.rotate(rnd(i, 3) * 6); g.globalAlpha = .75; g.fillStyle = i % 2 ? 'hsl(345 85% 84%)' : 'hsl(350 90% 90%)'; g.beginPath(); g.moveTo(0, r); g.quadraticCurveTo(-r * 1.1, -r * .2, 0, -r); g.quadraticCurveTo(r * 1.1, -r * .2, 0, r); g.fill(); g.restore(); }
  if (kind === 'hearts') for (let i = 0; i < 22; i++) { const [x, y] = edge(i), r = W * (.02 + rnd(i, 5) * .03); g.save(); g.translate(x, y); g.rotate((rnd(i, 3) - .5) * .8); g.globalAlpha = .5; g.fillStyle = bright[i % 2 ? 3 : 0]!; path(g, 'heart', { x: -r / 2, y: -r / 2, w: r, h: r }); g.fill(); g.restore(); }
  if (kind === 'dots') { g.fillStyle = point; g.globalAlpha = .16; for (let y = 0; y < H + 80; y += W * .075) for (let x = (Math.round(y / (W * .075)) % 2) * W * .0375; x < W + 40; x += W * .075) { g.beginPath(); g.arc(x, y, W * .008, 0, 7); g.fill(); } }
  if (kind === 'stripe') { g.fillStyle = point; g.globalAlpha = .1; for (let x = -H; x < W; x += W * .09) { g.beginPath(); g.moveTo(x, H); g.lineTo(x + W * .045, H); g.lineTo(x + W * .045 + H, 0); g.lineTo(x + H, 0); g.fill(); } }
  if (kind === 'rays') { g.fillStyle = point; g.globalAlpha = .22; const R = Math.hypot(W, H); for (let i = 0; i < 18; i++) { const a = i * Math.PI / 9; g.beginPath(); g.moveTo(W / 2, H * .4); g.lineTo(W / 2 + Math.cos(a) * R, H * .4 + Math.sin(a) * R); g.lineTo(W / 2 + Math.cos(a + Math.PI / 18) * R, H * .4 + Math.sin(a + Math.PI / 18) * R); g.fill(); } }
  if (kind === 'frame') { const m = W * .035; g.strokeStyle = ink; g.globalAlpha = .75; g.lineWidth = W * .0035; g.strokeRect(m, m, W - m * 2, H - m * 2); g.lineWidth = W * .0015; g.strokeRect(m * 1.35, m * 1.35, W - m * 2.7, H - m * 2.7); }
  if (kind === 'leaves') for (const [cx, cy, d] of [[0, 0, 0], [W, H, Math.PI]] as const) { g.save(); g.translate(cx, cy); g.rotate(d); for (let i = 0; i < 9; i++) { const a = .08 + i * .175, l = W * (.11 + (i % 3) * .035); g.save(); g.rotate(a); g.fillStyle = `hsl(${140 + (i % 3) * 14} ${28 + (i % 2) * 8}% ${52 + (i % 4) * 7}%)`; g.globalAlpha = .85; g.beginPath(); g.moveTo(W * .02, 0); g.quadraticCurveTo(l * .55, -W * .022, l, 0); g.quadraticCurveTo(l * .55, W * .022, W * .02, 0); g.fill(); g.restore(); } g.restore(); }
  g.restore();
}

/** 그린 뒤 사진 자리를 돌려준다(끌어서 맞출 때 쓴다) */
export function drawCard(g: G, s: CardState, p: Pics): Box {
  const [, W, H] = SIZES[s.size], weight = LETTER_FACES[s.face][2], pad = W * .085, wide = W - pad * 2, gap = W * .034;
  const shot = s.shape === 'cut' ? p.cut ?? p.photo : p.photo, full = s.layout === 'full' && !!p.photo, art = !p.photo && s.art ? p.get(artSrc(s.art)) : null, poster = s.layout === 'poster', left = poster, dark = onDark(s, !!p.photo);
  const ink = dark && !METALS[s.ink] ? 'white' : paint(g, s.ink, W, H); g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.textBaseline = 'alphabetic';
  // 바탕
  let bgPic: HTMLImageElement | null = null;
  if (full) cover(g, p.photo!, p.photo!.width, p.photo!.height, { x: 0, y: 0, w: W, h: H }, s.zoom, s.px, s.py);
  else if (isPhoto(s.bg)) { bgPic = p.get(bgSrc(s.bg.photo)); g.fillStyle = 'hsl(220 10% 30%)'; g.fillRect(0, 0, W, H); if (bgPic) cover(g, bgPic, bgPic.naturalWidth, bgPic.naturalHeight, { x: 0, y: 0, w: W, h: H }); g.fillStyle = s.bg.light ? 'rgb(255 255 255 / .5)' : 'rgb(0 0 0 / .38)'; g.fillRect(0, 0, W, H); }
  else { const f = g.createLinearGradient(0, 0, 0, H); f.addColorStop(0, s.bg.a); f.addColorStop(1, s.bg.b); g.fillStyle = f; g.fillRect(0, 0, W, H); }
  if (full) { const f = g.createLinearGradient(0, H * .35, 0, H); f.addColorStop(0, 'rgb(0 0 0 / 0)'); f.addColorStop(.6, 'rgb(0 0 0 / .6)'); f.addColorStop(1, 'rgb(0 0 0 / .8)'); g.fillStyle = f; g.fillRect(0, H * .35, W, H * .65); }
  if (!art || s.layout !== 'top') { if (Object.hasOwn(LUX, s.deco)) lux(g, s.deco as Lux, W, H, METALS[s.point] ? paint(g, s.point, W, H) : METALS[s.ink] ? ink : s.point); else deco(g, s.deco, W, H, s.point, typeof ink === 'string' ? ink : METALS[s.ink]![1]!); }

  // 글: 자리가 모자라면 조금씩 줄인다
  const font = (size: number, w: number) => { g.font = `${w} ${size}px ${LETTER_FACES[s.face][1]}`; }, lines = (t: string, size: number, w: number) => { font(size, w); return t.trim() ? wrap((x) => g.measureText(x).width, t.trim(), wide) : []; };
  const grow = s.face === 'pen' ? 1.3 : 1, facts = [s.date.trim(), s.place.trim()].filter(Boolean); let k = s.big / 100, t: string[] = [], b: string[] = [], f: string[] = [], ts = 0, bs = 0, fs = 0, th = 0, bh = 0, fh = 0, pic = 0;
  const bodyW = s.face === 'app' ? 400 : 400, hasPic = !!shot || !!art, floor = full ? 0 : hasPic ? H * .3 : 0;
  for (let n = 0; n < 14; n++) {
    ts = W * (poster ? .125 : .098) * k * grow; bs = W * .043 * k * grow; fs = W * .041 * k * grow; t = lines(s.title, ts, weight); b = lines(s.body, bs, bodyW); f = facts.flatMap((x) => lines(x, fs, s.face === 'app' ? 600 : weight));
    th = t.length * ts * 1.2; bh = b.length * bs * 1.55; fh = f.length ? f.length * fs * 1.5 + (poster ? gap * 2 : 0) : 0; const used = pad * (poster && f.length ? 1 : 2) + th + bh + fh + gap * ((t.length ? 1 : 0) + (b.length ? 1 : 0) + (f.length ? 1 : 0) + 1); pic = H - used;
    if (pic >= floor) break; k *= .92;
  }
  const put = (list: string[], size: number, w: number, step: number, y: number, color: string | CanvasGradient) => { font(size, w); g.fillStyle = color; g.textAlign = left ? 'left' : 'center'; if (dark) { g.shadowColor = 'rgb(0 0 0 / .45)'; g.shadowBlur = W * .012; } list.forEach((x, i) => g.fillText(x, left ? pad : W / 2, y + size * .95 + i * size * step)); g.shadowBlur = 0; return y + list.length * size * step + (list.length ? gap : 0); };
  const title = (y: number) => put(t, ts, weight, 1.2, y, ink), body = (y: number) => put(b, bs, bodyW, 1.55, y, ink);
  const info = (y: number) => put(f, fs, s.face === 'app' ? 600 : weight, 1.5, y, ink);
  let spot: Box = { x: 0, y: 0, w: W, h: H };
  const picture = (y: number, hh: number, bleed = false) => {
    if (art) { const box = bleed ? { x: 0, y: 0, w: W, h: y + hh } : (() => { const w = Math.min(wide, hh * 4 / 3), h = w * 3 / 4; return { x: (W - w) / 2, y: y + (hh - h) / 2, w, h }; })(); g.save(); if (!bleed) { path(g, 'round', box); g.clip(); } else { g.beginPath(); g.rect(box.x, box.y, box.w, box.h); g.clip(); } cover(g, art, 320, 240, box); g.restore(); return; }
    if (!shot) return;
    let w = Math.min(wide, hh * 1.3), h = hh; if (s.shape === 'circle' || s.shape === 'heart') w = h = Math.min(wide, hh); if (s.shape === 'arch') { h = hh; w = Math.min(wide, hh * .76); } if (poster && s.shape !== 'circle' && s.shape !== 'heart' && s.shape !== 'arch') w = wide;
    spot = { x: poster && s.shape !== 'cut' ? pad : (W - w) / 2, y: y + (hh - h) / 2, w, h };
    if (s.shape === 'cut' && p.cut) { const c = p.cut, r = Math.min(wide / c.width, hh / c.height) * s.zoom, cw = c.width * r, ch = c.height * r; g.save(); g.shadowColor = 'rgb(0 0 0 / .22)'; g.shadowBlur = W * .02; g.drawImage(c, (W - cw) / 2 + s.px * W * .3, y + hh - ch + s.py * hh * .3, cw, ch); g.restore(); spot = { x: pad, y, w: wide, h: hh }; return; }
    const line = W * .012; g.save(); g.shadowColor = 'rgb(0 0 0 / .16)'; g.shadowBlur = W * .02; g.shadowOffsetY = W * .006; g.fillStyle = 'white'; path(g, s.shape, { x: spot.x - line, y: spot.y - line, w: w + line * 2, h: h + line * 2 }); g.fill(); g.restore();
    g.save(); path(g, s.shape, spot); g.clip(); cover(g, shot, shot.width, shot.height, spot, s.zoom, s.px, s.py); g.restore();
  };
  const tall = Math.max(0, pic);
  if (s.layout === 'pass') {
    const u = Math.min(W, H * 1.6), x = W * .085, by = H - H * .115, stamps = s.deco === 'stamps', at = (t: string, size: number, w: number, y: number, right = false) => { font(size, w); g.textAlign = right ? 'right' : 'left'; g.fillStyle = ink; if (dark) { g.shadowColor = 'rgb(0 0 0 / .45)'; g.shadowBlur = W * .012; } g.fillText(t, right ? W - x : x, y, W * .83); g.shadowBlur = 0; };
    let size = u * .082 * s.big / 100 * grow, l = lines(s.title, size, weight); while (l.length > 2 && size > u * .03) l = lines(s.title, size *= .9, weight); l.forEach((v, i) => at(v, size, weight, H * .19 + i * size * 1.18)); const below = H * .19 + (l.length - 1) * size * 1.18;
    const small = u * .034 * grow; lines(s.body, small, 400).slice(0, stamps ? 1 : 3).forEach((v, i) => at(v, small, 400, below + small * 1.9 + i * small * 1.5));
    if (shot) { const w = u * .2; spot = { x: W - x - w, y: H * .11, w, h: w }; g.save(); path(g, s.shape === 'heart' ? 'heart' : s.shape === 'circle' ? 'circle' : 'round', spot); g.clip(); cover(g, shot, shot.width, shot.height, spot, s.zoom, s.px, s.py); g.restore(); } else if (!stamps) chip(g, W - x - u * .105, H * .12, u * .105, paint(g, METALS[s.point] ? s.point : METALS[s.ink] ? s.ink : 'silver', W, H));
    if (s.date.trim()) at(s.date.trim(), u * .04, 600, by); if (s.place.trim()) at(s.place.trim(), u * .034, 600, by, true);
  } else if (full) { let y = H - pad - (th + bh + fh + gap * ((t.length && (b.length || f.length) ? 1 : 0) + (b.length && f.length ? 1 : 0))); y = title(y); y = body(y); info(y); }
  else if (poster) {
    let y = title(pad); y = body(y); if (hasPic) picture(y, H - y - gap - (f.length ? fh : pad - gap));
    if (f.length) { g.fillStyle = s.point; g.fillRect(0, H - fh, W, fh); const keep = g.shadowBlur; g.shadowBlur = 0; font(fs, s.face === 'app' ? 600 : weight); g.fillStyle = 'hsl(0 0% 7%)'; g.textAlign = 'left'; f.forEach((x, i) => g.fillText(x, pad, H - fh + gap + fs * .98 + i * fs * 1.5)); g.shadowBlur = keep; }
  } else if (!hasPic) { let y = (H - th - bh - fh - gap * 2) / 2; y = title(y); y = body(y); info(y); }
  else if (s.layout === 'mid') { let y = title(pad); picture(y, tall); y += tall + gap; y = body(y); info(y); }
  else { if (art) picture(pad, tall, true); else picture(pad, tall); let y = pad + tall + gap; y = title(y); y = body(y); info(y); }
  for (const k2 of s.stickers) { const im = p.get(picSrc(k2.pic)); if (!im) continue; const w = W * k2.size / 100; g.save(); g.translate(k2.x * W, k2.y * H); g.rotate(k2.rot * Math.PI / 180); g.drawImage(im, -w / 2, -w / 2, w, w); g.restore(); }
  g.restore(); return spot;
}
