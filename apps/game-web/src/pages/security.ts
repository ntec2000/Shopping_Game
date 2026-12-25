/** 보안 점검: 내 계정과 이 기기의 상태를 한눈에 보고, 파일과 주소를 검사한다 */
import '../guard.css';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { Page } from '../ui/shell.ts';
import { actBtn, onlyHere, paint, talkPage, time } from '../talk/session.ts';
import { blockedOf } from '../talk/friends.ts';
import { LOGINS, passwordProblem, readLogins, reviewDevices } from '../talk/kit/secure.ts';
import { KitError } from '../talk/kit/errors.ts';
import { readVault } from '../talk/pin.ts';
import { directOn, p2pOnly, setDirect, setP2pOnly } from '../talk/rtc-hub.ts';
import { fileWay, setFileWay } from '../talk/share-ui.ts';
import { checkLink } from '../talk/guard/link.ts';
import { scanFile } from '../talk/guard/scan.ts';
import { reportView, riskyOk, setRiskyOk } from '../talk/guard/ui.ts';
import { clearFiles, readFiles } from '../talk/guard/log.ts';
import { MatrixError, type MatrixClient } from '../talk/matrix.ts';
import { askNicks, idField, myId, nickOf } from '../talk/nick.ts';
import { social } from '../ui/access-gate.ts';
import { sure } from '../ui/sure.ts';

function dropOthers(c: MatrixClient, done: () => void, only?: { id: string; name: string }) {
  const pw = h('input', { class: 'inp', type: 'password', autocomplete: 'current-password', 'aria-label': '비밀번호', placeholder: '비밀번호' });
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, only ? '이 기기 로그아웃' : '다른 기기 모두 로그아웃'), only ? h('p', { class: 'muted' }, raw(only.name)) : null, h('p', {}, '본인 확인을 위해 비밀번호를 넣어 주세요.'), pw, actBtn('로그아웃시키기', 'btn--block', async () => { const n = await c.dropOthers(pw.value, only?.id).finally(() => { pw.value = ''; }); const shop = await (await import('../api/talk-shop.ts')).dropShopOthers(c.session); m.close(); if (shop === 'quiet') toast('쇼핑 로그인은 비밀번호를 바꾼 뒤라 이미 모두 끊겨 있어요.'); else if (!shop) toast('쇼핑 로그인은 끊었는지 확인하지 못했어요. 잠시 뒤 다시 해 주세요.', 'err'); toast(tr(`${n}대를 로그아웃시켰어요.`)); done(); if (!only) void import('../talk/passkey-login.ts').then((x) => x.afterChange(c)); })), { label: '다른 기기 모두 로그아웃' });
}
/** 간편 로그인 회원: 아이디와 새 비밀번호로도 로그인할 수 있게 비밀번호를 정한다 */
function setPassword(c: MatrixClient, done: () => void) {
  const pw = (label: string) => h('input', { class: 'inp', type: 'password', autocomplete: 'new-password', maxlength: 200, 'aria-label': label, placeholder: label });
  const a = pw('새 비밀번호'), b = pw('새 비밀번호 한 번 더'), me = c.session.userId, field = idField(c);
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '아이디·비밀번호 정하기'), h('p', {}, '정하면 다음부터 내 아이디와 이 비밀번호로도 로그인할 수 있어요.'), field.el, a, b, h('p', { class: 'muted' }, '영어 소문자와 숫자를 넣어 열 글자 이상. 정하기 전에 가입했던 간편 로그인으로 본인인지 한 번 더 확인해요.'), actBtn('본인 확인하고 정하기', 'btn--block', async () => {
    await field.save(); await askNicks([me]); const id = nickOf(me) ?? (social(me) ? null : me.slice(1, me.indexOf(':')));
    if (!id) throw new KitError('invalid', '먼저 내가 쓸 아이디를 정해 주세요.');
    const bad = passwordProblem('', a.value, b.value) || (a.value.toLowerCase().includes(id) ? '아이디가 들어가지 않게 정해 주세요.' : ''); if (bad) throw new KitError('invalid', bad);
    const w = window.open('', '_blank'); // 누른 순간에 열어야 막히지 않는다
    if (!w) throw new KitError('invalid', '확인 창이 막혔어요. 팝업을 허용하고 다시 눌러 주세요.');
    try {
      await c.setPassword(a.value, (url) => new Promise<void>((ok) => {
        w.location.href = url;
        const end = () => { clearInterval(t); removeEventListener('message', got); ok(); };
        const got = (e: MessageEvent) => { if (e.source === w && e.data === 'authDone') { w.close(); end(); } };
        addEventListener('message', got); const t = setInterval(() => { if (w.closed) end(); }, 500); // 창을 닫으면 서버에 확인 결과를 묻는다
      }));
    } catch (e) { if (!w.closed) w.close(); if (e instanceof MatrixError && e.status === 401) throw new KitError('invalid', '본인 확인이 끝나지 않았어요. 다시 눌러 주세요.'); throw e; }
    await myId(c, { pw: true }).catch(() => null); // 내 아이디로 로그인 칸에서 찾게 한다
    a.value = b.value = ''; m.close(); toast(tr('다 됐어요. 다음부터 아이디 {0}와 비밀번호로도 로그인할 수 있어요.').replace('{0}', id)); done();
  })), { label: '아이디·비밀번호 정하기' });
}
async function changePassword(c: MatrixClient, done: () => void) {
  if (await c.reauthKind().catch(() => null) === 'sso') { setPassword(c, done); return; }
  const pw = (label: string, auto: 'current-password' | 'new-password') => h('input', { class: 'inp', type: 'password', autocomplete: auto, maxlength: 200, 'aria-label': label, placeholder: label });
  const old = pw('지금 비밀번호', 'current-password'), a = pw('새 비밀번호', 'new-password'), b = pw('새 비밀번호 한 번 더', 'new-password');
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '비밀번호 바꾸기'), h('p', {}, '영어 소문자와 숫자를 넣어 열 글자 이상으로 정해 주세요. 바꾸면 다른 기기는 모두 로그아웃돼요.'), old, a, b, actBtn('바꾸기', 'btn--block', async () => {
    const bad = passwordProblem(old.value, a.value, b.value); if (bad) throw new KitError('invalid', bad);
    try { await c.changePassword(old.value, a.value); } catch (e) { if (e instanceof MatrixError && e.code === 'M_FORBIDDEN') throw new KitError('invalid', '지금 비밀번호가 맞지 않아요.'); throw e; }
    const shop = await (await import('../api/talk-shop.ts')).dropShopOthers(c.session); if (shop === 'quiet') toast('쇼핑 로그인은 비밀번호를 바꾼 뒤라 이미 모두 끊겨 있어요.'); else if (!shop) toast('쇼핑 로그인은 끊었는지 확인하지 못했어요. 잠시 뒤 다시 해 주세요.', 'err'); // 다른 기기의 쇼핑 로그인도 끊는다
    old.value = a.value = b.value = ''; m.close(); toast('비밀번호를 바꿨어요.'); done(); void import('../talk/passkey-login.ts').then((x) => x.afterChange(c));
  })), { label: '비밀번호 바꾸기' });
}
export function securityPage(): Page {
  let box: HTMLElement | null = null;
  const build = (c: MatrixClient) => {
    const list = h('ul', { class: 'gd-list' }), score = h('p', { class: 'gd-score', role: 'status' }), devices = h('div'), pk = h('div'); let others: number | null = null;
    const row = (good: boolean | null, title: string, note: string, act?: HTMLElement) => h('li', { class: good === null ? '' : good ? 'is-good' : 'is-bad' }, h('i', { 'aria-hidden': 'true' }, raw(good === null ? '?' : good ? '✓' : '!')), h('div', {}, h('b', {}, title), h('small', {}, note)), act ?? null);
    const draw = () => {
      const pin = !!readVault(), safe = isSecureContext, framed = top !== self, loose = riskyOk(), direct = directOn(), way = fileWay();
      const checks = [safe, !framed, pin, others === 0, !loose, !direct], good = checks.filter(Boolean).length; score.textContent = tr(`6개 가운데 ${good}개가 안전해요`);
      set(list, row(safe && !framed, safe && !framed ? '연결이 안전해요' : '연결이 안전하지 않아요', framed ? '다른 사이트 안에서 열렸어요. 주소를 직접 넣어 다시 여세요.' : safe ? '서버와 주고받는 내용이 암호로 보호돼요.' : 'https로 시작하는 주소로 다시 여세요.'),
        row(pin, pin ? 'PIN 잠금을 쓰고 있어요' : 'PIN 잠금이 꺼져 있어요', '남이 휴대폰을 열어도 대화를 볼 수 없게 해요.', actBtn(pin ? '바꾸기' : '켜기', 'btn--ghost btn--sm', async () => (await import('../talk/pin.ts')).openPinSetup(c.session, () => { paint(); draw(); }))),
        row(others === null ? null : others === 0, others === null ? '로그인한 기기를 확인하지 못했어요' : others ? `다른 기기 ${others}대에 로그인되어 있어요` : '이 기기에서만 로그인되어 있어요', '새 기기에서 로그인하면 전에 쓰던 기기는 로그아웃돼요.', others ? actBtn('모두 로그아웃', 'btn--ghost btn--sm', async () => { const n = await onlyHere(c.session.token).catch(() => null); if (n === null) { dropOthers(c, () => void load()); return; } toast(tr(`${n}대를 로그아웃시켰어요.`)); void load(); }) : undefined),
        row(!loose, loose ? '모르는 사람의 실행 파일도 받아요' : '모르는 사람의 실행 파일을 막아요', 'APK, EXE처럼 기기에서 실행되는 파일이에요. 친구가 보낸 것도 검사하고 물어봐요.', actBtn(loose ? '막기' : '풀기', 'btn--ghost btn--sm', async () => { if (!loose && !await sure(tr('보이스피싱 앱이 들어올 수 있어요. 그래도 풀까요?'))) return; setRiskyOk(!loose); draw(); })),
        row(!direct, direct ? '중계 없이 바로 연결하고 있어요' : '바로 연결할 때마다 물어봐요', '바로 연결하면 상대가 내 인터넷 주소를 알 수 있어요.', direct ? actBtn('매번 묻기', 'btn--ghost btn--sm', async () => { setDirect(false); draw(); }) : undefined),
        row(null, p2pOnly() ? '통화를 기기끼리 바로 연결만 해요' : '통화가 어려우면 중계 서버를 거쳐요', p2pOnly() ? '국외 통화 중계 서버를 거치지 않아요. 서로 다른 인터넷끼리는 통화가 안 될 수 있고, 상대가 내 인터넷 주소를 알 수 있어요.' : '와이파이와 휴대폰 데이터처럼 서로 다른 인터넷끼리도 통화가 되게 해요. 중계 서버는 암호로 잠긴 소리와 화면만 전해서 내용을 볼 수 없어요.',
          actBtn(p2pOnly() ? '중계 다시 쓰기' : '바로 연결만', 'btn--ghost btn--sm', async () => { setP2pOnly(!p2pOnly()); draw(); })),
        row(true, `차단한 사람 ${blockedOf(c).length}명`, '차단한 사람의 글, 전화, 파일은 오지 않아요.'), way ? row(null, way === 'direct' ? '파일을 늘 기기끼리 바로 보내요' : '파일을 늘 서버로 보내요', '보낼 때마다 고르게 되돌릴 수 있어요.', actBtn('매번 고르기', 'btn--ghost btn--sm', async () => { setFileWay(null); draw(); })) : null);
    };
    void import('../talk/passkey-login.ts').then((x) => pk.replaceChildren(x.passkeySection(c))).catch(() => {});
    const load = async () => {
      try { const all = reviewDevices(await c.devices(), c.session.deviceId ?? '', Date.now()); others = all.filter((d) => !d.current).length;
        set(devices, h('h3', {}, '로그인한 기기'), h('ul', { class: 'gd-devices' }, ...all.map((d) => h('li', {}, h('b', {}, d.current ? '이 기기' : raw(d.display_name || '이름 없는 기기')), h('small', {}, d.last_seen_ts ? time(d.last_seen_ts) : '', d.ip ? raw(` · ${d.ip}`) : ''), d.current ? null : actBtn('로그아웃', 'btn--ghost btn--sm', async () => dropOthers(c, () => void load(), { id: d.device_id, name: d.display_name || tr('이름 없는 기기') }))))));
        const seen = readLogins(c.account.get(LOGINS));
        devices.append(h('h3', {}, '최근 로그인'), seen.length ? h('ul', { class: 'gd-devices' }, ...seen.map((x) => h('li', {}, h('b', {}, raw(x.on)), h('small', {}, new Date(x.at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }))))) : h('p', { class: 'muted' }, '아직 기록이 없어요. 다음 로그인부터 남아요.'),
          h('p', { class: 'muted' }, '내가 하지 않은 로그인이 있으면 바로 비밀번호를 바꾸세요.'), actBtn('비밀번호 바꾸기·정하기', 'btn--ghost', async () => changePassword(c, () => void load()))); } catch { others = null; } draw();
    };
    const out = h('div', { role: 'status' }), file = h('input', { type: 'file', hidden: true }), url = h('input', { class: 'inp', type: 'url', 'aria-label': '검사할 주소', placeholder: 'https://' });
    file.onchange = () => { const f = file.files?.[0]; file.value = ''; if (!f) return; out.textContent = tr('검사하고 있어요'); void scanFile(f, f.name).then((r) => set(out, reportView(r, f.name)), () => { out.textContent = tr('이 파일은 읽을 수 없어요.'); }); };
    const logs = h('section', { class: 'sheet' }), drawLogs = () => { const list = readFiles(c.session.userId); set(logs, h('h2', {}, '파일 검사 기록'), h('p', { class: 'muted' }, '주고받은 파일을 검사한 결과예요. 이 기기에만 100개까지 남아요.'), list.length ? h('details', {}, h('summary', {}, tr('{0}개 보기').replace('{0}', String(list.length))), h('ul', { class: 'gd-devices' }, ...list.map((x) => h('li', {}, h('b', {}, raw(x.name)), h('small', {}, tr(x.way === 'in' ? '받음' : '보냄'), ' · ', tr(x.level === 'block' ? '막음' : x.level === 'warn' ? x.done ? '확인하고 진행' : '하지 않음' : '찾은 위험 없음'), ' · ', raw(time(x.at))))))) : h('p', {}, '아직 기록이 없어요.'), list.length ? actBtn('기록 지우기', 'btn--ghost', async () => { clearFiles(c.session.userId); drawLogs(); }) : null); };
    draw(); drawLogs(); void load();
    return h('div', { class: 'gd-page' }, h('section', { class: 'sheet gd-top' }, h('h2', {}, '보안 점검'), score, list), h('section', { class: 'sheet' }, h('h2', {}, '파일과 주소 검사'), h('p', { class: 'muted' }, '파일은 이 기기 안에서만 검사해요. 어디로도 보내지 않아요.'), file, actBtn('파일 검사하기', 'btn--block', async () => file.click()), h('div', { class: 'gd-url' }, url, actBtn('주소 검사', 'btn--ghost', async () => { const v = url.value.trim(); if (!v) return; const r = checkLink(/^[a-z]+:/i.test(v) ? v : `https://${v}`); set(out, h('div', { class: `gd-report is-${r.level}` }, h('b', {}, r.level === 'block' ? '위험해요' : r.level === 'warn' ? '조심하세요' : '위험한 점을 찾지 못했어요'), h('p', { class: 'gd-host' }, raw(r.host)), h('ul', {}, ...r.why.map((x) => h('li', {}, x))))); })), out),
      logs, h('section', { class: 'sheet' }, devices, pk, h('h3', {}, '무엇이 보호되나요'), h('ul', {}, h('li', {}, '통화와 기기끼리 바로 보내는 파일은 두 기기만 열 수 있는 암호로 보호돼요.'), h('li', {}, '비밀 대화의 글, 사진, 파일은 참여한 사람의 기기에서만 열려요. 서버도 볼 수 없어요. 새 대화에서 비밀 대화를 고르면 돼요.'), h('li', {}, '보통 대화는 서버까지 가는 길이 암호로 보호돼요.'), h('li', {}, '까까바톡은 대화로 비밀번호나 인증 번호를 묻지 않아요.')), actBtn('비밀 대화 열쇠 보관', 'btn--ghost btn--block', async () => void (await import('../talk/secret-ui.ts')).openKeybox(c))));
  };
  return talkPage('보안 점검', (c) => [box ??= build(c)]);
}
