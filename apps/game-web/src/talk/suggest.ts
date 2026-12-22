/** 추천 친구: 가게 톡 줄, 같은 모임·단톡 사람 추천(바로 추가, 추천에서 숨기기), 숨기거나 지운 친구 다시 추가, 나를 추천에 보이기 */
import './settings.css';
import { h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { setFlag, skipSuggest } from './kit/contacts.ts';
import { befriend, blockedOf, friendsOf, saveFriends } from './friends.ts';
import { maybeFriends } from './people-more.ts';
import { savePublicProfile } from './profile-extra-data.ts';
import { others, type MatrixClient } from './matrix.ts';
import { actBtn, avatar, message } from './session.ts';
import { addContacts, contactFriends } from './phone-sync.ts';

/** 남이 '나를 추천에 보이기'를 끈 표시(공개 프로필). 없으면 보인다 */
export const noSuggest = (extra: unknown) => !!extra && typeof extra === 'object' && (extra as { nosuggest?: unknown }).nosuggest === true;

export function openSuggest(c: MatrixClient) {
  const me = c.session.userId, names = new Map<string, { name: string; avatar?: string }>();
  for (const r of c.rooms.values()) if (!r.invite) for (const id of others(r, me)) names.set(id, r.members[id]!);
  const shops = h('div', { class: 'k-chan' }), people = h('ul', { class: 'talk-list' }), again = h('div', {}), addedMe = h('div', {}), book = h('div', {}), off = new Set<string>(); let wait = false;
  const face = (id: string, name: string) => avatar(name, names.get(id)?.avatar, id);
  const line = (id: string, name: string, why: string, ...acts: HTMLElement[]) => h('li', { class: 'talk-row' }, face(id, name), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, why)), ...acts);
  const add = (id: string) => actBtn('친구 추가', 'btn--sm', async () => { await befriend(c, id); toast('친구로 추가했어요.'); draw(); });
  const draw = () => {
    const mates = contactFriends(c).slice(0, 100);
    set(book, ...(mates.length ? [h('h3', { class: 'x-h' }, `연락처에 있는 친구 ${mates.length}명`), mates.length > 1 ? actBtn('모두 친구로 추가', 'btn--block', async () => { await addContacts(c, mates.map((x) => x.id)); toast('친구로 추가했어요.'); draw(); }) : null,
      h('ul', { class: 'talk-list' }, ...mates.map((x) => line(x.id, x.name || names.get(x.id)?.name || x.id, '내 연락처에 있어요', actBtn('친구 추가', 'btn--sm', async () => { await addContacts(c, [x.id]); toast('친구로 추가했어요.'); draw(); }), actBtn('숨기기', 'btn--sm btn--ghost', async () => { await saveFriends(c, skipSuggest(friendsOf(c), x.id)); draw(); }))))]
      : [actBtn('연락처에서 친구 찾기', 'btn--ghost btn--block', async () => { (await import('./phonebook.ts')).openPhonebook(c, true); })]));
    const d = friendsOf(c), blocked = new Set(blockedOf(c)), gone = Object.entries(d.gone ?? {}).filter(([id]) => !blocked.has(id) && !d.friends[id]).sort((a, b) => b[1] - a[1]);
    const list = wait ? [] : maybeFriends(c, 30).filter((x) => !d.gone?.[x.id] && !off.has(x.id));
    set(people, ...(wait ? [h('li', { class: 'muted' }, '추천 친구를 확인하고 있어요. 잠시 뒤에 다시 열어 주세요.')] : list.length ? list.map((x) => line(x.id, names.get(x.id)?.name ?? x.id, x.why, add(x.id), actBtn('숨기기', 'btn--sm btn--ghost', async () => { await saveFriends(c, skipSuggest(friendsOf(c), x.id)); draw(); })))
      : [h('li', { class: 'muted' }, '아직 추천할 사람이 없어요. 모임이나 단톡에 들어가면 함께 있는 사람이 여기에 보여요.')]));
    const hid = Object.entries(d.friends).filter(([id, f]) => f.hidden && !blocked.has(id));
    set(again, ...(hid.length || gone.length ? [h('h3', { class: 'x-h' }, '다시 추가'), h('ul', { class: 'talk-list' },
      ...hid.map(([id, f]) => line(id, f.name || names.get(id)?.name || id, '숨긴 친구', actBtn('다시 보이기', 'btn--sm', async () => { await saveFriends(c, setFlag(friendsOf(c), id, 'hidden', false)); draw(); }))),
      ...gone.slice(0, 50).map(([id]) => line(id, names.get(id)?.name ?? id, '지운 친구', add(id))))] : []));
  };
  // 서버가 나를 차단한 사람과 추천을 끈 사람을 뺀다. 서버에 아직 없으면(404·503) 공개 프로필만 보고 뺀다
  const api = (path: string, body?: unknown) => fetch(`/talk-api/${path}`, { method: body ? 'POST' : 'GET', redirect: 'error', headers: { Authorization: `Bearer ${c.session.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
  const ids = (v: unknown, key: string) => { const a = (v as Record<string, unknown> | null)?.[key]; return Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : null; };
  const check = async () => {
    const cand = maybeFriends(c, 30).map((x) => x.id); if (!cand.length) return;
    const r = await api('suggest-ok.php', { ids: cand }).catch(() => null), ok = r?.ok ? ids(await r.json().catch(() => null), 'ok') : null;
    if (ok) { const keep = new Set(ok); for (const id of cand) if (!keep.has(id)) off.add(id); }
    else if (r && r.status !== 404 && r.status !== 503) wait = true; // 서버가 있는데 답이 틀리면 차단 여부를 모르니 보이지 않는다
    else await Promise.all(cand.map((id) => c.profile(id).then((p) => { if (noSuggest(p.extra)) off.add(id); }, () => {})));
    draw();
  };
  const added = async () => {
    const r = await api('added-me.php').catch(() => null), list = r?.ok ? ids(await r.json().catch(() => null), 'ids') ?? [] : [];
    const d = friendsOf(c), blocked = new Set(blockedOf(c)), show = list.filter((id) => !d.friends[id] && !blocked.has(id)).slice(0, 50);
    set(addedMe, ...(show.length ? [h('h3', { class: 'x-h' }, '나를 추가한 사람'), h('ul', { class: 'talk-list' }, ...show.map((id) => line(id, names.get(id)?.name ?? id, '나를 친구로 추가했어요', add(id))))] : []));
  };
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
  draw(); void check(); void added();
  openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '추천 친구'), shops, book,
    h('p', { class: 'muted' }, '같은 모임이나 단톡에 함께 있는 사람이에요. 전화번호는 보여 주지 않아요.'), people, addedMe, again,
    h('label', { class: 'set-flip' }, h('span', {}, h('b', {}, '나를 추천에 보이기'), h('small', {}, '켜 두면 나와 같은 모임·단톡에 있는 사람에게만 추천돼요.')), toggle)), { label: '추천 친구' });
}
