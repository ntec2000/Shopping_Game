/** 연락처로 친구 찾기: 고른 연락처에서 까까바톡을 쓰는 사람을 보여 주고(골라서 추가), 아닌 사람은 문자로 초대한다 */
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { askApp, inApp } from '../ui/app-shell.ts';
import { copyHere, insideApp } from '../ui/install.ts';
import { blockedOf, friendsOf } from './friends.ts';
import type { RawContact } from './kit/contacts2.ts';
import { entries, MAX, readCards, type Entry } from './kit/phonebook.ts';
import type { MatrixClient } from './matrix.ts';
import { askNicks, myId } from './nick.ts';
import { actBtn, avatar, message, shortId } from './session.ts';
import { INFO, readInfo } from './terms.ts';

interface Picker { select(props: string[], opts: { multiple: boolean }): Promise<{ name?: string[]; tel?: string[] }[]> }
export const picker = () => 'ContactsManager' in window ? (navigator as unknown as { contacts?: Picker }).contacts : undefined;
const GONE = '아직 연락처로 찾을 수 없어요. 서버 준비가 끝나면 쓸 수 있어요.';

const local = (p: string) => p.startsWith('82') ? `0${p.slice(2)}`.replace(/^(\d{3})(\d+)(\d{4})$/, '$1-$2-$3') : `+${p}`;

/** 번호로 회원 찾기. hits: 까까바톡을 쓰는 사람, rest: 아닌 사람 */
export async function findKnown(c: MatrixClient, contacts: RawContact[]) {
  const all = await entries(contacts); if (!all.length) throw new Error('휴대폰 번호가 있는 연락처를 찾지 못했어요.');
  const users: Record<string, string> = {};
  for (let i = 0; i < all.length; i += 1000) { const r = await myId<{ users: Record<string, string> }>(c, { known: all.slice(i, i + 1000).map((e) => e.hash) }); if (!r) throw new Error(GONE); Object.assign(users, r.users); }
  return { hits: all.flatMap((e) => users[e.hash] ? [{ id: users[e.hash]!, e }] : []), rest: all.filter((e) => !users[e.hash]), full: all.length === MAX };
}
/** 내 번호로 나를 찾게 켜고 끄기 */
export async function setFindable(c: MatrixClient, on: boolean): Promise<boolean> {
  const { name, phone } = readInfo(c.account.get(INFO)), x = await myId<{ on: boolean }>(c, { findable: on ? { name, phone } : false });
  if (!x) throw new Error(GONE); return x.on;
}

/** go: 열자마자 휴대폰의 연락처 고르기 창을 띄운다 */
export function openPhonebook(c: MatrixClient, go = false, synced = () => {}) {
  const me = c.session.userId, result = h('div', { class: 'pb-out', 'aria-live': 'polite' });
  const file = h('input', { type: 'file', accept: '.vcf,text/vcard,text/x-vcard', hidden: true }), one = h('input', { class: 'inp', type: 'tel', maxlength: 20, autocomplete: 'off', placeholder: '010-0000-0000' });
  const on = h('input', { type: 'checkbox', disabled: true });
  void myId<{ on: boolean }>(c, { findable: null }).then((x) => { on.checked = on.defaultChecked = !!x?.on; on.disabled = !x; }, () => {});
  on.addEventListener('change', () => { const want = on.checked; on.disabled = true;
    void setFindable(c, want).then((x) => { on.checked = x; toast(x ? '이제 내 번호를 아는 사람이 나를 찾을 수 있어요.' : '이제 번호로 나를 찾을 수 없어요.'); })
      .catch((e) => { on.checked = !want; toast(message(e), 'err'); }).finally(() => { on.disabled = false; }); });

  const show = (found: { id: string; name: string }[], rest: Entry[], already: number) => {
    const text = h('textarea', { class: 'inp', rows: 3, maxlength: 300, 'aria-label': '초대하는 글' }); const sync0 = import('./phone-sync.ts'); void sync0.then((x) => { void x.prepInvite(c).catch(() => {}); return x.inviteText(); }).then((t) => { if (!text.value) text.value = text.defaultValue = t; }); let sent: typeof import('./phone-sync.ts') | null = null; void sync0.then((x) => { sent = x; draw(); });
    const list = h('ul', { class: 'talk-list talk-people' }), q = h('input', { class: 'inp', type: 'search', 'aria-label': '초대할 사람 찾기', placeholder: '이름이나 전화번호' });
    const draw = () => { const v = q.value.trim(), hit = rest.filter((e) => !v || e.name.includes(v) || local(e.phone).replace(/\D/g, '').includes(v.replace(/\D/g, '') || '-'));
      set(list, ...hit.slice(0, 200).map((e) => { const send = async () => (await sync0).sendInvite(c, e.name || local(e.phone), e.phone, text.value.trim() || tr('까까바톡에서 친구해요!'), draw); const a = sent?.wasSent(c, e.phone) ? sent.sentMark(() => void send()) : actBtn('초대', 'btn--ghost btn--sm', send);
        return h('li', {}, h('div', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, raw(e.name || local(e.phone))), h('small', {}, raw(local(e.phone)))), a)); }), hit.length > 200 ? h('li', { class: 'muted' }, '200명까지 보여요. 이름으로 찾아 주세요.') : null); };
    q.addEventListener('input', draw); draw();
    const sync = import('./phone-sync.ts'), again = () => void sync.then((x) => show(x.contactFriends(c), rest, already + 1));
    set(result, found.length ? h('section', {}, h('h3', {}, `연락처에 있는 회원 ${found.length}명`), found.length > 1 ? actBtn('모두 친구로 추가', 'btn--block', async () => { await (await sync).addContacts(c, found.map((x) => x.id)); toast(tr('{0}명을 친구로 추가했어요.').replace('{0}', String(found.length))); again(); }) : null,
      h('ul', { class: 'talk-list talk-people' }, ...found.map(({ id, name }) => h('li', {}, h('div', { class: 'talk-row' }, avatar(name || shortId(id, me), undefined, id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name || shortId(id, me))), h('small', {}, raw(shortId(id, me)), ' · 번호 확인 안 됨')), actBtn('추가', 'btn--sm', async () => { await (await sync).addContacts(c, [id]); toast('친구로 추가했어요.'); again(); }))))),
      h('p', { class: 'muted' }, '번호가 본인 것인지는 아직 문자로 확인하지 않아요. 돈이나 개인정보를 말하기 전에 본인인지 확인해 주세요.')) : h('p', {}, already ? '새로 추가할 친구가 없어요.' : '찾은 사람이 없어요. 번호로 찾기를 켠 사람만 보여요.'),
      already ? h('p', { class: 'muted' }, `이미 친구 ${already}명`) : null,
      rest.length ? h('section', {}, h('h3', {}, `초대할 수 있는 사람 ${rest.length}명`), rest.length > 10 ? q : null, list, h('details', { class: 'k-part' }, h('summary', {}, '초대하는 글 고치기'), h('label', { class: 'field' }, '초대하는 글', text), h('p', { class: 'muted' }, '보낼 때마다 그 사람만 쓰는 가입 링크(7일)를 글 끝에 붙여요. 그 링크로 가입하면 서로 친구가 돼요.'))) : null);
    result.scrollIntoView({ block: 'nearest' });
  };
  const run = async (contacts: RawContact[]) => {
    const known = await findKnown(c, contacts), mine = friendsOf(c).friends, blocked = blockedOf(c), hits = known.hits.filter((x) => x.id !== me && !blocked.includes(x.id));
    await askNicks(hits.map((x) => x.id));
    const x = await import('./phone-sync.ts'); await x.keepHits(c, hits, contacts.length === 1 ? undefined : [...known.hits.map((y) => y.e), ...known.rest]); // 고른 연락처는 이 기기 안에 잠가 두고 친구 탭에 남긴다
    synced(); show(x.contactFriends(c), known.rest, hits.filter((y) => mine[y.id]).length);
    const only = contacts.length === 1 && !hits.length ? known.rest[0] : undefined; // 한 사람만 골랐고 회원이 아니면 바로 공유 창(브라우저가 막으면 그 사람 이름의 큰 보내기 단추)
    if (only) { await x.prepInvite(c).catch(() => {}); x.sendInvite(c, only.name || local(only.phone), only.phone, (await x.inviteText()) || tr('까까바톡에서 친구해요!'), () => {}); }
    if (known.full) toast('연락처는 한 번에 3,000명까지 찾아요.');
  };
  const p = picker();
  const pick = inApp() ? actBtn('연락처 모두 불러오기', 'btn--block', async () => { const got = await askApp({ do: 'contacts', ask: true }); if (got.denied) throw new Error('연락처 권한이 꺼져 있어요. 휴대폰 설정의 까까바톡에서 켤 수 있어요.'); await run((got.contacts ?? []) as RawContact[]); })
    : p ? actBtn('휴대폰 연락처에서 고르기', 'btn--block', async () => { const got = await p.select(['name', 'tel'], { multiple: true }); if (got.length) await run(got.map((x) => ({ name: x.name?.[0], phones: x.tel }))); }) : null;
  const load = actBtn('연락처 파일에서 불러오기 (.vcf)', p || inApp() ? 'btn--ghost btn--block' : 'btn--block', async () => {
    const f = await new Promise<File | undefined>((ok) => { file.value = ''; file.onchange = () => ok(file.files?.[0]); file.oncancel = () => ok(undefined); file.click(); }); if (!f) return;
    if (f.size > 50_000_000) throw new Error('파일이 너무 커요. 사진을 빼고 내보내 주세요.'); await run(readCards(await f.text())); });
  // 카카오톡 같은 앱 안의 화면은 연락처를 열 수 없다
  const samsung = /SamsungBrowser/i.test(navigator.userAgent) && !inApp();
  const kakao = /KAKAOTALK/i.test(navigator.userAgent), out = h('div', { class: 'talk-care', role: 'note' }, h('p', {}, '지금은 다른 앱 안에서 열린 화면이라 연락처를 열 수 없어요. 크롬에서 열면 연락처를 한 번에 고를 수 있어요. 크롬에서는 처음 한 번 다시 로그인해 주세요.'),
    actBtn(kakao ? '크롬에서 열기' : '주소 복사', 'btn--block', async () => { if (kakao) location.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`; else await copyHere(); }));
  const auto = h('input', { type: 'checkbox', disabled: true }), syncRow = inApp() || localStorage.getItem(`kkb-sync:${me}`) ? h('label', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, '연락처 맞추기 (하루 한 번)'), h('small', {}, inApp() ? '앱을 열 때 하루 한 번, 연락처에 있는 회원을 추천 친구에 보여요.' : '한 번 고른 연락처로 하루 한 번 새 회원을 찾아요. 끄면 이 기기에 둔 연락처를 지워요.')), auto) : null;
  if (syncRow) void import('./phone-sync.ts').then((x) => { auto.checked = auto.defaultChecked = x.syncOn(c); auto.disabled = false;
    auto.addEventListener('change', () => { const want = auto.checked; if (want && !inApp()) { auto.checked = false; pick?.click(); return; } auto.disabled = true; void x.turnSync(c, want).catch((e) => { auto.checked = !want; toast(message(e), 'err'); }).finally(() => { auto.disabled = false; }); }); });
  openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '연락처로 친구 찾기'),
    h('p', { class: 'muted' }, '고른 연락처의 전화번호를 알아볼 수 없게 바꿔서 보내고, 비교한 뒤 서버에 남기지 않아요. 이름은 보내지 않아요. 다시 고르지 않아도 되게, 바꾼 값과 이름만 이 기기에 두고 하루 한 번 새 회원을 찾아요. 단추를 누르면 이 내용에 동의하는 것으로 볼게요.'),
    p && !inApp() ? h('p', {}, '연락처 창이 열리면 위쪽의 [모두 선택]을 누르고 완료를 눌러 주세요.') : null, pick, insideApp() ? out : null, samsung ? h('div', { class: 'talk-care', role: 'note' }, h('p', {}, '삼성 인터넷에서는 연락처 창이 열리지 않을 수 있어요. 크롬에서 열면 연락처를 한 번에 고를 수 있어요. 크롬에서는 처음 한 번 다시 로그인해 주세요.'), h('a', { class: 'btn btn--block', href: `intent://${location.host}${location.pathname}${location.hash}#Intent;scheme=https;package=com.android.chrome;end` }, '크롬에서 열기')) : null, load, file, p || inApp() ? null : h('p', { class: 'muted' }, '아이폰은 연락처 앱의 목록에서 보내기(내보내기)로 파일을 만들 수 있어요. 안드로이드 크롬에서는 연락처를 바로 고를 수 있어요.'),
    h('label', { class: 'field' }, '전화번호 하나로 찾기', one), actBtn('찾기', 'btn--ghost btn--block', () => run([{ phones: [one.value] }])),
    syncRow, h('label', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, '내 번호로 나를 찾게 하기'), h('small', {}, '내 번호를 아는 사람이 나를 친구로 추가할 수 있어요. 언제든 끌 수 있어요.')), on),
    result), { label: '연락처로 친구 찾기' });
  if (go) pick?.click();
}
