import { isAppFault } from './app/app-fault.ts';
import { QUIET, quietNow, readQuiet as nightOf, shut, useMine, useTheme } from './own-data.ts';
import { markedUnread, roomHidden } from './list-settings.ts';
import { LOUD } from '../ui/tones.ts';
import { buzz, playVoice } from './voice.ts';
import '../talk.css';
import '../frame.css';
import '../guard.css';
import '../invite.css';
import '../glass.css'; // 로그인 유리 면. talk.css 뒤에 와야 한다
import { h, set, toast, withBusy, locale, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { Page } from '../ui/shell.ts';
import { talkOnly } from '../ui/features.ts';
import { heldInvite } from '../ui/access-gate.ts';
import { loading } from '../pages/common.ts';
import { legalLinks } from '../market/widgets.ts';
import { watchReminders } from './remind.ts';
import { leaveShop, rememberTalk } from '../api/talk-shop.ts';
import { isQuiet, readQuiet, readSet, W_QUIET, W_SET } from './work-data.ts';
import { browserId, deviceLabel, LOGINS, readLogins } from './kit/secure.ts';
import { isTalk, kindOf, MatrixClient, MatrixError, PIN_KEY, roomTitle, safeTransport, stateOf, twins, type Msg, type Room, type Session } from './matrix.ts';
import { KitError } from './kit/errors.ts';
import { askNicks, forgetNicks, keepPerson, nickOf } from './nick.ts';
import { SUMMON } from './summon-data.ts';
import { keywordHit, savedKeywords } from './room-more-data.ts';
import { lastLogin, markLogin, socialLoginPreview, takeSocialToken } from './social-login.ts';
import { insideApp } from '../ui/install.ts';
import { deviceFor, dropStore, forgetDevice, keepDevice, keptDevice } from './crypt-device.ts';
import { dropSession, keepOn, putSession, savedSession, setKeep, watchSession } from './session-storage.ts';
useMine(); useTheme(); // 이 기기에서 고른 말풍선 색과 앱 색

export let client: MatrixClient | null = null; // 가져다 쓰는 쪽에서도 항상 지금 값이 보인다
const views = new Set<() => void>();
export const paint = () => {
  views.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); // 이상한 글 하나 때문에 새 소식 받기가 멈추지 않게
  const n = client ? [...client.rooms.values()].filter((r) => isTalk(r) && !roomHidden(client!, r)).reduce((s, r) => s + (r.invite ? 1 : client!.muted.has(r.id) ? 0 : r.unread || Number(markedUnread(r))), 0) : 0;
  window.dispatchEvent(new CustomEvent('kkb-talk', { detail: n }));
};

let quiet = () => {}, kicked = false, mark = '';
/** 이 로그인이 비밀 대화 열쇠를 가진 기기인지 */
const ours = (s: Session) => { const k = keptDevice(); return k?.user === s.userId && k.id === s.deviceId ? k : null; };
function begin(s: Session) {
  rememberTalk(s);
  client = new MatrixClient(s);
  const c0 = client; let chonAt = 0; // 1촌 신청 방이 있을 때만, 3초에 한 번 정리(수락 반영·거절·신청받기 끔)
  client.onChange = () => { paint(); const now = Date.now(); if (now - chonAt < 3000 || !c0.ready) return; chonAt = now; for (const r of c0.rooms.values()) if (r.state.get('m.room.create|')?.content['com.kkakkabatalk.kind'] === 'chon') { void import('./chon.ts').then((x) => x.settleChon(c0)).catch(() => {}); break; } };
  client.onLogout = () => { kicked = true; end(); };
  client.onMessage = alertMsg;
  client.onJoin = (r, m) => toast(`${roomTitle(r, s.userId)}: ${m.body}`); // 방장에게만 온다
  client.onSent = (type, content, id, room) => void Promise.all([import('./earn-data.ts'), import('../ui/earn.ts'), import('./talk-points.ts')]).then(([d, e, t]) => { const act = d.actOf(type, content), ev = id ? d.eventOf(type, content) : null; const to = d.targetOf(type, content), own = !!to && [...mine.rooms.values()].some((r) => r.msgs.some((m) => m.id === to && m.sender === s.userId)); if (ev && !own) void t.evt(ev.kind, to || id!, ev.short, room && { room, id: id! }); /* 내 글에 누른 반응과 내 글 리포스트에는 주지 않는다 */ if (act === 'talk') { if ((content as { msgtype?: string }).msgtype !== 'm.notice') t.countSent(room && id ? { room, id } : undefined); } else if (act) void e.earn(act); }).catch(() => {}); // 글은 1P씩 모아서, 자동 안내 글은 세지 않는다
  const mine = client; mark = ours(s)?.mark ?? ''; mine.wantCrypt = !!mark;
  mine.openCrypt = async () => { const x = await (await import('./crypt.ts')).startCrypt({ session: s, call: (...a) => mine.call(...a), getAccount: (t) => mine.account.get(t), setAccount: (t, v) => mine.setAccount(t, v) }); mark = ours(s)?.mark ?? ''; return x; };
  mine.onToDevice = (evs) => void import('./rtc-hub.ts').then((x) => { if (client === mine) x.receive(mine, evs); }).catch(() => {});
  void client.loadMe().catch(() => {}); // 실패하면 아이디로 보여 준다
  void askNicks([s.userId]); keepPerson(client);
  void client.start();
  void import('./push.ts').then((x) => { if (client === mine) return x.renewPush(mine); }).catch(() => {});
  quiet(); const stops = [watchReminders(client)]; quiet = () => stops.forEach((f) => f());
  void Promise.all([import('./ring.ts'), import('./anniv-watch.ts'), import('./later.ts')]).then(([r, a, l]) => { if (client === mine) stops.push(r.watchAlarms(mine), a.watchAnniv(mine), l.watchLater(mine)); }).catch(() => {});
  { let n = 0; const t = window.setInterval(() => { if (client !== mine || ++n > 60) { clearInterval(t); return; } if (!mine.ready) return; clearInterval(t); void import('./people.ts').then((x) => x.sweepBlocked(mine)).catch(() => {}); void import('./temp-pass-ui.ts').then((x) => x.watchNotice(mine)).catch(() => {}); void import('./login-alert.ts').then((x) => x.checkLogins(mine)).catch(() => {}); }, 2000); } // 앱을 열면 한 번, 첫 동기화가 끝난 뒤: 이미 차단한 사람을 내 스토리·흔적 방에서 내보낸다 // 첫 화면 크기를 지키려고 나중에 받는다
}
/** 업무 공간에서 정한 쉬는 시간이면 그 공간과 묶은 대화방은 울리지 않는다 */
function resting(c: MatrixClient, room: Room) {
  return [...c.rooms.values()].some((w) => w.mine.get(W_QUIET)?.on === true && kindOf(w) === 'work' && (w === room || readSet(stateOf(w, W_SET)).links.includes(room.id)) && isQuiet(readQuiet(w.mine.get(W_QUIET)), Date.now()));
}
/** 보고 있지 않은 방의 새 글을 알린다. 화면이 열려 있을 때. 앱을 닫았을 때는 push.ts */
function alertMsg(room: Room, m: Msg) {
  if (!client || roomHidden(client, room) || resting(client, room)) return;
  const to = (m.content?.['com.kkakkabatalk.order'] as { to?: string } | null | undefined)?.to; if ((to === 'order' || to === 'ask') && client.account.get('com.kkakkabatalk.shop_center')?.[to] === false) return; // 판매자센터에서 끈 알림
  if (m.content?.[SUMMON] && client.account.get(SUMMON)?.off === true) return; // 긴급 호출 알림을 끈 사람에게는 카드만 남긴다
  const me = client.session.userId, open = twins(client.rooms, room, me).some((r) => location.hash === roomHref(r.id));
  if (open && !document.hidden) return;
  if (twins(client.rooms, room, me).some((r) => client!.muted.has(r.id)) && !m.mentions?.includes(me) && !keywordHit(savedKeywords(client), m.body)) return; // 알림을 꺼도 나를 부르거나 정한 키워드가 나오면 알린다
  const title = roomTitle(room, me), who = room.members[m.sender]?.name ?? m.sender, body = `${room.title ? `${who}: ` : ''}${[...m.body].slice(0, 80).join('')}`;
  if (quietNow(nightOf(client.account.get(QUIET)))) return;
  if (!document.hidden && (m.content?.['com.kkakkabatalk.call'] as { on?: unknown } | undefined)?.on === true) return; // 보고 있으면 벨이 울린다
  const from = shut(room.id) ? '' : who; // 잠근 방은 누가 보냈는지 읽지 않는다
  if (!document.hidden) { buzz(); void playVoice(false, from); window.dispatchEvent(new CustomEvent('kkb-ding', { detail: roomHref(room.id) })); toast(shut(room.id) ? title : `${title} · ${body}`); return; }
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const opts = { ...LOUD, body: '새 메시지가 도착했어요.', tag: room.id, icon: './kkakkaba-symbol.svg', data: { roomId: room.id, board: kindOf(room) === 'board' } };
  void (matchMedia('(pointer: fine)').matches ? playVoice(false, from) : Promise.resolve(false)).then((said) => { // PC는 창이 뒤에 있어도 소리를 낼 수 있다. 음성이 나면 알림 소리는 겹치지 않게 끈다
  const { vibrate, ...still } = opts as NotificationOptions & { vibrate?: unknown }, how = said ? { ...still, silent: true } : opts;
  try { const n = new Notification('까까바톡', how); n.onclick = () => { window.focus(); location.hash = kindOf(room) === 'board' ? `#/board/${encodeURIComponent(room.id)}` : roomHref(room.id); n.close(); }; }
  catch { void navigator.serviceWorker?.getRegistration().then((r) => r?.showNotification('까까바톡', how)); } // 안드로이드 크롬은 이 방법만 된다
  });
}
export function end() {
  if (client) try { dropSession(client.session.token); } catch { /* 저장소를 쓸 수 없는 환경 */ }
  const prefix = client ? `kkb-draft:${encodeURIComponent(client.session.userId)}:` : '';
  if (client) { try { localStorage.removeItem(`kkb-sync:${client.session.userId}`); localStorage.removeItem(`kkb-shopchk:${client.session.userId}`); } catch { /* 저장소를 쓸 수 없는 환경 */ } void import('./kit/vault.ts').then((x) => x.vaultClear()); } // 맞춘 연락처는 로그아웃하면 지운다
  dispatchEvent(new Event('kkb-talk-end')); quiet(); client?.stop(); const k = client && ours(client.session); if (k && k.mark === mark) { forgetDevice(); dropStore(k.user, k.id); } client = null; faces.clear(); forgetNicks(); leaveShop();
  try { if (prefix) for (let i = sessionStorage.length - 1; i >= 0; i--) { const key = sessionStorage.key(i); if (key?.startsWith(prefix)) sessionStorage.removeItem(key); } localStorage.removeItem(PIN_KEY); } catch { /* 저장소를 쓸 수 없는 환경 */ }
  paint();
}

export function restore() {
  if (client) return;
  let s: Session | null = null; try { s = savedSession(); if (s) putSession(s); } catch { /* 저장소를 쓸 수 없는 환경 */ }
  if (s) begin(s);
}
watchSession(() => client?.session.token);
/** 새로 로그인한 계정으로 시작 */
function enter(s: Session) {
  if (ours(s)) keepDevice(s.userId, s.deviceId!); // 밀려난 옛 탭이 열쇠를 지우지 않게 표시를 바꾼다
  let saved = false; try { saved = putSession(s); } catch { /* 저장소를 쓸 수 없는 환경 */ }
  if (!saved) toast('브라우저 저장소를 사용할 수 없어 새로고침하면 로그아웃돼요.');
  kicked = false; begin(s); paint(); void noteLogin(client!).catch(() => {}); // 기록은 못 남겨도 로그인은 된다
}
async function noteLogin(c: MatrixClient) {
  const by = browserId(), old = await c.call<Record<string, unknown>>('GET', `/user/${encodeURIComponent(c.session.userId)}/account_data/${LOGINS}`).catch((e: unknown) => { if (e instanceof MatrixError && e.status === 404) return {}; throw e; });
  await c.setAccount(LOGINS, { list: [{ at: Date.now(), on: deviceLabel(navigator.userAgent), ...(by && { by }) }, ...readLogins(old)].slice(0, 10) });
}

/** 비밀번호 없이 로그인한 뒤 다른 기기를 로그아웃시킨다(talk-api/one-device.php). 서버에 아직 없으면 null */
export async function onlyHere(token: string): Promise<number | null> {
  const r = await fetch('/talk-api/one-device.php', { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
  if (r.status === 404 || r.status === 503) return null;
  const n = ((await r.json()) as { dropped?: unknown }).dropped; if (!r.ok || typeof n !== 'number') throw new Error('one-device');
  return n;
}
const dropped = (job: Promise<number | null>) => job.then((n) => { if (n) toast('전에 쓰던 기기는 로그아웃했어요.'); }, () => toast('전에 쓰던 기기를 로그아웃시키지 못했어요. 보안 점검에서 다시 해 주세요.', 'err'));

export async function finishSocialLogin(): Promise<boolean> {
  const token = takeSocialToken(new URL(location.href), () => sessionStorage, (path) => history.replaceState(history.state, '', path));
  if (!token) return false;
  if (!safeTransport(location.protocol, location.hostname)) throw new Error('안전한 연결이 필요해요.');
  const s = await MatrixClient.loginToken(token, '', deviceFor());
  enter(s); void dropped(onlyHere(s.token)); return true;
}

export const message = (e: unknown) => e instanceof KitError || (e instanceof Error && !(e instanceof MatrixError) && /[가-힣]/.test(e.message)) ? e.message : // 우리가 쓴 안내는 그대로 보여 준다
   isAppFault(e) ? (console.error(e), '앱에 문제가 생겨 하던 일을 마치지 못했어요. 앱을 새로 열고 다시 해 주세요.')
  : !(e instanceof MatrixError) ? '톡 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.'
  : e.code === 'M_FORBIDDEN' ? '할 수 없는 일이에요. 방에서 나왔거나 권한이 없을 수 있어요.'
  : e.code === 'M_USER_SUSPENDED' ? '가입 확인이 아직 끝나지 않았어요. 앱을 닫았다 다시 열어 주세요. 계속되면 초대 코드를 넣었는지 확인하거나 고객센터에 알려 주세요.'
  : e.code === 'M_LIMIT_EXCEEDED' ? '너무 자주 시도했어요. 잠시 뒤에 다시 해 주세요.'
  : e.code === 'M_TOO_LARGE' ? '파일이 너무 커요.'
  : e.code === 'M_UNRECOGNIZED' || e.status === 501 ? '업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.' // 서버에 아직 없는 기능
  : e.status === 0 ? e.message : '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';

/** 아이디·비밀번호 로그인. 내가 정한 짧은 아이디는 서버가 안에서 바꿔 로그인한다(원래 아이디를 화면에 알려 주지 않게). 서버에 아직 없으면 적은 아이디 그대로 */
async function idLogin(id: string, password: string): Promise<Session> {
  const k = keptDevice();
  const r = await fetch('/talk-api/id-login.php', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, password, ...(k ? { device: { user: k.user, id: k.id } } : {}) }), signal: AbortSignal.timeout(20_000) });
  if (r.status === 404 || r.status === 405) return MatrixClient.login(id.trim(), password, '', deviceFor(id));
  const v = await r.json().catch(() => ({})) as { user_id?: unknown; access_token?: unknown; device_id?: unknown; errcode?: unknown; error?: unknown };
  if (!r.ok || typeof v.user_id !== 'string' || typeof v.access_token !== 'string') throw new MatrixError(r.status, typeof v.errcode === 'string' ? v.errcode : 'UNKNOWN', typeof v.error === 'string' ? v.error : '잠시 후 다시 시도해 주세요.');
  return { userId: v.user_id, token: v.access_token, ...(typeof v.device_id === 'string' ? { deviceId: v.device_id } : {}) };
}
/** 로그인 화면의 재미난 문구. 더하고 빼려면 이 목록만 고친다 */
export const LOGIN_LINES = [
  '수다만 떨어도 포인트가 톡톡!',
  '"밥 먹었어?" 한마디에도 포인트가 쏙!',
  '말 많은 친구, 여기선 포인트 부자예요.',
  '버스 기다리는 3분, 포인트가 쌓이는 3분!',
  '심심할 틈 없이 한 판, 포인트는 덤!',
  '자투리 시간 모아 모아, 포인트도 차곡차곡!',
  '놀았을 뿐인데, 포인트가 쌓였네?',
  '톡하고 놀고 쇼핑하고, 심심할 틈 없어요!',
  '심심할 틈? 여긴 없어요!',
  '톡 한 번에 포인트가 콕!',
  '엘리베이터 기다리다 게임 한 판!',
  '오늘의 게임, 오늘의 포인트!',
  '커피 한 잔 식기 전에 한 판!',
  '친구 부르면 포인트가 더 신나요!',
  '우리 동네 가게가 톡 안에 쏙!',
  '내 가게, 톡으로 알려요!',
  '구경만 해도 재밌는 동네 가게!',
  '점심 메뉴 고민은 톡에서 끝!',
  '수다는 길게, 로그인은 짧게!',
  '지하철 두 정거장이면 게임 한 판!',
  '매일 들러도 매일 새로워요!',
  '웃고 떠들다 보니 포인트 부자!',
  '1촌 맺고 안부 톡톡!',
];
/** 문구 자리 하나에서 번갈아 보인다. 시작 문구는 열 때마다 다르고, 높이는 고정이라 단추가 움직이지 않는다. 움직임 줄이기면 바뀌지 않는다. 화면 읽기는 첫 문구만 읽는다 */
function loginLines(): HTMLElement {
  const lines = LOGIN_LINES.map((x) => tr(x)).sort(() => Math.random() - .5); let i = 0; // 열 때마다 순서를 섞는다
  const p = h('p', { class: 'talk-login__more', 'aria-live': 'off' }, lines[i]!);
  // 2.5초마다 바뀐다. 움직임 줄이기면 효과 없이 6초마다. 화면 읽기는 aria-live off라 매번 읽지 않는다
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, next = () => { i = (i + 1) % lines.length; p.textContent = lines[i]!; };
  if (typeof matchMedia === 'function' && lines.length > 1) { const t = window.setInterval(() => { if (!p.isConnected) { clearInterval(t); return; } if (calm) return next(); p.classList.add('is-out'); window.setTimeout(() => { next(); p.classList.remove('is-out'); }, 250); }, calm ? 6000 : 2500); }
  return p;
}
/** 로그인이 안 될 때 한곳에서: 가입 방법 떠올리기, 다른 기기 로그아웃, 비밀번호, 탈퇴, 운영자 문의. 가입 여부는 화면에서 알려 주지 않는다 */
function loginHelp() {
  const q = (t: string, ...p: (string | HTMLElement)[]) => h('details', { class: 'talk-help' }, h('summary', {}, t), ...p.map((x) => typeof x === 'string' ? h('p', {}, x) : x));
  void import('./legal.ts').then(({ CO }) => openModal(h('div', { class: 'sheet' }, h('h2', {}, '로그인이 안 되나요?'),
    q('어떤 방법으로 가입했는지 모르겠어요', '처음 가입할 때 누른 단추(카카오, 네이버, 구글, 이메일)로 다시 로그인해 주세요. 이 기기에서 마지막에 쓴 방법에는 ‘지난번에 쓴 방법’이 붙어 있어요.', '까까바 쇼핑몰 아이디·비밀번호와는 따로예요.'),
    q('다른 폰에서 로그인했더니 이 폰이 로그아웃됐어요', '한 계정은 한 기기에서만 써요. 새 기기에서 로그인하면 전에 쓰던 기기는 로그아웃돼요. 이 기기에서 다시 로그인하면 이번에는 다른 기기가 로그아웃돼요.', 'PC는 휴대폰 앱의 QR 로그인으로 함께 쓸 수 있어요.'),
    q('비밀번호를 잊었어요', '간편 로그인으로 가입했다면 그 단추로 로그인한 뒤 보안 점검에서 비밀번호를 새로 정할 수 있어요.', tr('간편 로그인도 안 되면 {0}로 알려 주세요. 본인인지 확인한 뒤 도와 드려요.').replace('{0}', CO.email), h('p', {}, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => void import('./temp-pass-ui.ts').then((x) => x.openUseCode()) }, '관리자에게 임시 번호를 받았어요'))),
    q('탈퇴하고 싶어요', '로그인한 뒤 마이 → 앱 설정 → 개인정보 → 개인정보와 약관에서 탈퇴할 수 있어요.', tr('로그인할 수 없으면 {0}로 요청해 주세요.').replace('{0}', CO.email)),
    q('그래도 안 돼요', tr('{0}로 아이디나 가입할 때 쓴 방법, 겪은 일을 적어 보내 주세요. 비밀번호는 절대 적지 마세요.').replace('{0}', CO.email))), { label: '로그인이 안 되나요?' }));
}
/** 로그인하기 전에도 약관을 읽을 수 있게 */
function loginForm(): HTMLElement {
  const id = h('input', { class: 'inp', name: 'username', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true });
  const pw = h('input', { class: 'inp', name: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn btn--block', type: 'submit' }, '로그인');
  const keep = h('input', { type: 'checkbox', checked: keepOn(), onchange: () => setKeep(keep.checked) });
  const form = h('form', { class: 'sheet talk-login' },
    // 한 화면에: 작은 로고 → 문구 한 줄 → 아이디·비밀번호·로그인 → 로그인 유지 → 간편 로그인(한 줄) → 도움말·약관은 그 아래
    h('img', { class: 'talk-login__logo', src: './kkakkaba-login-v2.svg', alt: '까까바톡' }), h('h2', { class: 'sr-only' }, '까까바톡 로그인'),
    heldInvite() ? h('p', { class: 'talk-care' }, '초대를 받으셨어요. 로그인하면 이어서 안내해 드려요.') : null,
    kicked ? h('p', { class: 'talk-care', role: 'alert' }, '이 기기에서 로그아웃됐어요. 다른 기기에서 로그인했거나 로그인 기간이 끝났어요. 내가 한 일이 아니면 다시 로그인한 뒤 비밀번호를 바꾸세요.') : null,
    kicked || talkOnly() ? null : loginLines(),
    // 처음 온 사람(초대 링크)은 간편 로그인으로 가입한다: 그때만 아이디 칸을 간편 로그인 아래에 접어 두어 까까바 쇼핑몰 계정을 넣지 않게 한다
    ...(heldInvite() ? [] : [h('div', { class: 'talk-login__id' }, h('label', { class: 'field talk-in' }, h('span', {}, '아이디'), id), h('label', { class: 'field talk-in' }, h('span', {}, '비밀번호'), pw), btn)]),
    h('label', { class: 'talk-keep' }, keep, '로그인 유지', h('small', {}, '· 여럿이 쓰는 기기에서는 끄기')),
    socialLoginPreview(insideApp(), heldInvite()),
    heldInvite() ? h('details', { class: 'talk-login__id', open: lastLogin() === 'id' }, h('summary', {}, '이미 까까바톡 아이디가 있어요'), h('label', { class: 'field' }, '아이디', id), h('label', { class: 'field' }, '비밀번호', pw), btn) : null);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!safeTransport(location.protocol, location.hostname)) { toast('안전하지 않은 연결이라 로그인할 수 없어요. https로 시작하는 주소로 열어 주세요.', 'err'); return; }
    void withBusy(btn, async () => {
      try {
        const s = await idLogin(id.value, pw.value); markLogin('id');
        enter(s); const c = client!; // 한 계정은 한 기기에서만: 전에 쓰던 기기를 로그아웃시킨다
        await dropped(onlyHere(s.token).catch(() => null).then((n) => n ?? c.dropOthers(pw.value))); // 서버가 하면 로그아웃된 기기에 알림도 간다
      } catch (e) { toast(e instanceof MatrixError && e.code === 'M_FORBIDDEN' ? '아이디나 비밀번호가 맞지 않아요. 까까바 쇼핑몰 계정과는 따로예요. 처음이면 위의 간편 로그인을 눌러 주세요.' : message(e), 'err'); }
      finally { pw.value = ''; }
    });
  });
  const safely = (s: Session) => { if (safeTransport(location.protocol, location.hostname)) enter(s); };
  // 아래 안내는 글자 링크 한 줄로(한 계정 한 기기·쇼핑몰 계정과 따로라는 설명은 '로그인이 안 되나요?' 안에 있다)
  const link = (t: string, run: () => unknown) => h('button', { type: 'button', class: 'talk-link', onclick: run }, t);
  let pk: HTMLElement | null = null;
  form.append(h('div', { class: 'talk-links' }, link('로그인이 안 되나요?', loginHelp), 'PublicKeyCredential' in window ? pk = link('패스키로 로그인', async () => { try { const s = await (await import('./passkey-login.ts')).passkeyLogin(); markLogin('passkey'); safely(s); void dropped(onlyHere(s.token)); if (client) void import('./secret-ui.ts').then((x) => x.openKeybox(client!)); } catch (e) { toast(message(e), 'err'); } }) : null, link('QR로 로그인', async () => void (await import('./pc-login.ts')).openQrLogin((s) => { safely(s); void dropped(onlyHere(s.token)); })), link('언어/Language', async () => (await import('./lang-ui.ts')).openLang())), legalLinks());
  // 서버가 패스키를 꺼 두었으면(503) 단추를 보이지 않는다. 켜져 있으면 빈 요청에 400으로 답한다
  if (pk) { const b = pk as HTMLElement; b.hidden = true; void fetch('/talk-api/passkey-api.php', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' }, body: '{}' }).then((r) => { b.hidden = r.status !== 400; }).catch(() => {}); }
  const box = h('div', {}, form);
  let saved = false; try { saved = !!localStorage.getItem(PIN_KEY); } catch { /* 저장소를 쓸 수 없는 환경 */ }
  if (saved) void import('./pin.ts').then((p) => { const f = p.pinForm(safely); if (f) box.prepend(f); });
  return box;
}

/** 로그인 전·불러오는 중을 공통으로 처리하고, 새 소식이 오면 다시 그린다 */
export function talkPage(title: string, draw: (c: MatrixClient) => HTMLElement[]): Page {
  const el = h('div', { class: 'talk' });
  const off = h('p', { class: 'talk-off', role: 'status' }, '연결이 끊겨 다시 연결하고 있어요');
  let form: HTMLElement | null = null;
  // 같은 요소면 다시 붙이지 않는다: 새 소식이 와도 입력 포커스와 스크롤이 그대로 남게
  const show = (...next: HTMLElement[]) => { if (next.length !== el.children.length || next.some((n, i) => el.children[i] !== n)) { const at = next.map((n) => n.scrollTop), on = document.activeElement as HTMLElement | null; el.replaceChildren(...next); next.forEach((n, i) => { if (at[i]) n.scrollTop = at[i]!; }); if (on && on !== document.activeElement && el.contains(on)) on.focus({ preventScroll: true }); } }; // 다시 붙이면 스크롤이 맨 위로 가고 입력 칸의 초점이 풀리므로 되돌린다
  const render = () => {
    if (!client) { if (!form) set(el, form = loginForm()); return; } // 입력 중인 글자가 지워지지 않게 한 번만
    form = null;
    show(...(client.online ? [] : [off]), ...(client.ready ? draw(client) : [loading(3)]));
  };
  restore(); views.add(render); render();
  return { el, title, dispose: () => { views.delete(render); } };
}

/** 톡 화면이 아닌 곳에서 새 소식 듣기. 돌려준 함수로 그만 듣는다 */
export const onTalk = (f: () => void) => { restore(); views.add(f); f(); return () => { views.delete(f); }; };
/** 받은 프로필 사진 (주소 → data URL). 로그아웃하면 비운다 */
const faces = new Map<string, string | Promise<string>>();
export function avatar(name: string, mxc?: string, key = name) {
  let n = 0; for (const x of key) n = (n * 31 + x.codePointAt(0)!) >>> 0; // 사람마다 늘 같은 색
  const who = key.startsWith('@'), el = h('span', { class: who ? 'talk-av talk-av--auto' : 'talk-av', 'data-tone': n % 6, 'data-f': who ? (n >>> 3) % 4 : undefined, 'data-h': who ? (n >>> 6) % 3 : undefined, 'data-g': who && (n >>> 9) % 3 === 0 ? 1 : undefined, 'aria-hidden': 'true' }, who ? null : [...name][0]?.toUpperCase() ?? '?'); // 사진이 없는 회원은 아이디로 늘 같은 얼굴(talk.css가 그림, 기기 밖으로 나가는 것 없음), 방과 가게는 첫 글자
  if (!mxc || !client) return el;
  const put = (src: string) => { const img = h('img', { src, alt: '' }); img.onerror = () => { img.remove(); el.classList.toggle('talk-av--auto', who); }; el.replaceChildren(img); };
  let f = faces.get(mxc);
  if (!f) { f = client.image(mxc).then(dataUrl); faces.set(mxc, f); const pending = f; f.then((v) => { if (faces.get(mxc) === pending) faces.set(mxc, v); }, () => { if (faces.get(mxc) === pending) faces.delete(mxc); }); } // 일시적인 실패는 다음 화면 표시에서 다시 시도한다
  // 사진을 기다리는 동안은 바탕색만, 사진을 못 불러오면 자동 얼굴
  el.classList.remove('talk-av--auto'); if (typeof f === 'string') put(f); else f.then(put, () => el.classList.toggle('talk-av--auto', who));
  return el;
}
export const time = (ts: number) => ts ? new Intl.DateTimeFormat(locale(), new Date(ts).toDateString() === new Date().toDateString() ? { hour: 'numeric', minute: '2-digit' } : { month: 'numeric', day: 'numeric' }).format(ts) : '';
export const txnId = () => `kkb${Date.now()}.${Math.random().toString(36).slice(2)}`;
/** CSP(img-src 'self' data:)에 맞춰 blob: 대신 data:로 */
export const dataUrl = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(b); });
/** 우리 서버 아이디는 짧게: @minsu:kkakkabatalk.com → @minsu. 새로 정한 아이디가 있으면 그것을 */
export const shortId = (id: string, me: string) => { const n = nickOf(id); if (n) return `@${n}`; if (/^@(kakao|naver|google)_/.test(id)) return tr('아이디를 정하지 않은 회원'); /* 간편 로그인 번호는 어디에도 보이지 않게 */ return id.endsWith(me.slice(me.indexOf(':'))) ? id.slice(0, id.indexOf(':')) : id; };
export const draftKeyOf = (me: string, room: string) => `kkb-draft:${encodeURIComponent(me)}:${encodeURIComponent(room)}`;
export const roomHref = (id: string) => `#/talk/r/${encodeURIComponent(id)}`;
/** data URL(줄인 JPEG) → 올릴 파일 */
export const jpegBlob = (url: string) => new Blob([Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (x) => x.charCodeAt(0))], { type: 'image/jpeg' });
/** 누르면 잠깐 잠기고, 실패하면 이유를 알려 주는 버튼 */
export function actBtn(label: string | Node, cls: string, fn: () => Promise<unknown>) {
  const b = h('button', { class: `btn ${cls}`, type: 'button' }, label);
  b.addEventListener('click', () => void withBusy(b, async () => { try { await fn(); } catch (e) { toast(message(e), 'err'); } }));
  return b;
}
