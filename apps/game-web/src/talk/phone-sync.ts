/** 연락처에 있는 까까바톡 회원을 '추천 친구'에 올린다. 바로 친구로 넣지 않고, 사람이 골라서 추가한다.
 *  앱: 하루 한 번 휴대폰 연락처와 맞춘다. 웹: 한 번 고른 연락처를 이 기기 안에 잠가 두고(kit/vault) 하루 한 번 바꾼 값(해시)으로 다시 확인한다 */
import { acts, h, raw, set, toast, tr } from '../ui/dom.ts';
import { lucide } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { askApp, inApp } from '../ui/app-shell.ts';
import { befriend, blockedOf, friendsOf, saveFriends } from './friends.ts';
import { addFriend, rename } from './kit/contacts.ts';
import type { RawContact } from './kit/contacts2.ts';
import { due, readSync, type SyncState } from './kit/phone-sync.ts';
import { smsLink, type Entry } from './kit/phonebook.ts';
import { vaultDrop, vaultLoad, vaultSave } from './kit/vault.ts';
import type { MatrixClient } from './matrix.ts';
import { myId } from './nick.ts';
import { findKnown, setFindable } from './phonebook.ts';
import { namesOn, syncedNow } from './own-data.ts';
import { actBtn, avatar, message, paint } from './session.ts';

/** 초대 글(링크 빼고): 쇼핑을 연결했으면 포인트 초대 코드도 */
let shopCode: Promise<string> | null = null;
export async function inviteText(): Promise<string> {
  shopCode ??= import('../api/index.ts').then((x) => x.api.invite()).then((v) => v.code, () => '');
  const code = await shopCode;
  return `${tr('까까바톡에서 친구해요!')}${code ? ` ${tr('쇼핑 초대 코드')}: ${code}` : ''}`;
}
/** 가입 링크는 한 개만 미리 만들어 둔다(누르자마자 공유 창이 열리게). 보내면 다음 것을 만들고, 안 보내면 다음 사람에게 그대로 쓴다: 안 쓴 코드가 쌓이지 않는다 */
let ready: { me: string; link: string } | null = null, making: Promise<void> | null = null;
export function prepInvite(c: MatrixClient): Promise<void> {
  if (ready?.me === c.session.userId) return Promise.resolve();
  return making ??= import('./invite.ts').then((x) => x.onceLink(c)).then((link) => { ready = { me: c.session.userId, link }; }).finally(() => { making = null; });
}
const usedLink = (c: MatrixClient) => { ready = null; void prepInvite(c); };
const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
/** 초대를 보낸 번호: 앱을 다시 열어도 '보냈어요'. 번호 대신 짧은 표시값만 이 기기에 둔다(서버에 보내지 않음) */
const sentKey = (c: MatrixClient) => `kkb-sent:${c.session.userId}`;
const tag = (p: string) => { let x = 0x811c9dc5; for (const ch of p.replace(/\D/g, '')) x = Math.imul(x ^ ch.charCodeAt(0), 0x1000193) >>> 0; return x.toString(36); };
const sentList = (c: MatrixClient): string[] => { try { const v = JSON.parse(localStorage.getItem(sentKey(c)) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } };
export const wasSent = (c: MatrixClient, phone: string) => sentList(c).includes(tag(phone));
const markSent = (c: MatrixClient, phone: string) => { try { localStorage.setItem(sentKey(c), JSON.stringify([...new Set([...sentList(c), tag(phone)])].slice(-500))); } catch { /* 저장 공간이 없으면 이번 화면에서만 */ } };
/** 보낸 사람 줄 끝: '보냈어요'와 다시 보내기 */
export const sentMark = (again: () => void) => h('span', { class: 'pb-sent' }, h('span', { class: 'muted' }, '보냈어요'), h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: again }, '다시'));

/** 한 사람에게 초대: 휴대폰 공유 창을 바로 열어 메신저·SNS를 고른다. 공유 창이 없거나 링크가 아직이면 작은 창(공유하기, 글 복사, 문자는 아래 작게). 마지막 '보내기'는 사람이 누른다 */
export function sendInvite(c: MatrixClient, who: string, phone: string, text: string, sent: () => void) {
  const full = () => `${text} ${ready!.link}`, ok = () => { markSent(c, phone); sent(); usedLink(c); };
  if (ready?.me === c.session.userId && typeof navigator.share === 'function') {
    navigator.share({ text: full() }).then(ok, (e: unknown) => { if (!isAbort(e)) sheet(); }); return;
  }
  sheet();
  function sheet() {
    const share = actBtn(tr('{0}님에게 보내기').replace('{0}', who), 'btn--block pb-send', async () => { try { await navigator.share({ text: full() }); ok(); m.close(); } catch (e) { if (!isAbort(e)) throw e; } });
    const copy = actBtn('글 복사', typeof navigator.share === 'function' ? 'btn--ghost btn--sm' : 'btn--block', async () => { await navigator.clipboard.writeText(full()); toast('초대 글을 복사했어요.'); ok(); });
    const sms = h('a', { class: 'pb-sms', href: '#' }, '문자로 보내기'); sms.addEventListener('click', (e) => { if (!ready) { e.preventDefault(); return; } sms.href = smsLink(phone, full()); ok(); m.close(); });
    const wait = h('p', { class: 'muted', 'aria-live': 'polite' }, '초대 링크를 만들고 있어요.');
    share.disabled = copy.disabled = true; if (typeof navigator.share !== 'function') share.hidden = true;
    const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, raw(tr('{0}님 초대').replace('{0}', who))), wait, acts(share, copy),
      h('p', { class: 'muted' }, '고른 앱에서 받는 사람을 확인하고 직접 보내 주세요. 링크는 이 사람만 7일 동안 쓸 수 있어요.'), h('small', {}, sms)), { label: '초대' });
    void prepInvite(c).then(() => { share.disabled = copy.disabled = false; wait.textContent = tr('준비됐어요. 보낼 앱을 골라 주세요.'); }, () => { wait.textContent = tr('잠시 후 다시 시도해 주세요.'); });
  }
}

/** hits: 찾은 회원 → 연락처 이름. web: 웹에서 고른 연락처를 보관함에 두었다 */
type State = SyncState & { hits?: Record<string, string>; web?: boolean };
/** 보관함의 연락처: 바꾼 값, 이름, 번호, 회원이면 아이디 */
export interface BookRow { h: string; n: string; p: string; id?: string }
export const syncKey = (me: string) => `kkb-sync:${me}`;
const bookKey = (c: MatrixClient) => `book:${c.session.userId}`;
const load = (c: MatrixClient): State | null => { try { const raw = localStorage.getItem(syncKey(c.session.userId)), s = readSync(raw); if (!s) return null; const x = JSON.parse(raw!) as State; return { ...s, web: x.web === true, hits: x.hits && typeof x.hits === 'object' ? x.hits : {} }; } catch { return null; } };
/** 친구 탭에 남겨 두는 연락처 목록 */
export const bookRows = async (c: MatrixClient) => (await vaultLoad<{ list?: BookRow[] }>(bookKey(c)))?.list ?? [];
const store = (c: MatrixClient, s: State) => { try { localStorage.setItem(syncKey(c.session.userId), JSON.stringify(s)); } catch { /* 저장 공간이 꽉 차면 다음에 다시 찾는다 */ } };
export const syncOn = (c: MatrixClient) => load(c)?.on === true;

/** 연락처에서 찾았고 아직 친구가 아닌 사람 */
export function contactFriends(c: MatrixClient): { id: string; name: string }[] {
  const s = load(c), d = friendsOf(c), blocked = new Set(blockedOf(c)), skip = new Set(d.skip ?? []);
  return Object.entries(s?.hits ?? {}).filter(([id]) => id !== c.session.userId && !d.friends[id] && !blocked.has(id) && !skip.has(id)).map(([id, name]) => ({ id, name }));
}
/** 찾은 사람을 기억한다. 새로 찾은 사람 수 */
export async function keepHits(c: MatrixClient, hits: readonly { id: string; e: Pick<Entry, 'name' | 'hash'> }[], all?: readonly Entry[]): Promise<number> {
  const old = load(c) ?? { on: true, at: 0, seen: [] }, was = old.hits ?? {}, next: Record<string, string> = { ...was };
  for (const { id, e } of hits) next[id] = (e.name || was[id] || '').slice(0, 40);
  if (all) { const ids = new Map(hits.map((x) => [x.e.hash, x.id])); await vaultSave(bookKey(c), { list: all.slice(0, 3000).map((e): BookRow => ({ h: e.hash, n: e.name.slice(0, 40), p: e.phone, ...(ids.has(e.hash) && { id: ids.get(e.hash) }) })) }).catch(() => {}); } // 못 저장하면 목록만 안 남는다
  store(c, { ...old, on: true, at: Date.now(), hits: next, ...(all && { web: !inApp() }) });
  syncedNow(c.session.userId); dispatchEvent(new Event('kkb-book')); paint(); // 채팅 탭의 친구 숫자도 고친다
  const before = new Set(Object.keys(was)); return contactFriends(c).filter((x) => !before.has(x.id)).length;
}
/** 고른 사람을 친구로 (연락처 이름을 쓰기로 했으면 그 이름으로) */
export async function addContacts(c: MatrixClient, ids: readonly string[]) {
  const names = load(c)?.hits ?? {}; let d = friendsOf(c);
  if (ids.length === 1) { await befriend(c, ids[0]!); d = friendsOf(c); }
  else for (const id of ids) d = addFriend(d, id, Date.now());
  for (const id of ids) if (names[id] && namesOn()) d = rename(d, id, names[id]!);
  await saveFriends(c, d); paint();
}
const found = (n: number) => toast(n ? tr('연락처에서 {0}명을 찾았어요. 추천 친구에서 추가해 주세요.').replace('{0}', String(n)) : '새로 찾은 사람이 없어요.');

/** 앱: 휴대폰 연락처를 받아 다시 찾는다. ask: 권한이 없으면 휴대폰이 물어보게 */
export async function syncNow(c: MatrixClient, ask: boolean): Promise<number> {
  const got = await askApp({ do: 'contacts', ask }); if (got.denied) throw new Error('연락처 권한이 꺼져 있어요. 휴대폰 설정의 까까바톡에서 켤 수 있어요.');
  const k = await findKnown(c, (got.contacts ?? []) as RawContact[]); return keepHits(c, k.hits, [...k.hits.map((x) => x.e), ...k.rest]);
}
/** 웹: 이 기기에 둔 바꾼 값으로 다시 찾는다 */
async function recheck(c: MatrixClient): Promise<number> {
  const rows = await bookRows(c), users: Record<string, string> = {}; if (!rows.length) return 0;
  for (let i = 0; i < rows.length; i += 1000) { const r = await myId<{ users: Record<string, string> }>(c, { known: rows.slice(i, i + 1000).map((k) => k.h) }); if (!r) return 0; Object.assign(users, r.users); }
  const all = rows.map((k): Entry => ({ hash: k.h, name: k.n, phone: k.p }));
  return keepHits(c, all.flatMap((e) => users[e.hash] ? [{ id: users[e.hash]!, e }] : []), all);
}
export async function turnSync(c: MatrixClient, on: boolean) {
  if (on) { found(await syncNow(c, true)); return; }
  store(c, { ...(load(c) ?? { at: 0, seen: [] }), on: false, web: false, hits: {} }); await vaultDrop(bookKey(c)); toast('연락처 맞추기를 껐어요. 이 기기에 둔 연락처도 지웠어요.');
}

let ran = '';
/** 앱을 열 때마다 부른다. 앱에서 처음이면 동의를 묻고, 켰으면 하루 한 번 조용히 맞춘다. 웹은 고른 적이 있을 때만 */
export function startSync(c: MatrixClient) {
  if (!c.ready || ran === c.session.userId || document.querySelector('[role=dialog]')) return;
  ran = c.session.userId; const s = load(c);
  if (s) { if (due(s, Date.now())) void (inApp() && !s.web ? syncNow(c, false) : recheck(c)).then((n) => { if (n) found(n); }).catch(() => {}); return; } // 못 하면 다음에 열 때 다시
  if (!inApp()) return;
  const find = h('input', { type: 'checkbox' });
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '연락처에 있는 친구 찾기'),
    h('p', {}, '휴대폰 연락처에 있는 까까바톡 회원을 추천 친구에 보여 드려요. 앱을 열 때 하루 한 번 새로 맞춰요.'),
    h('p', { class: 'muted' }, '연락처의 전화번호를 알아볼 수 없게 바꿔서 보내고, 비교한 뒤 서버에 남기지 않아요. 이름은 보내지 않아요. 동의하지 않아도 톡을 그대로 쓸 수 있고, 언제든 끌 수 있어요.'),
    h('label', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, '내 번호로 나를 찾게 하기 (선택)'), h('small', {}, '켜면 내 번호를 저장한 사람의 추천 친구에 내가 나와요.')), find),
    acts(actBtn('동의하고 시작하기', 'btn--block', async () => { const n = await syncNow(c, true); let sad = ''; if (find.checked) await setFindable(c, true).catch((e) => { sad = message(e); }); m.close(); if (sad) toast(sad, 'err'); else found(n); }),
    actBtn('나중에', 'btn--ghost btn--block', async () => { store(c, { on: false, at: 0, seen: [] }); m.close(); }))), { label: '연락처에 있는 친구 찾기' });
}

const local = (p: string) => p.startsWith('82') ? `0${p.slice(2)}`.replace(/^(\d{3})(\d+)(\d{4})$/, '$1-$2-$3') : `+${p}`;
/** 친구 탭 안의 내 연락처: 맞추기 전에는 큰 단추 하나, 맞춘 뒤에는 회원은 '추가', 아닌 사람은 '초대'. 닫아도 남는다 */
export function bookSection(c: MatrixClient, pick: () => void): HTMLElement {
  const box = h('div', { class: 'k-book' }), q = h('input', { class: 'inp', type: 'search', 'aria-label': '연락처에서 찾기', placeholder: '이름이나 번호로 찾기' });
  let rows: BookRow[] | null = null, text = '';
  void inviteText().then((t) => { text = t; }); void prepInvite(c).catch(() => {});
  const draw = () => {
    if (!rows?.length) { set(box, h('button', { class: 'talk-row', type: 'button', onclick: pick }, h('span', { class: 'talk-short' }, lucide('contact')), h('span', { class: 'talk-row__t' }, h('b', {}, '내 연락처에서 친구 찾기'), h('small', {}, '번호는 알아볼 수 없게 바꿔 비교하고 서버에 남기지 않아요')))); return; }
    const d = friendsOf(c), blocked = new Set(blockedOf(c)), v = q.value.trim(), digits = v.replace(/\D/g, '');
    const hit = (r: BookRow) => !v || r.n.includes(v) || !!digits && r.p.includes(digits.replace(/^0/, ''));
    const mates = rows.filter((r) => r.id && r.id !== c.session.userId && !d.friends[r.id] && !blocked.has(r.id) && hit(r)), rest = rows.filter((r) => !r.id && hit(r));
    const line = (r: BookRow, act: HTMLElement) => { const li = h('li', { class: 'talk-row' }, avatar(r.n || local(r.p), undefined, r.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(r.n || local(r.p))), h('small', {}, r.id ? '까까바톡 회원이에요' : raw(local(r.p)))), act);
      if (!r.id && act instanceof HTMLButtonElement) li.addEventListener('click', (e) => { if (e.target !== act) act.click(); }); // 이름을 눌러도 초대
      return li; };
    set(box, h('details', { class: 'k-part', open: true }, h('summary', {}, tr('내 연락처 {0}명').replace('{0}', String(rows.length))), q,
      mates.length > 1 ? actBtn(tr('회원 {0}명 모두 친구로 추가').replace('{0}', String(mates.length)), 'btn--block', async () => { await addContacts(c, mates.map((r) => r.id!)); toast('친구로 추가했어요.'); draw(); }) : null,
      h('ul', { class: 'talk-list' }, ...mates.map((r) => line(r, actBtn('추가', 'btn--sm', async () => { await addContacts(c, [r.id!]); toast('친구로 추가했어요.'); draw(); }))),
        ...rest.slice(0, 100).map((r) => { const send = () => sendInvite(c, r.n || local(r.p), r.p, text || tr('까까바톡에서 친구해요!'), draw); return line(r, wasSent(c, r.p) ? sentMark(send) : h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: send }, '초대')); })),
      rest.length > 100 ? h('p', { class: 'muted' }, '초대할 사람은 100명까지 보여요. 이름으로 찾아 주세요.') : null,
      actBtn('연락처 다시 맞추기', 'btn--ghost btn--sm', async () => pick())));
  };
  q.addEventListener('input', draw);
  const reload = () => void bookRows(c).then((r) => { rows = r; draw(); });
  addEventListener('kkb-book', reload); reload();
  return box;
}
