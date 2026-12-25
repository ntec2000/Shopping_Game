/** 문서 스캐너: 종이를 찍은 사진의 네 귀퉁이를 맞추면 반듯하게 편다. 모두 기기 안에서만 돈다 */
import { acts, h, set, toast } from '../ui/dom.ts';
import { saveFile } from '../ui/app-shell.ts';
import { actBtn } from '../talk/session.ts';
import { jpegPdf, quadMap, type Pt } from './data.ts';

type Quad = [Pt, Pt, Pt, Pt];
interface Sheet { data: Blob; w: number; h: number; el: HTMLCanvasElement }
/** 네 귀퉁이 안을 반듯한 종이로 편다. clear면 그늘을 지워 바탕을 희게 한다 */
export function flatten(src: HTMLCanvasElement, q: Quad, clear: boolean): HTMLCanvasElement {
  const far = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]), w0 = Math.max(far(q[0], q[1]), far(q[3], q[2])), h0 = Math.max(far(q[0], q[3]), far(q[1], q[2])), k = Math.min(1, 1800 / Math.max(w0, h0)), W = Math.max(40, Math.round(w0 * k)), H = Math.max(40, Math.round(h0 * k));
  const sw = src.width, sh = src.height, s = src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, sw, sh).data, c = h('canvas', { width: W, height: H }), g = c.getContext('2d', { willReadFrequently: true })!, im = g.createImageData(W, H), d = im.data, map = quadMap(q);
  for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) {
    const [px, py] = map((x + .5) / W, (y + .5) / H), X = Math.max(0, Math.min(sw - 1.001, px)), Y = Math.max(0, Math.min(sh - 1.001, py)), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, i = (y0 * sw + x0) * 4, r = i + (x0 < sw - 1 ? 4 : 0), b = i + (y0 < sh - 1 ? sw * 4 : 0), e = b + r - i;
    for (let n = 0; n < 3; n++) d[o + n] = (s[i + n]! * (1 - fx) + s[r + n]! * fx) * (1 - fy) + (s[b + n]! * (1 - fx) + s[e + n]! * fx) * fy; d[o + 3] = 255;
  }
  if (clear) { // 넓게 흐린 밝기로 나누면 그늘이 사라지고 글자만 남는다
    g.putImageData(im, 0, 0); const m = h('canvas', { width: Math.max(4, W >> 5), height: Math.max(4, H >> 5) }), mg = m.getContext('2d')!; mg.imageSmoothingQuality = 'high'; mg.drawImage(c, 0, 0, m.width, m.height); const wide = h('canvas', { width: W, height: H }), wg = wide.getContext('2d', { willReadFrequently: true })!; wg.imageSmoothingQuality = 'high'; wg.filter = 'blur(12px)'; wg.drawImage(m, 0, 0, W, H); const l = wg.getImageData(0, 0, W, H).data;
    for (let o = 0; o < d.length; o += 4) { const v = (d[o]! * .3 + d[o + 1]! * .59 + d[o + 2]! * .11) / Math.max(30, l[o]! * .3 + l[o + 1]! * .59 + l[o + 2]! * .11), t = Math.max(0, Math.min(255, (v - .45) / .47 * 255)); d[o] = d[o + 1] = d[o + 2] = t; }
  }
  g.putImageData(im, 0, 0); return c;
}
const jpeg = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => b ? ok(b) : no(new Error('사진을 만들지 못했어요.')), 'image/jpeg', .88));
const stamp = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace(/\D/g, '');

export function scanTool(): HTMLElement[] {
  const sheets: Sheet[] = [], stage = h('div', { class: 'tl-scan' }), list = h('div', { class: 'tl-sheets' }), end = h('div', {});
  const pick = (camera: boolean) => { const i = h('input', { type: 'file', accept: 'image/*', hidden: true, ...(camera ? { capture: 'environment' } : {}) }); i.onchange = () => { const f = i.files?.[0]; i.remove(); if (f) void crop(f).catch(() => toast('이 사진은 쓸 수 없어요.', 'err')); }; document.body.append(i); i.click(); };
  const start = () => set(stage, h('p', { class: 'muted' }, '종이를 찍고 네 귀퉁이를 맞추면 반듯하게 펴서 PDF로 저장해요. 사진은 이 기기 밖으로 나가지 않아요.'), acts(h('button', { type: 'button', class: 'btn', onclick: () => pick(true) }, sheets.length ? '한 장 더 찍기' : '종이 찍기'), h('button', { type: 'button', class: 'btn btn--line', onclick: () => pick(false) }, '사진에서 고르기')));
  async function crop(f: Blob) {
    const b = await createImageBitmap(f), k = Math.min(1, 2400 / Math.max(b.width, b.height)), c = h('canvas', { width: Math.round(b.width * k), height: Math.round(b.height * k), role: 'img', 'aria-label': '찍은 종이' }); c.getContext('2d', { willReadFrequently: true })!.drawImage(b, 0, 0, c.width, c.height); b.close();
    const q: Quad = [[.06, .06], [.94, .06], [.94, .94], [.06, .94]], view = h('canvas', { width: c.width, height: c.height, 'aria-hidden': 'true' }), frame = h('div', { class: 'tl-crop' }, c, view);
    const line = () => { const g = view.getContext('2d')!; g.clearRect(0, 0, view.width, view.height); g.fillStyle = 'rgb(0 0 0 / .45)'; g.beginPath(); g.rect(0, 0, view.width, view.height); q.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * view.width, y * view.height)); g.closePath(); g.fill('evenodd'); g.lineWidth = view.width / 160; g.strokeStyle = 'white'; g.beginPath(); q.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * view.width, y * view.height)); g.closePath(); g.stroke(); dots.forEach((d, i) => { d.style.left = `${q[i]![0] * 100}%`; d.style.top = `${q[i]![1] * 100}%`; }); };
    const dots = q.map((_, i) => { const d = h('button', { type: 'button', class: 'tl-dot', 'aria-label': ['왼쪽 위 귀퉁이', '오른쪽 위 귀퉁이', '오른쪽 아래 귀퉁이', '왼쪽 아래 귀퉁이'][i] }); const to = (x: number, y: number) => { q[i] = [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))]; line(); };
      d.onpointerdown = (e) => d.setPointerCapture(e.pointerId); d.onpointermove = (e) => { if (!d.hasPointerCapture(e.pointerId)) return; const r = frame.getBoundingClientRect(); to((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
      d.onkeydown = (e) => { const m = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Pt>)[e.key]; if (m) { e.preventDefault(); to(q[i]![0] + m[0] * .01, q[i]![1] + m[1] * .01); } }; return d; });
    frame.append(...dots); line(); const look = h('input', { type: 'checkbox', checked: true });
    set(stage, h('p', { class: 'muted' }, '동그라미를 종이 귀퉁이에 맞춰 주세요.'), frame, h('label', { class: 'tl-check' }, look, '글자가 또렷하게 (흑백)'), acts(actBtn('펴서 담기', '', async () => { await new Promise((ok) => setTimeout(ok)); const p = flatten(c, q.map(([x, y]) => [x * c.width, y * c.height]) as Quad, look.checked); sheets.push({ data: await jpeg(p), w: p.width, h: p.height, el: p }); start(); draw(); }), h('button', { type: 'button', class: 'btn btn--line', onclick: start }, '그만두기')));
  }
  const draw = () => { set(list, ...sheets.map((s, i) => h('figure', {}, s.el, h('button', { type: 'button', class: 'btn btn--ghost', 'aria-label': `${i + 1}쪽 지우기`, onclick: () => { sheets.splice(i, 1); start(); draw(); } }, `${i + 1}쪽 지우기`))));
    set(end, sheets.length ? acts(actBtn('PDF로 저장', '', async () => { const pages = await Promise.all(sheets.map(async (s) => ({ data: new Uint8Array(await s.data.arrayBuffer()), w: s.w, h: s.h }))); await saveFile(`scan_${stamp()}.pdf`, new Blob([jpegPdf(pages) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' })); toast('PDF로 저장했어요.'); }), actBtn('사진으로 저장', 'btn--line', async () => { for (const [i, s] of sheets.entries()) await saveFile(`scan_${stamp()}_${i + 1}.jpg`, s.data); toast('사진으로 저장했어요.'); })) : null); };
  start(); return [stage, list, end];
}
