/** 내 계정 화면의 머리: 사진과 상태 말풍선, 글·친구 수, 소개·링크·연락처, 편집과 공유 단추 */
import { nameKind } from '../talk/name-kind.ts';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { icBell, icChat, icClock, icFriends, icGear, icGlobe, icMenu, icMute, icPlay, icQrCode, icSlip, icUser, icon } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { avatar, dataUrl, message } from '../talk/session.ts';
import { stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { COVER, INTRO_MAX, daily, postStats, readCover } from '../talk/app/cover.ts';
import { cleanMail, cleanPhone, months, OPTS, readOpts, readWords, WORDS } from '../talk/app/story-opts.ts';
import { KitError } from '../talk/kit/errors.ts';
import { statusNow } from '../talk/kit/profile2.ts';
import { readProfileExtra, savePublicProfile } from '../talk/profile-extra-data.ts';
import { nickOf } from '../talk/nick.ts';
import { guardLink } from '../talk/guard/link-ui.ts';
import { editCover, statsSheet } from './story-cover.ts';
import { SUBSCRIBE } from '../talk/app/blog.ts';
import { feed } from '../talk/kit/feed.ts';
import { action, dialog, events, field, href, record } from './club.ts';
import { CAREER, readCareer } from '../talk/app/career.ts';
import { careerView, editCareer, findPeople, put, syncCard } from './career.ts';
import './story-head.css';

const icBrush = icon('M4 20c3 0 5-1 5-4l9-10 2 2-10 9c0 2-2 3-6 3z'), icImage = icon('M4 5h16v14H4z', 'M4 16l5-5 4 4 3-3 4 4'), icBoard = icon('M4 4h7v9H4z', 'M13 4h7v5h-7z', 'M13 11h7v9h-7z', 'M4 15h7v5H4z'), icShare = icon('M12 15V4', 'M8 8l4-4 4 4', 'M5 12v8h14v-8'), icSaved = icon('M6 4h12v16l-6-4-6 4z'), icPlus = icon('M12 5v14', 'M5 12h14'), icPhone = icon('M6 3h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 4 5a2 2 0 0 1 2-2z'), icMail = icon('M3 6h18v12H3z', 'M3 7l9 7 9-7'), icBars = icon('M5 20V11', 'M12 20V4', 'M19 20v-6');
type Row = [label: string, run: () => unknown, ic?: () => SVGElement, note?: string];
/** 여러 일을 묶음 제목 아래 한 줄씩 */
export function rowsSheet(title: string, groups: readonly (readonly [string, readonly (Row | null)[]])[]) {
  const m = openModal(h('div', { class: 'sheet ac-menu' }, h('h2', {}, title), ...groups.map(([t, rows]) => h('section', {}, t ? h('h3', {}, t) : null, ...rows.filter((x) => x !== null).map(([label, run, ic, note]) =>
    h('button', { type: 'button', class: 'ac-row', onclick: () => { m.close(); void Promise.resolve().then(run).catch((e: unknown) => toast(message(e), 'err')); } }, ic ? ic() : null, h('span', {}, label), note ? h('small', {}, note) : null))))), { label: title });
}
const go = (to: string) => () => { location.hash = to; };
const copy = async (text: string, done: string) => { await navigator.clipboard.writeText(text); toast(done); };

/** 공개 프로필(상태·링크)은 1분 동안 다시 묻지 않는다 */
const asked = new Map<string, { at: number; p: ReturnType<MatrixClient['profile']> }>();
const person = (c: MatrixClient, user: string) => { let x = asked.get(user); if (!x || Date.now() - x.at > 60_000) { x = { at: Date.now(), p: c.profile(user) }; asked.set(user, x); x.p.catch(() => {}); } return x.p; };
const pageLink = (r: Room) => `${location.origin}${location.pathname}${href('story', r.id)}`;
const share = async (r: Room, name: string) => { void import('../talk/talk-points.ts').then((t) => t.evt('share', `${r.id}|${new Date().toDateString()}`)); await (await import('../ui/referral.ts')).shareWithRef(name, href('story', r.id)); }; // 친구 초대하기와 같은 코드가 실린다

export interface HeadHooks { write: () => void; video: () => void; face: () => void; extra: HTMLElement[]; more: readonly (Row | null)[]; chon: () => void; saved: () => void; boards: () => void }
/** 1촌 신청, 방명록, 대화, 친구 추가·공유: 남의 화면에서는 두 줄로 */
const acts = (own: boolean, ...list: HTMLElement[]) => h('div', { class: own ? 'ac-acts' : 'ac-acts is-other' }, ...list);
/** 스토리를 올린 적 없는 회원도 같은 모양으로 */
export function personHead(c: MatrixClient, o: { user: string; name: string; face?: string }, extra: HTMLElement[]): HTMLElement {
  const mood = h('p', { class: 'ac-mood', hidden: true }), nick = nickOf(o.user), full = async () => (await import('../talk/people.ts')).openFull(c, o.user, o.name, o.face);
  void person(c, o.user).then((p) => { const t = (statusNow(readProfileExtra(p.extra), Date.now()) || p.status).trim(); if (t) { mood.hidden = false; mood.textContent = t; } }, () => {});
  return h('header', { class: 'ac' }, h('div', { class: 'ac-top' }, h('span', {}), h('strong', {}, nick ? raw(`@${nick}`) : ''), h('button', { type: 'button', class: 'icon-btn', 'aria-label': '메뉴', onclick: () => rowsSheet('프로필 더 보기', [['', personRows(c, o)]]) }, icMenu())),
    h('div', { class: 'ac-who' }, h('div', { class: 'ac-pic' }, mood, h('button', { type: 'button', class: 'ac-face', 'aria-label': '프로필 보기', onclick: () => void full() }, avatar(o.name, o.face, o.user))), h('div', {}, h('h2', {}, raw(o.name)), h('p', { class: 'muted' }, '아직 올린 스토리가 없어요.'))),
    acts(false, ...extra));
}
const personRows = (c: MatrixClient, o: { user: string; name: string; face?: string }): Row[] => [['꾸민 프로필과 통화', async () => (await import('../talk/people.ts')).openFull(c, o.user, o.name, o.face), icUser], ['친구 관리와 차단', async () => (await import('../talk/people.ts')).manage(c, o.user, o.name, o.face), icFriends]];
export function accountHead(c: MatrixClient, r: Room, o: { user: string; own: boolean; name: string; face?: string; readers: number; fresh: boolean; today: boolean }, k: HeadHooks): HTMLElement {
  const cv = readCover(stateOf(r, COVER)), op = readOpts(stateOf(r, OPTS)), head = readCareer(stateOf(r, CAREER)).head, stats = postStats(events(r)), likes = stats.reduce((s, x) => s + x.likes, 0), nick = nickOf(o.user);
  const banner = cv.img ? h('div', { class: 'ac-cover', 'aria-hidden': 'true' }) : null; if (banner) void c.image(cv.img).then(dataUrl).then((s) => { banner.style.backgroundImage = `url("${s}")`; banner.style.backgroundPosition = `center ${cv.pos}%`; }, () => {});
  const mood = o.own ? h('button', { type: 'button', class: 'ac-mood', onclick: () => void import('../talk/profile-extra.ts').then((x) => x.editProfileExtra(c)).catch((e: unknown) => toast(message(e), 'err')) }, '오늘 기분은?') : h('p', { class: 'ac-mood', hidden: true }), links = h('span', {});
  void person(c, o.user).then((p) => {
    const x = readProfileExtra(p.extra), t = (statusNow(x, Date.now()) || p.status).trim(); if (t) { mood.hidden = false; mood.textContent = t; }
    set(links, ...x.links.map((l) => h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer nofollow', referrerpolicy: 'no-referrer', onclick: (ev: Event) => guardLink(ev, l.url) }, icGlobe(), raw(l.label))));
  }, () => {});
  const num = (n: number, label: string, run?: () => void) => run ? h('button', { type: 'button', onclick: run }, h('b', { class: 'num' }, String(n)), h('span', {}, label)) : h('div', {}, h('b', { class: 'num' }, String(n)), h('span', {}, label));
  const month = o.own ? daily(events(r), new Set(stats.map((x) => x.id)), 30).reduce((a, b) => a + b, 0) : 0;
  const face = h('button', { type: 'button', class: `ac-face${o.fresh ? ' is-new' : o.today ? ' is-seen' : ''}`, 'aria-label': tr(o.today ? '오늘 스토리 보기' : o.own ? '프로필 사진과 상태 바꾸기' : '프로필 보기'), onclick: k.face }, avatar(o.name, o.face, o.user));
  return h('header', { class: 'ac' }, banner,
    h('div', { class: 'ac-top' }, o.own ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': '새 글 올리기', onclick: k.write }, icPlus()) : h('span', {}), h('strong', {}, nick ? raw(`@${nick}`) : o.own ? '내 계정' : ''), h('button', { type: 'button', class: 'icon-btn', 'aria-label': '메뉴', onclick: () => o.own ? manage(c, r, o.name, k) : others(c, r, o, cv.intro) }, icMenu())),
    h('div', { class: 'ac-who' }, h('div', { class: 'ac-pic' }, mood, face, o.own ? h('button', { type: 'button', class: 'ac-plus', 'aria-label': '새 글 올리기', onclick: k.write }, icPlus()) : null), h('div', {}, h('h2', {}, raw(o.name)), h('div', { class: 'ac-nums' }, num(stats.length, '글'), num(Math.max(0, o.readers), '함께 보는 친구'), o.own ? num(Object.keys(record(c.account.get(SUBSCRIBE)?.blogs)).length, '1촌', k.chon) : op.hideLikes ? null : num(likes, '받은 좋아요')))),
    h('div', { class: 'ac-bio' }, head ? h('p', { class: 'ac-head' }, raw(head)) : null, cv.field ? h('span', { class: 'ac-field' }, raw(cv.field)) : null, cv.intro ? longText(cv.intro) : o.own ? h('button', { type: 'button', class: 'ac-add', onclick: () => editAccount(c, r) }, '소개를 적어 주세요') : null, h('div', { class: 'ac-links' }, links, op.phone ? h('a', { href: `tel:${op.phone}` }, icPhone(), '전화하기') : null, op.mail ? h('a', { href: `mailto:${op.mail}` }, icMail(), '이메일 보내기') : null)),
    careerView(c, r, o.own),
    o.own ? h('button', { type: 'button', class: 'ac-dash', onclick: () => statsSheet(r) }, icBars(), h('span', {}, h('b', {}, '내 스토리 통계'), h('small', {}, tr('최근 30일 동안 좋아요와 댓글 {0}개를 받았어요').replace('{0}', String(month))))) : null,
    acts(o.own, ...(o.own ? [action('프로필 편집', async () => { await editAccount(c, r); }), action('프로필 공유', async () => { shareSheet(r, o.name, cv.intro, true); })] : k.extra)));
}
/** 긴 소개는 네 줄만 보이고 눌러서 펼친다 */
function longText(text: string) {
  const p = h('p', {}, raw(text)); if (text.length <= 120 && text.split('\n').length <= 4) return p;
  p.className = 'ac-long'; const b = h('button', { type: 'button', class: 'ac-add', 'aria-expanded': 'false', onclick: () => { const open = p.classList.toggle('ac-long'); b.setAttribute('aria-expanded', String(!open)); b.textContent = tr(open ? '더 보기' : '접기'); } }, '더 보기');
  return h('div', {}, p, b);
}
function shareSheet(r: Room, name: string, intro: string, own: boolean) {
  rowsSheet('프로필 공유', [['', [['친구에게 보내기', () => share(r, name), icShare], ['프로필 링크 복사', () => copy(pageLink(r), tr('프로필 링크를 복사했어요.')), icGlobe], ['이름 복사', () => copy(name, tr('이름을 복사했어요.')), icUser], intro ? ['소개 복사', () => copy(intro, tr('소개를 복사했어요.')), icChat] : null,
    own ? ['내 QR 보이기', async () => (await import('./talk.ts')).openMyCode(), icQrCode] : null]]]);
}
/** 남의 화면에서: 사진 보기·저장, 링크 복사, 소개 번역 */
function others(c: MatrixClient, r: Room, o: { user: string; name: string; face?: string }, intro: string) {
  const pic = async () => dataUrl(await c.image(o.face!));
  rowsSheet('프로필 더 보기', [['', [
    o.face ? ['프로필 사진 보기', async () => { (await import('../ui/photo-show.ts')).openPics([{ src: await pic() }], 0, '프로필 사진'); }, icUser] : null,
    o.face ? ['프로필 사진 저장', async () => { h('a', { href: await pic(), download: 'profile.jpg' }).click(); }] : null,
    ['친구에게 보내기', () => share(r, o.name), icShare], ['프로필 링크 복사', () => copy(pageLink(r), tr('프로필 링크를 복사했어요.')), icGlobe], ['이름 복사', () => copy(o.name, tr('이름을 복사했어요.'))], intro ? ['소개 복사', () => copy(intro, tr('소개를 복사했어요.'))] : null,
    ...personRows(c, o)]]]);
}
/** 내 글을 달마다 묶어 몇 개 올리고 얼마나 반응을 받았는지 */
function monthSheet(c: MatrixClient, r: Room) {
  const evs = events(r), got = new Map(postStats(evs).map((x) => [x.id, x.likes + x.comments])), list = months(feed([{ roomId: r.id, owner: c.session.userId, events: evs }], 500).map((x) => ({ ts: x.ts, photo: x.photos[0]?.url, hits: got.get(x.id) ?? 0 })));
  openModal(h('div', { class: 'sheet ac-menu' }, h('h2', {}, '월별 요약'), ...(list.length ? list.map((m) => {
    const img = h('img', { alt: '' }); if (m.photo) void c.image(m.photo).then(dataUrl).then((s) => { img.src = s; }, () => {});
    return h('div', { class: 'ac-row ac-month' }, m.photo ? img : h('i', { 'aria-hidden': 'true' }), h('span', {}, h('b', { class: 'num' }, m.key.replace('-', '. ')), h('small', {}, tr('글 {0}개, 반응 {1}개').replace('{0}', String(m.posts)).replace('{1}', String(m.hits)))));
  }) : [h('p', { class: 'muted' }, '아직 올린 글이 없어요.')])), { label: '월별 요약' });
}
/** 숨길 단어: 이 말이 든 댓글을 내 화면에서 감춘다. 단어는 내 계정에만 둔다 */
function wordsSheet(c: MatrixClient) {
  const box = field('숨길 단어 (쉼표로 나눠요)', 500, true); box.value = readWords(c.account.get(WORDS)).join(', ');
  dialog('숨길 단어', [h('p', { class: 'muted' }, '적은 말이 들어 있는 댓글은 내 화면에 보이지 않아요. 다른 사람은 이 목록을 볼 수 없어요.'), box], async () => { await c.setAccount(WORDS, { words: readWords({ words: box.value.split(/[,\n]/) }) }); toast('저장했어요'); }, '저장');
}
/** 내 계정 관리: 흩어져 있던 설정과 활동을 한곳에서 찾는다 */
function manage(c: MatrixClient, r: Room, name: string, k: HeadHooks) {
  rowsSheet('내 계정 관리', [
    ['프로필', [['프로필 편집', () => editAccount(c, r), icUser], ['경력과 기술', () => editCareer(c, r), icSlip], ['사진·배경·음악 꾸미기', async () => (await import('../talk/profile-home.ts')).editHome(c), icBrush], ['커버 사진', () => editCover(c, r), icImage], ['프로필 공유', () => shareSheet(r, name, readCover(stateOf(r, COVER)).intro, true), icShare]]],
    ['내 활동', [['새 글 올리기', k.write, icPlus], ['영상 올리기', k.video, icPlay], ['저장한 글', k.saved, icSaved], ['사진 보드', k.boards, icBoard], ['월별 요약', () => monthSheet(c, r), icClock], ['내 스토리 통계', () => statsSheet(r), icBars]]],
    ['볼 수 있는 사람', [...k.more, ['숨길 단어', () => wordsSheet(c), icMute], ['직함과 기술로 사람 찾기', () => findPeople(c), icFriends], ['친한 친구와 차단 목록', async () => (await import('./settings.ts')).openFriendSettings(c), icFriends]]],
    ['앱과 안전', [['알림과 화면 설정', go('#/settings'), icBell], ['보안 점검과 로그인 기록', go('#/security'), icGear], ['개인정보와 약관', go('#/my-info'), icSlip], ['도움 요청', go('#/help'), icChat]]]]);
}

const KINDS = ['일상', '요리', '여행', '패션', '운동', '음악', '사진', '육아', '반려동물', '공부', '가게', '작가'];
/** 이름·분야·소개·링크·연락처·좋아요 수를 한 창에서 고친다 */
export async function editAccount(c: MatrixClient, r: Room) {
  const p = await c.profile(c.session.userId), x = readProfileExtra(p.extra), cv = readCover(stateOf(r, COVER)), op = readOpts(stateOf(r, OPTS));
  const lab = (label: string, el: HTMLElement) => h('label', { class: 'field' }, label, el), flip = (label: string, note: string, on: boolean) => { const el = h('input', { type: 'checkbox', role: 'switch', checked: on }) as HTMLInputElement; return { el, row: h('label', { class: 'ac-flip' }, h('span', {}, h('b', {}, label), h('small', {}, note)), el) }; };
  const name = field('이름', 30), intro = field('소개 (2,000자)', INTRO_MAX, true), kind = field('분야 (예: 요리, 여행)', 20), phone = field('문의 전화', 20), mail = field('문의 이메일', 100);
  name.value = p.name; intro.value = cv.intro; intro.rows = 3; kind.value = cv.field; phone.value = op.phone; mail.value = op.mail; phone.type = 'tel'; mail.type = 'email';
  const links = Array.from({ length: Math.min(5, x.links.length + 1) }, (_, i) => { const label = field('링크 이름', 20), url = field('링크 주소', 300); label.value = x.links[i]?.label ?? ''; url.value = x.links[i]?.url ?? ''; url.type = 'url'; return { label, url }; });
  const show = flip('연락처 보이기', '켜면 까까바톡 회원 누구나 전화와 이메일 단추를 볼 수 있어요.', !!(op.phone || op.mail)), hide = flip('좋아요 수 숨기기', '앱 화면에서 내 글의 좋아요 수를 보여 주지 않아요.', op.hideLikes), keep = flip('내 글 리포스트 막기', '켜면 다른 회원이 내 글을 자기 스토리에 리포스트하거나 메시지로 보낼 수 없어요.', op.noRepost), box = h('div', { class: 'ac-two' }, phone, mail);
  const sync = () => { box.hidden = !show.el.checked; }; show.el.addEventListener('change', sync); sync();
  const later = (run: () => unknown) => () => { document.querySelector<HTMLButtonElement>('.mdl:not(.is-out) .mdl__x')?.click(); void run(); };
  dialog('프로필 편집', [
    h('div', { class: 'ac-pair' }, h('button', { type: 'button', onclick: later(async () => (await import('../talk/profile-home.ts')).editHome(c)) }, avatar(p.name, p.avatar, c.session.userId), '사진 바꾸기'), h('button', { type: 'button', onclick: later(async () => (await import('../talk/profile-home.ts')).openAvatar(c)) }, h('span', { class: 'ac-pair__ic' }, icUser()), '아바타 만들기')),
    nameKind(c, name), lab('이름', name), lab('소개', intro), lab('분야', kind), h('div', { class: 'pc-pills', role: 'group', 'aria-label': '분야 고르기' }, ...KINDS.map((t) => h('button', { type: 'button', onclick: () => { kind.value = tr(t); } }, t))),
    h('div', { class: 'ac-linkset', role: 'group', 'aria-label': '내 링크' }, h('b', {}, '내 링크'), ...links.map((l) => h('div', { class: 'ac-two' }, l.label, l.url))), show.row, box, hide.row, keep.row], async () => {
    const n = name.value.trim(); if (!n) throw new KitError('required', '이름을 적어 주세요.');
    const tel = show.el.checked ? cleanPhone(phone.value) : '', post = show.el.checked ? cleanMail(mail.value) : '';
    if (show.el.checked && (phone.value.trim() && !tel || mail.value.trim() && !post)) throw new KitError('invalid', '전화번호나 이메일 모양을 확인해 주세요.');
    const list = links.filter((l) => l.url.value.trim()).map((l) => ({ label: l.label.value.trim() || tr('내 링크'), url: l.url.value.trim() })); if (list.some((l) => !l.url.startsWith('https://'))) throw new KitError('invalid', '링크는 https://로 시작하는 주소만 넣을 수 있어요.');
    if (n !== p.name) await c.setName(n);
    await savePublicProfile(c, { links: list, status: x.status ?? (p.status ? { text: p.status } : undefined), birthday: x.birthday, showcase: x.showcase.map((y) => ({ id: y.id, lv: Number(y.value) })) });
    await c.setState(r.id, COVER, { ...cv, intro: intro.value.trim().slice(0, INTRO_MAX), field: kind.value.trim().slice(0, 20) });
    await put(c, r.id, OPTS, { hideLikes: hide.el.checked, noRepost: keep.el.checked, ...(tel && { phone: tel }), ...(post && { mail: post }) });
    await syncCard(c, r, kind.value.trim().slice(0, 20));
    asked.delete(c.session.userId); toast('프로필을 저장했어요');
  }, '저장');
}
