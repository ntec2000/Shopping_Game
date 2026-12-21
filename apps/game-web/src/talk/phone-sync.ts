/** 안드로이드 앱: 휴대폰 연락처에 있는 까까바톡 회원을 자동으로 친구로 더한다. 동의한 사람만, 하루 한 번 */
import { h, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { askApp, inApp } from '../ui/app-shell.ts';
import { blockedOf, friendsOf, saveFriends } from './friends.ts';
import { addFriend, rename } from './kit/contacts.ts';
import type { RawContact } from './kit/contacts2.ts';
import { due, readSync, toAdd, type SyncState } from './kit/phone-sync.ts';
import type { MatrixClient } from './matrix.ts';
import { findKnown, setFindable } from './phonebook.ts';
import { namesOn, syncedNow } from './own-data.ts';
import { actBtn, message, paint } from './session.ts';

const key = (c: MatrixClient) => `kkb-sync:${c.session.userId}`;
const load = (c: MatrixClient) => { try { return readSync(localStorage.getItem(key(c))); } catch { return null; } };
const store = (c: MatrixClient, s: SyncState) => localStorage.setItem(key(c), JSON.stringify(s));
export const syncOn = (c: MatrixClient) => load(c)?.on === true;

/** ask: 권한이 없으면 휴대폰이 물어보게 한다. 더한 사람 수 */
export async function syncNow(c: MatrixClient, ask: boolean): Promise<number> {
  const got = await askApp({ do: 'contacts', ask }); if (got.denied) throw new Error('연락처 권한이 꺼져 있어요. 휴대폰 설정의 까까바톡에서 켤 수 있어요.');
  const { hits } = await findKnown(c, (got.contacts ?? []) as RawContact[]), old = load(c) ?? { on: true, at: 0, seen: [] };
  let d = friendsOf(c); const add = toAdd(hits, c.session.userId, d.friends, blockedOf(c), old.seen);
  for (const { id, e } of add) { d = addFriend(d, id, Date.now()); if (e.name && namesOn()) d = rename(d, id, e.name); }
  if (add.length) { await saveFriends(c, d); paint(); }
  store(c, { on: true, at: Date.now(), seen: [...new Set([...old.seen, ...hits.map((x) => x.id)])] });
  syncedNow(c.session.userId); return add.length;
}
const done = (n: number) => toast(n ? tr('연락처에서 {0}명을 친구로 추가했어요.').replace('{0}', String(n)) : '새로 추가할 친구가 없어요.');
export async function turnSync(c: MatrixClient, on: boolean) {
  if (on) { done(await syncNow(c, true)); return; }
  store(c, { ...(load(c) ?? { at: 0, seen: [] }), on: false }); toast('연락처 자동 동기화를 껐어요.');
}

let ran = '';
/** 앱을 열 때마다 부른다. 처음이면 동의를 묻고, 켰으면 하루 한 번 조용히 맞춘다 */
export function startSync(c: MatrixClient) {
  if (!inApp() || !c.ready || ran === c.session.userId || document.querySelector('[role=dialog]')) return;
  ran = c.session.userId; const s = load(c);
  if (s) { if (due(s, Date.now())) void syncNow(c, false).then((n) => { if (n) done(n); }).catch(() => {}); return; } // 못 하면 다음에 열 때 다시
  const find = h('input', { type: 'checkbox' });
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '연락처로 친구 자동 추가'),
    h('p', {}, '휴대폰 연락처에 있는 까까바톡 회원을 자동으로 친구 목록에 넣어 드려요. 앱을 열 때 하루 한 번 새로 맞춰요.'),
    h('p', { class: 'muted' }, '연락처의 전화번호를 알아볼 수 없게 바꿔서 보내고, 비교한 뒤 서버에 남기지 않아요. 이름은 보내지 않아요. 동의하지 않아도 톡을 그대로 쓸 수 있고, 언제든 끌 수 있어요.'),
    h('label', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, '내 번호로 나를 찾게 하기 (선택)'), h('small', {}, '켜면 내 번호를 저장한 사람의 친구 목록에도 내가 나와요.')), find),
    actBtn('동의하고 시작하기', 'btn--block', async () => { const n = await syncNow(c, true); let sad = ''; if (find.checked) await setFindable(c, true).catch((e) => { sad = message(e); }); m.close(); if (sad) toast(sad, 'err'); else done(n); }),
    actBtn('나중에', 'btn--ghost btn--block', async () => { store(c, { on: false, at: 0, seen: [] }); m.close(); })), { label: '연락처로 친구 자동 추가' });
}
