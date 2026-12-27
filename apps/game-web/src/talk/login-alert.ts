import { acts, h, locale, raw, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { browserId, deviceLabel, loginKey, LOGINS, readLogins, readSeen, strangeLogins, type SeenLogins } from './kit/secure.ts';
import type { MatrixClient } from './matrix.ts';

const MANY = 5; // 이만큼 틀리면 알린다
/** 비밀번호가 틀린 횟수. GET은 보기만 한다: 옛 서버는 405로 거절해 다른 기기를 건드리지 않는다. 없으면 0 */
async function fails(token: string): Promise<{ n: number; at: number }> {
  const r = await fetch('/talk-api/one-device.php', { redirect: 'error', cache: 'no-store', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
  const v = r.ok ? await r.json() as { fails?: unknown; failAt?: unknown } : {};
  return typeof v.fails === 'number' && typeof v.failAt === 'number' ? { n: v.fails, at: v.failAt } : { n: 0, at: 0 };
}
/** 앱을 열 때 한 번: 처음 보는 기기의 로그인이나 여러 번 틀린 비밀번호가 있으면 물어본다 */
export async function checkLogins(c: MatrixClient) {
  const key = `kkb-login-seen:${c.session.userId}`, mine = { on: deviceLabel(navigator.userAgent), by: browserId() }, list = readLogins(c.account.get(LOGINS)), last = Math.max(0, ...list.map((x) => x.at));
  const save = (v: SeenLogins) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 저장하지 못하면 다음에 또 묻는다 */ } };
  let seen = readSeen(localStorage.getItem(key));
  if (!seen) save(seen = { at: last, on: list.map(loginKey), fail: 0 }); // 이 기기에서 처음이면 지금까지의 기록을 기준으로 삼는다
  const odd = strangeLogins(list, seen, mine), bad = await fails(c.session.token).catch(() => ({ n: 0, at: 0 })), many = bad.n >= MANY && bad.at > seen.fail;
  if (!odd.length && !many) return;
  while (document.querySelector('.mdl')) await new Promise((r) => setTimeout(r, 3000)); // 다른 창을 닫은 뒤에
  if (!c.ready || !document.body) return;
  const time = (at: number) => new Date(at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }), was = seen;
  const done = (known: boolean) => { save({ at: Math.max(was.at, last), on: known ? [...new Set([...was.on, ...odd.map(loginKey)])].slice(-20) : was.on, fail: many ? bad.at : was.fail }); m.close(); };
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '내가 한 로그인이 맞나요?'),
    odd.length ? h('p', {}, '처음 보는 기기에서 내 계정에 로그인했어요.') : null,
    odd.length ? h('ul', { class: 'gd-devices' }, ...odd.map((x) => h('li', {}, h('b', {}, raw(x.on)), h('small', {}, raw(time(x.at)))))) : null,
    many ? h('p', {}, raw(tr('비밀번호가 {0}번 틀렸어요. 마지막은 {1}이에요.').replace('{0}', String(bad.n)).replace('{1}', time(bad.at)))) : null,
    h('p', { class: 'muted' }, '내가 아니면 비밀번호를 바로 바꾸세요. 까까바톡은 비밀번호나 인증 번호를 묻지 않아요.'),
    acts(h('button', { class: 'btn btn--primary btn--block', type: 'button', onclick: () => { done(false); location.hash = '#/security'; } }, '내가 아니에요. 비밀번호 바꾸기'),
    h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => done(true) }, '내가 했어요'))), { label: '로그인 확인' });
}
