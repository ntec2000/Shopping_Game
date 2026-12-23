/** 내 사진 꾸미기와 얼굴 보정. 사람 아바타 만들기는 avatar-studio.ts */
import { APP_FONT } from '../ui/font.ts';
import { h, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { saveFile } from '../ui/app-shell.ts';
import { jpegBlob, message } from './session.ts';
import { beautify, BEAUTY, drawFx, FX_LIST, scaleBeauty, type Beauty, type PhotoFx } from '../ui/photo-fx.ts';
import { findFace, skinMask } from '../ui/face-mesh.ts';
import { decorSpots, FACE, faceWarp, type Pt } from '../ui/face-data.ts';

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

/** 얼굴 보정: 자연스럽게·젊게·예쁘게·환하게 중 고르고 세기를 맞춘다. 사진을 누르고 있으면 원본을 보여 준다 */
/** 입술만 살짝 물들인다(곱하기 섞기, 가장자리 흐리게). 얼굴 점을 찾았을 때만 */
function tintLips(g: CanvasRenderingContext2D, pts: readonly Pt[], k: number, col: string) {
  g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = Math.min(.6, k); g.fillStyle = col; g.filter = 'blur(1.5px)';
  g.beginPath(); FACE.lips.forEach((i, n) => { const [x, y] = pts[i]!; if (n) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); g.fill(); g.restore();
}
/** 항목별 막대. 끝값은 본인으로 보이는 데까지만(과한 보정 막기) */
const KNOBS: [Exclude<keyof Beauty, 'lipColor'>, string, number][] = [['smooth', '피부 결', .8], ['bright', '밝기', .6], ['warm', '따뜻한 색', .5], ['blush', '볼 색', .6], ['eyes', '눈 크기', .4], ['slim', '턱선', .4], ['lip', '입술 색', .6]];
const LIPS = ['#c43c4e', '#e0707a', '#b5523b'];
const MINE = 'kkb-beauty-mine';
export function openBeauty(done: (jpeg: Blob) => Promise<void>) {
  let custom: Beauty | null = null; const saved = (() => { try { const v = JSON.parse(localStorage.getItem(MINE) ?? 'null') as Beauty | null; return v && typeof v.smooth === 'number' ? v : null; } catch { return null; } })();
  const cv = h('canvas', { width: 360, height: 360, 'aria-label': '보정한 사진' }), file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': '내 사진 고르기', 'data-kit': '1' });
  let orig: ImageData | null = null, pick = 0, k = .6, face: Pt[] | null = null, mask: Uint8ClampedArray | undefined; const tip = h('p', { class: 'muted', 'aria-live': 'polite' });
  const render = (raw = false) => { if (!orig) return; const p = new ImageData(new Uint8ClampedArray(orig.data), orig.width, orig.height); if (!raw) { const b = custom ?? scaleBeauty(BEAUTY[pick]![1], k); if (face) faceWarp(p.data, p.width, p.height, face, b.eyes ?? 0, b.slim ?? 0); beautify(p.data, p.width, p.height, b, mask); } const g = cv.getContext('2d')!; g.putImageData(p, 0, 0); if (!raw && face && custom?.lip) tintLips(g, face, custom.lip, custom.lipColor ?? LIPS[0]!); };
  file.onchange = () => { const f = file.files?.[0]; if (!f) return; const img = new Image(); img.onload = () => { const s = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight)); cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s); const x = cv.getContext('2d', { willReadFrequently: true })!; x.drawImage(img, 0, 0, cv.width, cv.height); orig = x.getImageData(0, 0, cv.width, cv.height); face = null; mask = undefined; render(); const mine = orig; tip.textContent = '얼굴 찾는 중…'; void findFace(cv).then((f) => { if (orig !== mine) return; face = f; mask = f ? skinMask(f, cv.width, cv.height) : undefined; render(); tip.textContent = f ? '얼굴을 찾아 피부만 고치고, 눈과 턱선도 맞춰요.' : '얼굴을 찾지 못해 색으로만 고쳐요.'; }); }; img.onerror = () => toast('이 사진은 열 수 없어요.', 'err'); readImg(f, img); };
  for (const [ev, raw] of [['pointerdown', true], ['pointerup', false], ['pointerleave', false]] as const) cv.addEventListener(ev, () => render(raw));
  const row = h('div', { class: 'k-chips', role: 'radiogroup', 'aria-label': '보정 종류' }, ...BEAUTY.map(([name], i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === 0), onclick: (e: Event) => { pick = i; row.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget))); render(); } }, name)));
  const power = h('input', { type: 'range', min: 0, max: 100, value: 60, 'aria-label': '보정 세기', onchange: () => { k = Number(power.value) / 100; custom = null; sync(); render(); } });
  const knobs = KNOBS.map(([key, label, max]) => { const r = h('input', { type: 'range', min: 0, max: Math.round(max * 100), 'aria-label': label }) as HTMLInputElement; r.onchange = () => { custom = { ...(custom ?? scaleBeauty(BEAUTY[pick]![1], k)), [key]: Number(r.value) / 100 }; render(); }; return { key, max, r, el: h('label', {}, label, r) }; });
  const sync = () => { const b = custom ?? scaleBeauty(BEAUTY[pick]![1], k); for (const x of knobs) x.r.value = String(Math.round(Math.min(x.max, b[x.key] ?? 0) * 100)); };
  row.addEventListener('click', () => { custom = null; sync(); });
  const more = h('details', { class: 'k-more' }, h('summary', {}, '항목별로 고치기'), ...knobs.map((x) => x.el), h('div', { class: 'club-row' },
    h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { localStorage.setItem(MINE, JSON.stringify(custom ?? scaleBeauty(BEAUTY[pick]![1], k))); toast('내 값으로 저장했어요.'); } }, '내 값 저장'),
    saved ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { custom = { ...saved }; sync(); render(); } }, '저장한 값 쓰기') : null));
  const lipRow = h('div', { class: 'k-chips', role: 'group', 'aria-label': tr('입술 색') }, ...LIPS.map((col) => { const b = h('button', { type: 'button', 'aria-label': col, onclick: () => { custom = { ...(custom ?? scaleBeauty(BEAUTY[pick]![1], k)), lipColor: col, lip: custom?.lip || .3 }; sync(); render(); } }); b.style.background = col; b.style.width = b.style.height = '32px'; b.style.borderRadius = '50%'; return b; }));
  more.insertBefore(lipRow, more.lastChild);
  sync();
  const jpeg = () => { render(); return jpegBlob(cv.toDataURL('image/jpeg', .92)); };
  const btn = (label: string, cls: string, run: () => Promise<unknown> | void) => h('button', { class: `btn ${cls}`, type: 'button', onclick: () => void Promise.resolve(run()).catch((err) => toast(message(err), 'err')) }, label);
  const m = openModal(h('div', { class: 'sheet talk-ask k-avatar' }, h('h2', {}, '얼굴 보정'), h('label', { class: 'btn btn--ghost' }, '내 사진 고르기', file), cv,
    h('p', { class: 'muted' }, '사진을 누르고 있으면 원본을 보여 줘요. 사진은 휴대폰 안에서만 고쳐요.'), tip, row, h('label', {}, '세기', power), more,
    h('div', { class: 'club-row' }, btn('기기에 저장', 'btn--ghost', () => saveFile('my-photo.jpg', jpeg())), btn('프로필 사진으로', 'btn--primary', async () => { if (!orig) throw new Error('먼저 내 사진을 골라 주세요.'); await done(jpeg()); m.close(); toast('프로필 사진을 바꿨어요.'); }))), { label: '얼굴 보정' });
}
