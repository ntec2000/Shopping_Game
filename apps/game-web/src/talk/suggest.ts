/** 추천 친구: 가게 톡 줄, 같은 모임·단톡 사람 추천(바로 추가, 추천에서 숨기기), 숨기거나 지운 친구 다시 추가, 나를 추천에 보이기 */
import './settings.css';
import { h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { setFlag, skipSuggest } from './kit/contacts.ts';
import { befriend, blockedOf, friendsOf, saveFriends } from './friends.ts';
import { maybeFriends } from './people-more.ts';
import { savePublicProfile } from './profile-extra-data.ts';
import { others, type MatrixClient } from './matrix.ts';
import { actBtn, avatar, client, message } from './session.ts';
import { addContacts, contactFriends } from './phone-sync.ts';
import { invited, syncInvites } from './invited.ts';
import { openPerson } from './people.ts';

/** 사진과 이름을 누르면 프로필(친구가 아니어도 누군지 보게) */
const who = (c: MatrixClient, id: string, name: string, face: string | undefined, why: string) => h('button', { class: 'sg-who', type: 'button', 'aria-label': `${name} 프로필 보기`, onclick: (e: Event) => { const sheet = (e.currentTarget as HTMLElement).closest('.mdl'); if (!sheet) { openPerson(c, id, name, face); return; } const at = location.hash; (sheet.querySelector('.mdl__x') as HTMLButtonElement | null)?.click(); openPerson(c, id, name, face, () => { if (location.hash === at && !document.querySelector('.mdl:not(.is-out)')) openSuggest(c); }); } }, avatar(name, face, id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, why)));

/** 남이 '나를 추천에 보이기'를 끈 표시(공개 프로필). 없으면 보인다 */
export const noSuggest = (extra: unknown) => !!extra && typeof extra === 'object' && (extra as { nosuggest?: unknown }).nosuggest === true;

const api = (c: MatrixClient, path: string, body?: unknown) => fetch(`/talk-api/${path}`, { method: body ? 'POST' : 'GET', redirect: 'error', headers: { Authorization: `Bearer ${c.session.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
const ids = (v: unknown, key: string) => { const a = (v as Record<string, unknown> | null)?.[key]; return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : null; };

const ALL = '가입한 회원이 추천 친구에서 나를 볼 수 있어요. 사진, 이름, 추천한 까닭만 보이고 전화번호와 아이디는 보이지 않아요.';
const nameOf = (c: MatrixClient, id: string) => c.profile(id).then((p) => ({ name: p.name || '까까바톡 회원', avatar: p.avatar }), () => ({ name: '까까바톡 회원', avatar: undefined as string | undefined }));
type Person = { id: string; name: string; avatar?: string; joined?: number };
/** 공개를 켠 가입 회원을 20명씩(서버가 사진·이름만 준다). 서버가 없거나 실패하면 빈 목록 */
export const members = async (c: MatrixClient, from = 0): Promise<{ people: Person[]; next: number | null }> => {
  const r = await api(c, `members.php?from=${from}`).catch(() => null), v = r?.ok ? await r.json().catch(() => null) as { people?: unknown; next?: unknown } | null : null;
  const people = Array.isArray(v?.people) ? (v.people as Record<string, unknown>[]).filter((x) => typeof x?.id === 'string').map((x) => ({ id: x.id as string, name: typeof x.name === 'string' && x.name ? x.name : '까까바톡 회원', avatar: typeof x.avatar === 'string' ? x.avatar : undefined, joined: typeof x.joined === 'number' ? x.joined : 0 })) : [];
  return { people, next: typeof v?.next === 'number' ? v.next : null };
};
/** '모든 회원 추천'에 나를 보일지: 서버 목록에 넣고 빼고, 한 번 답한 것을 공개 프로필에 남긴다 */
export async function setShowAll(c: MatrixClient, on: boolean) {
  const r = await api(c, 'members.php', { show: on });
  if (!r.ok) throw new Error(r.status === 404 || r.status === 503 ? '업데이트 중이에요. 조금 뒤에 다시 해 주세요.' : '잠시 후 다시 시도해 주세요.');
  await savePublicProfile(c, { ...(c.me?.extra as Record<string, unknown> | undefined), suggestAll: on });
}

const newbie = (p: Person) => (p.joined ?? 0) * 1000 > Date.now() - 7 * 86400000 ? '새로 가입했어요' : '까까바톡 회원이에요';
let topBox: HTMLElement | null = null, ticking = false;
/** 앱이 열려 있으면 5분마다 초대로 이어진 사람과 추천을 새로 본다(친구 탭이 보이면 바로 바뀐다) */
const tick = (c: MatrixClient) => { if (ticking) return; ticking = true; window.setInterval(() => { if (document.visibilityState !== 'visible' || client !== c) return; void syncInvites(c, true).then(() => { if (topBox?.isConnected) void topSuggest(c, topBox, true); }); }, 300000); };
let topCache: { me: string; at: number; list: { id: string; why: string; p?: Person }[] } | null = null;
/** 친구 탭 위쪽 추천 친구 다섯 명: 나를 추가한 회원, 연락처, 같은 방·함께 아는 친구, 공개를 켠 회원 순서 */
export async function topSuggest(c: MatrixClient, box: HTMLElement, fresh = false) {
  topBox = box; tick(c);
  const me = c.session.userId, d = friendsOf(c), no = new Set([...blockedOf(c), ...(d.skip ?? []), ...Object.keys(d.gone ?? {})]);
  const ok = (id: string) => id !== me && !d.friends[id] && !no.has(id);
  if (fresh || !topCache || topCache.me !== me || Date.now() - topCache.at > 600000) {
    const out: { id: string; why: string; p?: Person }[] = [], push = (id: string, why: string, p?: Person) => { if (out.length < 8 && !out.some((x) => x.id === id)) out.push({ id, why, p }); };
    await syncInvites(c);
    for (const x of invited) push(x.id, x.why);
    const r = await api(c, 'added-me.php').catch(() => null);
    for (const id of (r?.ok ? ids(await r.json().catch(() => null), 'ids') : null) ?? []) push(id, '나를 친구로 추가했어요');
    for (const x of contactFriends(c)) push(x.id, '내 연락처에 있어요');
    const near = maybeFriends(c, 10), chk = near.length ? await api(c, 'suggest-ok.php', { ids: near.map((x) => x.id) }).catch(() => null) : null, keep = chk?.ok ? new Set(ids(await chk.json().catch(() => null), 'ok') ?? []) : null;
    for (const x of near) if (keep ? keep.has(x.id) : !chk || chk.status === 404 || chk.status === 503) push(x.id, x.why);
    if (out.length < 5) for (const p of (await members(c)).people) push(p.id, newbie(p), p);
    topCache = { me, at: Date.now(), list: out };
  }
  const list = topCache.list.filter((x) => ok(x.id)).slice(0, 5);
  if (!list.length) { box.replaceChildren(); return; }
  const rows = await Promise.all(list.map(async (x) => { const p = x.p ?? await nameOf(c, x.id); return h('li', { class: 'talk-row' }, who(c, x.id, p.name, p.avatar, x.why),
    actBtn('추가', 'btn--sm', async () => { await befriend(c, x.id, p.name); toast('친구로 추가했어요.'); void topSuggest(c, box); })); }));
  set(box, h('h3', { class: 'x-h' }, '추천 친구'), h('ul', { class: 'talk-list' }, ...rows));
}
/** 이미 가입한 회원에게 한 번 묻는다. 답하기 전에는 '모든 회원 추천'에 보이지 않는다 */
export function askShowAll(c: MatrixClient) {
  const me = c.session.userId, key = `kkb-askall:${me}`;
  if (typeof (c.me?.extra as { suggestAll?: unknown } | undefined)?.suggestAll === 'boolean') return;
  try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch { return; }
  const pick = (on: boolean) => actBtn(on ? '보이기' : '보이지 않기', on ? '' : 'btn--ghost', async () => { await setShowAll(c, on); m.close(); toast(on ? '다른 회원의 추천 친구에 보여요.' : '다른 회원의 추천 친구에 보이지 않아요.'); });
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '추천 친구에 나를 보일까요?'), h('p', {}, ALL), h('p', { class: 'muted' }, '나중에 친구 탭 > 추천 친구에서 바꿀 수 있어요.'), h('div', { class: 'row' }, pick(true), pick(false))), { label: '추천 친구에 나를 보이기' });
}

export function openSuggest(c: MatrixClient) {
  const me = c.session.userId, names = new Map<string, { name: string; avatar?: string }>();
  for (const r of c.rooms.values()) if (!r.invite) for (const id of others(r, me)) names.set(id, r.members[id]!);
  const shops = h('div', { class: 'k-chan' }), people = h('ul', { class: 'talk-list' }), again = h('div', {}), addedMe = h('div', {}), book = h('div', {}), off = new Set<string>(); let wait = false;
  const line = (id: string, name: string, why: string, ...acts: HTMLElement[]) => h('li', { class: 'talk-row' }, who(c, id, name, names.get(id)?.avatar, why), ...acts);
  // 누르는 동안은 막히고(actBtn), 끝나면 그 자리가 '친구예요'로 바뀐다. 실패하면 이유를 알림으로 보인다
  const add = (id: string, name?: string) => { const b = actBtn('친구 추가', 'btn--sm', async () => { await befriend(c, id, name); toast('친구로 추가했어요.'); b.replaceWith(h('span', { class: 'muted' }, '친구예요')); topCache = null; draw(); }); return b; };
  const draw = () => {
    const mates = contactFriends(c).slice(0, 100);
    set(book, ...(mates.length ? [h('h3', { class: 'x-h' }, `연락처에 있는 친구 ${mates.length}명`), mates.length > 1 ? actBtn('모두 친구로 추가', 'btn--block', async () => { await addContacts(c, mates.map((x) => x.id)); toast('친구로 추가했어요.'); draw(); }) : null,
      h('ul', { class: 'talk-list' }, ...mates.map((x) => line(x.id, x.name || names.get(x.id)?.name || x.id, '내 연락처에 있어요', actBtn('친구 추가', 'btn--sm', async () => { await addContacts(c, [x.id]); toast('친구로 추가했어요.'); draw(); }), actBtn('숨기기', 'btn--sm btn--ghost', async () => { await saveFriends(c, skipSuggest(friendsOf(c), x.id)); draw(); }))))]
      : [actBtn('연락처에서 친구 찾기', 'btn--ghost btn--block', async () => { (await import('./phonebook.ts')).openPhonebook(c, true); })]));
    const d = friendsOf(c), blocked = new Set(blockedOf(c)), gone = Object.entries(d.gone ?? {}).filter(([id]) => !blocked.has(id) && !d.friends[id]).sort((a, b) => b[1] - a[1]);
    const list = wait ? [] : maybeFriends(c, 30).filter((x) => !d.gone?.[x.id] && !off.has(x.id) && !blocked.has(x.id) && !d.friends[x.id]);
    set(people, ...(wait ? [h('li', { class: 'muted' }, '추천 친구를 확인하고 있어요. 잠시 뒤에 다시 열어 주세요.')] : list.length ? list.map((x) => line(x.id, names.get(x.id)?.name ?? x.id, x.why, add(x.id), actBtn('숨기기', 'btn--sm btn--ghost', async () => { await saveFriends(c, skipSuggest(friendsOf(c), x.id)); draw(); })))
      : [h('li', { class: 'muted' }, '아직 추천할 사람이 없어요. 모임이나 단톡에 들어가면 함께 있는 사람이 여기에 보여요.')]));
    const hid = Object.entries(d.friends).filter(([id, f]) => f.hidden && !blocked.has(id));
    set(again, ...(hid.length || gone.length ? [h('h3', { class: 'x-h' }, '다시 추가'), h('ul', { class: 'talk-list' },
      ...hid.map(([id, f]) => line(id, f.name || names.get(id)?.name || id, '숨긴 친구', actBtn('다시 보이기', 'btn--sm', async () => { await saveFriends(c, setFlag(friendsOf(c), id, 'hidden', false)); draw(); }))),
      ...gone.slice(0, 50).map(([id]) => line(id, names.get(id)?.name ?? id, '지운 친구', add(id))))] : []));
  };
  // 서버가 나를 차단한 사람과 추천을 끈 사람을 뺀다. 서버에 아직 없으면(404·503) 공개 프로필만 보고 뺀다
  const check = async () => {
    const cand = maybeFriends(c, 30).map((x) => x.id); if (!cand.length) return;
    const r = await api(c, 'suggest-ok.php', { ids: cand }).catch(() => null), ok = r?.ok ? ids(await r.json().catch(() => null), 'ok') : null;
    if (ok) { const keep = new Set(ok); for (const id of cand) if (!keep.has(id)) off.add(id); }
    else if (r && r.status !== 404 && r.status !== 503) wait = true; // 서버가 있는데 답이 틀리면 차단 여부를 모르니 보이지 않는다
    else await Promise.all(cand.map((id) => c.profile(id).then((p) => { if (noSuggest(p.extra)) off.add(id); }, () => { off.add(id); })));
    draw();
  };
  const added = async () => {
    const r = await api(c, 'added-me.php').catch(() => null), list = r?.ok ? ids(await r.json().catch(() => null), 'ids') ?? [] : [];
    const d = friendsOf(c), blocked = new Set(blockedOf(c)), skip = new Set(d.skip ?? []), show = list.filter((id) => !d.friends[id] && !blocked.has(id) && !d.gone?.[id] && !skip.has(id)).slice(0, 50);
    const rows = await Promise.all(show.map(async (id) => { const p = names.get(id) ?? await nameOf(c, id); return h('li', { class: 'talk-row' }, who(c, id, p.name, p.avatar, '나를 친구로 추가했어요'), add(id, p.name)); })); // 아이디 대신 이름
    set(addedMe, ...(show.length ? [h('h3', { class: 'x-h' }, '나를 추가한 사람'), h('ul', { class: 'talk-list' }, ...rows)] : []));
  };
  const all = h('div', {}); let next: number | null = 0;
  const more = async () => {
    if (next === null) return; const r = await members(c, next); next = r.next;
    const d = friendsOf(c), blocked = new Set(blockedOf(c)), skip = new Set(d.skip ?? []), show = r.people.filter((p) => !d.friends[p.id] && !blocked.has(p.id) && !d.gone?.[p.id] && !skip.has(p.id) && p.id !== me);
    const rows = show.map((p) => h('li', { class: 'talk-row' }, who(c, p.id, p.name, p.avatar, newbie(p)), add(p.id, p.name)));
    if (!all.firstChild && (rows.length || next !== null)) all.append(h('h3', { class: 'x-h' }, '가입한 회원'), h('ul', { class: 'talk-list' }));
    all.querySelector('ul')?.append(...rows); all.querySelector('.add-more-btn')?.remove();
    if (next !== null) all.append(actBtn('더 보기', 'btn--ghost btn--block add-more-btn', more));
  };
  const showAll = h('input', { type: 'checkbox', role: 'switch', checked: (c.me?.extra as { suggestAll?: unknown } | undefined)?.suggestAll === true });
  showAll.onchange = () => void setShowAll(c, showAll.checked).then(() => toast(showAll.checked ? '다른 회원의 추천 친구에 보여요.' : '다른 회원의 추천 친구에 보이지 않아요.'), (e: unknown) => { showAll.checked = !showAll.checked; toast(message(e), 'err'); });
  const toggle = h('input', { type: 'checkbox', role: 'switch', checked: !noSuggest(c.me?.extra) });
  toggle.onchange = () => void savePublicProfile(c, { ...(c.me?.extra as Record<string, unknown> | undefined), nosuggest: !toggle.checked })
    .then(() => toast(toggle.checked ? '같은 모임·단톡 사람에게 추천될 수 있어요.' : '이제 다른 사람의 추천 친구에 보이지 않아요.'), (e: unknown) => { toggle.checked = !toggle.checked; toast(message(e), 'err'); });
  const coupons = actBtn('쿠폰', 'btn--sm btn--ghost', async () => (await import('../pages/mall.ts')).openAllCoupons());
  set(shops, h('div', { class: 'k-chan__head' }, h('b', {}, '가게 톡'), h('span', {}, coupons, h('a', { href: '#/shops' }, '모두 보기'))));
  void import('../pages/shops.ts').then((x) => x.findShops(c, '', '')).then((r) => {
    const list = r.list.filter((v) => !v.shop.closed && !c.rooms.has(v.id)).slice(0, 8);
    if (list.length) shops.append(h('div', { class: 'k-chan__row' },
      ...list.map((v) => h('a', { class: 'k-chan__card', href: `#/shops/${encodeURIComponent(v.id)}` }, avatar(v.name, v.face || undefined, v.id), h('b', {}, raw(v.name)), h('small', {}, raw(v.shop.area || v.shop.about)), h('span', { class: 'btn btn--sm' }, '가게 톡 보기')))));
  }, () => {});
  draw(); void check(); void added(); void more();
  openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '추천 친구'), shops, book,
    h('p', { class: 'muted' }, '같은 모임이나 단톡에 함께 있는 사람이에요. 전화번호는 보여 주지 않아요.'), people, addedMe, all, again,
    h('label', { class: 'set-flip' }, h('span', {}, h('b', {}, '나를 추천에 보이기'), h('small', {}, '켜 두면 나와 같은 모임·단톡에 있는 사람에게 추천돼요.')), toggle),
    h('label', { class: 'set-flip' }, h('span', {}, h('b', {}, '가입한 모든 회원에게 보이기'), h('small', {}, ALL)), showAll)), { label: '추천 친구' });
}
