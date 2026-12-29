/** 프로필 홈: 배경, 사진, 이름, 상태, 디데이, 스티커, 음악, 효과를 한 화면에 보여 주고, 내 것이면 그 자리에서 꾸민다 */
import './profile-home.css';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { fxLayer } from './fx-layer.ts';
import { typeOf } from './app/type16.ts';
import { h, raw, set, toast, tr, withBusy } from '../ui/dom.ts';
import { icChat, icClose, icon, icUser } from '../ui/icons.ts';
import { shrink, shrinkKeep } from '../ui/image.ts';
import { openModal } from '../ui/modal.ts';
import { holdBack } from '../ui/back.ts';
import { now as playing, play, songName, stop } from '../ui/music.ts';
import { AVATARS, avatarJpeg, drawScene, SCENES, type AvatarId, type SceneId } from './avatar-art.ts';
import { friendsOf, saveFriends } from './friends.ts';
import { addFriend, setFlag } from './kit/contacts.ts';
import { statusNow } from './kit/profile2.ts';
import { daysView, legacyDay, openDays, publicDays, type DDay } from './ddays.ts';
import { FX, isBg, MXC, pastPhotos, readLook, sceneOf, STICKER_MAX, STICKERS, type FxId, type Look, type Sticker } from './look-data.ts';
import { markRow } from './marks.ts';
import { others, type MatrixClient } from './matrix.ts';
import { iconBtn, icMore } from './menu-ui.ts';
import { readProfileExtra, savePublicProfile } from './profile-extra-data.ts';
import { actBtn, avatar, dataUrl, jpegBlob, message, paint, roomHref, shortId } from './session.ts';
import { nickOf } from './nick.ts';
import { maybeFriends } from './people-more.ts';

const lookOf = (extra: unknown) => readLook((extra as { look?: unknown } | null | undefined)?.look);
const swatch = (k: SceneId) => { const x = h('canvas', { width: 44, height: 44 }); drawScene(x.getContext('2d')!, k, 44, 44); return x; };
/** 배경 한 장을 깐다. 사진을 못 받으면 색만 남는다 */
function back(c: MatrixClient, l: Look) {
  const cv = h('canvas', { width: 32, height: 64 }), box = h('div', { class: 'ph-bg', 'aria-hidden': 'true' }, cv); drawScene(cv.getContext('2d')!, sceneOf(l), 32, 64);
  if (l.bg && MXC.test(l.bg)) void c.image(l.bg).then(dataUrl).then((src) => box.replaceChildren(h('img', { src, alt: '' })), () => {});
  if (l.blur) box.style.filter = `blur(${l.blur}px)`; if (l.dim) box.style.setProperty('--dim', String(l.dim / 100)); // 이름 글자가 잘 보이게 사람이 정한 만큼
  return box;
}
const put = <T extends HTMLElement>(el: T, s: Sticker) => { el.style.left = `${s.x}%`; el.style.top = `${s.y}%`; return el; };
const full = (list: readonly string[], i = 0, thumbs?: ArrayLike<Element>) => void import('../ui/photo-show.ts').then((m) => m.openPics(list.map((src) => ({ src })), i, '사진', thumbs)).catch((e) => toast(message(e), 'err'));

/** 나에게 보내는 대화방. 없으면 만든다 */
const SELF = 'com.kkakkabatalk.self';
export async function openSelf(c: MatrixClient) {
  let id = c.account.get(SELF)?.room; const r = typeof id === 'string' ? c.rooms.get(id) : undefined;
  if (!r || r.invite) { id = (await c.call<{ room_id: string }>('POST', '/createRoom', { preset: 'private_chat', name: tr('나와의 채팅') })).room_id; await c.setAccount(SELF, { room: id }); }
  location.hash = roomHref(String(id));
}
/** 꾸미기만 저장한다. quiet가 아니면 친구 목록의 "업데이트한 프로필"에 하루 동안 보인다 */
async function saveLook(c: MatrixClient, look: Look, quiet = true) {
  const now = await c.profile(c.session.userId), p = readProfileExtra(now.extra);
  await savePublicProfile(c, { links: p.links, status: p.status ?? (now.status ? { text: now.status } : undefined), birthday: p.birthday, showcase: p.showcase.map((x) => ({ id: x.id, lv: Number(x.value) })), look: { ...look, ...(!quiet && { at: Date.now() }) } });
}
/** D-Day만 바로 저장한다(편집 중인 다른 꾸미기는 건드리지 않는다). 공개본은 나만 보기를 빼고 태어난 해를 지운다 */
export async function saveDays(c: MatrixClient, mine: DDay[]) {
  const cur = lookOf((await c.profile(c.session.userId)).extra), days = publicDays(mine), day = legacyDay(mine);
  const { day: _d, days: _ds, ...rest } = cur; void _d; void _ds;
  await saveLook(c, { ...rest, ...(days.length && { days }), ...(day && { day }) });
}
const daysOf = (l: Look): DDay[] => l.days ?? (l.day ? [{ k: 'own', t: l.day.t, on: l.day.on, r: false }] : []);
/** 사진을 바꾸고 앞의 사진은 지난 사진에 남긴다 */
export async function changePhoto(c: MatrixClient, jpeg: Blob, virtual = false) {
  const old = c.me.avatar; await c.setAvatar(jpeg);
  await saveLook(c, { ...lookOf(c.me.extra), photos: pastPhotos(lookOf(c.me.extra), old, c.me.avatar), virtual: virtual ? c.me.avatar : undefined }, false).catch(() => {}); // 지난 사진 기록은 실패해도 사진은 이미 바뀌었다
}
/** 캐릭터와 배경 색을 골라 프로필 사진으로 */
export function pickCharacter(done: (jpeg: Blob) => Promise<void>) {
  let who: AvatarId = 'cat', scene: SceneId = 'peach'; const big = h('img', { class: 'ph-char', alt: '' }), draw = () => { big.src = avatarJpeg(who, scene, 320); };
  const row = <K extends string>(label: string, keys: K[], name: (k: K, i: number) => string, on: () => K, pick: (k: K) => void, face: (k: K) => Node) => {
    const box = h('div', { class: 'ph-pick', role: 'radiogroup', 'aria-label': label }), all = keys.map((k, i) => h('button', { type: 'button', role: 'radio', 'aria-label': name(k, i), onclick: () => { pick(k); draw(); mark(); } }, face(k))), mark = () => all.forEach((b, i) => b.setAttribute('aria-checked', String(keys[i] === on())));
    mark(); box.append(...all); return box;
  };
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '캐릭터 고르기'), big,
    row('캐릭터', Object.keys(AVATARS) as AvatarId[], (k) => AVATARS[k], () => who, (k) => { who = k; }, (k) => h('img', { src: avatarJpeg(k, 'stone', 96), alt: '' })),
    row('배경 색', Object.keys(SCENES) as SceneId[], (_, i) => `배경 색 ${i + 1}`, () => scene, (k) => { scene = k; }, swatch),
    actBtn('이 캐릭터로 정하기', 'btn--block', async () => { await done(jpegBlob(avatarJpeg(who, scene))); m.close(); })), { label: '캐릭터 고르기' }); draw();
}
const photoFile = (run: (url: string) => Promise<void>, max?: number, camera = false) => {
  const f = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, ...(camera && { capture: 'user' }) }); // 폰에서는 앞 카메라가 바로 열린다
  f.onchange = () => { const x = f.files?.[0]; f.value = ''; if (x) void (max ? shrinkKeep(x, max) : shrink(x)).then((u) => run(u).catch((e) => toast(message(e), 'err')), () => toast('JPG·PNG·WEBP 사진만 15MB까지 쓸 수 있어요.', 'err')); }; return f;
};

/** 전체 화면. 다른 화면으로 가거나 X, Esc로 닫는다 */
function stage(label: string) {
  const prev = document.activeElement as HTMLElement | null, view = h('div', { class: 'ph-view' }), el = h('section', { class: 'ph', role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' }, view), bye: (() => void)[] = [];
  const close = () => { if (!el.isConnected) return; off(); removeEventListener('hashchange', close); document.removeEventListener('keydown', key); el.remove(); bye.forEach((f) => f()); prev?.focus?.(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.mdl:not(.is-out)')) close(); };
  addEventListener('hashchange', close); document.addEventListener('keydown', key); document.body.append(el); const off = holdBack(close); el.focus(); return { el, view, close, bye };
}
// 프로필 아래 단추는 같은 크기의 선 그림으로 맞춘다
const icPen = icon('M4 20h4L19 9l-4-4L4 16z', 'M14 6l4 4'), icBook = icon('M4 5h7v14H4z', 'M13 5h7v14h-7z'), icPhone = icon('M6 3h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 4 5a2 2 0 0 1 2-2z'), icVideo = icon('M3 7h12v10H3z', 'M15 10l6-3v10l-6-3z'), icPlus = icon('M12 5v14', 'M5 12h14');
const act = (icon: string | (() => SVGElement), label: string, run: () => Promise<unknown> | void) => { const b = h('button', { type: 'button', onclick: () => void withBusy(b, async () => { try { await run(); } catch (e) { toast(message(e), 'err'); } }) }, h('span', { 'aria-hidden': 'true' }, typeof icon === 'string' ? icon : icon()), h('span', {}, label)); return b; };

/** 그 사람의 전체 공개 스토리만 모아 본다. 들어가 있지 않으면 들어간다 */
/** 아바타 만들기 화면을 바로 연다(마이·프로필 단추) */
export const openAvatar = (c: MatrixClient) => void import('./avatar-studio.ts').then((x) => x.openMyAvatar(c, (jpeg, virtual) => changePhoto(c, jpeg, virtual)));
/** 프로필 그림 만들기: 사진으로 하는 것과 새로 그리는 것을 나눠 한 줄씩 보인다. 모두 기기 안에서 만든다 */
export function makeSheet(c: MatrixClient) {
  const row = (ic: LucideName, title: string, sub: string, run: () => void) => h('button', { class: 'ph-make', type: 'button', onclick: () => { m.close(); run(); } }, h('span', { class: 'ph-make__ic', 'aria-hidden': 'true' }, lucide(ic)), h('span', {}, h('b', {}, title), h('small', {}, sub)), lucide('chevron-right'));
  const save = (jpeg: Blob) => changePhoto(c, jpeg);
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '아바타 만들기·얼굴 보정'), h('p', { class: 'muted' }, '사진은 휴대폰 안에서만 다루고, 다 만든 그림만 프로필에 올라가요.'),
    h('h3', { class: 'ph-make__h' }, '내 사진으로'), h('div', {}, row('scan-face', '얼굴 보정', '젊게·예쁘게·환하게', () => void import('./photo-beauty.ts').then((x) => x.openBeauty(save))), row('glasses', '내 사진 꾸미기', '안경·모자·귀걸이·그림 효과', () => void import('./avatar-maker.ts').then((x) => x.openPhotoDecor(save)))),
    h('h3', { class: 'ph-make__h' }, '새로 만들기'), h('div', {}, row('user-round', '아바타 만들기', '3D, 2D, 사진 같은 가상 인물', () => openAvatar(c)), row('palette', '그림 스타일 아바타', '다섯 가지 그림체에서 골라서', () => void import('./avatar-style.ts').then((x) => x.openStyleAvatar(save))), row('cat', '동물 캐릭터', '기기 안에서 바로', () => pickCharacter(save))),
    h('p', { class: 'ph-make__note' }, 'AI 그림과 영상은 준비를 마치면 여기에 더해져요.')), { label: '프로필 꾸미기' });
}
/** 준비된 배경 사진: CC0·퍼블릭 도메인과 Unsplash 라이선스만 (public/bg-photos/credits.json에 출처) */
async function stockBg(pick: (b: Blob) => Promise<void>) {
  const list = await fetch('./bg-photos/credits.json').then((r) => r.json() as Promise<{ f: string; cat: string; title: string; by: string; license: string }[]>).catch(() => null);
  if (!list) return toast('업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.', 'err');
  const note = h('small', { class: 'muted' }, '사진을 누르면 출처가 보이고, 한 번 더 누르면 배경이 돼요.'); let sel = '';
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '준비된 배경 사진'), note, h('div', { class: 'ph-stock' }, ...list.map((x) => h('button', { type: 'button', 'aria-label': `${x.cat} ${x.title}`, onclick: async () => {
    if (sel !== x.f) { sel = x.f; set(note, `${x.title || x.cat} · ${x.by || '작가 미상'} · ${x.license === 'pdm' ? '퍼블릭 도메인' : x.license === 'cc0' ? 'CC0' : x.license}`); return; }
    try { await pick(await (await fetch(`./bg-photos/${x.f}.webp`)).blob()); m.close(); } catch (e) { toast(message(e), 'err'); }
  } }, h('img', { src: `./bg-photos/${x.f}.webp`, alt: '', loading: 'lazy' }))))), { label: '준비된 배경 사진' });
}
/** 점 세 개: 내 프로필에서 자주 하는 일 */
function moreSheet(c: MatrixClient, close: () => void) {
  const row = (label: string, run: () => unknown) => h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { m.close(); close(); void run(); } }, label);
  const m = openModal(h('div', { class: 'sheet' }, row('프로필 공유 (내 QR)', async () => (await import('../pages/talk.ts')).openMyCode()), row('프로필 설정', () => editHome(c)),
    row('내 활동 모두 보기', () => openStory(c, c.session.userId)), row('설정', () => { location.hash = '#/settings'; })), { label: '더 보기' });
}
/** 아래에서 살짝 올라온 스토리 창: 첫 줄 사진을 보여 주고, 누르거나 위로 밀면 모아 보기로 */
function peek(c: MatrixClient, user: string, name: string, ok = () => true) {
  const open = () => { if (ok()) void gallery(c, user, name); };
  const row = h('span', { class: 'ph-peek__row' }), b = h('button', { class: 'ph-peek', type: 'button', 'aria-label': '스토리 모아 보기', onclick: open }, h('i', { 'aria-hidden': 'true' }), h('b', {}, '스토리'), row);
  // 손가락을 따라 올라오다가 놓으면 펼친다. 조금만 끌었으면 제자리로
  let y0: number | null = null, t0 = 0; const lift = (y: number) => { b.style.transform = y ? `translateY(${y}px)` : ''; };
  b.addEventListener('touchstart', (e) => { y0 = e.touches.length === 1 ? e.touches[0]!.clientY : null; t0 = e.timeStamp; b.classList.add('is-drag'); }, { passive: true });
  b.addEventListener('touchmove', (e) => { if (y0 !== null) lift(Math.min(0, e.touches[0]!.clientY - y0)); }, { passive: true });
  const drop = (up: number, ms: number) => { y0 = null; b.classList.remove('is-drag'); lift(0); if (up > 60 || up > 24 && up / Math.max(1, ms) > .3) open(); };
  b.addEventListener('touchend', (e) => { if (y0 !== null) drop(y0 - e.changedTouches[0]!.clientY, e.timeStamp - t0); }); b.addEventListener('touchcancel', () => drop(0, 1));
  void Promise.all([import('../pages/story.ts'), import('../pages/story-gallery.ts'), import('../pages/post-tools.ts'), import('./video-cover.ts')]).then(([s, g, t, v]) => {
    const r = s.publicOf(c, user); if (!r || !b.isConnected) return;
    const cells = g.galleryPosts(c, r, user).flatMap((p) => { const clip = t.filesOf(p.e).find((x) => x.type.startsWith('video/')); return p.photos[0] ? [() => c.image(p.photos[0]!).then(dataUrl)] : clip ? [() => v.coverOf(c, clip)] : []; }).slice(0, 3); // 영상만 올린 글도 표지로 보인다
    for (const get of cells) { const img = h('img', { alt: '' }); row.append(img); void get().then((u) => { img.src = u; }, () => img.remove()); }
  }).catch(() => {});
  return b;
}
/** 갤러리를 바로 연다. 아직 불러오지 않은 스토리면 스토리 화면으로 */
const gallery = async (c: MatrixClient, user: string, name: string) => {
  const r = (await import('../pages/story.ts')).publicOf(c, user); if (!r) return openStory(c, user);
  (await import('../pages/story-gallery.ts')).openGallery(c, r, { user, name, ...(user === c.session.userId ? { write: () => void import('../pages/story.ts').then((x) => x.compose(c, r, x.secretOf(c))) } : {}) });
};
const openStory = async (c: MatrixClient, user: string) => {
  const { storyAlias } = await import('./kit/feed.ts');
  try { const r = await c.join(storyAlias(user)) as { room_id: string }; location.hash = `#/story/${encodeURIComponent(r.room_id)}`; }
  catch { if (user === c.session.userId) location.hash = '#/story'; else toast('아직 올린 전체 공개 스토리가 없어요.'); }
};
/** 남의 아이디: 정한 아이디만 보인다. 간편 로그인 원래 아이디(카카오 번호 등)는 보이지 않는다 */
const idOf = (c: MatrixClient, id: string) => { const n = nickOf(id); return n ? h('small', {}, `@${n}`) : /^@(kakao|naver|google)_/.test(id) ? null : h('small', {}, raw(shortId(id, c.session.userId))); };
/** 친구가 아닌 사람: 함께 아는 친구와 같은 방 */
const together = (c: MatrixClient, id: string) => { const why = maybeFriends(c, 100).find((x) => x.id === id)?.why; return why ? h('p', { class: 'muted' }, tr(why)) : null; };
export async function openHome(c: MatrixClient, id: string, name: string, face: string | undefined, manage?: () => void, onBack?: () => void) {
  const mine = id === c.session.userId, s = stage(tr('{0} 프로필').replace('{0}', name)); /* 닫으면 연 창(추천 친구)으로 돌아간다 */ if (onBack) s.bye.push(() => setTimeout(onBack, 0)); let song = '', fxOff = () => {};
  let stillOff = () => {}, drawn = 0; s.bye.push(() => { drawn = -1; stillOff(); fxOff(); if (song && playing() === song) stop(); });
  const go = (fn: () => Promise<unknown>) => async () => { await fn(); s.close(); };
  const call = (video: boolean) => go(async () => {
    const room = await c.openDm(id); for (let i = 0; i < 40 && !c.rooms.get(room); i++) await new Promise((r) => setTimeout(r, 250));
    const r = c.rooms.get(room); if (!r) throw new Error('대화방을 여는 중이에요. 잠시 뒤에 다시 눌러 주세요.'); await (await import('./call-ui.ts')).startCall(c, r, video);
  });
  const draw = (p: { name: string; avatar?: string; status: string; extra?: unknown }) => {
    const l = lookOf(p.extra), extra = readProfileExtra(p.extra), f = friendsOf(c).friends[id], shown = f?.name || p.name || name;
    const pic = h('button', { class: 'ph-face', type: 'button', 'aria-label': '프로필 사진 크게 보기', onclick: () => { if (p.avatar) void c.image(p.avatar).then(dataUrl).then((s) => full([s], 0, [pic])).catch((e) => toast(message(e), 'err')); } }, avatar(shown, p.avatar, id));
    stillOff(); stillOff = () => {}; if (l.move && l.move.of === p.avatar) { const n = ++drawn; void import('./move-photo.ts').then((x) => x.playMoving(c, l.move!.url, pic.firstElementChild as HTMLElement)).then((off) => { if (n === drawn) stillOff = off; else off(); }).catch(() => {}); }
    const music = l.music ? h('button', { class: 'ph-song', type: 'button', 'aria-pressed': 'false' }, '♪ ', h('span', {}, songName(l.music))) : null, mark = () => music?.setAttribute('aria-pressed', String(playing() === l.music));
    if (music) music.onclick = () => { if (playing() === l.music) { stop(); mark(); } else { song = l.music!; void play(song).then(mark, () => toast('이 브라우저에서는 소리를 낼 수 없어요.', 'err')); } };
    const star = f ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': '즐겨찾기', 'aria-pressed': String(!!f.fav) }, f.fav ? '★' : '☆') : null;
    if (star) star.onclick = () => { const on = star.getAttribute('aria-pressed') !== 'true'; void saveFriends(c, setFlag(friendsOf(c), id, 'fav', on)).then(() => { star.setAttribute('aria-pressed', String(on)); star.textContent = on ? '★' : '☆'; }, (e) => toast(message(e), 'err')); };
    fxOff(); const fx = fxLayer(l.fx); fxOff = fx.stop;
    set(s.view, back(c, l), fx.el, h('div', { class: 'ph-pins', 'aria-hidden': 'true' }, ...l.stickers.map((x) => put(h('span', { class: 'ph-stick' }, x.e), x))),
      h('header', {}, iconBtn(icClose, '닫기', () => s.close()), h('span', {}), star, mine ? h('button', { class: 'ph-avatar-btn', type: 'button', onclick: () => makeSheet(c) }, icUser(), '아바타 만들기') : null, mine ? iconBtn(icMore, '더 보기', () => moreSheet(c, s.close)) : null, manage ? iconBtn(icMore, '친구 관리', () => { s.close(); manage(); }) : null),
      h('div', { class: 'ph-main' }, daysView(daysOf(l)), pic, h('h2', {}, raw(shown)), markRow(c, id, true), typeOf(p.extra) ? h('a', { class: 'ph-type', href: `#/type16/${typeOf(p.extra)}` }, typeOf(p.extra)) : null, l.virtual && l.virtual === p.avatar ? h('p', { class: 'ph-virtual' }, '가상 인물 사진이에요') : null, h('p', { class: 'ph-status' }, raw(statusNow(extra, Date.now()) || p.status)),
        mine ? null : idOf(c, id), mine || f ? null : together(c, id), music, l.photos.length ? h('button', { class: 'ph-past', type: 'button', onclick: () => past(c, mine, l) }, `지난 사진 ${l.photos.length}장`) : null,
        mine && !(l.bg && MXC.test(l.bg)) ? h('button', { class: 'ph-past', type: 'button', onclick: async () => { s.close(); await editHome(c, 'bg'); } }, '배경 사진 추가') : null),
      h('nav', { 'aria-label': '프로필에서 할 일' }, ...(mine
        ? [act(icChat, '나와의 채팅', go(() => openSelf(c))), act(icPen, '편집', async () => { s.close(); await editHome(c); }), act(icBook, '새 글 올리기', () => openStory(c, id)), act(icUser, '아바타 만들기', () => openAvatar(c))]
        : [act(icChat, '1:1 채팅', go(async () => { location.hash = roomHref(await c.openDm(id)); })), act(icPhone, '음성 통화', call(false)), act(icVideo, '영상 통화', call(true)), act(() => lucide('pointer'), '콕 찌르기', async () => { await (await import('./nudge.ts')).nudge(c, id, shown); }), act(icBook, '스토리 보기', go(() => openStory(c, id))), act(icUser, '1촌 신청', () => void import('../pages/story.ts').then((x) => x.askSheet(c, id, name))), ...(f ? [] : [act(icPlus, '친구 추가', async () => { await saveFriends(c, addFriend(friendsOf(c), id, Date.now())); toast('친구로 추가했어요'); draw(p); })])])), peek(c, id, name));
  };
  draw({ name, avatar: face, status: '' });
  try { const p = await c.profile(id), dm = mine ? undefined : [...c.rooms.values()].find((r) => { const o = others(r, c.session.userId); return !r.invite && !r.title && o.length === 1 && o[0] === id; })?.members[id]; if (dm) { p.name = dm.name; p.avatar = dm.avatar; } /* 상대가 나에게만 보이는 프로필 */ if (s.el.isConnected) draw(p); } catch { if (s.el.isConnected && mine) toast('프로필을 불러오지 못했어요.', 'err'); } // 친구가 아닌 사람은 서버가 프로필을 안 보여 줄 수 있다: 이름·사진만 두고 조용히
}
function past(c: MatrixClient, mine: boolean, l: Look) {
  const list = h('div', { class: 'ph-photos' }), m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '지난 프로필 사진'), list, mine ? h('p', { class: 'muted' }, '사진을 지우면 다른 사람에게도 보이지 않아요.') : null), { label: '지난 프로필 사진' });
  for (const x of l.photos) {
    const img = h('img', { alt: '지난 프로필 사진' }); void c.image(x).then(dataUrl).then((u) => { img.src = u; }, () => {});
    const fig = h('figure', {}, h('button', { type: 'button', 'aria-label': '사진 크게 보기', onclick: () => { const all = [...list.querySelectorAll('img')].filter((x) => x.src); if (img.src) full(all.map((x) => x.src), all.indexOf(img), all); } }, img), mine ? actBtn('지우기', 'btn--ghost btn--sm', async () => { const now = lookOf(c.me.extra); await saveLook(c, { ...now, photos: now.photos.filter((y) => y !== x) }); fig.remove(); if (!list.children.length) m.close(); }) : null);
    list.append(fig);
  }
}

/** 내 프로필 편집: 보이는 그대로 고치고 한 번에 저장한다 */
export async function editHome(c: MatrixClient, start?: 'bg') {
  const me = await c.profile(c.session.userId), extra = readProfileExtra(me.extra), l: Look = lookOf(me.extra), s = stage('프로필 편집'); let photo: Blob | null = null, clip: Blob | null = null, shot = '', fxOff = () => {};
  s.view.classList.add('is-edit'); s.bye.push(() => fxOff());
  const name = h('input', { class: 'ph-in', maxlength: 30, value: me.name, 'aria-label': '이름', placeholder: '이름' }), status = h('input', { class: 'ph-in', maxlength: 60, value: me.status, 'aria-label': '상태 메시지', placeholder: '상태 메시지' }), quiet = h('input', { type: 'checkbox' });
  const bg = h('div', {}), pins = h('div', { class: 'ph-pins' }), face = h('span', { class: 'ph-face' }), day = h('div', {}), fx = h('div', {}), song = h('p', { class: 'ph-song' });
  const drawBg = () => set(bg, back(c, l)), drawFace = () => set(face, shot ? h('span', { class: 'talk-av' }, h('img', { src: shot, alt: '' })) : avatar(me.name, me.avatar, c.session.userId));
  const drawRest = () => {
    const dv = daysView(daysOf(l)); day.hidden = !dv; if (dv) set(day, dv);
    song.hidden = !l.music; if (l.music) set(song, '♪ ', h('span', {}, songName(l.music))); fxOff(); const x = fxLayer(l.fx); fxOff = x.stop; set(fx, x.el);
  };
  // 스티커: 끌어서 옮기고, 누르기만 하면 뗀다. 자판으로는 화살표와 Delete
  const drawPins = () => set(pins, ...l.stickers.map((st) => {
    const b = put(h('button', { class: 'ph-stick', type: 'button', 'aria-label': tr('{0} 스티커. 화살표로 옮기고 Delete로 떼요').replace('{0}', st.e) }, st.e), st);
    const move = (x: number, y: number) => { st.x = Math.round(Math.min(94, Math.max(6, x))); st.y = Math.round(Math.min(88, Math.max(12, y))); put(b, st); }, drop = () => { l.stickers = l.stickers.filter((x) => x !== st); drawPins(); };
    let moved = false;
    b.onpointerdown = (e) => { moved = false; b.setPointerCapture(e.pointerId); const r = s.view.getBoundingClientRect(); b.onpointermove = (v) => { if (!moved && Math.hypot(v.clientX - e.clientX, v.clientY - e.clientY) < 6) return; moved = true; move((v.clientX - r.left) / r.width * 100, (v.clientY - r.top) / r.height * 100); }; b.onpointerup = b.onpointercancel = () => { b.onpointermove = null; }; };
    b.onclick = (e) => { if (!moved && e.detail) drop(); };
    b.onkeydown = (e) => { const d = ({ ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] } as Record<string, [number, number]>)[e.key]; if (d) { e.preventDefault(); move(st.x + d[0], st.y + d[1]); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); drop(); } };
    return b;
  }));
  const usePhoto = async (u: string) => { photo = jpegBlob(u); clip = null; shot = u; drawFace(); }, album = photoFile(usePhoto), cam = photoFile(usePhoto, undefined, true), wall = photoFile(async (u) => { l.bg = await c.upload(jpegBlob(u), 'background.jpg'); drawBg(); }, 1600);
  const sheet = (title: string, ...body: (HTMLElement | null)[]) => openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, title), ...body.filter((x) => x !== null)), { label: title });
  const row = (label: string, run: () => void, now = false) => h('button', { class: now ? 'btn btn--block' : 'btn btn--ghost btn--block', type: 'button', onclick: run }, label);
  const tools = h('nav', { 'aria-label': '꾸미기' },
    act(() => lucide('camera'), '사진', () => { const m = sheet('프로필 사진', row('사진 찍기', () => { m.close(); cam.click(); }), row('앨범에서 고르기', () => { m.close(); album.click(); }), row('움직이는 사진 (5초 영상, GIF)', () => { m.close(); void import('./move-photo.ts').then((x) => x.pickMoving((v) => { photo = v.photo; clip = v.clip; void dataUrl(v.photo).then((u) => { shot = u; drawFace(); }); })); }), row('캐릭터 고르기', () => { m.close(); pickCharacter(async (b) => { photo = b; clip = null; shot = await dataUrl(b); drawFace(); }); })); }),
    act(() => lucide('images'), '배경', () => { const m = sheet('배경', row('사진으로 정하기', () => { m.close(); wall.click(); }), row('준비된 사진에서 고르기', () => { m.close(); void stockBg(async (b) => { l.bg = await c.upload(b, 'background.webp'); drawBg(); }); }), h('div', { class: 'ph-pick' }, ...(Object.keys(SCENES) as SceneId[]).map((k, i) => h('button', { type: 'button', 'aria-label': `배경 색 ${i + 1}`, 'aria-pressed': String(l.bg === k), onclick: () => { l.bg = k; drawBg(); m.close(); } }, swatch(k)))),
      h('label', { class: 'field' }, '어둡게', h('input', { type: 'range', min: 0, max: 60, value: l.dim ?? 0, oninput: (e: Event) => { l.dim = Number((e.target as HTMLInputElement).value) || undefined; drawBg(); } })),
      h('label', { class: 'field' }, '흐리게', h('input', { type: 'range', min: 0, max: 10, value: l.blur ?? 0, oninput: (e: Event) => { l.blur = Number((e.target as HTMLInputElement).value) || undefined; drawBg(); } })),
      row('기본 배경으로', () => { delete l.bg; delete l.dim; delete l.blur; drawBg(); m.close(); })); }),
    act(() => lucide('smile'), '스티커', () => {
      if (l.stickers.length >= STICKER_MAX) { toast(`스티커는 ${STICKER_MAX}개까지 붙일 수 있어요. 누르면 떼어져요.`, 'err'); return; }
      const m = sheet('스티커', h('div', { class: 'ph-pick' }, ...STICKERS.map((e) => h('button', { type: 'button', 'aria-label': e, onclick: () => { l.stickers.push({ e, x: 20 + l.stickers.length * 9 % 60, y: 22 }); drawPins(); m.close(); toast('끌어서 옮기고, 누르면 떼어져요.'); } }, e))));
    }),
    act(() => lucide('calendar-days'), 'D-Day', () => openDays(c, async (mine) => { await saveDays(c, mine); const days = publicDays(mine), d = legacyDay(mine); if (days.length) l.days = days; else delete l.days; if (d) l.day = d; else delete l.day; drawRest(); }, l.day)),
    act(() => lucide('music'), '음악', () => void import('./song-pick.ts').then((x) => x.pickSong(l.music, (k) => { if (k) l.music = k; else delete l.music; drawRest(); }))),
    act(() => lucide('sparkles'), '효과', () => { const m = sheet('움직이는 효과', ...(Object.keys(FX) as FxId[]).map((k) => row(FX[k][0], () => { l.fx = k; drawRest(); m.close(); }, l.fx === k)), row('효과 없애기', () => { delete l.fx; drawRest(); m.close(); })); }));
  const save = actBtn('완료', 'btn--sm', async () => {
    const n = name.value.trim(), t = status.value.trim(); if (!n) throw new Error('이름을 적어 주세요.'); if (l.bg && !isBg(l.bg)) delete l.bg;
    if (n !== me.name) { await c.setName(n); me.name = n; }
    if (photo) { const old = c.me.avatar; await c.setAvatar(photo); photo = null; l.photos = pastPhotos(l, old, c.me.avatar); delete l.move; }
    if (clip && c.me.avatar) { l.move = { of: c.me.avatar, url: await c.upload(clip, 'profile-move') }; clip = null; }
    await savePublicProfile(c, { links: extra.links, birthday: extra.birthday, showcase: extra.showcase.map((x) => ({ id: x.id, lv: Number(x.value) })), status: t ? { text: t, until: t === me.status ? extra.status?.until : undefined } : undefined, look: { ...l, ...(!quiet.checked && { at: Date.now() }) } });
    s.close(); toast('프로필을 저장했어요'); paint(); void import('./multi.ts').then((x) => x.syncMulti(c)).catch(() => {});
  });
  set(s.view, bg, fx, pins, h('header', {}, iconBtn(icClose, '저장하지 않고 닫기', () => s.close()), h('b', {}, '프로필 편집'), save),
    h('div', { class: 'ph-main' }, day, face, name, status, song, h('label', { class: 'ph-quiet' }, quiet, ' ', '조용히 바꾸기 (친구 목록에 알리지 않아요)'), h('button', { class: 'ph-past', type: 'button', onclick: () => { s.close(); void import('./profile-extra.ts').then((x) => x.editProfileExtra(c)).catch((e) => toast(message(e), 'err')); } }, '링크·생일·배지·상태 기간 정하기')), tools,
    peek(c, c.session.userId, me.name, () => { const same = now() === was; if (!same) toast('바꾼 내용이 있어요. 완료를 누른 뒤에 스토리를 열어 주세요.', 'err'); return same; }), album, cam, wall);
  const now = () => JSON.stringify([l, name.value, status.value, shot.length]), was = now(); // 저장하지 않은 편집이 스토리로 가면서 사라지지 않게
  drawBg(); drawFace(); drawRest(); drawPins();
  if (start) [...tools.querySelectorAll('button')].find((b) => b.textContent?.includes('배경'))?.click(); // 프로필의 '배경 사진 추가'로 들어오면 배경 고르기를 바로 연다
}
