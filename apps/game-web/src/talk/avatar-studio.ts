/** 아바타 만들기 화면. 3D 카툰, 2D, 실사 가운데 골라 인물에서 시작해 하나씩 바꾼다. 그림은 모두 기기 안에서 만든다 */
import './avatar-studio.css';
import { h, prefersReducedMotion, set, toast, tr } from '../ui/dom.ts';
import { icon, icClose } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { saveFile } from '../ui/app-shell.ts';
import { actBtn, jpegBlob } from './session.ts';
import { nearest, type Rgb } from './app/look-alike.ts';
import { CLOSET, loadMine, readCloset, safe, saveMine, writeCloset, type Look, type Mine } from './avatar-mine.ts';
import { BACK2, CLOTH2, draw2, HAIR2, PEOPLE2, SKIN2, WEAR2, type Person2 } from './avatar2d.ts';
import { BACK, BASES, DYE, EARS, EYE, GLASSES, HAIRS, HAIR_C, HATS, INNERS, LIP, MOODS, OPEN, PICK, SAMPLES, SKIN, TOPS, type MoodKey } from './avatar3d/recipe.ts';
import { DIR, VER, type Shape } from './avatar3d/model.ts';
import { MOTION_KEYS, MOTIONS, poseAt, type MotionKey } from './avatar3d/motion.ts';
import { ART, blank, HAIR_TONES, LASHES, MOLES, bodyOf, EAR_SHAPES, bodiesOf, PHOTO_BODY, PHOTO_EAR, PHOTO_GLASSES, PHOTO_HAIR, PHOTO_HAT, PHOTO_NECK, PHOTO_NOSE, PHOTO_TOP, topOf, faceN, line, LINE_BACK, LINE_N, people, PIECES, SIZES, TONES, worn, type Mix } from './avatar-photo.ts';
import type { MatrixClient } from './matrix.ts';
import type { Shot, Stage } from './avatar3d/stage.ts';

const STEPS = ['인물', '얼굴형', '머리', '눈썹', '눈매', '속눈썹', '코', '입', '광대와 턱', '귀', '피부와 점', '안경', '장신구', '옷', '모자', '바탕'] as const;
/** '예전 3D'와 '예전 2D'는 2026-12-24 전에 만든 아바타다. 그때 만든 회원에게만 보인다 */
type Kind = '3D' | '2D' | '실사' | '예전 3D' | '예전 2D';
type Menu = readonly (readonly [string, readonly string[]])[];
/** 위 탭과 그 아래 세부 메뉴 */
const MIXED: Menu = [['스타일', ['인물', '옷', '모자', '안경', '장신구', '바탕']], ['머리', ['머리']], ['화장', ['속눈썹']], ['얼굴', ['얼굴형', '피부와 점', '눈썹', '눈매', '코', '입', '광대와 턱', '귀']], ['옷장', ['옷장']]];
const GROUPS: Record<Kind, Menu> = {
  '3D': MIXED, 실사: MIXED,
  '예전 3D': [['스타일', ['인물', '옷', '바지와 신발', '모자', '안경', '귀걸이', '바탕']], ['머리', ['머리']], ['화장', ['입술', '볼', '수염']], ['얼굴', ['바탕 얼굴', '피부색', '얼굴형', '눈', '눈썹', '코와 입']], ['몸', ['체형', '표정', '몸짓']], ['옷장', ['옷장']]],
  '2D': [['스타일', ['인물', '안경', '바탕']], ['옷장', ['옷장']]],
  '예전 2D': [['스타일', ['인물', '옷', '모자', '안경', '귀걸이', '바탕']], ['머리', ['머리']], ['얼굴', ['피부색', '눈매', '눈썹', '코', '입']], ['옷장', ['옷장']]],
};
/** 처음 만드는 사람에게 차례로 보여 줄 것 */
const GUIDE = { '예전 3D': ['피부색', '머리', '얼굴형', '옷'], '예전 2D': ['피부색', '머리', '눈매', '옷'] } as const;
type Tab = string;
/** 전신일 때 온몸을 보여 주는 단계. 나머지는 고르는 곳이 잘 보이게 얼굴 쪽을 크게 */
const WHOLE: readonly Tab[] = ['인물', '옷', '바지와 신발', '몸짓', '바탕', '옷장'];
const SHOT: Partial<Record<Tab, Shot>> = { ...Object.fromEntries(['표정', '안경', '귀걸이', '입술', '볼', '수염', '바탕 얼굴', '피부색', '얼굴형', '눈', '눈썹', '코와 입'].map((k) => [k, 'face' as const])), 옷: 'act', 몸짓: 'act', 체형: 'full' };
const BARS: readonly [string, readonly [Shape, string][]][] = [
  ['얼굴형', [['faceW', '얼굴 너비'], ['jaw', '턱 너비'], ['chin', '턱 길이'], ['cheek', '볼살']]], ['눈', [['eyeW', '눈 너비'], ['eyeH', '눈 높이'], ['gap', '눈 사이'], ['tilt', '눈꼬리']]],
  ['눈썹', [['browY', '눈썹 높이'], ['browTilt', '눈썹 기울기']]], ['코와 입', [['noseW', '코 너비'], ['noseH', '코 길이'], ['mouthW', '입 너비'], ['mouthY', '입 높이']]],
];
const WEAR_NAME = { round: '둥근 목 티', shirt: '셔츠', suit: '정장', hood: '후드', neck: '목폴라', vneck: '브이넥', dress: '민소매', stripe: '줄무늬' } as const, HAT2 = ['없음', '비니', '야구 모자', '헤드폰'];
const icUndo = icon('M8 5L4 9l4 4', 'M4 9h10a6 6 0 0 1 0 12h-3'), icDice = icon('M4 4h16v16H4z', 'M9 9h0', 'M15 15h0', 'M12 12h0'), icNone = icon('M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M6 18L18 6'), icDown = icon('M12 4v11', 'M7.5 11L12 15.5 16.5 11', 'M5 20h14'), icSelfie = icon('M4 8h3l2-3h6l2 3h3v11H4z', 'M12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z');
const uniq = (man: boolean, k: 'hair' | 'eyes' | 'brow' | 'mouth' | 'nose') => [...new Set(PEOPLE2.filter((p) => p.man === man).map((p) => p[k]))];
const uri = (p: Person2) => `data:image/svg+xml,${encodeURIComponent(draw2(p))}`;

/** 나이를 확인한 뒤 연다. 14세 미만은 셀카 전에 보호자 동의를 묻는다 */
type Done = (jpeg: Blob, virtual: boolean) => Promise<void>;
export const openMyAvatar = async (c: MatrixClient, done: Done) => { const age = (await import('../pages/club.ts')).myAge(c); openAvatarStudio(done, (age ?? 99) < 14, age !== null && age >= 19); };
export function openAvatarStudio(done: Done, minor = false, adult = false) {
  const dressed = (m: Mine) => { if (m.mix.body >= bodiesOf(m.mix.man, adult).length) m.mix.body = bodyOf(m.mix.top, m.mix.man); return m; }; // 나이가 모자라면 저장해 둔 수영복도 벗기고 보통 옷으로
  const saved = loadMine(), first = saved && dressed(saved), fresh = () => { const man = Math.random() < .5, any = <T extends { man: boolean }>(l: readonly T[]) => { const s = l.filter((x) => x.man === man); return s[Math.floor(Math.random() * s.length)]; }; return safe({ photo: true, a: any(SAMPLES), p: any(PEOPLE2), mix: any(people(true, man)), spare: { man } }); }; let me: Mine = first ?? fresh(), tab: Tab = '인물', motion: MotionKey = 'calm', full3 = false, had3 = false, had2 = false, past: string[] = [], held = '', st: Stage | null = null, alive = true, solid = true, guide = -1;
  const still = prefersReducedMotion(), view = h('div', { class: 'av__see' }), flat = h('img', { class: 'av__flat', alt: '만든 아바타' }), photo = h('canvas', { class: 'av__flat av__photo', width: 600, height: 600, role: 'img', 'aria-label': '만든 아바타' }), wait = h('p', { class: 'av__wait', role: 'status' }, '아바타를 불러오고 있어요'), panel = h('div', { class: 'av__panel', role: 'tabpanel', tabindex: '0' }), marks: (() => void)[] = [];

  /** 3D가 아닌 그림(2D, 실사)을 보고 있나 */
  const still2 = () => me.flat || me.photo, now = (): Kind => (me.photo ? (me.mix.toon ? '3D' : '실사') : me.flat ? (me.line ? '2D' : '예전 2D') : '예전 3D'), lined = () => (now() === '2D' ? me.line! : null), full = () => (me.photo ? me.mix.full : !me.flat && full3), whole = () => full() && WHOLE.includes(tab);

  // ── 보이기
  let t0 = 0, dirty = true, busy = false, slow = 0, skip = 0, px = 0;
  const size = () => { if (!st) return; const w = Math.round(view.clientHeight * Math.min(2, devicePixelRatio) / (slow > 0 ? 1.6 : 1)); if (w && w !== px) { px = w; st.renderer.setSize(w, w, false); } };
  const paint = () => { if (!st?.avatar || still2()) return; st.pose(poseAt(motion, still ? .35 : (performance.now() - t0) / 1000, 1, !still), motion === 'calm'); st.frame(whole() ? 'full' : motion !== 'calm' ? 'act' : SHOT[tab] ?? 'bust'); st.draw(); };
  let last = 0, sum = 0, n = 0;
  const loop = (now: number) => {
    if (!alive) return; requestAnimationFrame(loop); if (still2() || !st?.avatar || document.hidden || still || (slow > 1 && ++skip % 3)) return;
    const gap = now - last; last = now; paint(); if (gap < 400) { sum += gap; if (++n === 40) { if (sum / n > 42 && slow < 2) { slow++; size(); } n = sum = 0; } } // 느린 휴대폰: 먼저 그림을 작게, 그래도 느리면 드문드문
  };
  /** 막대를 끄는 동안에도 한 번에 하나씩만 새로 만든다 */
  const build = async () => {
    dirty = true; if (busy || !st) return; busy = true;
    try { while (dirty && alive) { dirty = false; await st.set(me.a); size(); paint(); wait.hidden = true; await new Promise((r) => setTimeout(r)); } } catch { if (alive) fall('3D 아바타를 불러오지 못했어요. 2D로 만들어 주세요.'); } finally { busy = false; }
  };
  const fall = (why: string) => { solid = false; me.flat = true; me.line ??= line(me.a.man, 0); if (me.photo) return; toast(why, 'err'); show(); };
  const start = async () => {
    if (st || !solid) return; try { const m = await import('./avatar3d/stage.ts'); if (!alive || st) return; st = new m.Stage(480); } catch { return fall('이 기기에서는 3D가 열리지 않아 2D로 보여 드려요.'); }
    const cv = st.renderer.domElement; cv.className = 'av__3d'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', tr('만든 아바타')); cv.addEventListener('webglcontextlost', () => { if (alive) fall('3D가 멈춰서 2D로 바꿨어요.'); }); view.prepend(cv); cv.hidden = still2(); t0 = performance.now(); size(); void build(); requestAnimationFrame(loop);
  };
  /** 옆으로 끌면 돌아본다 */
  let from: number | null = null; view.addEventListener('pointerdown', (e) => { if (still2() || !st || (e.target as Element).closest('button')) return; from = e.clientX - st.turn * 160; view.setPointerCapture(e.pointerId); });
  view.addEventListener('pointermove', (e) => { if (from === null || !st) return; st.turn = Math.max(-1.1, Math.min(1.1, (e.clientX - from) / 160)); if (still) paint(); }); for (const k of ['pointerup', 'pointercancel'] as const) view.addEventListener(k, () => { from = null; });

  // ── 바꾸기
  const keep = () => { past.push(JSON.stringify(me)); if (past.length > 40) past.shift(); undo.disabled = false; };
  const change = (f: () => void, old = true) => { if (old) keep(); f(); sync(); saveMine(me); };
  /** 성별은 어느 단계에서나 바꿀 수 있게 그림 옆에 늘 둔다. 피부색, 바탕, 옷은 그대로 남긴다 */
  const isMan = () => (me.photo ? me.mix : lined() ?? (me.flat ? me.p : me.a)).man;
  const setMan = (man: boolean) => { if (isMan() === man) return; change(() => {
    if (me.photo) { const { tone, back, full, top, glasses, eyes, face } = me.mix; me.mix = { ...(eyes < 0 ? blank(man, Math.min(face, faceN(me.mix.toon) - 1), me.mix.toon) : structuredClone(people(me.mix.toon, man)[0]!)), tone, back, full, top, glasses, body: bodyOf(top, man) }; }
    else if (lined()) me.line = line(man, me.line!.who);
    else if (me.flat) me.p = { ...PEOPLE2.find((s) => s.man === man)!, skin: me.p.skin, back: me.p.back, wear: me.p.wear, cloth: me.p.cloth };
    else me.a = { ...safe({ a: SAMPLES.find((s) => s.man === man)! }).a, skin: me.a.skin, back: me.a.back, top: me.a.top, topA: me.a.topA, topB: me.a.topB, inner: me.a.inner, innerC: me.a.innerC, pants: me.a.pants, shoes: me.a.shoes };
  }); draw(); };
  const sex = h('div', { class: 'av__two av__scope', role: 'group', 'aria-label': '성별' }, ...[false, true].map((man) => h('button', { type: 'button', onclick: () => setMan(man) }, man ? '남자' : '여자')));
  const sync = () => { [...sex.children].forEach((b, i) => b.setAttribute('aria-pressed', String(isMan() === !!i))); view.style.backgroundColor = me.photo ? BACK[me.mix.back]! : lined() ? LINE_BACK[me.line!.back]! : me.flat ? `#${BACK2[me.p.back]!}` : BACK[me.a.back]!; if (me.photo || lined()) void montage(); else if (me.flat) flat.src = uri(me.p); else void build(); marks.forEach((f) => f()); };
  const undo = h('button', { class: 'av__ic', type: 'button', disabled: true, 'aria-label': '되돌리기', onclick: () => { const p = past.pop(); undo.disabled = !past.length; if (p) { me = { ...safe(JSON.parse(p)), flat: solid ? JSON.parse(p).flat === true : true }; saveMine(me); show(); } } }, icUndo());
  const rnd = <T>(x: readonly T[]) => x[Math.floor(Math.random() * x.length)]!;
  const dice = h('button', { class: 'av__ic', type: 'button', 'aria-label': '무작위로 섞기', onclick: () => { change(() => {
    if (me.photo) { const same = people(me.mix.toon, me.mix.man), x = { ...rnd(same), size: {}, moles: [], freckle: false }; for (const [k] of PIECES) x[k] = rnd(same)[k]; for (const k of ['hair', 'hairC', 'top', 'glasses', 'back'] as const) x[k] = rnd(same)[k]; const { tone, full, size: { tall, build } } = me.mix; me.mix = { ...x, tone, full, hat: 0, body: full ? Math.floor(Math.random() * bodiesOf(x.man, false).length) : bodyOf(x.top, x.man), ring: x.man ? 0 : Math.floor(Math.random() * PHOTO_EAR.length), size: { ...(tall && { tall }), ...(build && { build }) } }; if (full) me.mix.top = topOf(me.mix.body) ?? x.top; }
    else if (lined()) me.line = { ...line(me.line!.man, Math.floor(Math.random() * LINE_N)), back: Math.floor(Math.random() * LINE_BACK.length) };
    else if (me.flat) { const a = rnd(PEOPLE2.filter((p) => p.man === me.p.man)), b = rnd(PEOPLE2.filter((p) => p.man === me.p.man)); me.p = { ...a, hair: b.hair, color: b.color, back: b.back, wear: rnd(WEAR2), cloth: b.cloth }; }
    else { const same = SAMPLES.filter((s) => s.man === me.a.man), a = rnd(same), b = rnd(same), c = rnd(same); me.a = { ...a, hair: b.hair, hairC: b.hairC, top: c.top, topA: c.topA, topB: c.topB, inner: c.inner, innerC: c.innerC, glasses: b.glasses, hat: c.hat, hatC: c.hatC, mood: b.mood, back: c.back, body: me.a.body }; }
  }); draw(); } }, icDice());

  // ── 고르기 칸
  const cell = (i: number) => { const e = h('i', { class: 'av__pic', 'aria-hidden': 'true' }); e.style.backgroundImage = `url(${DIR}pick.webp${VER})`; e.style.backgroundSize = `${PICK.cols * 100}% ${PICK.rows * 100}%`; e.style.backgroundPosition = `${i % PICK.cols / (PICK.cols - 1) * 100}% ${Math.floor(i / PICK.cols) / (PICK.rows - 1) * 100}%`; return e; };
  const pic2 = (p: Person2) => h('img', { class: 'av__pic', alt: '', src: uri(p) });
  const radios = <T>(cls: string, label: string, items: readonly { v: T; name: string; art?: Node; color?: string; text?: boolean }[], get: () => T | null, put: (v: T) => void) => {
    const btns = items.map(({ v, name, art, color, text }) => { const b = h('button', { type: 'button', role: 'radio', 'aria-label': name, onclick: () => change(() => put(v)) }, name === '없음' && art ? h('i', { class: 'av__pic av__none', 'aria-hidden': 'true' }, icNone()) : art, text && h('span', {}, name)); if (color) b.style.backgroundColor = color; return b; }), box = h('div', { class: cls, role: 'radiogroup', 'aria-label': label }, ...btns);
    box.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const b = btns[(btns.indexOf(document.activeElement as HTMLButtonElement) + d + btns.length) % btns.length]!; b.focus(); b.click(); });
    marks.push(() => { const now = get(), at = items.findIndex((x) => x.v === now); btns.forEach((b, i) => { b.setAttribute('aria-checked', String(i === at)); b.tabIndex = i === Math.max(0, at) ? 0 : -1; }); }); return box;
  };
  const part = (title: string, ...x: (Node | null | false)[]) => h('section', { class: 'av__part' }, h('h3', {}, title), ...x);
  const dyes = (title: string, list: readonly string[], get: () => number, put: (i: number) => void, cls = 'av__dyes') => part(title, radios(cls, title, list.map((color, v) => ({ v, name: `${tr(title)} ${v + 1}`, color: color.startsWith('#') ? color : `#${color}` })), get, put));
  const bar = (label: string, lo: number, hi: number, get: () => number, put: (v: number) => void) => { const r = h('input', { type: 'range', min: lo * 100, max: hi * 100, step: 5, 'aria-label': label }); r.addEventListener('pointerdown', () => { held = JSON.stringify(me); }); r.oninput = () => { if (held) { past.push(held); held = ''; undo.disabled = false; } change(() => put(Number(r.value) / 100), false); }; marks.push(() => { r.value = String(Math.round(get() * 100)); }); return h('label', { class: 'av__bar' }, h('span', {}, label), r); };
  const PIC = 'av__pics', NAMED = 'av__pics av__pics--name';

  const bars = (name: string) => BARS.find(([k]) => k === name)![1].map(([k, label]) => bar(label, -1, 1, () => me.a.shape[k] ?? 0, (v) => { me.a.shape = { ...me.a.shape, [k]: v }; }));
  const again1 = () => h('button', { class: 'btn btn--ghost av__next', type: 'button', onclick: () => { guide = 0; show(); panel.scrollTop = 0; } }, '처음부터 차례로 만들기');
  type Panel = Record<string, () => (Node | null | false)[]>;
  const solidPanel: Panel = {
    인물: () => [radios(PIC, '인물', SAMPLES.map((v, i) => ({ v, name: `${tr(v.man ? '남자' : '여자')} ${i % 20 + 1}`, art: cell(PICK.people + i) })).filter((x) => x.v.man === me.a.man), () => SAMPLES.find((s) => JSON.stringify(safe({ a: s }).a) === JSON.stringify(me.a)) ?? null, (v) => { me.a = safe({ a: v }).a; }), again1()],
    옷: () => [dyes('옷 색', DYE, () => me.a.topA, (i) => { me.a.topA = i; }), radios(NAMED, '옷', TOPS.map(([v, name], i) => ({ v, name, art: cell(PICK.top + i), text: true })), () => me.a.top, (v) => { const re = OPEN.has(v) !== OPEN.has(me.a.top); me.a.top = v; if (re) queueMicrotask(draw); }), dyes('무늬와 깃 색', DYE, () => me.a.topB, (i) => { me.a.topB = i; }),
      ...(OPEN.has(me.a.top) || me.a.top === 'vest' ? [part('안에 입는 옷', radios('av__chips', '안에 입는 옷', INNERS.map(([v, name]) => ({ v, name, text: true })), () => me.a.inner, (v) => { me.a.inner = v; })), dyes('안쪽 색', DYE, () => me.a.innerC, (i) => { me.a.innerC = i; })] : [])],
    '바지와 신발': () => [dyes('바지 색', DYE, () => me.a.pants, (i) => { me.a.pants = i; }), dyes('신발 색', DYE, () => me.a.shoes, (i) => { me.a.shoes = i; })],
    모자: () => [dyes('모자 색', DYE, () => me.a.hatC, (i) => { me.a.hatC = i; }), radios(NAMED, '모자와 머리 장식', HATS.map(([v, name], i) => ({ v, name, art: cell(PICK.hat + i), text: true })), () => me.a.hat, (v) => { me.a.hat = v; })],
    안경: () => [radios(NAMED, '안경', GLASSES.map(([v, name], i) => ({ v, name, art: cell(PICK.glasses + i), text: true })), () => me.a.glasses, (v) => { me.a.glasses = v; })], 귀걸이: () => [radios(NAMED, '귀걸이', EARS.map(([v, name], i) => ({ v, name, art: cell(PICK.ear + i), text: true })), () => me.a.ear, (v) => { me.a.ear = v; })],
    바탕: () => [dyes('바탕색', BACK, () => me.a.back, (i) => { me.a.back = i; })],
    머리: () => [dyes('머리 색', HAIR_C.map((c) => c[0]), () => me.a.hairC, (i) => { me.a.hairC = i; }), radios(NAMED, '머리 모양', HAIRS.map(([v, name], i) => ({ v, name, art: cell(PICK.hair + i), text: true })), () => me.a.hair, (v) => { me.a.hair = v; })],
    입술: () => [dyes('입술 색', LIP, () => me.a.lip, (i) => { me.a.lip = i; }), bar('입술 진하기', 0, 1, () => me.a.lipAmount, (v) => { me.a.lipAmount = v; })],
    볼: () => [bar('볼 색', 0, 1, () => me.a.blush, (v) => { me.a.blush = v; })], 수염: () => [bar('짧은 수염', 0, 1, () => me.a.stubble, (v) => { me.a.stubble = v; })],
    '바탕 얼굴': () => [radios(PIC, '바탕 얼굴', BASES.map(([man, base], i) => ({ v: i, name: `${tr('바탕 얼굴')} ${i + 1}`, art: cell(PICK.base + i) })), () => BASES.findIndex(([man, base]) => man === me.a.man && (man || base === me.a.base)), (i) => { const [man, base] = BASES[i]!; me.a = { ...me.a, man, base, ...(man !== me.a.man && { hair: man ? 'dandy' : 'straight', lipAmount: man ? .2 : .6, blush: man ? .2 : .45, stubble: 0 }) }; })],
    피부색: () => [dyes('피부색', SKIN.map((s) => s[0]), () => me.a.skin, (i) => { me.a.skin = i; }, 'av__dyes av__dyes--all')],
    얼굴형: () => bars('얼굴형'), 눈: () => [dyes('눈동자', EYE.map((e) => e[0]), () => me.a.eye, (i) => { me.a.eye = i; }), ...bars('눈')], 눈썹: () => bars('눈썹'), '코와 입': () => bars('코와 입'),
    체형: () => ([['tall', '키'], ['leg', '다리 길이'], ['build', '몸집'], ['wide', '어깨 너비'], ['waist', '허리 너비']] as const).map(([k, label]) => bar(label, -1, 1, () => me.a.body[k] ?? 0, (v) => { me.a.body = { ...me.a.body, [k]: v }; })),
    표정: () => [radios(NAMED, '표정', (Object.keys(MOODS) as MoodKey[]).map((v, i) => ({ v, name: MOODS[v][0], art: cell(PICK.mood + i), text: true })), () => me.a.mood, (v) => { me.a.mood = v; motion = 'calm'; })],
    몸짓: () => [radios(NAMED, '몸짓', MOTION_KEYS.map((v, i) => ({ v, name: MOTIONS[v][0], art: cell(PICK.motion + i), text: true })), () => motion, (v) => { motion = v; t0 = performance.now(); })],
    옷장: () => closet(),
  };
  const faces = <K extends 'eyes' | 'brow' | 'mouth' | 'nose' | 'hair'>(k: K, label: string) => radios(PIC, label, uniq(me.p.man, k).map((v, i) => ({ v, name: `${tr(label)} ${i + 1}`, art: pic2({ ...me.p, [k]: v, ...(k === 'hair' ? { hat: 0, flower: false } : { glasses: 0 }) }) })), () => me.p[k], (v) => { me.p = { ...me.p, [k]: v }; });
  const flatPanel: Panel = {
    인물: () => [radios(PIC, '인물', PEOPLE2.map((v, i) => ({ v, name: `${tr(v.man ? '남자' : '여자')} ${i % 30 + 1}` })).filter((x) => x.v.man === me.p.man).map((x) => ({ ...x, art: pic2(x.v) })), () => PEOPLE2.find((s) => JSON.stringify(safe({ p: s }).p) === JSON.stringify(safe({ p: me.p }).p)) ?? null, (v) => { me.p = { ...v }; }), again1()],
    옷: () => [dyes('옷 색', CLOTH2, () => me.p.cloth, (i) => { me.p = { ...me.p, cloth: i }; }), radios(NAMED, '옷', WEAR2.map((v) => ({ v, name: WEAR_NAME[v], art: pic2({ ...me.p, wear: v }), text: true })), () => me.p.wear, (v) => { me.p = { ...me.p, wear: v }; })],
    모자: () => [radios(NAMED, '모자와 머리 장식', HAT2.map((name, v) => ({ v, name, art: pic2({ ...me.p, hat: v, flower: false }), text: true })), () => me.p.hat, (v) => { me.p = { ...me.p, hat: v }; })], 안경: () => [radios(PIC, '안경', [0, 1, 2, 3, 4, 5].map((v) => ({ v, name: v ? `${tr('안경')} ${v}` : '없음', art: pic2({ ...me.p, glasses: v }) })), () => me.p.glasses, (v) => { me.p = { ...me.p, glasses: v }; })], 귀걸이: () => [radios(PIC, '귀걸이', [0, 1, 2, 3].map((v) => ({ v, name: v ? `${tr('귀걸이')} ${v}` : '없음', art: pic2({ ...me.p, ear: v }) })), () => me.p.ear, (v) => { me.p = { ...me.p, ear: v }; })],
    바탕: () => [dyes('바탕색', BACK2, () => me.p.back, (i) => { me.p = { ...me.p, back: i }; })],
    머리: () => [dyes('머리 색', HAIR2.map((c) => c[0]), () => me.p.color, (i) => { me.p = { ...me.p, color: i }; }), faces('hair', '머리 모양')],
    피부색: () => [dyes('피부색', SKIN2, () => me.p.skin, (i) => { me.p = { ...me.p, skin: i }; }, 'av__dyes av__dyes--all')],
    눈매: () => [faces('eyes', '눈매')], 눈썹: () => [faces('brow', '눈썹')], 코: () => [faces('nose', '코')], 입: () => [faces('mouth', '입')], 옷장: () => closet(),
  };
  // 실사 몽타주: 얼굴형에서 시작해 한 단계씩 더한다. 고르는 그림은 종류마다 한 장에 모아 두고(가로 8칸) 그 단계를 열 때만 받는다
  const mixCell = (sheet: string, i: number, rows: number) => { const e = h('i', { class: 'av__pic', 'aria-hidden': 'true' }); e.style.backgroundImage = `url(./avatar-${me.mix.toon ? 'toon' : 'mix'}/pick-${sheet}.webp${ART})`; e.style.backgroundSize = `800% ${rows * 100}%`; e.style.backgroundPosition = `${i % 8 / 7 * 100}% ${rows > 1 ? Math.floor(i / 8) / (rows - 1) * 100 : 0}%`; return e; };
  const mixPics = (label: string, k: 'face' | 'eyes' | 'brows' | 'nose' | 'mouth' | 'hair' | 'top' | 'glasses' | 'hat' | 'lash' | 'lug' | 'ring' | 'neck' | 'body', names: readonly string[] | null, sheet = `${me.mix.man ? 'm' : 'w'}-${k}`) => { const list = names ?? Array.from({ length: faceN(me.mix.toon) }, (_, i) => `${tr(label)} ${i + 1}`); return radios(names ? `av__pics av__pics--name av__pics--${k}` : `av__pics av__pics--${k}`, label, list.map((name, v) => ({ v, name, art: mixCell(sheet, v, Math.ceil((k === 'body' ? PHOTO_BODY[me.mix.man ? 'm' : 'w'] : list).length / 8)), text: !!names })), () => me.mix[k], (v) => { me.mix = { ...me.mix, [k]: v, ...(k === 'hair' && { hat: 0 }), /* 상체와 전신을 오가도 같은 옷 */ ...(k === 'top' && { body: bodyOf(v, me.mix.man) }), ...(k === 'body' && { top: topOf(v) ?? me.mix.top }) }; }); };
  const toggle = (name: string, on: () => boolean, put: (v: boolean) => void) => { const b = h('button', { type: 'button', role: 'checkbox', onclick: () => change(() => put(!on())) }, name); marks.push(() => b.setAttribute('aria-checked', String(on()))); return b; };
  const sizeBars = (k: keyof typeof SIZES) => SIZES[k].map(([z, label]) => bar(label, -1, 1, () => me.mix.size[z] ?? 0, (v) => { const { [z]: _, ...size } = me.mix.size; me.mix = { ...me.mix, size: v ? { ...size, [z]: v } : size }; })), sizes = (k: keyof typeof SIZES) => part('더 비슷하게', ...sizeBars(k));
  const go = (t: Tab) => { tab = t; show(); panel.scrollTop = 0; };
  /** 다음 단계로. 부위를 고르지 않고 넘어가도 된다 */
  const next = () => { const t = STEPS[STEPS.indexOf(tab as (typeof STEPS)[number]) + 1]; return t ? h('button', { class: 'btn btn--ghost av__next', type: 'button', onclick: () => go(t) }, tr('다음: {0}').replace('{0}', tr(t))) : null; };
  const mixPanel: Panel = {
    옷장: () => closet(),
    인물: () => [h('button', { class: 'btn btn--primary av__next', type: 'button', onclick: () => { change(() => { me.mix = { ...blank(me.mix.man, me.mix.face, me.mix.toon), tone: me.mix.tone, back: me.mix.back, full: me.mix.full }; }); go('얼굴형'); } }, '얼굴형부터 하나씩 만들기'),
      part('비슷한 사람에서 시작하기', radios('av__pics av__pics--big', '비슷한 사람에서 시작하기', people(me.mix.toon, me.mix.man).map((v, i, all) => ({ v, name: `${tr(v.man ? '남자' : '여자')} ${i + 1}`, art: mixCell(`${v.man ? 'm' : 'w'}-people`, i, Math.ceil(all.length / 8)) })), () => people(me.mix.toon, me.mix.man).find((x) => JSON.stringify(x) === JSON.stringify({ ...me.mix, full: false })) ?? null, (v) => { me.mix = { ...structuredClone(v), full: me.mix.full }; })), h('p', { class: 'av__note' }, me.mix.toon ? '모두 그림 모델로 만든 가상 인물이에요.' : '모두 그림 모델로 만든 가상 인물이에요. 프로필에 올리면 가상 인물이라고 표시돼요.')],
    얼굴형: () => [mixPics('얼굴형', 'face', null), sizes('face'), next()], 머리: () => [dyes('머리 색', HAIR_TONES, () => me.mix.hairC, (i) => { me.mix = { ...me.mix, hairC: i }; }), mixPics('머리 모양', 'hair', PHOTO_HAIR[me.mix.man ? 'm' : 'w']), next()],
    눈썹: () => [mixPics('눈썹', 'brows', null), sizes('brows'), next()], 눈매: () => [mixPics('눈매', 'eyes', null), sizes('eyes'), next()], 속눈썹: () => [mixPics('속눈썹', 'lash', LASHES, 'lash'), me.mix.eyes < 0 && h('p', { class: 'av__note' }, '눈을 먼저 고르면 속눈썹이 보여요.'), next()],
    코: () => [mixPics('코', 'nose', null), sizes('nose'), next()], 입: () => [mixPics('입', 'mouth', null), sizes('mouth'), next()], '광대와 턱': () => [sizes('bone'), next()], 귀: () => [mixPics('귀 모양', 'lug', EAR_SHAPES, 'lug'), sizes('ear'), h('p', { class: 'av__note' }, '긴 머리에는 귀가 가려져요. 묶음 머리나 짧은 머리에서 잘 보여요.'), next()],
    장신구: () => [part('귀걸이', mixPics('귀걸이', 'ring', PHOTO_EAR, 'ring')), part('목걸이', mixPics('목걸이', 'neck', PHOTO_NECK, 'neck')), part('코걸이', radios('av__chips', '코걸이', PHOTO_NOSE.map((name, v) => ({ v, name, text: true })), () => me.mix.stud, (v) => { me.mix = { ...me.mix, stud: v }; })), h('p', { class: 'av__note' }, '목이 높은 옷에는 긴 목걸이만 보여요.'), next()],
    '피부와 점': () => [dyes('피부색', TONES, () => me.mix.tone, (i) => { me.mix = { ...me.mix, tone: i }; }), part('점과 주근깨', h('div', { class: 'av__chips', role: 'group', 'aria-label': '점과 주근깨' }, ...MOLES.map(([name], i) => toggle(name, () => me.mix.moles.includes(i), (v) => { me.mix = { ...me.mix, moles: v ? [...me.mix.moles, i].sort() : me.mix.moles.filter((x) => x !== i) }; })), toggle('주근깨', () => me.mix.freckle, (v) => { me.mix = { ...me.mix, freckle: v }; }))), next()],
    안경: () => [mixPics('안경', 'glasses', PHOTO_GLASSES, 'glasses'), next()], 옷: () => [...(me.mix.full ? [mixPics('옷차림', 'body', bodiesOf(me.mix.man, adult)), adult ? null : h('p', { class: 'av__note' }, '수영복은 프로필에 생년월일을 적은 19세 이상에게만 보여요.'), part('키와 체형', ...sizeBars('body'))] : [mixPics('옷', 'top', PHOTO_TOP)]), next()], 모자: () => [mixPics('모자', 'hat', PHOTO_HAT[me.mix.man ? 'm' : 'w']), next()],
    바탕: () => [dyes('바탕색', BACK, () => me.mix.back, (i) => { me.mix = { ...me.mix, back: i }; })],
  };
  /** 새 2D: 완성된 사람을 고르고 안경과 바탕만 바꾼다. 안경 칸은 지금 사람에게 씌워 보여 준다 */
  const linePic = (l: typeof me.line & object) => { const c = h('canvas', { class: 'av__pic', width: 160, height: 160, 'aria-hidden': 'true' }); void import('./face-mix.ts').then((F) => F.drawLine(l, 160, LINE_BACK[l.back]!)).then((x) => c.getContext('2d')!.drawImage(x, 0, 0), () => {}); return c; };
  const lineCell = (man: boolean, i: number) => { const e = h('i', { class: 'av__pic', 'aria-hidden': 'true' }); e.style.backgroundImage = `url(./avatar-flat/pick-${man ? 'm' : 'w'}-people.webp${ART})`; e.style.backgroundSize = '800% 400%'; e.style.backgroundPosition = `${i % 8 / 7 * 100}% ${Math.floor(i / 8) / 3 * 100}%`; return e; };
  const linePanel: Panel = {
    인물: () => { const { man } = me.line!; return [radios('av__pics av__pics--big', '인물', Array.from({ length: LINE_N }, (_, v) => ({ v, name: `${tr(man ? '남자' : '여자')} ${v + 1}`, art: lineCell(man, v) })), () => me.line!.who, (v) => { me.line = line(man, v); }), h('p', { class: 'av__note' }, '모두 그림 모델로 만든 가상 인물이에요. 머리와 옷까지 하나씩 바꾸려면 위에서 3D나 실사를 골라 주세요.')]; },
    안경: () => (worn(me.line!) ? [h('p', { class: 'av__note' }, '이미 안경을 쓴 사람이에요. 다른 안경을 씌우려면 안경이 없는 사람을 골라 주세요.')] : [radios(NAMED, '안경', PHOTO_GLASSES.map((name, v) => ({ v, name, art: linePic({ ...me.line!, glasses: v }), text: true })), () => me.line!.glasses, (v) => { me.line = { ...me.line!, glasses: v }; })]),
    바탕: () => [dyes('바탕색', LINE_BACK, () => me.line!.back, (i) => { me.line = { ...me.line!, back: i }; })],
    옷장: () => closet(),
  };
  /** 막대를 끄는 동안에도 한 번에 하나씩만 만들고, 마지막에 고른 것으로 끝낸다 */
  let mixing = false, again = false;
  const montage = async () => {
    again = true; if (mixing) return; mixing = true; const slow = setTimeout(() => { if (me.photo || lined()) wait.hidden = false; }, 400);
    try { while (again && alive && (me.photo || lined())) { again = false; const m: Mix = me.mix, l = lined(), big = whole(), F = await import('./face-mix.ts'), cv = l ? await F.drawLine(l, 600, LINE_BACK[l.back]!) : big ? await F.drawFull(m, 720, BACK[m.back]!) : m.full ? await F.drawNear(m, 600, BACK[m.back]!) : await F.drawMix(m, 600, BACK[m.back]!); if (!alive || !(me.photo || lined())) break; if (photo.width !== cv.width) { photo.width = cv.width; photo.height = cv.height; } photo.classList.toggle('is-full', big); photo.getContext('2d')!.drawImage(cv, 0, 0); } } catch { toast('얼굴 그림을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.', 'err'); } finally { mixing = false; clearTimeout(slow); if (me.photo || lined()) wait.hidden = true; }
  };
  const draw = () => { marks.length = 0; set(panel, ...(me.photo ? mixPanel : lined() ? linePanel : me.flat ? flatPanel : solidPanel)[tab]!()); sync(); for (const row of panel.querySelectorAll<HTMLElement>('.av__dyes')) { const on = row.querySelector<HTMLElement>('[aria-checked=true]'); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - row.clientWidth / 2 + 22; } };

  // ── 셀카
  const file = h('input', { type: 'file', accept: 'image/*', capture: 'user', hidden: true, 'aria-label': '셀카 고르기' });
  file.onchange = async () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return; selfie.disabled = true; toast('얼굴을 읽는 중이에요…');
    try {
      const got = await (await import('./avatar-selfie.ts')).readSelfie(f); if (!alive) return; if (!got) { toast('얼굴을 찾지 못했어요. 밝은 곳에서 정면으로 찍어 주세요.', 'err'); return; }
      const near = (c: Rgb, list: readonly string[]) => nearest(c, list.map((x) => (x.startsWith('#') ? x : `#${x}`)));
      const F = await import('./face-mix.ts'), like = me.photo ? F.likely(got.shape, me.mix.man, me.mix.toon) : null, l = lined(); if (!alive) return;
      change(() => { me.a = { ...me.a, shape: { ...got.shape }, skin: near(got.skin, SKIN.map((s) => s[0])), hairC: near(got.hair, HAIR_C.map((c) => c[0])) }; me.p = { ...me.p, skin: near(got.skin, SKIN2), color: near(got.hair, HAIR2.map((c) => c[0])) }; if (like) me.mix = { ...me.mix, ...like, tone: near(got.skin, TONES), hairC: near(got.hair, HAIR_TONES), size: {} }; if (l) me.line = line(l.man, F.likelyLine(got.shape, l.man)); });
      tab = me.photo ? '눈매' : l ? '인물' : '머리'; if (guide >= 0) guide = 1; show(); toast(l ? '얼굴 비율이 가장 비슷한 사람을 골랐어요. 사진은 남기지 않았어요.' : me.photo ? '가장 비슷한 눈, 코, 입을 골랐어요. 하나씩 바꿔 더 닮게 해 보세요. 사진은 남기지 않았어요.' : me.flat ? '피부색과 머리 색을 맞췄어요. 머리 모양은 직접 골라 주세요. 사진은 남기지 않았어요.' : '얼굴 비율과 색을 맞췄어요. 머리 모양은 직접 골라 주세요. 사진은 남기지 않았어요.');
    } catch { toast('사진을 읽지 못했어요. 다른 사진으로 해 주세요.', 'err'); } finally { selfie.disabled = false; }
  };
  const selfie = h('button', { class: 'av__selfie', type: 'button', onclick: () => { if (minor && !confirm(tr('14세 미만은 보호자가 함께 보고 동의해야 셀카를 쓸 수 있어요. 보호자가 동의했나요?'))) return; file.click(); } }, icSelfie(), h('span', {}, '셀카로 닮게'));

  // ── 틀
  const tabs = h('div', { class: 'av__tabs', role: 'tablist', 'aria-label': '바꿀 곳' }), subs = h('div', { class: 'av__subs', role: 'group', 'aria-label': '세부 메뉴' }), nav = h('div', { class: 'av__nav' }, tabs, subs), foot = h('footer', { class: 'av__end' }), kinds = (['3D', '2D', '실사', '예전 3D', '예전 2D'] as const).map((k) => h('button', { type: 'button', 'data-k': k, onclick: () => { if (now() === k) return; if (k === '예전 3D' && !solid) return toast('이 기기에서는 3D가 열리지 않아 2D로 보여 드려요.', 'err'); wear(k); saveMine(me); show(); } }, k));
  /** 화풍을 바꾼다. 카툰과 실사는 만들던 모습을 따로 남겨 두고 서로 바꿔 끼운다 */
  const wear = (k: Kind) => { const man = isMan(); me.photo = k === '3D' || k === '실사'; if (!me.photo) { me.flat = k !== '예전 3D'; if (k === '2D') me.line ??= line(man, Math.floor(Math.random() * LINE_N)); if (k === '예전 2D') delete me.line; return; } const toon = k === '3D'; if (me.mix.toon !== toon) { const was = me.mix; me.mix = me.spare?.toon === toon ? me.spare : structuredClone(people(toon, was.man)[0]!); me.spare = was; } };
  const scope = h('div', { class: 'av__two av__scope', role: 'group', 'aria-label': '보이는 곳' }, ...[false, true].map((on) => h('button', { type: 'button', onclick: () => { if (full() === on) return; if (me.photo) change(() => { me.mix = { ...me.mix, full: on }; }); else full3 = on; if (on && !WHOLE.includes(tab)) tab = '옷'; if (!on && tab === '바지와 신발') tab = '옷'; show(); } }, on ? '전신' : '상체')));
  const open = (t: Tab) => { if (tab === t) return; tab = t; if (t !== '몸짓') motion = 'calm'; if (t === '바지와 신발') full3 = true; show(); panel.scrollTop = 0; };
  const show = () => {
    if (me.photo) guide = -1; const groups = GROUPS[now()], steps = me.flat ? GUIDE['예전 2D'] : GUIDE['예전 3D']; if (lined()) guide = -1; if (guide >= 0) tab = steps[guide]!; else if (!groups.some((g) => g[1].includes(tab))) tab = '인물';
    if (still2()) motion = 'calm'; if (now() === '예전 3D') had3 = true; if (now() === '예전 2D') had2 = true; kinds.forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.k === now())); b.hidden = (b.dataset.k === '예전 3D' && !had3) || (b.dataset.k === '예전 2D' && !had2); }); scope.hidden = tab === '체형' || (me.photo ? me.mix.toon : me.flat); [...scope.children].forEach((b, i) => b.setAttribute('aria-pressed', String(full() === !!i))); photo.classList.toggle('is-low', tab === '옷' && !full()); flat.hidden = now() !== '예전 2D'; photo.hidden = !me.photo && !lined(); if (st) st.renderer.domElement.hidden = still2(); wait.hidden = still2() || !!st?.avatar;
    const mine = groups.find((g) => g[1].includes(tab))!, guiding = guide >= 0; tabs.hidden = guiding; subs.hidden = guiding || mine[1].length < 2; foot.hidden = !guiding; save.hidden = guiding;
    set(tabs, ...groups.map((g) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(g === mine), onclick: () => { if (g !== mine) open(g[1][0]!); } }, g[0]))); set(subs, ...mine[1].map((t) => h('button', { type: 'button', 'aria-pressed': String(t === tab), onclick: () => open(t) }, t)));
    set(intro, ...(guiding ? [h('h2', {}, tab === '머리' ? '머리 모양' : tab), guide ? null : h('p', {}, '몇 가지만 먼저 골라요. 나중에 모두 바꿀 수 있어요.')] : [])); intro.hidden = !guiding;
    if (guiding) set(foot, h('div', { class: 'av__steps', role: 'progressbar', 'aria-label': '만들기 단계', 'aria-valuemin': 1, 'aria-valuemax': steps.length, 'aria-valuenow': guide + 1 }, ...steps.map((_, i) => h('i', { class: i <= guide ? 'is-on' : '' }))), h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { if (guide) guide--; else { guide = -1; tab = '인물'; } show(); panel.scrollTop = 0; } }, guide ? '이전' : '건너뛰기'), h('button', { class: 'btn btn--primary', type: 'button', onclick: () => { guide++; if (guide >= steps.length) { guide = -1; saveMine(me); } show(); panel.scrollTop = 0; } }, guide < steps.length - 1 ? '다음' : '저장하고 더 꾸미기'));
    for (const x of [tabs, subs]) x.querySelector<HTMLElement>('[aria-selected=true], [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); draw(); if (!still2()) void start();
  };
  /** all이면 전신을 골랐을 때 온몸을 담는다. 프로필 사진은 얼굴이 작아지지 않게 언제나 얼굴 쪽 */
  const jpeg = async (all = false) => {
    if (me.photo) { const F = await import('./face-mix.ts'); return jpegBlob(await (all && me.mix.full ? F.fullJpeg : F.mixJpeg)(me.mix, BACK[me.mix.back]!)); }
    const l = lined(); if (l) return jpegBlob((await (await import('./face-mix.ts')).drawLine(l, 720, LINE_BACK[l.back]!)).toDataURL('image/jpeg', .92));
    if (!me.flat) { if (!st?.avatar) throw new Error('아바타를 불러오고 있어요. 잠시 뒤에 눌러 주세요.'); st.renderer.setSize(720, 720, false); st.pose(poseAt(motion, .35, 1, false), motion === 'calm'); st.frame(full3 && all ? 'full' : motion === 'calm' ? 'bust' : 'act'); st.draw(); const u = st.renderer.domElement.toDataURL('image/jpeg', .92); px = 0; size(); paint(); return jpegBlob(u); }
    const img = new Image(); img.src = uri(me.p); await img.decode(); const cv = h('canvas', { width: 720, height: 720 }); cv.getContext('2d')!.drawImage(img, 0, 0, 720, 720); return jpegBlob(cv.toDataURL('image/jpeg', .92));
  };
  /** 옷장: 마음에 드는 모습을 이 기기에 12개까지 넣어 두고 다시 입는다 */
  const closet = () => {
    const list = readCloset(), cell = (x: Look, i: number) => h('li', {}, h('button', { type: 'button', 'aria-label': tr('저장한 모습 {0} 입기').replace('{0}', String(i + 1)), onclick: () => { change(() => { me = dressed(safe(x.look)); if (!solid && !me.photo && !me.flat) { me.flat = true; me.line ??= line(me.a.man, 0); } }); show(); } }, h('img', { class: 'av__pic', alt: '', src: x.pic })), h('button', { type: 'button', class: 'av__drop', onclick: () => { writeCloset(readCloset().filter((y) => y.pic !== x.pic || JSON.stringify(y.look) !== JSON.stringify(x.look))); draw(); } }, '지우기'));
    return [actBtn('지금 모습 옷장에 넣기', 'btn--primary av__next', async () => {
      if (readCloset().length >= CLOSET) throw new Error(tr('옷장에는 {0}개까지 넣을 수 있어요. 하나를 지워 주세요.').replace('{0}', String(CLOSET)));
      const b = await createImageBitmap(await jpeg()), cv = h('canvas', { width: 200, height: 200 }); cv.getContext('2d')!.drawImage(b, 0, 0, 200, 200); b.close();
      if (!writeCloset([{ look: structuredClone(me), pic: cv.toDataURL('image/jpeg', .8) }, ...readCloset()])) throw new Error('이 기기에 저장할 공간이 없어요.'); if (tab === '옷장') draw(); toast('옷장에 넣었어요.');
    }), list.length ? h('ul', { class: 'av__closet' }, ...list.map(cell)) : h('p', { class: 'av__note' }, '아직 넣어 둔 모습이 없어요. 마음에 드는 모습을 넣어 두면 언제든 다시 입을 수 있어요.'), h('p', { class: 'av__note' }, '옷장은 이 기기에만 저장돼요.')];
  };
  const intro = h('header', { class: 'av__intro' }), save = actBtn('저장', 'btn--primary av__save', async () => { if (me.photo) { const miss = PIECES.find(([k]) => me.mix[k] < 0); if (miss) { go(miss[1]); throw new Error('아직 고르지 않은 곳이 있어요. 고른 다음 다시 눌러 주세요.'); } } saveMine(me); /* 고치지 않고 바로 써도 스티커가 생기게 */ await done(await jpeg(), me.photo && !me.mix.toon); m.close(); toast('프로필 사진을 바꿨어요.'); });
  save.setAttribute('aria-label', tr('프로필 사진으로 저장'));
  const down = h('button', { class: 'av__ic', type: 'button', 'aria-label': '기기에 저장', onclick: async () => { down.disabled = true; try { await saveFile('avatar.jpg', await jpeg(true)); } catch (e) { toast((e as Error).message, 'err'); } finally { down.disabled = false; } } }, icDown());
  view.append(flat, photo, wait, h('div', { class: 'av__side' }, sex, scope), selfie, h('div', { class: 'av__tools' }, undo, dice, down)); nav.prepend(intro);
  const m = openModal(h('div', { class: 'av' }, view, h('header', { class: 'av__top' }, h('button', { class: 'av__ic', type: 'button', 'aria-label': '닫기', onclick: () => m.close() }, icClose()), h('div', { class: 'av__two', role: 'group', 'aria-label': '그림체' }, ...kinds), save, file), nav, panel, foot), { label: '아바타 만들기', onClose: () => { alive = false; watch.disconnect(); st?.dispose(); st = null; } });
  const watch = new ResizeObserver(() => { size(); if (still) paint(); }); watch.observe(view); show();
}
