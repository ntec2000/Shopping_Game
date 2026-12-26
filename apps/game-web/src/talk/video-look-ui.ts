/** 영상 꾸미기 고르는 창. 통화 중에도, 통화 전에도 같은 창을 쓴다 */
import './call.css';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { myBeauty, saveMyBeauty } from '../ui/beauty.ts';
import { knobs } from './photo-beauty.ts';
import { AVATARS, drawAvatar, drawScene, SCENES, STILL, type AvatarId, type SceneId } from './avatar-art.ts';
import { BACKS, CARDS, drawBack, drawFloat, drawLight, drawProp, FLOATS, isProp, LIGHTS, setPhoto, type BackId, type FloatId, type LightId } from './live-art.ts';
import { actBtn, message } from './session.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { openFx, type Fx } from './video-fx.ts';
import { BEAUTY, mirrors, PLAIN, saveVideoLook, STICKERS, strength, TONES, videoLook, type VideoLook } from './video-look.ts';

/** 내 아바타의 작은 그림: 2D 얼굴로 보여 준다(3D는 고른 뒤에 받는다) */
const myFace = async () => { const [F, { line }, { loadMine, safe }] = await Promise.all([import('./face-mix.ts'), import('./avatar-photo.ts'), import('./avatar-mine.ts')]), m = loadMine() ?? safe({}); return (await F.drawLine(m.line ?? line(m.a.man, 0), 192, 'transparent')).toDataURL(); };
const FACE: Record<string, LucideName> = { '': 'user-round', soft: 'sparkles', young: 'smile', pretty: 'heart', fresh: 'lightbulb', mine: 'sliders-horizontal' };
const thumb = (draw: (g: CanvasRenderingContext2D) => void) => { const c = h('canvas', { width: 96, height: 96, 'aria-hidden': 'true' }); draw(c.getContext('2d')!); return c; };
/** 이미 켜진 꾸미기를 바꾼다. 바꾸는 즉시 상대에게도 바뀐 모습이 간다 */
export function openLook(fx: Fx, onClose: () => void) {
  const view = fx.canvas, body = h('div', {}), kinds = h('div', {}), note = h('p', { class: 'muted', role: 'status' }); view.className = 'vl-view'; view.setAttribute('role', 'img'); view.setAttribute('aria-label', tr('상대에게 보이는 내 모습'));
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true }); file.onchange = () => { const f = file.files?.[0]; file.value = ''; if (f) void setPhoto(f).then(() => put({ bg: 'photo' }), () => toast('이 사진은 열 수 없어요.', 'err')); };
  let tab: 'me' | 'bg' | 'fun' | 'avatar' | 'card' = fx.look.who === 'me' ? 'me' : 'avatar', turn = 0, want = fx.look; // 방금 고른 모습. 얼굴 도구를 받는 동안 이어 눌러도 앞서 고른 것이 빠지지 않는다
  const put = async (part: Partial<VideoLook>) => {
    const my = ++turn, next = want = { ...want, ...part }; draw(); note.textContent = tr('바꾸고 있어요. 처음 쓸 때는 얼굴 도구를 받느라 조금 걸려요.');
    try { await fx.set(next); if (my === turn) { saveVideoLook(fx.look); note.textContent = ''; } } catch (e) { if (my === turn) { want = fx.look; note.textContent = ''; toast(message(e), 'err'); } }
    if (my === turn) draw();
  };
  const pills = <K extends string>(label: string, all: Record<K, string>, now: K | readonly K[], pick: (k: K) => void, mark?: (k: K) => Node | null) => h('div', { class: 'vl-pick', role: 'group', 'aria-label': label }, ...(Object.entries(all) as [K, string][]).map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(Array.isArray(now) ? k ? now.includes(k) : !now.length : k === now), onclick: () => pick(k) }, mark?.(k) ?? null, h('span', {}, n))));
  const draw = () => {
    const l = want; view.classList.toggle('is-flip', mirrors(l)); // 글자가 뒤집혀 보이지 않게
    const power = h('input', { type: 'range', min: 10, max: 100, step: 10, value: String(l.power), 'aria-label': '보정 세기' }); power.onchange = () => void put({ power: Number(power.value) });
    const text = h('input', { class: 'inp', maxlength: 30, value: l.text, placeholder: '예: 까까바 꽃집 라이브', 'aria-label': '화면에 띄울 글자' }); text.onchange = () => void put({ text: text.value.trim() });
    const follow = h('input', { type: 'checkbox', checked: l.follow }); follow.onchange = () => void put({ follow: follow.checked });
    const tabs = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '꾸미기 종류' }, ...([['me', '얼굴 보정'], ['bg', '배경'], ['fun', '효과'], ['avatar', '캐릭터'], ['card', '잠깐 화면']] as const).map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { tab = k; if (k !== 'card' && (k === 'avatar') !== (want.who !== 'me')) void put({ who: k === 'avatar' ? 'own' : 'me' }); draw(); } }, n)));
    set(kinds, tabs); set(body, ...(tab === 'me' ? [pills('얼굴 보정', BEAUTY, l.beauty, (beauty) => { if (beauty === 'mine' && !myBeauty()) saveMyBeauty(strength({ ...l, beauty: l.beauty || 'soft' })); void put({ beauty }); }, (k) => h('i', {}, lucide(FACE[k]!))), l.beauty === 'mine' ? knobs(() => myBeauty()!, (b) => saveMyBeauty(b)).el : l.beauty ? h('label', { class: 'field' }, '보정 세기', power) : null, h('h3', {}, '화면 색'), pills('화면 색', TONES, l.tone, (tone) => void put({ tone }))]
      : tab === 'bg' ? [pills('배경', { '': '원래 배경', blur: '흐리게', photo: '내 사진', ...BACKS, ...Object.fromEntries(Object.keys(SCENES).map((k) => [k, ''])) } as Record<string, string>, l.bg as string, (bg) => { if (bg === 'photo') file.click(); else void put({ bg: bg as VideoLook['bg'] }); }, (k) => k === 'photo' ? h('i', {}, lucide('images')) : k && k !== 'blur' ? thumb((g) => drawBack(g, k as BackId, 96, 96)) : h('i', {}, lucide(k ? 'blend' : 'camera'))), file,
        h('p', { class: 'muted' }, '사진은 이 기기에서만 쓰고 앱을 닫으면 잊어요.'), h('h3', {}, '조명'), pills('조명', LIGHTS, l.light, (light) => void put({ light }), (k) => k ? thumb((g) => { drawBack(g, 'studio', 96, 96); drawLight(g, k as LightId, 96, 96); }) : h('i', {}, lucide('lightbulb')))]
      : tab === 'fun' ? [h('p', { class: 'muted' }, '여러 개를 함께 고를 수 있어요. 다시 누르면 빠져요.'), pills('스티커', STICKERS, l.stickers, (s) => void put({ stickers: !s ? [] : l.stickers.includes(s) ? l.stickers.filter((x) => x !== s) : [...l.stickers, s] }), (k) => isProp(k) ? thumb((g) => { g.translate(48, k === 'bunny' ? 72 : 48); drawProp(g, k, 62); }) : h('i', {}, k ? raw(k) : lucide('user-round'))),
        h('h3', {}, '떠다니는 효과'), pills('떠다니는 효과', FLOATS, l.float, (float) => void put({ float }), (k) => k ? thumb((g) => { drawScene(g, 'stone', 96, 96); g.scale(.4, .4); drawFloat(g, k as FloatId, 240, 240, 5); }) : h('i', {}, lucide('minus'))),
        h('h3', {}, '옆에 두는 캐릭터'), pills('옆에 두는 캐릭터', { '': '없음', ...AVATARS } as Record<string, string>, l.buddy as string, (k) => void put({ buddy: k as VideoLook['buddy'] }), (k) => k ? thumb((g) => { drawScene(g, l.scene, 96, 96); drawAvatar(g, k as AvatarId, 48, 50, 28, STILL); }) : h('i', {}, lucide('minus'))), h('label', { class: 'field' }, '화면에 띄울 글자 (30자까지)', text)]
      : tab === 'card' ? [h('p', { class: 'muted' }, '고르면 카메라 그림이 이 화면으로 바로 가려져요. 마이크는 따로 꺼 주세요.'), pills('잠깐 화면', CARDS, l.card, (card) => void put({ card }))]
      : [pills('캐릭터', { own: '내 아바타', ...AVATARS } as Record<string, string>, l.who === 'own' ? 'own' : l.avatar, (k) => void put(k === 'own' ? { who: 'own' } : { who: 'avatar', avatar: k as AvatarId }), (k) => k === 'own' ? thumb((g) => { drawScene(g, l.scene, 96, 96); const i = new Image(); i.onload = () => g.drawImage(i, 0, 0, 96, 96); void myFace().then((x) => { i.src = x; }).catch(() => {}); }) : thumb((g) => { drawScene(g, l.scene, 96, 96); drawAvatar(g, k as AvatarId, 48, 50, 28, STILL); })), h('h3', {}, '캐릭터 배경'),
        h('div', { class: 'vl-pick is-small', role: 'group', 'aria-label': '캐릭터 배경' }, ...(Object.keys(SCENES) as SceneId[]).map((k, i) => h('button', { type: 'button', 'aria-label': `${tr('배경')} ${i + 1}`, 'aria-pressed': String(l.scene === k), onclick: () => void put({ scene: k }) }, thumb((g) => drawScene(g, k, 96, 96))))),
        h('label', { class: 'talk-check' }, follow, h('span', {}, '내 표정 따라 하기')), h('p', { class: 'muted' }, l.follow ? '표정을 읽으려고 카메라를 켜지만 얼굴 영상은 이 기기 밖으로 나가지 않아요.' : '카메라를 켜지 않아요. 말하면 캐릭터 입이 움직여요.'), l.who === 'own' ? h('p', { class: 'muted' }, '내 아바타의 얼굴과 옷은 내 프로필의 아바타 만들기에서 바꿔요.') : null]).filter((x) => x !== null));
    for (const row of body.querySelectorAll<HTMLElement>('.vl-pick')) { const on = row.querySelector<HTMLElement>('[aria-pressed="true"]'); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.clientWidth) / 2; } // 고른 것이 가려지지 않게
  };
  draw();
  const m = openModal(h('div', { class: 'sheet talk-ask vl' }, h('h2', {}, '영상 꾸미기'), h('div', { class: 'vl-top' }, view, kinds), note, body, h('p', { class: 'muted' }, '꾸미기는 모두 이 기기 안에서 해요. 다음 영상 통화에도 이 모습으로 시작해요.'),
    h('div', { class: 'club-row' }, actBtn('처음으로', 'btn--ghost', async () => { tab = 'me'; await put({ ...PLAIN }); }), actBtn('이대로 쓰기', '', async () => m.close()))), { label: '영상 꾸미기', onClose });
}
/** 통화 전에 미리 고르기 */
export async function previewLook() { const fx = await openFx(videoLook()); openLook(fx, () => fx.stop()); }
