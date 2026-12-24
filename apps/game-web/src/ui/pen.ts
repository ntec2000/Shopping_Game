/** 색연필: 사진 위에 펜 종류, 굵기, 색을 골라 그린다. 사진과 그림은 이 기기에서만 처리하고, 올리는 것은 부른 쪽이 한다 */
import './pen.css';
import { h, svg, toast, tr } from './dom.ts';
import { icClose, icon } from './icons.ts';
import { openModal } from './modal.ts';
import { addStroke, ink, PENS, redo, undo, type P, type PenTool, type Stroke, type Undo } from './pen-ink.ts';

const COLORS = [['rgb(232 57 46)', '빨강'], ['rgb(247 176 52)', '주황'], ['rgb(246 226 60)', '노랑'], ['rgb(46 178 108)', '초록'], ['rgb(74 146 245)', '하늘'], ['rgb(38 66 232)', '파랑'], ['rgb(142 62 236)', '보라'], ['rgb(18 18 20)', '검정'], ['rgb(255 255 255)', '하양']] as const;
const icUndo = icon('M8 7L4 11l4 4', 'M4 11h10a5 5 0 0 1 0 10h-3'), icRedo = icon('M16 7l4 4-4 4', 'M20 11H10a5 5 0 0 0 0 10h3');
/** 펜 모양 그림: 촉만 고른 색으로 칠한다 */
function shape(tool: PenTool) {
  const p = (d: string, fill: string) => svg('path', { d, fill, stroke: 'currentColor', 'stroke-width': 1, 'stroke-linejoin': 'round' }), tip = 'var(--pen, currentColor)', body = 'var(--surface)';
  const parts: Record<PenTool, SVGElement[]> = {
    nib: [p('M15 2c5 9 7 14 5 22H10C8 16 10 11 15 2z', body), p('M14 14h2v7h-2z', tip), p('M8 24h14v36H8z', tip)], ball: [p('M14 2h2l2 8h-6z', tip), p('M10 10h10l2 12H8z', body), p('M8 22h14v38H8z', body), p('M8 28h14v8H8z', tip)],
    pencil: [p('M15 2l4 10h-8z', tip), p('M11 12h8l4 13H7z', 'rgb(236 214 180)'), p('M7 25h16v35H7z', body), p('M7 34h16v9H7z', tip)], brush: [p('M15 2c6 9 7 15 5 21H10C8 17 9 11 15 2z', tip), p('M9 23h12l2 9H7z', 'rgb(190 192 184)'), p('M7 32h16v28H7z', body)],
    mark: [p('M11 9l8-6v9h-8z', tip), p('M9 12h12v8H9z', 'rgb(70 70 74)'), p('M7 20h16v40H7z', body), p('M7 28h16v10H7z', tip)], mosaic: [p('M8 12a7 7 0 0 1 14 0v14H8z', 'rgb(150 152 146)'), p('M8 14h5v5H8zM17 14h5v5h-5zM13 19h4v7h-4z', 'rgb(70 70 74)'), p('M8 26h14v34H8z', body)],
    erase: [p('M8 10a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14H8z', 'rgb(245 178 186)'), p('M8 24h14v36H8z', body)],
  };
  return svg('svg', { viewBox: '0 0 30 60', 'aria-hidden': 'true' }, ...parts[tool]);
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
    const size = h('input', { type: 'range', min: 1, max: 100, value: String(last.size), 'aria-label': '굵기', oninput: () => { last.size = Number(size.value); num.textContent = size.value; } }) as HTMLInputElement, num = h('output', {}, String(last.size)), step = (n: number) => () => { size.value = String(last.size + n); last.size = Number(size.value); num.textContent = size.value; };
    const any = h('input', { type: 'color', 'aria-label': '다른 색 고르기', oninput: () => { last.color = any.value; marks(); } }) as HTMLInputElement;
    const colors = h('div', { class: 'pen-colors', role: 'group', 'aria-label': '색' }, ...COLORS.map(([c, name]) => { const b = h('button', { type: 'button', 'aria-label': name, 'data-c': c, onclick: () => { last.color = c; if (last.tool === 'erase' || last.tool === 'mosaic') last.tool = 'pencil'; marks(); } }); b.style.setProperty('--c', c); return b; }), h('label', {}, any));
    marks = () => {
      back.disabled = !u.done.length; again.disabled = !u.gone.length; tools.style.setProperty('--pen', last.color);
      for (const b of tools.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.t === last.tool)); for (const b of colors.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.c === last.color));
    };
    const root = h('div', { class: 'pen' }, h('div', { class: 'pen-top' }, ic('닫기', icClose, () => { if (!u.done.length || confirm(tr('그린 것을 버리고 닫을까요?'))) m.close(); }), h('b', {}, '사진에 그리기'), back, again, ok), h('div', { class: 'pen-stage' }, cv),
      h('div', { class: 'pen-tray' }, tools, h('div', { class: 'pen-size' }, h('button', { type: 'button', class: 'pen-ic', 'aria-label': '가늘게', onclick: step(-5) }, icon('M5 12h14')()), size, num, h('button', { type: 'button', class: 'pen-ic', 'aria-label': '굵게', onclick: step(5) }, icon('M5 12h14', 'M12 5v14')())), colors));
    const m = openModal(root, { label: '사진에 그리기', onClose: () => { cancelAnimationFrame(frame); done(out); } }); m.box.parentElement!.classList.add('mdl--pen'); marks(); paint();
  });
}
