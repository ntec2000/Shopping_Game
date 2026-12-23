/** 아바타 만들기 화면. 3D와 2D 가운데 골라 인물에서 시작해 하나씩 바꾼다. 그림은 모두 기기 안에서 만든다 */
import './avatar-studio.css';
import { h, prefersReducedMotion, set, toast, tr } from '../ui/dom.ts';
import { icon, icClose } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { saveFile } from '../ui/app-shell.ts';
import { actBtn, jpegBlob } from './session.ts';
import { nearest, type Rgb } from './app/look-alike.ts';
import { loadMine, safe, saveMine, type Mine } from './avatar-mine.ts';
import { BACK2, CLOTH2, draw2, HAIR2, PEOPLE2, SKIN2, WEAR2, type Person2 } from './avatar2d.ts';
import { BACK, BASES, DYE, EARS, EYE, GLASSES, HAIRS, HAIR_C, HATS, INNERS, LIP, MOODS, OPEN, PICK, SAMPLES, SKIN, TOPS, type MoodKey } from './avatar3d/recipe.ts';
import { DIR, VER, type Shape } from './avatar3d/model.ts';
import { MOTION_KEYS, MOTIONS, poseAt, type MotionKey } from './avatar3d/motion.ts';
import type { MatrixClient } from './matrix.ts';
import type { Shot, Stage } from './avatar3d/stage.ts';

const TABS = ['인물', '얼굴', '머리', '옷', '소품', '표정', '몸짓', '바탕'] as const, FLAT: readonly Tab[] = ['인물', '얼굴', '머리', '옷', '소품', '바탕'];
type Tab = (typeof TABS)[number];
const SHOT: Partial<Record<Tab, Shot>> = { 얼굴: 'face', 표정: 'face', 옷: 'act', 몸짓: 'act' };
const BARS: readonly [string, readonly [Shape, string][]][] = [
  ['얼굴형', [['faceW', '얼굴 너비'], ['jaw', '턱 너비'], ['chin', '턱 길이'], ['cheek', '볼살']]], ['눈', [['eyeW', '눈 너비'], ['eyeH', '눈 높이'], ['gap', '눈 사이'], ['tilt', '눈꼬리']]],
  ['눈썹', [['browY', '눈썹 높이'], ['browTilt', '눈썹 기울기']]], ['코와 입', [['noseW', '코 너비'], ['noseH', '코 길이'], ['mouthW', '입 너비'], ['mouthY', '입 높이']]],
];
const WEAR_NAME = { round: '둥근 목 티', shirt: '셔츠', suit: '정장', hood: '후드', neck: '목폴라', vneck: '브이넥', dress: '민소매', stripe: '줄무늬' } as const, HAT2 = ['없음', '비니', '야구 모자', '헤드폰'];
const icUndo = icon('M8 5L4 9l4 4', 'M4 9h10a6 6 0 0 1 0 12h-3'), icDice = icon('M4 4h16v16H4z', 'M9 9h0', 'M15 15h0', 'M12 12h0'), icSelfie = icon('M4 8h3l2-3h6l2 3h3v11H4z', 'M12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z');
const uniq = (man: boolean, k: 'hair' | 'eyes' | 'brow' | 'mouth' | 'nose') => [...new Set(PEOPLE2.filter((p) => p.man === man).map((p) => p[k]))];
const uri = (p: Person2) => `data:image/svg+xml,${encodeURIComponent(draw2(p))}`;

/** 나이를 확인한 뒤 연다. 14세 미만은 셀카 전에 보호자 동의를 묻는다 */
export const openMyAvatar = async (c: MatrixClient, done: (jpeg: Blob) => Promise<void>) => openAvatarStudio(done, ((await import('../pages/club.ts')).myAge(c) ?? 99) < 14);
export function openAvatarStudio(done: (jpeg: Blob) => Promise<void>, minor = false) {
  const first = loadMine(); let me: Mine = first ?? safe({ a: SAMPLES[Math.floor(Math.random() * SAMPLES.length)], p: PEOPLE2[Math.floor(Math.random() * PEOPLE2.length)] }), tab: Tab = '인물', motion: MotionKey = 'calm', past: string[] = [], held = '', st: Stage | null = null, alive = true, solid = true;
  const still = prefersReducedMotion(), view = h('div', { class: 'av__see' }), flat = h('img', { class: 'av__flat', alt: '만든 아바타' }), wait = h('p', { class: 'av__wait', role: 'status' }, '아바타를 불러오고 있어요'), panel = h('div', { class: 'av__panel', role: 'tabpanel', tabindex: '0' }), marks: (() => void)[] = [];

  // ── 보이기
  let t0 = 0, dirty = true, busy = false, slow = 0, skip = 0, px = 0;
  const size = () => { if (!st) return; const w = Math.round(view.clientHeight * Math.min(2, devicePixelRatio) / (slow > 0 ? 1.6 : 1)); if (w && w !== px) { px = w; st.renderer.setSize(w, w, false); } };
  const paint = () => { if (!st?.avatar || me.flat) return; st.pose(poseAt(motion, still ? .35 : (performance.now() - t0) / 1000, 1, !still), motion === 'calm'); st.frame(motion !== 'calm' ? 'act' : SHOT[tab] ?? 'bust'); st.draw(); };
  let last = 0, sum = 0, n = 0;
  const loop = (now: number) => {
    if (!alive) return; requestAnimationFrame(loop); if (me.flat || !st?.avatar || document.hidden || still || (slow > 1 && ++skip % 3)) return;
    const gap = now - last; last = now; paint(); if (gap < 400) { sum += gap; if (++n === 40) { if (sum / n > 42 && slow < 2) { slow++; size(); } n = sum = 0; } } // 느린 휴대폰: 먼저 그림을 작게, 그래도 느리면 드문드문
  };
  /** 막대를 끄는 동안에도 한 번에 하나씩만 새로 만든다 */
  const build = async () => {
    dirty = true; if (busy || !st) return; busy = true;
    try { while (dirty && alive) { dirty = false; await st.set(me.a); size(); paint(); wait.hidden = true; await new Promise((r) => setTimeout(r)); } } catch { if (alive) fall('3D 아바타를 불러오지 못했어요. 2D로 만들어 주세요.'); } finally { busy = false; }
  };
  const fall = (why: string) => { solid = false; me.flat = true; toast(why, 'err'); show(); };
  const start = async () => {
    if (st || !solid) return; try { const m = await import('./avatar3d/stage.ts'); if (!alive || st) return; st = new m.Stage(480); } catch { return fall('이 기기에서는 3D가 열리지 않아 2D로 보여 드려요.'); }
    const cv = st.renderer.domElement; cv.className = 'av__3d'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', tr('만든 아바타')); cv.addEventListener('webglcontextlost', () => { if (alive) fall('3D가 멈춰서 2D로 바꿨어요.'); }); view.prepend(cv); cv.hidden = me.flat; t0 = performance.now(); size(); void build(); requestAnimationFrame(loop);
  };
  /** 옆으로 끌면 돌아본다 */
  let from: number | null = null; view.addEventListener('pointerdown', (e) => { if (me.flat || !st || (e.target as Element).closest('button')) return; from = e.clientX - st.turn * 160; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', (e) => { if (from === null || !st) return; st.turn = Math.max(-1.1, Math.min(1.1, (e.clientX - from) / 160)); if (still) paint(); }); for (const k of ['pointerup', 'pointercancel'] as const) view.addEventListener(k, () => { from = null; });

  // ── 바꾸기
  const keep = () => { past.push(JSON.stringify(me)); if (past.length > 40) past.shift(); undo.disabled = false; };
  const change = (f: () => void, old = true) => { if (old) keep(); f(); sync(); saveMine(me); };
  const sync = () => { view.style.backgroundColor = me.flat ? `#${BACK2[me.p.back]!}` : BACK[me.a.back]!; if (me.flat) flat.src = uri(me.p); else void build(); marks.forEach((f) => f()); };
  const undo = h('button', { class: 'av__ic', type: 'button', disabled: true, 'aria-label': '되돌리기', onclick: () => { const p = past.pop(); undo.disabled = !past.length; if (p) { me = { ...safe(JSON.parse(p)), flat: solid ? JSON.parse(p).flat === true : true }; saveMine(me); show(); } } }, icUndo());
  const rnd = <T>(x: readonly T[]) => x[Math.floor(Math.random() * x.length)]!;
  const dice = h('button', { class: 'av__ic', type: 'button', 'aria-label': '무작위로 섞기', onclick: () => { change(() => {
    if (me.flat) { const a = rnd(PEOPLE2.filter((p) => p.man === me.p.man)), b = rnd(PEOPLE2.filter((p) => p.man === me.p.man)); me.p = { ...a, hair: b.hair, color: b.color, back: b.back, wear: rnd(WEAR2), cloth: b.cloth }; }
    else { const same = SAMPLES.filter((s) => s.man === me.a.man), a = rnd(same), b = rnd(same), c = rnd(same); me.a = { ...a, hair: b.hair, hairC: b.hairC, top: c.top, topA: c.topA, topB: c.topB, inner: c.inner, innerC: c.innerC, glasses: b.glasses, hat: c.hat, hatC: c.hatC, mood: b.mood, back: c.back }; }
  }); draw(); } }, icDice());

  // ── 고르기 칸
  const cell = (i: number) => { const e = h('i', { class: 'av__pic', 'aria-hidden': 'true' }); e.style.backgroundImage = `url(${DIR}pick.webp${VER})`; e.style.backgroundSize = `${PICK.cols * 100}% ${PICK.rows * 100}%`; e.style.backgroundPosition = `${i % PICK.cols / (PICK.cols - 1) * 100}% ${Math.floor(i / PICK.cols) / (PICK.rows - 1) * 100}%`; return e; };
  const pic2 = (p: Person2) => h('img', { class: 'av__pic', alt: '', src: uri(p) });
  const radios = <T>(cls: string, label: string, items: readonly { v: T; name: string; art?: Node; color?: string; text?: boolean }[], get: () => T | null, put: (v: T) => void) => {
    const btns = items.map(({ v, name, art, color, text }) => { const b = h('button', { type: 'button', role: 'radio', 'aria-label': name, onclick: () => change(() => put(v)) }, art, text && h('span', {}, name)); if (color) b.style.backgroundColor = color; return b; }), box = h('div', { class: cls, role: 'radiogroup', 'aria-label': label }, ...btns);
    box.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const b = btns[(btns.indexOf(document.activeElement as HTMLButtonElement) + d + btns.length) % btns.length]!; b.focus(); b.click(); });
    marks.push(() => { const now = get(), at = items.findIndex((x) => x.v === now); btns.forEach((b, i) => { b.setAttribute('aria-checked', String(i === at)); b.tabIndex = i === Math.max(0, at) ? 0 : -1; }); }); return box;
  };
  const part = (title: string, ...x: (Node | null | false)[]) => h('section', { class: 'av__part' }, h('h3', {}, title), ...x);
  const dyes = (title: string, list: readonly string[], get: () => number, put: (i: number) => void) => part(title, radios('av__dyes', title, list.map((color, v) => ({ v, name: `${tr(title)} ${v + 1}`, color: color.startsWith('#') ? color : `#${color}` })), get, put));
  const bar = (label: string, lo: number, hi: number, get: () => number, put: (v: number) => void) => { const r = h('input', { type: 'range', min: lo * 100, max: hi * 100, step: 5, 'aria-label': label }); r.addEventListener('pointerdown', () => { held = JSON.stringify(me); }); r.oninput = () => { if (held) { past.push(held); held = ''; undo.disabled = false; } change(() => put(Number(r.value) / 100), false); }; marks.push(() => { r.value = String(Math.round(get() * 100)); }); return h('label', { class: 'av__bar' }, h('span', {}, label), r); };
  const PIC = 'av__pics', NAMED = 'av__pics av__pics--name';
  const who = (now: boolean, put: (man: boolean) => void) => { const b = [false, true].map((man) => h('button', { type: 'button', 'aria-pressed': String(now === man), onclick: () => put(man) }, man ? '남자' : '여자')); return h('div', { class: 'av__two' }, ...b); };
  let men = me.a.man, men2 = me.p.man;

  const solidPanel: Record<Tab, () => (Node | null | false)[]> = {
    인물: () => [who(men, (m) => { men = m; draw(); }), radios(PIC, '인물', SAMPLES.map((v, i) => ({ v, name: `${tr(v.man ? '남자' : '여자')} ${i % 20 + 1}`, art: cell(PICK.people + i) })).filter((x) => x.v.man === men), () => SAMPLES.find((s) => JSON.stringify(safe({ a: s }).a) === JSON.stringify(me.a)) ?? null, (v) => { me.a = safe({ a: v }).a; })],
    얼굴: () => [part('바탕 얼굴', radios(PIC, '바탕 얼굴', BASES.map(([man, base], i) => ({ v: i, name: `${tr('바탕 얼굴')} ${i + 1}`, art: cell(PICK.base + i) })), () => BASES.findIndex(([man, base]) => man === me.a.man && (man || base === me.a.base)), (i) => { const [man, base] = BASES[i]!; men = man; me.a = { ...me.a, man, base, ...(man !== me.a.man && { hair: man ? 'dandy' : 'straight', lipAmount: man ? .2 : .6, blush: man ? .2 : .45, stubble: 0 }) }; })),
      dyes('피부색', SKIN.map((s) => s[0]), () => me.a.skin, (i) => { me.a.skin = i; }), dyes('눈동자', EYE.map((e) => e[0]), () => me.a.eye, (i) => { me.a.eye = i; }),
      ...BARS.map(([name, list]) => part(name, ...list.map(([k, label]) => bar(label, -1, 1, () => me.a.shape[k] ?? 0, (v) => { me.a.shape = { ...me.a.shape, [k]: v }; })))),
      dyes('입술 색', LIP, () => me.a.lip, (i) => { me.a.lip = i; }), part('화장과 수염', bar('입술 진하기', 0, 1, () => me.a.lipAmount, (v) => { me.a.lipAmount = v; }), bar('볼 색', 0, 1, () => me.a.blush, (v) => { me.a.blush = v; }), bar('짧은 수염', 0, 1, () => me.a.stubble, (v) => { me.a.stubble = v; }))],
    머리: () => [radios(NAMED, '머리 모양', HAIRS.map(([v, name], i) => ({ v, name, art: cell(PICK.hair + i), text: true })), () => me.a.hair, (v) => { me.a.hair = v; }), dyes('머리 색', HAIR_C.map((c) => c[0]), () => me.a.hairC, (i) => { me.a.hairC = i; })],
    옷: () => [radios(NAMED, '옷', TOPS.map(([v, name], i) => ({ v, name, art: cell(PICK.top + i), text: true })), () => me.a.top, (v) => { const re = OPEN.has(v) !== OPEN.has(me.a.top); me.a.top = v; if (re) queueMicrotask(draw); }), dyes('옷 색', DYE, () => me.a.topA, (i) => { me.a.topA = i; }), dyes('무늬와 깃 색', DYE, () => me.a.topB, (i) => { me.a.topB = i; }),
      ...(OPEN.has(me.a.top) || me.a.top === 'vest' ? [part('안에 입는 옷', radios('av__chips', '안에 입는 옷', INNERS.map(([v, name]) => ({ v, name, text: true })), () => me.a.inner, (v) => { me.a.inner = v; })), dyes('안쪽 색', DYE, () => me.a.innerC, (i) => { me.a.innerC = i; })] : [])],
    소품: () => [part('안경', radios(NAMED, '안경', GLASSES.map(([v, name], i) => ({ v, name, art: cell(PICK.glasses + i), text: true })), () => me.a.glasses, (v) => { me.a.glasses = v; })), part('모자와 머리 장식', radios(NAMED, '모자와 머리 장식', HATS.map(([v, name], i) => ({ v, name, art: cell(PICK.hat + i), text: true })), () => me.a.hat, (v) => { me.a.hat = v; })),
      dyes('모자 색', DYE, () => me.a.hatC, (i) => { me.a.hatC = i; }), part('귀걸이', radios(NAMED, '귀걸이', EARS.map(([v, name], i) => ({ v, name, art: cell(PICK.ear + i), text: true })), () => me.a.ear, (v) => { me.a.ear = v; }))],
    표정: () => [radios(NAMED, '표정', (Object.keys(MOODS) as MoodKey[]).map((v, i) => ({ v, name: MOODS[v][0], art: cell(PICK.mood + i), text: true })), () => me.a.mood, (v) => { me.a.mood = v; motion = 'calm'; })],
    몸짓: () => [radios(NAMED, '몸짓', MOTION_KEYS.map((v, i) => ({ v, name: MOTIONS[v][0], art: cell(PICK.motion + i), text: true })), () => motion, (v) => { motion = v; t0 = performance.now(); })],
    바탕: () => [dyes('바탕색', BACK, () => me.a.back, (i) => { me.a.back = i; })],
  };
  const faces = <K extends 'eyes' | 'brow' | 'mouth' | 'nose' | 'hair'>(k: K, label: string) => radios(PIC, label, uniq(me.p.man, k).map((v, i) => ({ v, name: `${tr(label)} ${i + 1}`, art: pic2({ ...me.p, [k]: v, ...(k === 'hair' ? { hat: 0, flower: false } : { glasses: 0 }) }) })), () => me.p[k], (v) => { me.p = { ...me.p, [k]: v }; });
  const flatPanel: Partial<Record<Tab, () => (Node | null | false)[]>> = {
    인물: () => [who(men2, (m) => { men2 = m; draw(); }), radios(PIC, '인물', PEOPLE2.map((v, i) => ({ v, name: `${tr(v.man ? '남자' : '여자')} ${i % 30 + 1}` })).filter((x) => x.v.man === men2).map((x) => ({ ...x, art: pic2(x.v) })), () => PEOPLE2.find((s) => JSON.stringify(safe({ p: s }).p) === JSON.stringify(safe({ p: me.p }).p)) ?? null, (v) => { me.p = { ...v }; })],
    얼굴: () => [dyes('피부색', SKIN2, () => me.p.skin, (i) => { me.p = { ...me.p, skin: i }; }), part('눈', faces('eyes', '눈')), part('눈썹', faces('brow', '눈썹')), part('코', faces('nose', '코')), part('입', faces('mouth', '입'))],
    머리: () => [faces('hair', '머리 모양'), dyes('머리 색', HAIR2.map((c) => c[0]), () => me.p.color, (i) => { me.p = { ...me.p, color: i }; })],
    옷: () => [radios(NAMED, '옷', WEAR2.map((v) => ({ v, name: WEAR_NAME[v], art: pic2({ ...me.p, wear: v }), text: true })), () => me.p.wear, (v) => { me.p = { ...me.p, wear: v }; }), dyes('옷 색', CLOTH2, () => me.p.cloth, (i) => { me.p = { ...me.p, cloth: i }; })],
    소품: () => [part('모자와 머리 장식', radios(NAMED, '모자와 머리 장식', HAT2.map((name, v) => ({ v, name, art: pic2({ ...me.p, hat: v, flower: false }), text: true })), () => me.p.hat, (v) => { me.p = { ...me.p, hat: v }; })), part('안경', radios(PIC, '안경', [0, 1, 2, 3, 4, 5].map((v) => ({ v, name: v ? `${tr('안경')} ${v}` : '없음', art: pic2({ ...me.p, glasses: v }) })), () => me.p.glasses, (v) => { me.p = { ...me.p, glasses: v }; })),
      part('귀걸이', radios(PIC, '귀걸이', [0, 1, 2, 3].map((v) => ({ v, name: v ? `${tr('귀걸이')} ${v}` : '없음', art: pic2({ ...me.p, ear: v }) })), () => me.p.ear, (v) => { me.p = { ...me.p, ear: v }; }))],
    바탕: () => [dyes('바탕색', BACK2, () => me.p.back, (i) => { me.p = { ...me.p, back: i }; })],
  };
  const draw = () => { marks.length = 0; set(panel, ...((me.flat && flatPanel[tab]) || solidPanel[tab])()); sync(); };

  // ── 셀카
  const file = h('input', { type: 'file', accept: 'image/*', capture: 'user', hidden: true, 'aria-label': '셀카 고르기' });
  file.onchange = async () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return; selfie.disabled = true; toast('얼굴을 읽는 중이에요…');
    try {
      const got = await (await import('./avatar-selfie.ts')).readSelfie(f); if (!alive) return; if (!got) { toast('얼굴을 찾지 못했어요. 밝은 곳에서 정면으로 찍어 주세요.', 'err'); return; }
      const near = (c: Rgb, list: readonly string[]) => nearest(c, list.map((x) => (x.startsWith('#') ? x : `#${x}`)));
      change(() => { me.a = { ...me.a, shape: { ...got.shape }, skin: near(got.skin, SKIN.map((s) => s[0])), hairC: near(got.hair, HAIR_C.map((c) => c[0])) }; me.p = { ...me.p, skin: near(got.skin, SKIN2), color: near(got.hair, HAIR2.map((c) => c[0])) }; });
      tab = '머리'; show(); toast(me.flat ? '피부색과 머리 색을 맞췄어요. 머리 모양은 직접 골라 주세요. 사진은 남기지 않았어요.' : '얼굴 비율과 색을 맞췄어요. 머리 모양은 직접 골라 주세요. 사진은 남기지 않았어요.');
    } catch { toast('사진을 읽지 못했어요. 다른 사진으로 해 주세요.', 'err'); } finally { selfie.disabled = false; }
  };
  const selfie = h('button', { class: 'av__selfie', type: 'button', onclick: () => { if (minor && !confirm(tr('14세 미만은 보호자가 함께 보고 동의해야 셀카를 쓸 수 있어요. 보호자가 동의했나요?'))) return; file.click(); } }, icSelfie(), h('span', {}, '셀카로 닮게'));

  // ── 틀
  const tabs = h('div', { class: 'av__tabs', role: 'tablist', 'aria-label': '바꿀 곳' }), kind = [false, true].map((fl) => h('button', { type: 'button', onclick: () => { if (me.flat === fl) return; if (!fl && !solid) return toast('이 기기에서는 3D가 열리지 않아 2D로 보여 드려요.', 'err'); me.flat = fl; saveMine(me); show(); } }, fl ? '2D' : '3D'));
  const show = () => {
    if (me.flat && !FLAT.includes(tab)) tab = '인물'; if (me.flat) motion = 'calm'; kind.forEach((b, i) => b.setAttribute('aria-pressed', String(me.flat === !!i))); flat.hidden = !me.flat; if (st) st.renderer.domElement.hidden = me.flat; wait.hidden = me.flat || !!st?.avatar;
    set(tabs, ...(me.flat ? FLAT : TABS).map((t) => { const b = h('button', { type: 'button', role: 'tab', 'aria-selected': String(t === tab), onclick: () => { if (tab === t) return; tab = t; if (t !== '몸짓') motion = 'calm'; show(); panel.scrollTop = 0; } }, t); return b; }));
    tabs.querySelector<HTMLElement>('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); draw(); if (!me.flat) void start();
  };
  const jpeg = async () => {
    if (!me.flat) { if (!st?.avatar) throw new Error('아바타를 불러오고 있어요. 잠시 뒤에 눌러 주세요.'); st.renderer.setSize(720, 720, false); st.pose(poseAt(motion, .35, 1, false), motion === 'calm'); st.frame(motion === 'calm' ? 'bust' : 'act'); st.draw(); const u = st.renderer.domElement.toDataURL('image/jpeg', .92); px = 0; size(); paint(); return jpegBlob(u); }
    const img = new Image(); img.src = uri(me.p); await img.decode(); const cv = h('canvas', { width: 720, height: 720 }); cv.getContext('2d')!.drawImage(img, 0, 0, 720, 720); return jpegBlob(cv.toDataURL('image/jpeg', .92));
  };
  view.append(flat, wait, h('div', { class: 'av__tools' }, undo, dice));
  const m = openModal(h('div', { class: 'av' }, h('header', { class: 'av__top' }, h('button', { class: 'av__ic', type: 'button', 'aria-label': '닫기', onclick: () => m.close() }, icClose()), h('div', { class: 'av__two', role: 'group', 'aria-label': '그림체' }, ...kind), selfie, file), view, tabs, panel,
    h('footer', { class: 'av__end' }, actBtn('기기에 저장', 'btn--ghost', async () => saveFile('avatar.jpg', await jpeg())), actBtn('프로필 사진으로', 'btn--primary', async () => { saveMine(me); /* 고치지 않고 바로 써도 스티커가 생기게 */ await done(await jpeg()); m.close(); toast('프로필 사진을 바꿨어요.'); }))), { label: '아바타 만들기', onClose: () => { alive = false; watch.disconnect(); st?.dispose(); st = null; } });
  const watch = new ResizeObserver(() => { size(); if (still) paint(); }); watch.observe(view); show();
}
