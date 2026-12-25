/** 사진 얼굴 보정: 종류를 고르고 세기와 항목을 맞춘다. 사진은 기기 안에서만 고친다. 그리는 엔진은 영상 통화와 같다 */
import './photo-beauty.css';
import { h, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { compare } from '../ui/photo-show.ts';
import { saveFile } from '../ui/app-shell.ts';
import { KNOBS, LIPS, myBeauty, PRESETS, saveMyBeauty, scaleBeauty, type Beauty, type PresetKey } from '../ui/beauty.ts';
import { beautyPainter } from '../ui/beauty-gl.ts';
import { faceWarp, type Pt } from '../ui/face-data.ts';
import { findFace, skinMask } from '../ui/face-mesh.ts';
import { beautify } from '../ui/photo-fx.ts';
import { actBtn, dataUrl, jpegBlob } from './session.ts';

/** 항목별 막대와 입술 색. 사진과 영상 꾸미기가 같이 쓴다. 움직이는 동안 바로 보인다 */
export function knobs(now: () => Beauty, change: (b: Beauty) => void): { el: HTMLElement; sync: () => void } {
  // 고칠 곳을 하나 고르고 막대 하나로 조절한다. 고친 곳에는 점이 붙는다
  let at = 0; const r = h('input', { type: 'range', min: 0 }), v = h('b', { class: 'num' }); r.oninput = () => { change({ ...now(), [KNOBS[at]![0]]: Number(r.value) / 100 }); sync(); };
  const parts = KNOBS.map(([, label], i) => h('button', { type: 'button', onclick: () => { at = i; sync(); } }, label));
  const dots = LIPS.map(([color, name]) => { const b = h('button', { type: 'button', 'aria-label': name, onclick: () => { change({ ...now(), lipColor: color, lip: now().lip || .3 }); sync(); } }); b.style.background = color; return [color, b] as const; });
  const lips = h('div', { class: 'bt-dots', role: 'group', 'aria-label': '입술 색' }, ...dots.map((x) => x[1]));
  const sync = () => { const b = now(), [key, label, max] = KNOBS[at]!; r.max = String(Math.round(max * 100)); r.value = String(Math.round(Math.min(max, b[key]) * 100)); r.setAttribute('aria-label', label); v.textContent = String(Math.round(Number(r.value) / max)); lips.hidden = key !== 'lip'; parts.forEach((x, i) => { x.setAttribute('aria-pressed', String(i === at)); x.classList.toggle('is-set', b[KNOBS[i]![0]] > 0); }); for (const [c, el] of dots) el.setAttribute('aria-pressed', String(c === b.lipColor)); }; sync();
  return { el: h('div', { class: 'bt-knobs' }, h('div', { class: 'bt-parts', role: 'group', 'aria-label': '고칠 곳' }, ...parts), h('div', { class: 'bt-one' }, r, v), lips), sync };
}

export function openBeauty(done: (jpeg: Blob) => Promise<void>) {
  const cv = h('canvas', { width: 640, height: 480, role: 'img', 'aria-label': '보정한 사진' }), g = cv.getContext('2d')!, file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': '내 사진 고르기' }), tip = h('p', { class: 'muted', role: 'status' }, '사진을 고르면 얼굴을 찾아 바로 보정해요. 사진은 휴대폰 안에서만 고쳐요.');
  let photo: HTMLCanvasElement | null = null, face: Pt[] | null = null, pick: PresetKey | '' = 'soft', k = .7, now: Beauty = scaleBeauty(PRESETS.soft[1], k), gl: ReturnType<typeof beautyPainter> = null, frame = 0;
  const paint = (raw = false) => {
    if (!photo) return; const { width: w, height: t } = photo; if (cv.width !== w || cv.height !== t) { cv.width = w; cv.height = t; } if (raw) { g.drawImage(photo, 0, 0); return; }
    if (gl?.lost) gl = null; gl ??= beautyPainter();
    if (gl) { gl.draw(photo, w, t, now, [0, 1, 1, 0], face && face.map(([x, y]) => ({ x: x / w, y: y / t }))); g.drawImage(gl.cv, 0, 0); return; }
    g.drawImage(photo, 0, 0); const p = g.getImageData(0, 0, w, t); if (face) faceWarp(p.data, w, t, face, now.eyes, now.slim); beautify(p.data, w, t, now, face ? skinMask(face, w, t) : undefined); g.putImageData(p, 0, 0); // 그래픽 장치를 못 쓰면 느리게라도 고친다
  };
  const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => paint()); };
  const load = async (f: File) => {
    const img = new Image(); img.src = await dataUrl(f); try { await img.decode(); } catch { toast('이 사진은 열 수 없어요.', 'err'); return; }
    const s = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight)), c = h('canvas', { width: Math.round(img.naturalWidth * s), height: Math.round(img.naturalHeight * s) }); c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    photo = c; face = null; view.hidden = split.hidden = false; side(false); choose.textContent = ''; choose.append('다른 사진 고르기', file); paint(); set(tip, '얼굴을 찾고 있어요'); const f1 = await findFace(c); if (photo !== c) return; face = f1; paint(); set(tip, f1 ? '사진을 누르고 있으면 원본이 보여요.' : '얼굴을 찾지 못해 피부색만 고쳐요. 얼굴이 크게 나온 사진이 좋아요.');
  };
  file.onchange = () => { const f = file.files?.[0]; if (f) void load(f); };
  cv.oncontextmenu = (e) => e.preventDefault(); for (const [ev, raw] of [['pointerdown', true], ['pointerup', false], ['pointerleave', false], ['pointercancel', false]] as const) cv.addEventListener(ev, () => { if (split.getAttribute('aria-pressed') !== 'true') paint(raw); });
  // 전후 비교: 왼쪽은 원본, 오른쪽은 지금 보정. 켜 둔 채로 세기를 바꿔도 오른쪽이 바로 바뀐다
  const side = (on: boolean) => { split.setAttribute('aria-pressed', String(on)); tip.hidden = on; paint(); set(view, on && photo ? compare(photo, cv) : cv); };
  const split = h('button', { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-pressed': 'false', hidden: true, onclick: () => side(split.getAttribute('aria-pressed') !== 'true') }, '전후 비교');
  const power = h('input', { type: 'range', min: 0, max: 100, value: String(k * 100), 'aria-label': '보정 세기' }); power.oninput = () => { k = Number(power.value) / 100; if (!pick) pick = 'soft'; use(); };
  const use = () => { if (pick) now = scaleBeauty(PRESETS[pick][1], k); tune.sync(); marks(); soon(); };
  const tune = knobs(() => now, (b) => { now = b; pick = ''; marks(); soon(); });
  const chips = h('div', { class: 'k-chips bt-chips', role: 'group', 'aria-label': '보정 종류' }), marks = () => set(chips, ...(Object.entries(PRESETS) as [PresetKey, readonly [string, Beauty]][]).map(([key, [name]]) => h('button', { type: 'button', 'aria-pressed': String(key === pick), onclick: () => { pick = key; use(); } }, name)), myBeauty() ? h('button', { type: 'button', onclick: () => { const b = myBeauty(); if (b) { now = b; pick = ''; tune.sync(); marks(); soon(); } } }, '내 값') : null); marks();
  const jpeg = () => { if (!photo) throw new Error('먼저 내 사진을 골라 주세요.'); paint(); return jpegBlob(cv.toDataURL('image/jpeg', .92)); };
  const choose = h('label', { class: 'btn btn--ghost bt-file' }, '내 사진 고르기', file), view = h('div', { class: 'bt-view', hidden: true }, cv);
  const m = openModal(h('div', { class: 'sheet talk-ask bt' }, h('h2', {}, '얼굴 보정'), view, split, tip, choose, chips, h('label', { class: 'bt-row' }, h('span', {}, '세기'), power),
    h('details', { class: 'k-more' }, h('summary', {}, '항목별로 고치기'), tune.el, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { saveMyBeauty(now); marks(); toast('내 값으로 저장했어요. 영상 통화에서도 쓸 수 있어요.'); } }, '내 값 저장')),
    h('div', { class: 'bt-end' }, actBtn('기기에 저장', 'btn--ghost', async () => saveFile('my-photo.jpg', jpeg())), actBtn('프로필 사진으로', '', async () => { await done(jpeg()); m.close(); toast('프로필 사진을 바꿨어요.'); }))), { label: '얼굴 보정', onClose: () => { cancelAnimationFrame(frame); gl?.close(); } });
}
