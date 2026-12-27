/**
 * 사진 꾸미기: 비율대로 자르기, 필터, 색 맞춤, 글자, 스티커, 색연필. 모두 이 기기 안에서 그리고 사진을 밖으로 보내지 않는다.
 * 단계마다 고른 값만 적어 두었다가 다시 그린다. 그래서 몇 번을 고쳐도 사진이 흐려지지 않고 되돌리기가 된다.
 */
import './photo-edit.css';
import { h, raw, set, toast, tr } from './dom.ts';
import { APP_FONT } from './font.ts';
import { emojiKey } from './emoji3d.ts';
import { icClose, icon } from './icons.ts';
import { lucide, type LucideName } from './lucide.ts';
import { openModal } from './modal.ts';
import { applyTone, cropBox, FILTERS, FLAT, mixTone, RATIOS, SLIDERS, tiltScale, type Crop, type Tone } from './photo-tone.ts';

type Back = 'none' | 'dark' | 'light' | 'line';
interface Item { id: number; kind: 'text' | 'pic'; v: string; x: number; y: number; /** 짧은 변의 몇 % */ size: number; rot: number; color: string; back: Back }
interface State { base: number; turn: number; flip: boolean; tilt: number; crop: Crop; filter: number; power: number; tone: Tone; items: Item[] }
const PICS = [...'❤💕💖💝💞💌🌸🌹🌷🌻🌼🌱🍀🍃✨⭐☀🌈⛄☃🎄🎁🎂🎈🎉🥂🍰🍜💐💎💍🏆🏅🎤🎨🎬📸🎮🐾🐦🕊🧸🚀💬💡💪🙌👍🙂✌🤝🔥💥⚡🎯🛍🛒💰'];
const COLORS = ['rgb(255 255 255)', 'rgb(18 18 20)', 'rgb(216 243 78)', 'rgb(232 57 46)', 'rgb(247 176 52)', 'rgb(46 178 108)', 'rgb(74 146 245)', 'rgb(142 62 236)', 'rgb(245 130 175)'], NAMES = ['하양', '검정', '연두', '빨강', '주황', '초록', '하늘', '보라', '분홍'];
const BACKS: [Back, string][] = [['none', '글자만'], ['line', '테두리'], ['dark', '검은 바탕'], ['light', '흰 바탕']];
const TABS = [['pen', '펜', 'pen-tool'], ['crop', '자르기', 'crop'], ['filter', '필터', 'blend'], ['tone', '맞추기', 'sliders-horizontal'], ['text', '글자', 'type'], ['pic', '스티커', 'sticker']] as const;
const icUndo = icon('M8 7L4 11l4 4', 'M4 11h10a5 5 0 0 1 0 10h-3'), icRedo = icon('M16 7l4 4-4 4', 'M20 11H10a5 5 0 0 0 0 10h3');
const OUT = 2000, VIEW = 900;
const pics = new Map<string, Promise<HTMLImageElement>>();
const sticker = (e: string) => { let p = pics.get(e); if (!p) { p = (async () => { const i = new Image(); i.src = `./3d/${emojiKey(e)}.webp`; await i.decode(); return i; })(); pics.set(e, p); } return p; };
const ready = new Map<string, HTMLImageElement | null>(); // null이면 그림이 없어 글자로 그린다
const loadPic = async (e: string) => { if (!ready.has(e)) ready.set(e, await sticker(e).catch(() => null)); };

function canvasOf(img: CanvasImageSource, w: number, hh: number) { const c = h('canvas', { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(hh)) }); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); return c; }
/** 돌리고 뒤집은 사진 */
function turned(b: HTMLCanvasElement, s: State) {
  if (!s.turn && !s.flip) return b; const side = s.turn % 2 === 1, c = h('canvas', { width: side ? b.height : b.width, height: side ? b.width : b.height }), g = c.getContext('2d')!;
  g.translate(c.width / 2, c.height / 2); if (s.flip) g.scale(-1, 1); g.rotate(s.turn * Math.PI / 2); g.drawImage(b, -b.width / 2, -b.height / 2); return c;
}
/** 자르고 색까지 맞춘 사진. max는 긴 변 */
function photo(b: HTMLCanvasElement, s: State, max: number, tone = mixTone(FILTERS[s.filter]![1], s.power, s.tone)) {
  const t = turned(b, s), r = cropBox(t.width, t.height, s.crop), k = Math.min(1, max / Math.max(r.w, r.h)), c = h('canvas', { width: Math.max(1, Math.round(r.w * k)), height: Math.max(1, Math.round(r.h * k)) }), g = c.getContext('2d', { willReadFrequently: true })!;
  const z = k * tiltScale(s.tilt, r.w, r.h); g.imageSmoothingQuality = 'high'; g.translate(c.width / 2, c.height / 2); g.scale(z, z); g.rotate(s.tilt * Math.PI / 180); g.drawImage(t, -(r.x + r.w / 2), -(r.y + r.h / 2)); g.setTransform(1, 0, 0, 1, 0, 0);
  if (Object.values(tone).some(Boolean)) { const d = g.getImageData(0, 0, c.width, c.height); applyTone(d.data, c.width, c.height, tone); g.putImageData(d, 0, 0); }
  return c;
}
/** 글자나 스티커 하나를 그리고 차지한 크기를 돌려준다 */
function drawItem(g: CanvasRenderingContext2D, i: Item): { w: number; h: number } {
  const W = g.canvas.width, H = g.canvas.height, px = Math.max(4, Math.min(W, H) * i.size / 100); g.save(); g.translate(i.x * W, i.y * H); g.rotate(i.rot * Math.PI / 180);
  let box = { w: px, h: px };
  const img = i.kind === 'pic' ? ready.get(i.v) : null;
  if (img) g.drawImage(img, -px / 2, -px / 2, px, px);
  else {
    const lines = i.v.split('\n').slice(0, 6), line = px * 1.28; g.font = `700 ${px}px ${APP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = Math.max(...lines.map((l) => g.measureText(l).width));
    box = { w: w + px * .7, h: line * lines.length + px * .3 };
    if (i.back === 'dark' || i.back === 'light') { g.fillStyle = i.back === 'dark' ? 'rgb(16 16 18 / .82)' : 'rgb(255 255 255 / .92)'; g.beginPath(); g.roundRect(-box.w / 2, -box.h / 2, box.w, box.h, px * .22); g.fill(); }
    lines.forEach((l, n) => { const y = (n - (lines.length - 1) / 2) * line; if (i.back === 'line') { g.lineWidth = px * .16; g.lineJoin = 'round'; g.strokeStyle = i.color === COLORS[1] ? 'white' : 'rgb(16 16 18)'; g.strokeText(l, 0, y); } g.fillStyle = i.color; g.fillText(l, 0, y); });
  }
  g.restore(); return box;
}

/** 다 꾸민 사진을 돌려준다. 그냥 닫으면 null. 고치지 않고 완료를 누르면 받은 사진을 줄여서 돌려준다(위치 정보가 지워진다) */
export async function openEdit(src: Blob, ok = '완료'): Promise<File | null> {
  let bmp: ImageBitmap; try { bmp = await createImageBitmap(src); } catch { toast('이 사진은 쓸 수 없어요.', 'err'); return null; }
  const k = Math.min(1, OUT / Math.max(bmp.width, bmp.height)), bases = [canvasOf(bmp, bmp.width * k, bmp.height * k)]; bmp.close();
  let s: State = { base: 0, turn: 0, flip: false, tilt: 0, crop: { ratio: 0, zoom: 1, x: .5, y: .5 }, filter: 0, power: 100, tone: { ...FLAT }, items: [] }, tab: typeof TABS[number][0] = 'crop', on = 0, frame = 0, plain: HTMLCanvasElement | null = null, sig = '', n = 0;
  const past: string[] = [], next: string[] = []; let kept = JSON.stringify(s); const first = kept;
  const cv = h('canvas', { role: 'img', 'aria-label': '꾸미는 사진' }), panel = h('div', { class: 'pe-panel' });
  const paint = () => {
    frame = 0; const { items, ...rest } = s, key = JSON.stringify(rest); if (key !== sig || !plain) { plain = photo(bases[s.base]!, s, VIEW); sig = key; }
    if (cv.width !== plain.width || cv.height !== plain.height) { cv.width = plain.width; cv.height = plain.height; } const g = cv.getContext('2d')!; g.drawImage(plain, 0, 0);
    for (const i of items) { const b = drawItem(g, i); if (i.id === on) { g.save(); g.translate(i.x * cv.width, i.y * cv.height); g.rotate(i.rot * Math.PI / 180); g.setLineDash([8, 6]); g.lineWidth = 2; g.strokeStyle = 'white'; g.shadowColor = 'black'; g.shadowBlur = 3; g.strokeRect(-b.w / 2 - 6, -b.h / 2 - 6, b.w + 12, b.h + 12); g.restore(); } }
    if (tab === 'crop') { g.save(); g.lineWidth = 1; g.strokeStyle = 'rgb(255 255 255 / .55)'; for (const f of [1 / 3, 2 / 3]) { g.beginPath(); g.moveTo(cv.width * f, 0); g.lineTo(cv.width * f, cv.height); g.moveTo(0, cv.height * f); g.lineTo(cv.width, cv.height * f); g.stroke(); } g.restore(); }
  };
  const soon = () => { frame ||= requestAnimationFrame(paint); };
  /** 한 번의 고침이 끝났을 때. 되돌리기 한 칸이 된다 */
  const keep = () => { const v = JSON.stringify(s); if (v === kept) return; past.push(kept); if (past.length > 60) past.shift(); kept = v; next.length = 0; marks(); };
  const move = (from: string[], to: string[]) => { const v = from.pop(); if (!v) return; to.push(kept); kept = v; s = JSON.parse(v) as State; on = 0; marks(); draw(); soon(); };
  const cur = () => s.items.find((i) => i.id === on);
  const slide = (label: string, min: number, max: number, value: number, put: (v: number) => void) => { const o = h('output', {}, String(value)), i = h('input', { type: 'range', min, max, value: String(value), 'aria-label': label, oninput: () => { o.textContent = i.value; put(Number(i.value)); soon(); }, onchange: keep }); return h('label', { class: 'pe-slide' }, h('span', {}, label), i, o); };
  const row = (label: string, ...kids: (HTMLElement | null)[]) => h('div', { class: 'pe-row', role: 'group', 'aria-label': label }, ...kids);
  const chip = (label: string, pressed: boolean, run: () => void, sub = '', pic?: LucideName) => h('button', { type: 'button', class: 'pe-chip', 'aria-pressed': String(pressed), onclick: () => { run(); keep(); draw(); soon(); } }, pic ? lucide(pic) : null, label, sub ? h('small', {}, sub) : null);

  /** 고른 글자나 스티커의 크기, 기울기, 지우기 */
  const itemTools = (i: Item) => [slide('크기', 4, 70, i.size, (v) => { i.size = v; }), slide('기울기', -180, 180, i.rot, (v) => { i.rot = v; })];
  const drop = () => h('button', { type: 'button', class: 'pe-chip', onclick: () => { s.items = s.items.filter((x) => x.id !== on); on = 0; keep(); draw(); soon(); } }, '지우기');
  function draw() {
    for (const b of bar.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.t === tab));
    const i = cur();
    if (tab === 'crop') set(panel, row('비율', ...RATIOS.map(([name, r, sub]) => chip(name, s.crop.ratio === r, () => { s.crop.ratio = r; }, sub))), slide('확대', 100, 400, Math.round(s.crop.zoom * 100), (v) => { s.crop.zoom = v / 100; }), slide('기울기', -30, 30, s.tilt, (v) => { s.tilt = v; }),
      row('돌리기', chip('왼쪽으로 돌리기', false, () => { s.turn = (s.turn + 3) % 4; s.crop = { ...s.crop, x: .5, y: .5 }; }, '', 'rotate-ccw-square'), chip('좌우 뒤집기', s.flip, () => { s.flip = !s.flip; }, '', 'flip-horizontal-2'), chip('처음 자리로', false, () => { s.crop = { ratio: 0, zoom: 1, x: .5, y: .5 }; s.tilt = 0; s.turn = 0; s.flip = false; }, '', 'maximize')));
    else if (tab === 'filter') { const small = photo(bases[s.base]!, s, 110, FLAT); set(panel, row('필터', ...FILTERS.map(([name, t], at) => { const c = canvasOf(small, small.width, small.height), g = c.getContext('2d', { willReadFrequently: true })!, d = g.getImageData(0, 0, c.width, c.height); applyTone(d.data, c.width, c.height, t); g.putImageData(d, 0, 0); return h('button', { type: 'button', class: 'pe-filter', 'aria-pressed': String(s.filter === at), onclick: (e: Event) => { s.filter = at; keep(); for (const b of panel.querySelectorAll('.pe-filter')) b.setAttribute('aria-pressed', String(b === e.currentTarget)); soon(); } }, c, h('span', {}, name)); })), slide('세기', 0, 100, s.power, (v) => { s.power = v; })); }
    else if (tab === 'tone') set(panel, ...SLIDERS.map(([key, name, low]) => slide(name, low, 100, s.tone[key], (v) => { s.tone[key] = v; })));
    else if (tab === 'text') {
      const t = i?.kind === 'text' ? i : undefined, box = h('textarea', { class: 'inp', rows: 1, maxlength: 120, placeholder: '사진에 넣을 글', 'aria-label': '사진에 넣을 글', oninput: () => { const x = cur(); if (x?.kind === 'text') { x.v = box.value; if (!x.v.trim()) { s.items = s.items.filter((y) => y !== x); on = 0; } } else if (box.value.trim()) { on = ++n; s.items.push({ id: on, kind: 'text', v: box.value, x: .5, y: .82, size: 9, rot: 0, color: COLORS[0]!, back: 'line' }); } soon(); }, onchange: () => { keep(); draw(); } }); box.value = t?.v ?? '';
      set(panel, box, ...(t ? [row('색', ...COLORS.map((c, at) => { const b = h('button', { type: 'button', class: 'pe-color', 'aria-label': NAMES[at]!, 'aria-pressed': String(t.color === c), onclick: () => { t.color = c; if ((c === COLORS[0] && t.back === 'light') || (c === COLORS[1] && t.back === 'dark')) t.back = 'line'; keep(); draw(); soon(); } }); b.style.setProperty('--c', c); return b; })),
        row('글자 바탕', ...BACKS.map(([v, name]) => chip(name, t.back === v, () => { t.back = v; if (v === 'light' && t.color === COLORS[0]) t.color = COLORS[1]!; if (v === 'dark' && t.color === COLORS[1]) t.color = COLORS[0]!; })), h('button', { type: 'button', class: 'pe-chip', onclick: () => { on = 0; draw(); soon(); panel.querySelector('textarea')!.focus(); } }, '글 더하기'), drop()), ...itemTools(t)] : [h('p', { class: 'muted' }, '글을 적으면 사진에 바로 보여요. 끌어서 옮기세요.')]));
    } else set(panel, row('스티커', ...PICS.map((e) => { const img = h('img', { src: `./3d/${emojiKey(e)}.webp`, alt: '', width: 40, height: 40, loading: 'lazy' }); img.onerror = () => { img.replaceWith(h('span', {}, raw(e))); }; return h('button', { type: 'button', class: 'pe-pic', 'aria-label': e, onclick: async () => { if (s.items.length >= 40) { toast('글과 스티커는 40개까지예요.', 'err'); return; } await loadPic(e); on = ++n; s.items.push({ id: on, kind: 'pic', v: e, x: .3 + .4 * ((n * 7) % 10) / 10, y: .3 + .4 * ((n * 3) % 10) / 10, size: 24, rot: 0, color: COLORS[0]!, back: 'none' }); keep(); draw(); soon(); } }, img); })), ...(i ? [...itemTools(i), row('고른 것', drop())] : [h('p', { class: 'muted' }, '누르면 사진에 붙어요. 끌어서 옮기세요.')]));
  }
  /** 그리기는 색연필 화면에서 한다. 지금까지 꾸민 사진 위에 그리므로 앞 단계는 하나로 합쳐진다 */
  const pen = async () => {
    on = 0; const b = photo(bases[s.base]!, s, OUT), g = b.getContext('2d')!; for (const i of s.items) drawItem(g, i);
    const f = await (await import('./pen.ts')).openPen(b); if (!f) return; const p = await createImageBitmap(f); bases.push(canvasOf(p, p.width, p.height)); p.close();
    s = { base: bases.length - 1, turn: 0, flip: false, tilt: 0, crop: { ratio: 0, zoom: 1, x: .5, y: .5 }, filter: 0, power: 100, tone: { ...FLAT }, items: [] }; keep(); draw(); soon();
  };
  const bar = h('div', { class: 'pe-tabs', role: 'group', 'aria-label': '꾸미기' }, ...TABS.map(([id, name, pic]) => h('button', { type: 'button', 'data-t': id, onclick: () => { if (id === 'pen') { void pen().catch(() => toast('이 사진은 쓸 수 없어요.', 'err')); return; } tab = id; if (id !== 'text' && id !== 'pic') on = 0; else if (cur()?.kind !== id) on = 0; draw(); soon(); } }, lucide(pic), h('span', {}, name))));

  // 끌기: 자르기에서는 사진을, 다른 때는 글자와 스티커를 옮긴다. 두 손가락이면 크기와 기울기
  const hands = new Map<number, [number, number]>(); let was: { x: number; y: number; far: number; turn: number; size: number; rot: number; zoom: number } | null = null;
  const at = (e: PointerEvent): [number, number] => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
  const pair = () => { const [a, b] = [...hands.values()]; const dx = (b![0] - a![0]) * cv.width, dy = (b![1] - a![1]) * cv.height; return { far: Math.hypot(dx, dy) || 1, turn: Math.atan2(dy, dx) * 180 / Math.PI }; };
  const grab = () => { const i = cur(), p = hands.size > 1 ? pair() : { far: 1, turn: 0 }, [x, y] = [...hands.values()][0]!; was = { x, y, ...p, size: i?.size ?? 0, rot: i?.rot ?? 0, zoom: s.crop.zoom }; };
  cv.addEventListener('pointerdown', (e) => {
    e.preventDefault(); cv.setPointerCapture(e.pointerId); hands.set(e.pointerId, at(e));
    if (hands.size === 1 && tab !== 'crop') { const [x, y] = at(e), g = cv.getContext('2d')!; const hit = [...s.items].reverse().find((i) => { const b = drawItem(g, i), dx = (x - i.x) * cv.width, dy = (y - i.y) * cv.height, a = -i.rot * Math.PI / 180, u = dx * Math.cos(a) - dy * Math.sin(a), v = dx * Math.sin(a) + dy * Math.cos(a); return Math.abs(u) < Math.max(26, b.w / 2 + 8) && Math.abs(v) < Math.max(26, b.h / 2 + 8); }); if ((hit?.id ?? 0) !== on) { on = hit?.id ?? 0; if (hit) tab = hit.kind; draw(); } soon(); }
    grab();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!hands.has(e.pointerId) || !was) return; hands.set(e.pointerId, at(e)); const i = cur();
    if (hands.size > 1) { const p = pair(); if (tab === 'crop') s.crop.zoom = Math.max(1, Math.min(4, was.zoom * p.far / was.far)); else if (i) { i.size = Math.max(4, Math.min(70, Math.round(was.size * p.far / was.far))); i.rot = Math.round(((was.rot + p.turn - was.turn + 540) % 360) - 180); } soon(); return; }
    const [x, y] = at(e), dx = x - was.x, dy = y - was.y; was.x = x; was.y = y;
    if (tab === 'crop') { const b = bases[s.base]!, side = s.turn % 2 === 1, w = side ? b.height : b.width, hh = side ? b.width : b.height, r = cropBox(w, hh, s.crop); s.crop.x = (r.x + r.w / 2 - dx * r.w) / w; s.crop.y = (r.y + r.h / 2 - dy * r.h) / hh; const q = cropBox(w, hh, s.crop); s.crop.x = (q.x + q.w / 2) / w; s.crop.y = (q.y + q.h / 2) / hh; }
    else if (i) { i.x = Math.max(0, Math.min(1, i.x + dx)); i.y = Math.max(0, Math.min(1, i.y + dy)); }
    soon();
  });
  const up = (e: PointerEvent) => { if (!hands.delete(e.pointerId)) return; if (hands.size) grab(); else { was = null; keep(); if (tab === 'crop' || cur()) draw(); } };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  const ic = (label: string, pic: () => Node, run: () => void) => h('button', { type: 'button', class: 'pen-ic', 'aria-label': label, onclick: run }, pic());
  const back = ic('되돌리기', icUndo, () => move(past, next)), again = ic('다시 하기', icRedo, () => move(next, past));
  function marks() { back.disabled = !past.length; again.disabled = !next.length; }
  return new Promise((done) => {
    let out: File | null = null;
    const save = h('button', { type: 'button', class: 'pen-ok', onclick: () => { save.disabled = true; const c = photo(bases[s.base]!, s, OUT), g = c.getContext('2d')!; for (const i of s.items) drawItem(g, i); c.toBlob((b) => { if (!b) { save.disabled = false; toast('이 사진은 쓸 수 없어요.', 'err'); return; } out = new File([b], 'photo.jpg', { type: 'image/jpeg' }); m.close(); }, 'image/jpeg', .92); } }, ok);
    const root = h('div', { class: 'pen pe' }, h('div', { class: 'pen-top' }, ic('닫기', icClose, () => { if (kept === first || confirm(tr('꾸민 것을 버리고 닫을까요?'))) m.close(); }), h('b', {}, '사진 꾸미기'), back, again, save), h('div', { class: 'pen-stage' }, cv), h('div', { class: 'pen-tray' }, panel, bar));
    const m = openModal(root, { label: '사진 꾸미기', onClose: () => { cancelAnimationFrame(frame); done(out); } }); m.box.parentElement!.classList.add('mdl--pen'); marks(); draw(); paint();
    void document.fonts?.load(`700 40px ${APP_FONT}`).then(soon, () => {});
  });
}
/** 사진을 고르고 꾸민다 */
export function pickEdit(use: (f: File) => void, ok = '완료') {
  const i = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true }); i.onchange = () => { const f = i.files?.[0]; i.remove(); if (f) void openEdit(f, ok).then((x) => { if (x) use(x); }); }; document.body.append(i); i.click();
}
