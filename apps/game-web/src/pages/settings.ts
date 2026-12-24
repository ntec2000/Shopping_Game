/** 설정: 내 프로필과 큰 메뉴 줄. 줄을 누르면 그 묶음이 열린다 */
import '../talk/settings.css';
import { lineAdsOff, setLineAdsOff } from '../talk/line-ad.ts';
import { featureOn } from '../ui/features.ts';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { icBell, icGear, icGlobe, icon, icSearch, icUser } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { inApp } from '../ui/app-shell.ts';
import { setSfx, sfxOn } from '../ui/sfx.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { blockedOf, friendsOf, saveFriends } from '../talk/friends.ts';
import { setFlag } from '../talk/kit/contacts.ts';
import { icCall, icNewChat, icPeople, icSmile, menuRow } from '../talk/menu-ui.ts';
import { askNicks, myId } from '../talk/nick.ts';
import { openClose } from '../talk/people-more.ts';
import { pushOn, togglePush } from '../talk/push.ts';
import { actBtn, avatar, end, message, paint, shortId, talkPage } from '../talk/session.ts';
import { SUMMON } from '../talk/summon-data.ts';
import { playVoice, setVoice, voiceOn } from '../talk/voice.ts';
import { brighten, DEPTHS, inkOn, lastSync, MINE, mineColor, namesOn, paintSkin, paintTheme, readSkin, readTheme, resetTheme, setMine, setNames, setSkin, setTheme, SHAPES, THEME_GROUPS, THEME_SHAPE, THEMES } from '../talk/own-data.ts';

const icLock = icon('M6 11h12v9H6z', 'M9 11V8a3 3 0 0 1 6 0v3'), icCloud = icon('M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 11a3.5 3.5 0 0 1 0 7z'), icDisk = icon('M4 5h16v6H4z', 'M4 13h16v6H4z', 'M7 8h0', 'M7 16h0'),
  icSun = icon('M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 3v2', 'M12 19v2', 'M3 12h2', 'M19 12h2', 'M5.5 5.5L7 7', 'M17 17l1.5 1.5', 'M18.5 5.5L17 7', 'M7 17l-1.5 1.5'), icBrush = icon('M6 11h12v9H6z', 'M10 11V5a2 2 0 0 1 4 0v6', 'M10 20v-3', 'M14 20v-3'),
  icFlask = icon('M10 3h4', 'M11 3v6L5 20h14L13 9V3', 'M8 15h8'), icMega = icon('M4 10v4h3l9 5V5l-9 5z', 'M19 9v6'), icHand = icon('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'M9 12l2 2 4-4'),
  icHelp = icon('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7', 'M12 17h0'), icInfo = icon('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 11v5', 'M12 8h0'), icAi = icon('M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z');

/** 스위치 한 줄. 바꾸지 못하면 되돌린다 */
/** 테마 견본: 지어낸 글로 만든 작은 휴대폰 화면 셋(톡방·홈·쇼핑). 그림 파일 없이 색 변수로만 그린다 */
function themeSample(): HTMLElement {
  const bar = (t: string) => h('div', { class: 'ts-bar' }, h('b', {}, t), h('span', { class: 'ts-pill' }, '1,240P'));
  const tabs = h('div', { class: 'ts-tabs' }, ...['홈', '톡', '쇼핑', '마이'].map((t, i) => h('span', { class: i === 1 ? 'is-on' : undefined }, t)));
  const chat = h('section', { class: 'ts-screen' }, bar('하늘반 모임'), h('div', { class: 'ts-body' },
    h('p', { class: 'ts-other' }, '내일 소풍 몇 시에 모여요?'), h('p', { class: 'ts-mine' }, '아홉 시에 정문 앞이에요'), h('p', { class: 'ts-other' }, '좋아요, 김밥 챙길게요'), h('div', { class: 'ts-input' }, h('span', {}, '메시지'), h('b', { class: 'ts-btn' }, '보내기'))), tabs.cloneNode(true) as HTMLElement);
  const home = h('section', { class: 'ts-screen' }, bar('까까바톡'), h('div', { class: 'ts-body' },
    h('div', { class: 'ts-card ts-card--hero' }, h('b', {}, '오늘의 출석'), h('small', {}, '3일째 모으는 중')), h('div', { class: 'ts-row' }, h('div', { class: 'ts-card' }, '친구 12'), h('div', { class: 'ts-card' }, '새 글 4')), h('b', { class: 'ts-btn ts-btn--wide' }, '출석하기')), tabs.cloneNode(true) as HTMLElement);
  const shop = h('section', { class: 'ts-screen' }, bar('쇼핑'), h('div', { class: 'ts-body' },
    h('div', { class: 'ts-row' }, h('div', { class: 'ts-card ts-item' }, h('i', { 'aria-hidden': 'true' }, '🍓'), h('small', {}, '딸기잼'), h('b', {}, '9,900원')), h('div', { class: 'ts-card ts-item' }, h('i', { 'aria-hidden': 'true' }, '☕'), h('small', {}, '머그컵'), h('b', {}, '15,000원'))),
    h('span', { class: 'ts-chip' }, '오늘만 20%'), h('b', { class: 'ts-btn ts-btn--wide' }, '장바구니 담기')), tabs.cloneNode(true) as HTMLElement);
  return h('div', { class: 'ts', role: 'img', 'aria-label': '고른 색으로 칠한 앱 견본 (톡방, 홈, 쇼핑)' }, h('div', { class: 'ts-track' }, chat, home, shop));
}

export function flip(title: string, say: string, on: boolean, change: (on: boolean) => Promise<unknown> | void, off = false) {
  const el = h('input', { type: 'checkbox', role: 'switch', checked: on, disabled: off });
  el.onchange = () => { const want = el.checked; el.disabled = true; void Promise.resolve().then(() => change(want)).catch((e) => { el.checked = !want; toast(message(e), 'err'); }).finally(() => { el.disabled = false; }); };
  return Object.assign(h('label', { class: 'set-flip' }, h('span', {}, h('b', {}, title), h('small', {}, say)), el), { el });
}
const sheet = (title: string, ...x: (Node | null)[]) => openModal(h('section', { class: 'sheet talk-ask set-in' }, h('h2', {}, title), ...x.filter((n) => n !== null)), { label: title });
const go = (href: string) => async () => { location.hash = href; }; // 창은 화면이 바뀌면 스스로 닫힌다
const head = (t: string) => h('h3', {}, t), note = (t: string) => h('p', { class: 'muted' }, t);

/* 친구: 자동 추가, 새로고침, 이름, 나를 찾게 하기, 숨김과 차단 */
export function openFriendSettings(c: MatrixClient) {
  const last = h('small', {}), when = () => { const t = lastSync(c.session.userId); set(last, t ? h('span', {}, '마지막 동기화') : '아직 맞춘 적이 없어요.', t ? raw(` ${new Date(t).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })}`) : null); }; when();
  const auto = inApp() ? flip('자동 친구 추가', '연락처에 있는 까까바톡 회원을 하루 한 번 친구 목록에 자동으로 넣어요.', false, async (on) => { await (await import('../talk/phone-sync.ts')).turnSync(c, on); when(); }, true)
    : h('div', { class: 'set-flip' }, h('span', {}, h('b', {}, '자동 친구 추가'), h('small', {}, '웹에서는 휴대폰이 연락처를 저절로 읽지 못하게 막아요. 아래 새로고침을 누르면 찾은 회원을 바로 친구로 넣어요. 안드로이드 앱에서는 저절로 맞춰요.')));
  if (inApp()) void import('../talk/phone-sync.ts').then((x) => { const el = (auto as ReturnType<typeof flip>).el; el.checked = x.syncOn(c); el.disabled = false; });
  const allow = flip('전화번호로 나를 추가하게 하기', '내 전화번호를 아는 사람이 나를 친구로 추가할 수 있어요.', false, async (on) => { const x = await (await import('../talk/phonebook.ts')).setFindable(c, on); toast(x ? '이제 내 번호를 아는 사람이 나를 찾을 수 있어요.' : '이제 번호로 나를 찾을 수 없어요.'); }, true);
  void myId<{ on: boolean }>(c, { findable: null }).then((x) => { allow.el.checked = !!x?.on; allow.el.disabled = !x; }, () => {});
  const list = (title: string, empty: string, ids: () => string[], label: string, back: (id: string) => Promise<unknown>) => menuRow(title, async () => {
    const box = h('ul', { class: 'talk-list' }), draw = () => set(box, ...(ids().length ? ids().map((id) => h('li', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, raw(friendsOf(c).friends[id]?.name || shortId(id, c.session.userId))), h('small', {}, raw(shortId(id, c.session.userId)))), actBtn(label, 'btn--sm btn--ghost', async () => { await back(id); draw(); paint(); }))) : [h('li', { class: 'muted' }, empty)]));
    await askNicks(ids()); draw(); sheet(title, box);
  });
  return sheet('친구', head('친구 추가'), auto,
    h('div', { class: 'set-flip' }, h('span', {}, h('b', {}, '새로고침'), h('small', {}, '휴대폰 연락처를 까까바톡 친구 목록에 맞춰요.'), last), actBtn('새로고침', 'btn--sm btn--ghost', async () => { if (inApp()) { const n = await (await import('../talk/phone-sync.ts')).syncNow(c, true); toast(n ? tr('연락처에서 {0}명을 친구로 추가했어요.').replace('{0}', String(n)) : '새로 추가할 친구가 없어요.'); when(); } else (await import('../talk/phonebook.ts')).openPhonebook(c, true, when); })),
    head('친구 이름'), flip('연락처 이름으로 표시', '새로 찾은 친구를 내 휴대폰에 저장한 이름으로 보여요. 나에게만 그렇게 보여요.', namesOn(), setNames),
    head('나를 추가하는 방법'), allow, head('친구 관리'),
    menuRow('목록 편집', async () => openEdit(c)), menuRow('친한 친구', async () => openClose(c)),
    list('숨긴 친구 관리', '숨긴 친구가 없어요.', () => Object.entries(friendsOf(c).friends).filter(([, f]) => f.hidden).map(([id]) => id), '다시 보이기', (id) => saveFriends(c, setFlag(friendsOf(c), id, 'hidden', false))),
    list('차단한 사람 관리', '차단한 사람이 없어요.', () => blockedOf(c), '차단 풀기', async (id) => { if (await (await import('../talk/people.ts')).blockPerson(c, id, false)) toast('차단을 풀었어요'); }));
}
export const openEdit = (c: MatrixClient) => void import('../talk/friend-edit.ts').then((x) => x.openEdit(c));

export function settingsPage() {
  let root: HTMLElement | null = null;
  const build = (c: MatrixClient) => {
    const info = h('small', {}), face = h('button', { class: 'set-face', type: 'button', 'aria-label': '프로필 사진 바꾸기' }), prof = async () => { const x = await import('../talk/profile-home.ts'); await x.editHome(c); };
    face.onclick = () => void prof().catch((e) => toast(message(e), 'err'));
    const me = h('div', { class: 'set-me' }, face, h('span', { class: 'talk-row__t' }, h('b', {}, raw(c.me.name)), info), actBtn('관리', 'btn--sm btn--ghost', async () => account()));
    set(face, avatar(c.me.name, c.me.avatar, c.session.userId), h('i', { 'aria-hidden': 'true' }, '✎')); set(info, raw(shortId(c.session.userId, c.session.userId)));
    const account = () => sheet('계정', menuRow('내 이메일 확인', async () => (await import('../talk/mail.ts')).openMail(c)), menuRow('아이디 바꾸기', async () => { const x = await import('../talk/nick.ts'); await x.askNicks([c.session.userId]); x.openMyId(c); }), menuRow('상태·링크·생일 공개 설정', async () => (await import('../talk/profile-extra.ts')).editProfileExtra(c)), menuRow('멀티프로필', async () => (await import('../talk/multi.ts')).openMulti(c)),
      menuRow('보안 점검과 로그인한 기기', go('#/security')), menuRow('로그아웃', async () => { if (!confirm(tr('이 기기에서 로그아웃할까요?'))) return; await c.logout().catch(() => {}); end(); }), menuRow('탈퇴하기', async () => (await import('../ui/withdraw.ts')).openWithdraw(), 'is-danger'));
    const alarms = () => sheet('알림', inApp() ? null : flip('앱을 닫아도 알림 받기', '새 메시지를 휴대폰 알림으로 알려 드려요.', pushOn(), async (on) => { if (on !== pushOn()) await togglePush(c); if (on !== pushOn()) throw new Error('휴대폰의 알림 허용을 확인해 주세요.'); }),
      menuRow('방해 금지 시간', async () => (await import('../talk/own-room.ts')).openQuiet(c)), menuRow('키워드 알림', async () => (await import('../talk/room-more.ts')).openKeywords(c)),
      flip('까까바 음성 알림', '앱을 쓰는 동안 새 메시지를 까까바 음성으로 알려요.', voiceOn(), (on) => { setVoice(on); if (on) void playVoice(true); }), flip('효과음', '단추와 게임의 소리예요.', sfxOn(), (on) => { setSfx(on); }),
      menuRow('소리 시험과 소리가 안 날 때', async () => (await import('../talk/sound-check.ts')).openSoundCheck()),
      flip('경매 긴급 호출 알림', '친구가 경매로 부르면 알려 드려요. 꺼도 카드는 대화방에 남아요.', c.account.get(SUMMON)?.off !== true, (on) => c.setAccount(SUMMON, { ...c.account.get(SUMMON), off: !on })));
    const chats = () => sheet('채팅', note('대화방 배경과 글자 크기, 알림, 잠금, 내보내기는 대화방 오른쪽 위 메뉴에서 방마다 정해요.'), menuRow('답장 조언과 개인정보 동의', go('#/my-info')), menuRow('달력과 약속', go('#/calendar')), featureOn('lineads') ? (() => { const sw = h('input', { type: 'checkbox', role: 'switch', class: 'k-switch', checked: !lineAdsOff(), 'aria-label': tr('내 메시지 아래 광고줄'), onchange: () => setLineAdsOff(!sw.checked) }) as HTMLInputElement; return h('label', { class: 'set-sw' }, h('span', {}, h('b', {}, '내 메시지 아래 광고줄'), h('small', {}, '광고를 보면 포인트가 쌓여요. 끄면 이 기기에서 보이지 않아요.')), sw); })() : null);
    const look = () => sheet('화면', menuRow('쉬운 화면 (큰 글자)', go('#/simple')), menuRow('앱처럼 쓰기 (아이콘, 알림, 연락처)', async () => (await import('../talk/app-setup.ts')).openAppSetup(c)), menuRow('흐르는 소식 고르기', go('#/ticker')));
    const theme = () => {
      const [b0, a0] = readTheme(), mine0 = mineColor();
      const color = (v: string, label: string) => h('input', { type: 'color', value: v, 'aria-label': label }) as HTMLInputElement;
      const bg = color(b0 || THEMES.basic![1], '바탕색'), ac = color(a0 || THEMES.basic![2], '대표색'), bub = color(/^#/.test(mine0) ? mine0 : MINE[mine0]?.[1] ?? MINE.lime![1], '내 말풍선 색');
      // 견본: 고른 색을 이 휴대폰 모양 안에만 먼저 칠한다(톡방·홈·쇼핑을 옆으로 넘겨 본다). '이 테마 쓰기'를 눌러야 앱 전체가 바뀐다
      const preview = themeSample();
      let pick: [string, string] | null = null, pickMine = '', [shape, depth] = readSkin(), skinPicked = false;
      const decide = h('div', { class: 'set-decide', hidden: true }, actBtn('이 테마 쓰기', 'btn--sm', async () => { if (pick) apply(pick[0], pick[1]); if (pickMine) setMine(pickMine); if (skinPicked) setSkin(shape, depth); reset(); }), actBtn('취소', 'btn--sm btn--ghost', async () => { reset(); const [b, a] = readTheme(); bg.value = b || THEMES.basic![1]; ac.value = a || THEMES.basic![2]; [shape, depth] = readSkin(); markSkin(); }));
      const show = (b: string, a: string) => { pick = [brighten(b)[0], a]; paintTheme(preview, pick[0], a); decide.hidden = false; };
      const skinBtns: HTMLButtonElement[] = [], markSkin = () => skinBtns.forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === (x.dataset.g === 's' ? shape : depth))));
      const tryShape = (v: string) => { shape = v; skinPicked = true; paintSkin(preview, shape, depth); markSkin(); decide.hidden = false; };
      const tryDepth = (v: string) => { depth = v; skinPicked = true; paintSkin(preview, shape, depth); markSkin(); decide.hidden = false; };
      const pills = (g: 's' | 'd', list: Record<string, [string, unknown]>, on: (v: string) => void) => h('div', { class: 'set-skin' }, ...Object.entries(list).map(([v, [name]]) => { const b = h('button', { type: 'button', class: 'btn btn--sm btn--ghost', 'aria-pressed': 'false', 'data-g': g, 'data-v': v, onclick: () => on(v) }, name) as HTMLButtonElement; skinBtns.push(b); return b; }));
      const skinRows = h('div', { class: 'set-skins' }, h('small', {}, '모양'), pills('s', SHAPES, tryShape), h('small', {}, '깊이감'), pills('d', DEPTHS, tryDepth)); markSkin();
      const reset = () => { pick = null; pickMine = ''; skinPicked = false; paintSkin(preview, 'round', 'basic'); paintTheme(preview, '', ''); preview.style.removeProperty('--mine'); preview.style.removeProperty('--mine-ink'); decide.hidden = true; };
      const swatches: HTMLButtonElement[] = [];
      const mark = () => { const [b, a] = readTheme(); swatches.forEach((x) => x.setAttribute('aria-pressed', String((x.dataset.b === b && x.dataset.a === a) || (!b && x.dataset.k === 'basic')))); };
      const apply = (b: string, a: string, quiet = false) => { try { const got = setTheme(b, a); bg.value = got; ac.value = a; mark(); if (got !== b.toLowerCase()) toast('바탕이 어두워 글자가 잘 보이게 조금 밝혔어요.'); else if (!quiet) toast('색을 바꿨어요.'); } catch (e) { toast(message(e), 'err'); } };
      const groups = THEME_GROUPS.map(([g, keys]) => h('div', { class: 'set-tgroup' }, head(g), h('div', { class: 'set-themes' }, ...keys.map((k) => { const [name, b, a] = THEMES[k]!;
        const x = h('button', { type: 'button', 'aria-label': name, 'aria-pressed': 'false', 'data-k': k, 'data-b': b, 'data-a': a, onclick: () => { show(b, a); tryShape(THEME_SHAPE[k] ?? 'round'); } }, h('span', {}), h('small', {}, name)) as HTMLButtonElement;
        x.style.setProperty('--b', b); x.style.setProperty('--a', a); swatches.push(x); return x; }))));
      const live = () => show(bg.value, ac.value);
      bg.addEventListener('input', live); ac.addEventListener('input', live); bub.addEventListener('input', () => { pickMine = bub.value; preview.style.setProperty('--mine', bub.value); preview.style.setProperty('--mine-ink', inkOn(bub.value)); decide.hidden = false; });
      mark();
      return sheet('테마', preview, decide, skinRows, ...groups, head('내 색 만들기'),
        h('div', { class: 'set-own' }, h('label', {}, ac, h('span', {}, '대표색')), h('label', {}, bg, h('span', {}, '바탕')), h('label', {}, bub, h('span', {}, '내 말풍선'))),
        note("고르면 위 견본이 먼저 바뀌고, '이 테마 쓰기'를 누르면 앱 전체가 바뀌어요. 글자색은 고른 색에 맞춰 검정이나 흰색으로 저절로 바뀌고, 너무 어두운 바탕은 글자가 보이게 조금 밝혀요."),
        actBtn('처음 색으로 되돌리기', 'btn--block btn--ghost', async () => { reset(); resetTheme(); [shape, depth] = readSkin(); markSkin(); setMine('lime'); bg.value = THEMES.basic![1]; ac.value = THEMES.basic![2]; bub.value = MINE.lime![1]; mark(); toast('처음 색으로 돌렸어요.'); }),
        note('이 기기에서만 바뀌어요. 다른 사람에게는 그대로 보여요.')); };
    const data = async () => { const e = await navigator.storage?.estimate?.().catch(() => null), mb = (n = 0) => `${(n / 1_048_576).toFixed(1)}MB`, used = h('b', { class: 'num' }, raw(mb(e?.usage)));
      sheet('데이터와 저장 공간', h('p', {}, '이 기기에서 쓰는 공간 ', used), actBtn('임시 파일 지우기', 'btn--ghost btn--block', async () => { for (const k of await caches.keys()) if (k !== 'kkb-set') await caches.delete(k); const x = await navigator.storage?.estimate?.(); set(used, raw(mb(x?.usage))); toast('임시 파일을 지웠어요. 대화와 사진은 서버에 그대로 있어요.'); }), note('대화와 사진은 지워지지 않아요. 앱을 다시 열면 필요한 파일을 새로 받아요.')); };
    const backup = () => sheet('백업', menuRow('비밀 대화 열쇠 보관', async () => (await import('../talk/secret-ui.ts')).openKeybox(c)), menuRow('내 기록 백업 파일', go('#/namecards')), note('보통 대화는 서버에 남아 있어서 다시 로그인하면 그대로 보여요. 비밀 대화는 열쇠를 보관해야 다른 기기에서 볼 수 있어요. 대화 한 방을 글 파일로 받으려면 그 대화방의 메뉴에서 내보내기를 누르세요.'));
    const calls = () => sheet('통화', menuRow('영상 꾸미기와 보정 미리 보기', async () => (await import('../talk/video-look-ui.ts')).previewLook()), note('통화는 두 사람의 기기가 바로 잇고, 이어지지 않을 때만 서버를 거쳐요. 카메라와 마이크는 통화할 때만 켜요.'));
    const lab = () => sheet('실험실', note('아직 다듬는 기능이에요. 잘 안 되면 도움 요청으로 알려 주세요.'), menuRow('통역 대화', go('#/interpret')), menuRow('회의·녹음 정리', go('#/memo')), menuRow('여행 계획', go('#/travel')));
    const safe = () => sheet('안전 가이드', h('ul', { class: 'set-ul' }, ...['가족이나 친구가 돈을 보내 달라고 하면 꼭 전화로 목소리를 확인하세요.', '모르는 사람이 보낸 주소와 파일은 누르지 마세요.', '인증번호와 비밀번호는 운영자도 묻지 않아요.', '불편한 사람은 프로필에서 차단하고, 메시지를 길게 눌러 신고하세요.', '중고 거래는 사람 많은 곳에서 만나거나 물건을 확인한 뒤에 돈을 보내세요.', '돈을 보냈다면 바로 은행과 경찰(112)에 알리세요.'].map((t) => h('li', {}, t))), menuRow('보안 점검', go('#/security')));
    const app = () => sheet('앱 관리', h('p', {}, '지금 쓰는 판 ', h('b', {}, raw(build0()))), actBtn('새 판 확인하고 다시 열기', 'btn--block', async () => { await (await navigator.serviceWorker?.getRegistration())?.update().catch(() => {}); location.reload(); }), menuRow('그림·음악 출처', () => import('../talk/song-pick.ts').then((x) => x.openCredits())), menuRow('바탕화면에 아이콘 만들기', async () => (await import('../ui/install.ts')).openInstall()));
    type Row = [ic: () => SVGElement, name: string, run: () => unknown, small?: string];
    const rows: Row[][] = [[[icUser, '계정', account, '아이디, 멀티프로필, 로그아웃'], [icLock, '개인정보', () => sheet('개인정보', menuRow('개인정보와 약관', go('#/my-info')), menuRow('PIN 잠금', async () => (await import('../talk/pin.ts')).openPinSetup(c.session, paint)), menuRow('보안 점검', go('#/security')), menuRow('관심사와 맞춤 광고', go('#/interests')))], [icPeople, '친구', () => openFriendSettings(c), '연락처 동기화, 숨김과 차단'], [icBell, '알림', alarms], [icNewChat, '채팅', chats], [icCloud, '백업', backup], [icDisk, '데이터와 저장 공간', data], [icSun, '화면', look], [icBrush, '테마', theme], [icSun, 'D-Day', async () => { const ph = await import('../talk/profile-home.ts'), dd = await import('../talk/ddays.ts'), { readLook } = await import('../talk/look-data.ts'); dd.openDays(c, (m) => ph.saveDays(c, m), readLook((c.me.extra as { look?: unknown } | undefined)?.look).day); }, '생일, 결혼기념일, 직접 정한 날'], [icSmile, '이모티콘', go('#/emoticons')], [icCall, '통화', calls],
      [icGlobe, '언어', async () => (await import('../talk/lang-ui.ts')).openLang(), new Intl.DisplayNames([locale()], { type: 'language' }).of(locale().slice(0, 2))], [icAi, 'AI 비서', go('#/ai')], [icFlask, '실험실', lab]],
    [[icMega, '까까바톡 소식', go('#/notices')], [icHand, '안전 가이드', safe], [icHelp, '이용 가이드', () => void import('../ui/guide.ts').then((x) => x.openAllGuides())], [icHelp, '고객센터/운영정책', () => sheet('고객센터/운영정책', menuRow('운영자에게 도움 요청', go('#/help')), menuRow('이용약관과 개인정보 처리방침', go('#/my-info')))], [icInfo, '앱 관리', app, build0()]]];
    const make = ([ic, name, run, small]: Row) => { const b = h('button', { class: 'set-row', type: 'button', onclick: () => void Promise.resolve().then(run).catch((e) => toast(message(e), 'err')) }, ic(), h('span', {}, h('b', {}, name), small ? h('small', {}, small) : null)); b.dataset.t = `${name} ${tr(name)} ${small ?? ''}`.toLowerCase(); return b; };
    const admin = make([icGear, '총괄 관리자', go('#/talk-admin')]); admin.hidden = true; void import('./talk-admin.ts').then((x) => x.myRole(c)).then((r) => { admin.hidden = !r; }, () => {}); // 막는 일은 서버가 한다
    const all = rows.map((l) => l.map(make)), find = h('input', { class: 'inp', type: 'search', placeholder: '설정 찾기', 'aria-label': '설정 찾기', autocomplete: 'off' });
    find.oninput = () => { const q = find.value.trim().toLowerCase(); for (const b of all.flat()) b.hidden = !!q && !b.dataset.t!.includes(q); };
    return h('div', { class: 'set' }, me, h('label', { class: 'set-find' }, icSearch(), find), admin, ...all.map((l) => h('div', { class: 'set-list' }, ...l)));
  };
  return talkPage('앱 설정', (c) => [root ??= build(c)]);
}
const build0 = () => /main-([\w-]+)\.js/.exec([...document.scripts].map((s) => s.src).join(' '))?.[1] ?? 'dev';
