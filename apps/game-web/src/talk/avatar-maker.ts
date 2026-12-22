/** 사람 아바타 만들기: 얼굴·머리·눈·입·옷·안경·바탕을 골라 캔버스에 직접 그린다. 남의 그림을 쓰지 않아 라이선스 걱정이 없다 */
import { APP_FONT } from '../ui/font.ts';
import { h, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { saveFile } from '../ui/app-shell.ts';
import { jpegBlob, message } from './session.ts';
import { beautify, BEAUTY, drawFx, FX_LIST, scaleBeauty, type Beauty, type PhotoFx } from '../ui/photo-fx.ts';
import { findFace, skinMask } from '../ui/face-mesh.ts';
import { decorSpots, FACE, faceWarp, type Pt } from '../ui/face-data.ts';
import { nearest, PLAIN, shapeOf, spots, type Rgb, type Shape } from './app/look-alike.ts';

/** 고른 사진을 data: 주소로 연다. 화면 보안 설정(img-src)이 blob: 그림을 막기 때문 */
const readImg = (f: File, img: HTMLImageElement) => { const r = new FileReader(); r.onload = () => { img.src = String(r.result); }; r.onerror = () => img.onerror?.(new Event('error')); r.readAsDataURL(f); };

export const PARTS = {
  skin: ['#f9dcc4', '#f1c27d', '#e0ac69', '#c68642', '#8d5524'],
  hair: ['짧은 머리', '긴 머리', '올림 머리', '곱슬', '민머리'],
  hairColor: ['#2b2b2b', '#5a3825', '#a0522d', '#d8b04a', '#b0b0b8', '#7a4fd0'],
  eyes: ['동그란 눈', '웃는 눈', '윙크'],
  mouth: ['미소', '활짝', '놀람', '무표정'],
  cloth: ['#d8f34e', '#3b82f6', '#ef4444', '#111111', '#f5f5f5', '#10b981'],
  glasses: ['없음', '동그란 안경', '네모 안경'],
  beard: ['없음', '짧은 수염', '턱수염'],
  bg: ['#f3f9d2', '#e8f3fb', '#fde2e4', '#fff4e5', '#ede9fe', '#e5e7eb'],
} as const;
export type Avatar = { [K in keyof typeof PARTS]: number };
const LABEL: Record<keyof typeof PARTS, string> = { skin: '피부', hair: '머리 모양', hairColor: '머리 색', eyes: '눈', mouth: '입', cloth: '옷 색', glasses: '안경', beard: '수염', bg: '바탕' };
export const randomAvatar = (rnd = Math.random): Avatar => Object.fromEntries(Object.entries(PARTS).map(([k, v]) => [k, Math.floor(rnd() * v.length)])) as Avatar;

export function drawAvatar(x: CanvasRenderingContext2D, s: number, a: Avatar, sh: Shape = PLAIN) {
  const u = s / 100, P = PARTS, circle = (cx: number, cy: number, r: number) => { x.beginPath(); x.arc(cx * u, cy * u, r * u, 0, Math.PI * 2); x.fill(); };
  x.fillStyle = P.bg[a.bg]!; x.fillRect(0, 0, s, s);
  x.fillStyle = P.cloth[a.cloth]!; x.beginPath(); x.ellipse(50 * u, 104 * u, 38 * u, 30 * u, 0, 0, Math.PI * 2); x.fill(); // 어깨
  x.fillStyle = P.skin[a.skin]!; x.fillRect(43 * u, 62 * u, 14 * u, 14 * u); // 목
  const hair = P.hairColor[a.hairColor]!;
  if (a.hair === 1) { x.fillStyle = hair; x.beginPath(); x.ellipse(50 * u, 52 * u, 30 * u, 34 * u, 0, 0, Math.PI * 2); x.fill(); x.fillRect(20 * u, 50 * u, 60 * u, 26 * u); }
  const fw = 23 * sh.faceW, ex = 9 * sh.gap;
  x.fillStyle = P.skin[a.skin]!; x.beginPath(); x.ellipse(50 * u, 46 * u, fw * u, 27 * u, 0, 0, Math.PI * 2); x.fill(); circle(50 - fw, 48, 4); circle(50 + fw, 48, 4); // 얼굴과 귀
  x.fillStyle = hair;
  if (a.hair === 0 || a.hair === 1) { x.beginPath(); x.ellipse(50 * u, 30 * u, 25 * u, 15 * u, 0, Math.PI, 0); x.fill(); x.fillRect(25 * u, 28 * u, 50 * u, 6 * u); }
  if (a.hair === 2) { x.beginPath(); x.ellipse(50 * u, 30 * u, 24 * u, 13 * u, 0, Math.PI, 0); x.fill(); circle(50, 12, 9); }
  if (a.hair === 3) for (let i = 0; i < 7; i++) circle(28 + i * 7.3, 24 + (i % 2) * 3, 7);
  if (a.beard) { x.fillStyle = a.beard === 1 ? `${hair}55` : hair; x.beginPath(); x.ellipse(50 * u, 62 * u, (fw - 4) * u, (a.beard === 1 ? 9 : 12) * u, 0, 0, Math.PI); x.fill(); if (a.beard === 2) { x.fillStyle = P.skin[a.skin]!; x.beginPath(); x.ellipse(50 * u, 59 * u, 7 * sh.mouth * u, 3 * u, 0, 0, Math.PI * 2); x.fill(); } }
  x.fillStyle = '#1f1f1f'; x.strokeStyle = '#1f1f1f'; x.lineWidth = 2.2 * u; x.lineCap = 'round';
  const eye = (cx: number, wink: boolean) => { if (a.eyes === 1 || wink) { x.beginPath(); x.arc(cx * u, 47 * u, 3.5 * sh.eye * u, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); } else circle(cx, 46, 2.8 * sh.eye); };
  eye(50 - ex, false); eye(50 + ex, a.eyes === 2);
  x.beginPath();
  const mw = 7 * sh.mouth;
  if (a.mouth === 0) { x.arc(50 * u, 56 * u, mw * u, Math.PI * .15, Math.PI * .85); x.stroke(); }
  else if (a.mouth === 1) { x.fillStyle = '#7a1f1f'; x.arc(50 * u, 57 * u, mw * u, 0, Math.PI); x.fill(); }
  else if (a.mouth === 2) { x.ellipse(50 * u, 61 * u, 3.5 * u, 4.5 * u, 0, 0, Math.PI * 2); x.fill(); }
  else { x.moveTo((50 - mw + 1) * u, 61 * u); x.lineTo((50 + mw - 1) * u, 61 * u); x.stroke(); }
  x.fillStyle = 'rgb(255 120 120 / .35)'; circle(35, 55, 4); circle(65, 55, 4); // 볼
  if (a.glasses) { const gr = Math.min(ex - 1.5, 7 * Math.max(1, sh.eye)); x.lineWidth = 1.8 * u; for (const cx of [50 - ex, 50 + ex]) { x.beginPath(); if (a.glasses === 1) x.arc(cx * u, 46 * u, gr * u, 0, Math.PI * 2); else x.rect((cx - gr) * u, (46 - gr * .75) * u, gr * 2 * u, gr * 1.5 * u); x.stroke(); } x.beginPath(); x.moveTo((50 - ex + gr) * u, 46 * u); x.lineTo((50 + ex - gr) * u, 46 * u); x.stroke(); }
}

/** 고르는 창. 다 만들면 프로필 사진으로 쓰거나 기기에 저장한다 */
/** 셀카 한 장에서 비율과 색만 읽는다. 읽고 나면 사진을 그린 캔버스는 버린다 */
async function measure(f: File): Promise<{ sh: Shape; skin: number; hairColor: number } | null> {
  const img = new Image(); await new Promise((ok, no) => { img.onload = ok; img.onerror = no; readImg(f, img); });
  const k = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight)), cv = h('canvas', { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) }) as HTMLCanvasElement, g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, cv.width, cv.height); img.src = '';
  const p = await findFace(cv); if (!p) { cv.width = 0; return null; }
  const at = ([x, y]: readonly [number, number]): Rgb => { const d = g.getImageData(Math.max(0, Math.round(x) - 3), Math.max(0, Math.round(y) - 3), 7, 7).data; let r = 0, gg = 0, b = 0; for (let i = 0; i < d.length; i += 4) { r += d[i]!; gg += d[i + 1]!; b += d[i + 2]!; } const n = d.length / 4; return [r / n, gg / n, b / n]; };
  const s = spots(p), [c1, c2] = s.cheeks.map(at) as [Rgb, Rgb], out = { sh: shapeOf(p), skin: nearest([(c1[0] + c2[0]) / 2, (c1[1] + c2[1]) / 2, (c1[2] + c2[2]) / 2], PARTS.skin), hairColor: nearest(at(s.hair), PARTS.hairColor) };
  cv.width = 0; return out; // 캔버스를 비워 사진을 지운다
}

export function openAvatarMaker(done: (jpeg: Blob) => Promise<void>, minor = false) {
  let a = randomAvatar(), sh: Shape = { ...PLAIN }, pixel = false; const cv = h('canvas', { class: 'ph-char', width: 320, height: 320, 'aria-label': '만든 아바타' }) as HTMLCanvasElement;
  const paint = (to: HTMLCanvasElement, v: Avatar, s: Shape) => { const g = to.getContext('2d')!; if (!pixel) { drawAvatar(g, to.width, v, s); return; } const sm = h('canvas', { width: 40, height: 40 }) as HTMLCanvasElement; drawAvatar(sm.getContext('2d')!, 40, v, s); g.imageSmoothingEnabled = false; g.drawImage(sm, 0, 0, to.width, to.height); };
  const draw = () => { paint(cv, a, sh); marks.forEach((f) => f()); };
  const picks = h('div', { class: 'k-cands' }), file = h('input', { type: 'file', accept: 'image/*', capture: 'user', hidden: true }) as HTMLInputElement;
  file.onchange = async () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return; toast('얼굴을 읽는 중이에요…');
    const got = await measure(f).catch(() => null); if (!got) { toast('얼굴을 찾지 못했어요. 밝은 곳에서 정면으로 찍어 주세요.', 'err'); return; }
    sh = got.sh; const base = { ...a, skin: got.skin, hairColor: got.hairColor, beard: 0, glasses: 0 }; // 수염·안경은 짐작하지 않고 사람이 고른다
    const cands: Avatar[] = [0, 1, 2, 3, 4].map((hair) => ({ ...base, hair })); cands.push({ ...base, hair: 0, glasses: 1 });
    picks.replaceChildren(h('p', { class: 'muted' }, '닮은 후보예요. 하나 고른 뒤 아래에서 고쳐 주세요. 사진과 잰 값은 남기지 않았어요.'), ...cands.map((v, i) => { const c2 = h('canvas', { width: 96, height: 96 }) as HTMLCanvasElement; paint(c2, v, sh); return h('button', { type: 'button', 'aria-label': `${tr('후보')} ${i + 1}`, onclick: () => { a = v; draw(); } }, c2); }));
    a = cands[0]!; draw();
  };
  const selfie = () => { if (minor && !confirm(tr('14세 미만은 보호자가 함께 보고 동의해야 셀카를 쓸 수 있어요. 보호자가 동의했나요?'))) return; file.click(); };
  const slider = (label: string, k: keyof Shape, lo: number, hi: number) => { const r = h('input', { type: 'range', min: lo * 100, max: hi * 100, value: Math.round(sh[k] * 100), 'aria-label': tr(label) }) as HTMLInputElement; r.oninput = () => { sh = { ...sh, [k]: Number(r.value) / 100 }; draw(); }; marks.push(() => { r.value = String(Math.round(sh[k] * 100)); }); return h('label', { class: 'k-field' }, h('b', {}, label), r); };
  const marks: (() => void)[] = [];
  const rows = (Object.keys(PARTS) as (keyof typeof PARTS)[]).map((k) => {
    const box = h('div', { class: 'k-chips', role: 'radiogroup', 'aria-label': LABEL[k] }), vals = PARTS[k] as readonly string[];
    const btns = vals.map((v, i) => { const color = v.startsWith('#'); return h('button', { type: 'button', role: 'radio', 'aria-label': color ? `${LABEL[k]} ${i + 1}` : v, style: color ? `background:${v};width:40px;padding:0` : undefined, onclick: () => { a = { ...a, [k]: i }; draw(); } }, color ? '' : v); });
    marks.push(() => btns.forEach((b, i) => b.setAttribute('aria-checked', String(a[k] === i)))); box.append(...btns); return h('div', { class: 'k-field' }, h('b', {}, LABEL[k]), box);
  });
  const jpeg = () => jpegBlob(cv.toDataURL('image/jpeg', .92));
  const btn = (label: string, cls: string, run: () => Promise<unknown> | void) => h('button', { class: `btn ${cls}`, type: 'button', onclick: () => void Promise.resolve(run()).catch((e) => toast(message(e), 'err')) }, label);
  const style = h('label', { class: 'wk-check' }, h('input', { type: 'checkbox', onchange: (e: Event) => { pixel = (e.target as HTMLInputElement).checked; draw(); } }), '픽셀 그림으로');
  const m = openModal(h('div', { class: 'sheet talk-ask k-avatar' }, h('h2', {}, '아바타 만들기'), cv, h('div', { class: 'club-row' }, btn('셀카로 닮게 만들기', 'btn--primary', selfie), btn('무작위로 만들기', 'btn--ghost', () => { a = randomAvatar(); sh = { ...PLAIN }; draw(); })), file, picks, style, ...rows,
    slider('얼굴 너비', 'faceW', .85, 1.15), slider('눈 크기', 'eye', .7, 1.4), slider('눈 사이', 'gap', .85, 1.15), slider('입 크기', 'mouth', .7, 1.3),
    h('div', { class: 'club-row' }, btn('기기에 저장', 'btn--ghost', () => saveFile('avatar.jpg', jpeg())), btn('프로필 사진으로', 'btn--primary', async () => { await done(jpeg()); m.close(); toast('프로필 사진을 바꿨어요.'); }))), { label: '아바타 만들기' });
  draw();
}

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
