/** 내 사진 꾸미기. 사람 아바타 만들기는 avatar-studio.ts, 얼굴 보정은 photo-beauty.ts */
import { APP_FONT } from '../ui/font.ts';
import { h, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { saveFile } from '../ui/app-shell.ts';
import { jpegBlob, message } from './session.ts';
import { drawFx, FX_LIST, type PhotoFx } from '../ui/photo-fx.ts';
import { findFace } from '../ui/face-mesh.ts';
import { decorSpots, type Pt } from '../ui/face-data.ts';

/** 고른 사진을 data: 주소로 연다. 화면 보안 설정(img-src)이 blob: 그림을 막기 때문 */
const readImg = (f: File, img: HTMLImageElement) => { const r = new FileReader(); r.onload = () => { img.src = String(r.result); }; r.onerror = () => img.onerror?.(new Event('error')); r.readAsDataURL(f); };

/** 내 사진 꾸미기: 사진 위에 안경·모자·귀걸이 같은 장식을 얹고, 손가락으로 옮기고 크기와 각도를 맞춘다. 사진은 기기 안에서만 다룬다 */
export const DECOR: [string, string[]][] = [['안경', ['👓', '🕶️', '🥽']], ['모자', ['🎩', '🧢', '👒', '👑', '🎓', '⛑️']], ['귀걸이', ['💎', '⭐', '🌙', '💗']], ['머리띠·리본', ['🎀', '🌸', '🌼', '🐰']], ['수염·볼터치', ['🥸', '🩷', '😊']], ['스티커', ['❤️', '✨', '🔥', '💯', '🍀', '🎉']]];
interface Item { e: string; x: number; y: number; size: number; rot: number }
export function openPhotoDecor(done: (jpeg: Blob) => Promise<void>) {
  const S = 360, cv = h('canvas', { class: 'k-decor', width: S, height: S, 'aria-label': '꾸미는 사진' }), x = cv.getContext('2d')!;
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': '내 사진 고르기', 'data-kit': '1' });
  let photo: HTMLCanvasElement | null = null, fx: PhotoFx = 'none', items: Item[] = [], sel = -1, face: Pt[] | null = null; const tip = h('p', { class: 'muted', 'aria-live': 'polite' }); const undo: Item[][] = [];
  const keep = () => { undo.push(items.map((i) => ({ ...i }))); if (undo.length > 30) undo.shift(); };
  const draw = () => {
    x.fillStyle = '#eef0f3'; x.fillRect(0, 0, S, S);
    if (photo) x.drawImage(photo, 0, 0, S, S); else { x.fillStyle = '#7a7a85'; x.font = `600 16px ${APP_FONT}`; x.textAlign = 'center'; x.fillText('먼저 내 사진을 골라 주세요', S / 2, S / 2); }
    x.textAlign = 'center'; x.textBaseline = 'middle';
    items.forEach((it, i) => { x.save(); x.translate(it.x, it.y); x.rotate(it.rot); x.font = `${it.size}px ${APP_FONT}`; x.fillText(it.e, 0, 0); if (i === sel) { x.strokeStyle = '#7a4fd0'; x.setLineDash([4, 4]); x.strokeRect(-it.size * .6, -it.size * .6, it.size * 1.2, it.size * 1.2); } x.restore(); });
    size.value = String(items[sel]?.size ?? 80); turn.value = String(Math.round((items[sel]?.rot ?? 0) * 180 / Math.PI));
  };
  const load = (f: File) => { const img = new Image(); img.onload = () => { const c = h('canvas', {}); const side = Math.min(img.naturalWidth, img.naturalHeight); const crop = h('canvas', { width: side, height: side }); crop.getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) * .15, side, side, 0, 0, side, side); const sq = new Image(); sq.onload = () => { drawFx(c, sq, fx, S); photo = c; base = sq; draw(); face = null; tip.textContent = '얼굴 찾는 중…'; void findFace(c).then((f) => { if (photo !== c) return; face = f && f.map(([px, py]) => [px * S / c.width, py * S / c.height] as Pt); tip.textContent = face ? '장식을 누르면 얼굴에 맞춰 놓아요. 끌어서 고칠 수 있어요.' : '얼굴을 찾지 못했어요. 장식을 끌어 옮겨 주세요.'; }); }; sq.src = crop.toDataURL('image/jpeg', .92); }; img.onerror = () => toast('이 사진은 열 수 없어요.', 'err'); readImg(f, img); };
  let base: HTMLImageElement | null = null; file.onchange = () => { const f = file.files?.[0]; if (f) load(f); };
  const size = h('input', { type: 'range', min: 24, max: 240, 'aria-label': '장식 크기', oninput: () => { if (items[sel]) { items[sel]!.size = Number(size.value); draw(); } } });
  const turn = h('input', { type: 'range', min: -180, max: 180, 'aria-label': '장식 각도', oninput: () => { if (items[sel]) { items[sel]!.rot = Number(turn.value) * Math.PI / 180; draw(); } } });
  size.addEventListener('pointerdown', keep); turn.addEventListener('pointerdown', keep);
  const pos = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * S / r.width, (e.clientY - r.top) * S / r.height] as const; };
  let drag = false, dx = 0, dy = 0;
  cv.addEventListener('pointerdown', (e) => { const [px, py] = pos(e); sel = items.map((it, i) => [i, Math.hypot(it.x - px, it.y - py) < it.size * .7] as const).filter(([, hit]) => hit).pop()?.[0] ?? -1; if (sel >= 0) { keep(); drag = true; dx = px - items[sel]!.x; dy = py - items[sel]!.y; cv.setPointerCapture(e.pointerId); } draw(); });
  cv.addEventListener('pointermove', (e) => { if (!drag || !items[sel]) return; const [px, py] = pos(e); items[sel]!.x = px - dx; items[sel]!.y = py - dy; draw(); });
  cv.addEventListener('pointerup', () => { drag = false; });
  const add = (e: string, kind = '') => { keep(); const at = face ? decorSpots(kind, e, face) : []; for (const spot of at.length ? at : [{ x: S / 2, y: S / 2 - 20, size: 90, rot: 0 }]) items.push({ e, ...spot }); sel = items.length - 1; draw(); };
  const btn = (label: string, cls: string, run: () => Promise<unknown> | void) => h('button', { class: `btn ${cls}`, type: 'button', onclick: () => void Promise.resolve(run()).catch((err) => toast(message(err), 'err')) }, label);
  const fxRow = h('div', { class: 'k-chips', role: 'radiogroup', 'aria-label': '그림 효과' }, ...FX_LIST.map(([id, name]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(id === 'none'), onclick: (ev: Event) => { fx = id; fxRow.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b === ev.currentTarget))); if (base && photo) { drawFx(photo, base, fx, S); draw(); } } }, name)));
  const jpeg = () => { const keepSel = sel; sel = -1; draw(); const b = jpegBlob(cv.toDataURL('image/jpeg', .92)); sel = keepSel; draw(); return b; };
  const m = openModal(h('div', { class: 'sheet talk-ask k-avatar' }, h('h2', {}, '내 사진 꾸미기'), h('label', { class: 'btn btn--ghost' }, '내 사진 고르기', file), cv,
    h('p', { class: 'muted' }, '장식을 누른 뒤 사진 위에서 끌어 옮겨요. 사진은 휴대폰 안에서만 꾸며요.'), tip,
    ...DECOR.map(([name, list]) => h('div', { class: 'k-field' }, h('b', {}, name), h('div', { class: 'k-chips' }, ...list.map((e) => h('button', { type: 'button', 'aria-label': `${name} ${e} 넣기`, onclick: () => add(e, name) }, e))))),
    h('label', {}, '크기', size), h('label', {}, '각도', turn),
    h('div', { class: 'club-row' }, btn('되돌리기', 'btn--ghost btn--sm', () => { const p = undo.pop(); if (p) { items = p; sel = -1; draw(); } }), btn('장식 빼기', 'btn--ghost btn--sm', () => { if (sel < 0) return; keep(); items.splice(sel, 1); sel = -1; draw(); })),
    h('div', { class: 'k-field' }, h('b', {}, '그림 효과'), fxRow),
    h('div', { class: 'club-row' }, btn('기기에 저장', 'btn--ghost', () => saveFile('my-avatar.jpg', jpeg())), btn('프로필 사진으로', 'btn--primary', async () => { if (!photo) throw new Error('먼저 내 사진을 골라 주세요.'); await done(jpeg()); m.close(); toast('프로필 사진을 바꿨어요.'); }))), { label: '내 사진 꾸미기' });
  draw();
}
