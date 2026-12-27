/** 색연필: 사진 위에 펜 종류, 굵기, 색을 골라 그린다. 사진과 그림은 이 기기에서만 처리하고, 올리는 것은 부른 쪽이 한다 */
import './pen.css';
import { h, svg, toast, tr } from './dom.ts';
import { icClose, icon } from './icons.ts';
import { openModal } from './modal.ts';
import { addStroke, ink, PENS, redo, undo, type P, type PenTool, type Stroke, type Undo } from './pen-ink.ts';

const COLORS = [['rgb(232 57 46)', '빨강'], ['rgb(247 176 52)', '주황'], ['rgb(246 226 60)', '노랑'], ['rgb(46 178 108)', '초록'], ['rgb(74 146 245)', '하늘'], ['rgb(38 66 232)', '파랑'], ['rgb(142 62 236)', '보라'], ['rgb(18 18 20)', '검정'], ['rgb(255 255 255)', '하양']] as const;
const icUndo = icon('M8 7L4 11l4 4', 'M4 11h10a5 5 0 0 1 0 10h-3'), icRedo = icon('M16 7l4 4-4 4', 'M20 11H10a5 5 0 0 0 0 10h3');
/** 펜 그림: 흰 몸통에 둥근 그늘을 얹고, 촉과 띠만 고른 색으로 칠한다 */
function shape(tool: PenTool) {
  const grad = (id: string, ...stops: [number, string][]) => svg('linearGradient', { id: `pn-${tool}-${id}`, x1: 0, x2: 1, y1: 0, y2: 0 }, ...stops.map(([o, c]) => svg('stop', { offset: o, 'stop-color': c }))), use = (id: string) => `url(#pn-${tool}-${id})`;
  const defs = svg('defs', {}, grad('w', [0, 'rgb(196 198 204)'], [.22, 'rgb(250 250 252)'], [.6, 'rgb(255 255 255)'], [1, 'rgb(176 178 186)']), grad('m', [0, 'rgb(132 136 146)'], [.35, 'rgb(244 245 248)'], [.62, 'rgb(206 209 216)'], [1, 'rgb(118 122 132)']), grad('k', [0, 'rgb(38 38 42)'], [.4, 'rgb(104 104 112)'], [1, 'rgb(28 28 32)']), grad('s', [0, 'rgb(0 0 0 / .3)'], [.3, 'rgb(255 255 255 / .28)'], [.55, 'rgb(255 255 255 / 0)'], [1, 'rgb(0 0 0 / .26)']));
  const p = (d: string, fill: string) => [svg('path', { d, fill })], c = (d: string) => [svg('path', { d, fill: 'var(--pen, currentColor)' }), svg('path', { d, fill: use('s') })], w = use('w'), m = use('m'), k = use('k'), ink1 = 'rgb(40 40 46)';
  const parts: Record<PenTool, SVGElement[]> = {
    nib: [...p('M20 3c7 13 10 21 6 33H14C10 24 13 16 20 3z', m), svg('path', { d: 'M20 5v17', stroke: ink1, 'stroke-width': 1 }), ...c('M18.500 21h3v7h-3z'), ...p('M12 36h16v3H12z', ink1), ...c('M11 39h18l2 61H9z')],
    ball: [...c('M18.500 4h3l1.500 7h-6z'), ...p('M17 11h6l5 15H12z', m), ...p('M12 26h16v74H12z', w), ...c('M11 44h18v13H11z')],
    pencil: [...c('M20 3l4.500 13h-9z'), ...p('M15.500 16h9L30 36H10z', 'rgb(232 206 168)'), ...p('M10 36l5-3 5 3 5-3 5 3v64H10z', w), ...c('M10 50h20v13H10z')],
    brush: [...c('M20 3c9 13 11 23 7 35H13C9 26 11 16 20 3z'), ...p('M13 38h14l3 14H10z', m), ...p('M10 52h20v48H10z', w), ...c('M10 60h20v9H10z')],
    mark: [...c('M14 11l12-7v13H14z'), ...p('M13 17h14v10H13z', k), ...p('M13 27h14l4 14H9z', k), ...p('M9 41h22v59H9z', w), ...c('M9 50h22v14H9z')],
    mosaic: [...p('M10 16a10 10 0 0 1 20 0v20H10z', 'rgb(152 154 160)'), ...[0, 1, 2, 3].flatMap((y) => [0, 1, 2, 3].filter((x) => (x + y) % 2).flatMap((x) => p(`M${10 + x * 5} ${16 + y * 5}h5v5h-5z`, y > 1 ? 'rgb(110 112 118)' : 'rgb(64 66 72)'))), ...p('M10 36h20v64H10z', w)],
    erase: [...p('M10 18a7 7 0 0 1 7-7h6a7 7 0 0 1 7 7v19H10z', 'rgb(247 170 182)'), svg('path', { d: 'M10 18a7 7 0 0 1 7-7h6a7 7 0 0 1 7 7v19H10z', fill: use('s') }), ...p('M10 37h20v6H10z', m), ...p('M10 43h20v57H10z', w)],
  };
  return svg('svg', { viewBox: '0 0 40 84', 'aria-hidden': 'true' }, defs, ...parts[tool], ...(tool === 'mosaic' || tool === 'erase' ? [] : [svg('path', { class: 'pen-line', d: 'M21 3c4-3 9-3 10 0s-5 5-2 6 5-2 8-3', fill: 'none', stroke: 'var(--pen, currentColor)', 'stroke-width': 3, 'stroke-linecap': 'round' })]));
}
const last = { tool: 'pencil' as PenTool, color: COLORS[0][0] as string, size: 30 };

/** 그린 사진을 돌려준다. 닫으면 null. 긴 변은 1600까지 줄이고, 그리면서 위치 같은 사진 정보도 지워진다 */
export async function openPen(src: Blob | HTMLCanvasElement): Promise<File | null> {
  let base: HTMLCanvasElement;
  if (src instanceof HTMLCanvasElement) base = src;
  else {
    let img: ImageBitmap; try { img = await createImageBitmap(src); } catch { toast('이 사진은 쓸 수 없어요.', 'err'); return null; }
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)); base = h('canvas', { width: Math.max(1, Math.round(img.width * k)), height: Math.max(1, Math.round(img.height * k)) }); base.getContext('2d')!.drawImage(img, 0, 0, base.width, base.height); img.close();
  }
  const W = base.width, H = base.height, sheet = () => h('canvas', { width: W, height: H }), layer = sheet(), lg = layer.getContext('2d')!, cv = h('canvas', { width: W, height: H, role: 'img', 'aria-label': '그림을 그릴 사진' }), g = cv.getContext('2d')!;
  let marks = () => {}, rough: HTMLCanvasElement | null = null, now: Stroke | null = null, u: Undo = { done: [], gone: [] }, frame = 0;
  const blur = () => { if (rough) return rough; const n = Math.max(1, Math.round(Math.min(W, H) / 36)), s = h('canvas', { width: Math.ceil(W / n), height: Math.ceil(H / n) }); s.getContext('2d')!.drawImage(base, 0, 0, s.width, s.height); rough = sheet(); const r = rough.getContext('2d')!; r.imageSmoothingEnabled = false; r.drawImage(s, 0, 0, s.width * n, s.height * n); return rough; };
  const paint = () => { frame = 0; g.drawImage(base, 0, 0); if (now?.tool === 'erase') redraw([...u.done, now]); g.drawImage(layer, 0, 0); if (now && now.tool !== 'erase') ink(g, now, blur); }, soon = () => { frame ||= requestAnimationFrame(paint); };
  const redraw = (list: readonly Stroke[]) => { lg.clearRect(0, 0, W, H); for (const s of list) ink(lg, s, blur); };
  const at = (e: PointerEvent): P => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * W, (e.clientY - b.top) / b.height * H]; };
  let finger = -1;
  cv.addEventListener('pointerdown', (e) => { if (finger >= 0 || e.button > 0) return; e.preventDefault(); finger = e.pointerId; cv.setPointerCapture(e.pointerId); now = { tool: last.tool, color: last.color, size: last.size, pts: [at(e)] }; soon(); });
  cv.addEventListener('pointermove', (e) => { if (!now || e.pointerId !== finger) return; for (const x of e.getCoalescedEvents?.() ?? [e]) { const p = at(x), q = now.pts.at(-1)!; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1) now.pts.push(p); } soon(); });
  const end = (e: PointerEvent) => { if (!now || e.pointerId !== finger) return; finger = -1; u = addStroke(u, now); if (now.tool !== 'erase') ink(lg, now, blur); else redraw(u.done); now = null; marks(); soon(); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  return new Promise((done) => {
    let out: File | null = null; const ic = (label: string, pic: () => Node, run: () => void) => h('button', { type: 'button', class: 'pen-ic', 'aria-label': label, onclick: run }, pic());
    const back = ic('되돌리기', icUndo, () => { u = undo(u); redraw(u.done); marks(); soon(); }), again = ic('다시 하기', icRedo, () => { u = redo(u); redraw(u.done); marks(); soon(); });
    const ok = h('button', { type: 'button', class: 'pen-ok', onclick: () => { ok.disabled = true; paint(); cv.toBlob((b) => { if (!b) { ok.disabled = false; toast('이 사진은 쓸 수 없어요.', 'err'); return; } out = u.done.length ? new File([b], 'drawing.jpg', { type: 'image/jpeg' }) : null; m.close(); }, 'image/jpeg', .92); } }, '완료');
    const tools = h('div', { class: 'pen-tools', role: 'group', 'aria-label': '펜 종류' }, ...PENS.map(([id, name]) => h('button', { type: 'button', 'data-t': id, onclick: () => { last.tool = id; marks(); } }, shape(id), h('span', {}, name))));
    const size = h('input', { type: 'range', min: 1, max: 100, value: String(last.size), 'aria-label': '굵기', oninput: () => tell() }) as HTMLInputElement, num = h('output', {}), track = h('div', { class: 'pen-track' }, h('span', { 'aria-hidden': 'true' }, ...Array.from({ length: 11 }, (_, i) => { const d = h('i', {}); d.style.setProperty('--d', `${3 + i * .6}px`); return d; })), size, num);
    const tell = () => { last.size = Number(size.value); num.textContent = size.value; track.style.setProperty('--at', String((last.size - 1) / 99)); }, step = (n: number) => () => { size.value = String(last.size + n); tell(); }; tell();
    const any = h('input', { type: 'color', 'aria-label': '다른 색 고르기', oninput: () => { last.color = any.value; marks(); } }) as HTMLInputElement;
    const colors = h('div', { class: 'pen-colors', role: 'group', 'aria-label': '색' }, ...COLORS.map(([c, name]) => { const b = h('button', { type: 'button', 'aria-label': name, 'data-c': c, onclick: () => { last.color = c; if (last.tool === 'erase' || last.tool === 'mosaic') last.tool = 'pencil'; marks(); } }); b.style.setProperty('--c', c); return b; }), h('label', {}, any));
    marks = () => {
      back.disabled = !u.done.length; again.disabled = !u.gone.length; tools.style.setProperty('--pen', last.color);
      for (const b of tools.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.t === last.tool)); for (const b of colors.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.c === last.color));
    };
    const root = h('div', { class: 'pen' }, h('div', { class: 'pen-top' }, ic('닫기', icClose, () => { if (!u.done.length || confirm(tr('그린 것을 버리고 닫을까요?'))) m.close(); }), h('b', {}, '사진에 그리기'), back, again, ok), h('div', { class: 'pen-stage' }, cv),
      h('div', { class: 'pen-tray' }, tools, h('div', { class: 'pen-size' }, h('button', { type: 'button', class: 'pen-ic', 'aria-label': '가늘게', onclick: step(-5) }, icon('M5 12h14')()), track, h('button', { type: 'button', class: 'pen-ic', 'aria-label': '굵게', onclick: step(5) }, icon('M5 12h14', 'M12 5v14')())), colors));
    const m = openModal(root, { label: '사진에 그리기', onClose: () => { cancelAnimationFrame(frame); done(out); } }); m.box.parentElement!.classList.add('mdl--pen'); marks(); paint();
  });
}
