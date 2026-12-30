/** 새 대화: 친구를 골라 1:1 또는 단체방을 만든다 */
import { acts, h, raw, set, toast, tr } from '../ui/dom.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { friendList } from './kit/contacts.ts';
import { befriend, blockedOf, friendsOf } from './friends.ts';
import { actBtn, avatar, roomHref, shortId } from './session.ts';
import { secretRoom } from './kit/secure.ts';
import { askNicks, findId, isNick, nickOf } from './nick.ts';
import { social } from '../ui/access-gate.ts';
import { fullId, others, type MatrixClient, type Room } from './matrix.ts';

/** 내 친구와 같은 방에 있는 사람 (차단한 사람 빼고) */
export function contacts(c: MatrixClient): { id: string; name: string; avatar?: string }[] {
  const me = c.session.userId, blocked = blockedOf(c), seen = new Map<string, { name: string; avatar?: string }>();
  for (const r of c.rooms.values()) if (!r.invite) for (const id of others(r, me)) if (!blocked.includes(id)) seen.set(id, r.members[id]!);
  const mine = friendList(friendsOf(c), new Map([...seen].map(([id, p]) => [id, p.name])), blocked);
  const rest = [...seen].filter(([id]) => !mine.some((f) => f.id === id)).map(([id, p]) => ({ id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  return [...mine, ...rest].map(({ id, name }) => ({ id, name, avatar: seen.get(id)?.avatar }));
}

/** group: 단톡방 만들기. 이름을 먼저 정하고, 사람은 나중에 링크로 불러도 된다. into: 이미 있는 방에 친구 초대 */
export function openNewChat(c: MatrixClient, group = false, into?: Room) {
  const inside = new Set(into ? others(into, c.session.userId) : []), all = contacts(c).filter((x) => !inside.has(x.id)), picked = new Set<string>();
  const q = h('input', { class: 'inp', type: 'search', 'aria-label': '친구 찾기', placeholder: '이름이나 아이디', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const name = h('input', { class: 'inp', maxlength: 40, 'aria-label': '단체방 이름', placeholder: group ? '비우면 고른 친구 이름으로 만들어요' : '단체방 이름 (비워 두면 친구 이름)', hidden: !group });
  const secret = h('input', { type: 'checkbox' }), secretRow = h('label', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, '🔒 비밀 대화'), h('small', {}, '서버도 내용을 볼 수 없어요')), secret);
  const listed = h('input', { type: 'checkbox' }), listRow = h('label', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, '단톡방 찾기에 보이기'), h('small', {}, '끄면 초대받은 사람만 들어와요. 켜면 누구나 찾아서 참여를 신청하고, 방장이 받아 주면 들어와요.')), listed);
  const findRooms = actBtn('단톡방 찾기', 'btn--ghost btn--block', async () => { const x = await import('../pages/club-find.ts'); m.close(); x.openFind(c, true); });
  const list = h('ul', { class: 'talk-list talk-people' }), count = h('b', { class: 'num' }), autoName = (ids: string[]) => [c.me.name, ...ids.map((id) => all.find((x) => x.id === id)?.name ?? shortId(id, c.session.userId))].join(', ').slice(0, 40);
  const go = actBtn('친구를 골라 주세요', 'btn--block', async () => {
    const ids = [...picked];
    if (into) { // 중간에 막히면 아직 부르지 못한 사람만 고른 채로 남는다
      for (const id of ids) { await c.invite(into.id, id); picked.delete(id); }
      m.close(); toast(tr('{0}명을 초대했어요. 상대가 수락하면 들어와요.').replace('{0}', String(ids.length))); return;
    }
    if (group) {
      const room = await c.openGroup(name.value.trim() || autoName(ids), ids); m.close();
      if (listed.checked) await (await import('../pages/club-find.ts')).listRoom(c, room, '').catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'err')); // 만든 방은 그대로 두고 알린다
      const [x, r] = await Promise.all([import('./room-more.ts'), c.seen(room), new Promise((ok) => { addEventListener('hashchange', ok, { once: true }); location.hash = roomHref(room); })]); // 화면이 바뀐 뒤에 연다. 팝업은 화면이 바뀌면 닫힌다
      if (r) x.openInviteLink(c, r); return; // 바로 사람을 부를 수 있게
    }
    if (ids.length === 1) await befriend(c, ids[0]!);
    if (secret.checked) await c.ensureCrypt();
    const room = secret.checked ? await c.create(secretRoom(ids.length > 1 ? name.value : '', ids, c.session.userId)) : ids.length === 1 ? await c.openDm(ids[0]!) : await c.openGroup(name.value.trim() || autoName(ids), ids);
    m.close(); location.hash = roomHref(room);
  });
  const update = () => { if (into) { go.disabled = !picked.size; go.textContent = tr(picked.size ? `${picked.size}명 초대` : '친구를 골라 주세요'); return; } if (group) { count.textContent = tr(`${picked.size}명 선택`); go.disabled = picked.size < 2 && !name.value.trim(); go.textContent = tr('단톡 만들기'); return; } go.disabled = !picked.size; name.hidden = picked.size < 2; go.textContent = tr(picked.size > 1 ? `${picked.size}명과 단체 대화 시작` : picked.size ? '대화 시작' : '친구를 골라 주세요'); };
  let found: { v: string; id: string | null } | null = null, wait = 0; // 새로 정한 아이디는 서버에 물어봐야 안다
  const draw = () => {
    const v = q.value.trim().toLowerCase(), rows = all.filter((x) => !v || x.name.toLowerCase().includes(v) || x.id.includes(v) || shortId(x.id, c.session.userId).includes(v));
    const typed = found?.v === v ? found.id : v && !isNick(v.replace(/^@/, '')) ? fullId(v, c.session.userId) : null; // 목록에 없는 아이디도 바로 고를 수 있다
    if (typed && typed !== c.session.userId && !inside.has(typed) && !all.some((x) => x.id === typed)) rows.push({ id: typed, name: shortId(typed, c.session.userId) });
    set(list, ...rows.slice(0, 200).map((x) => {
      const box = h('input', { type: 'checkbox', checked: picked.has(x.id) });
      box.addEventListener('change', () => { if (box.checked) picked.add(x.id); else picked.delete(x.id); update(); });
      return h('li', {}, h('label', { class: 'talk-row' }, avatar(x.name, x.avatar, x.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(x.name)), h('small', {}, raw(shortId(x.id, c.session.userId)))), box));
    }), rows.length ? null : h('li', { class: 'empty' }, '찾는 친구가 없어요. 아이디를 모두 넣으면 바로 부를 수 있어요.'));
  };
  q.addEventListener('input', () => { draw(); clearTimeout(wait); const v = q.value.trim().toLowerCase(); if (isNick(v.replace(/^@/, ''))) wait = window.setTimeout(() => void findId(c, v).then((id) => { found = { v, id }; if (q.value.trim().toLowerCase() === v) draw(); }), 400); });
  name.addEventListener('input', update);
  // 마지막 단추는 창 아래에 붙어 따라다닌다(design.css). 그래서 '대화 시작'을 맨 끝에 둔다
  const m = openModal(h('section', { class: `sheet talk-ask talk-pick${group ? ' grp' : ''}` }, ...(into ? [h('h2', {}, '친구 초대'), q, list, go] : group ? [h('p', { class: 'grp-eye' }, '친구와 함께하는 단체 대화'), h('h2', {}, '새 단톡방 만들기'), h('p', { class: 'grp-l' }, '단톡방 이름', h('i', {}, '선택')), name, h('p', { class: 'grp-l' }, '참여할 친구 선택', h('i', {}, '2명 이상'), count), q, list, h('p', { class: 'muted' }, '친구를 2명 이상 고르거나, 이름만 적고 만든 뒤 링크로 불러도 돼요.'), listRow, findRooms, go] : [h('h2', {}, '새 대화'), q, list, name, secretRow, findRooms, go])), { label: into ? '친구 초대' : group ? '단톡방 만들기' : '새 대화' });
  draw(); update();
}

/** QR이나 링크 속 친구 아이디 (#/friends?add=아이디). 우리 주소가 아니면 빈 글: 다른 주소는 열지 않는다 */
export const addIdOf = (text: string): string => {
  const t = text.trim();
  try { const u = new URL(t); if (u.origin !== location.origin || !u.hash.startsWith('#/friends')) return ''; return (new URLSearchParams(u.hash.split('?')[1] ?? '').get('add') ?? '').slice(0, 255); }
  catch { return /^@?[a-z0-9._=-]{3,64}(:[a-z0-9.-]+)?$/i.test(t) ? t.slice(0, 255) : ''; }
};
/** 내 친구 추가 주소. 내가 정한 아이디를 넣는다: 간편 로그인 원래 아이디(카카오 번호 등)는 넣지 않는다. 정한 아이디가 없으면 null */
export async function myAddLink(c: MatrixClient): Promise<{ id: string; link: string } | null> {
  const me = c.session.userId; await askNicks([me]);
  const id = nickOf(me) ?? (social(me) ? null : me.slice(1, me.indexOf(':')));
  return id ? { id, link: `${location.origin}${location.pathname}#/friends?add=${encodeURIComponent(id)}` } : null;
}
/** 찾은 사람을 보여 주고 '이 사람을 추가할까요?' */
async function askAdd(c: MatrixClient, id: string, done: () => void) {
  let p: { name: string; avatar?: string };
  try { p = await c.profile(id); } catch (e) { if ((e as { status?: number }).status === 404) throw new Error('없는 아이디예요. 친구 아이디를 다시 확인해 주세요.'); p = { name: '' }; }
  const name = p.name || tr('까까바톡 회원');
  if (friendsOf(c).friends[id]) { toast(tr('{0}님은 이미 친구예요.').replace('{0}', name)); return; }
  const m = openModal(h('div', { class: 'sheet talk-ask add-ask' }, h('div', { class: 'talk-face' }, avatar(name, p.avatar, id)), h('h2', {}, raw(name)), h('p', {}, '이 사람을 친구로 추가할까요?'),
    acts(actBtn('친구 추가', 'btn--block', async () => { await befriend(c, id, name); m.close(); toast('친구로 추가했어요.'); done(); }),
    actBtn('추가하고 바로 대화', 'btn--ghost btn--block', async () => { await befriend(c, id, name); m.close(); location.hash = roomHref(await c.openDm(id)); }))), { label: '친구 추가' });
}
/** 카메라로 QR 찍기. 읽을 수 없는 기기면 사진에서 읽는다 */
function scanQr(found: (text: string) => void, photo: () => void) {
  type Det = { detect(x: CanvasImageSource): Promise<{ rawValue: string }[]> };
  const K = (window as unknown as { BarcodeDetector?: new (o: object) => Det }).BarcodeDetector;
  if (!K || !navigator.mediaDevices?.getUserMedia) { photo(); return; }
  const video = h('video', { class: 'qr-cam', playsinline: true, muted: true, autoplay: true, 'aria-label': '카메라 화면' });
  let stream: MediaStream | null = null, live = true;
  const stop = () => { live = false; stream?.getTracks().forEach((t) => t.stop()); };
  const m = openModal(h('div', { class: 'sheet talk-ask qr-scan' }, h('h2', {}, 'QR 스캔'), video, h('p', { class: 'muted' }, '친구의 까까바톡 QR을 네모 안에 비춰 주세요.'),
    h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { m.close(); photo(); } }, '사진에서 QR 읽기')), { label: 'QR 스캔', onClose: stop });
  const det = new K({ formats: ['qr_code'] });
  void navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(async (s) => {
    stream = s; if (!live) { stop(); return; } video.srcObject = s; await video.play().catch(() => {});
    while (live) {
      const got = await det.detect(video).catch(() => []);
      if (got[0]?.rawValue) { m.close(); found(got[0].rawValue); return; }
      await new Promise((ok) => setTimeout(ok, 250));
    }
  }, () => { m.close(); toast('카메라를 쓸 수 없어요. 사진에서 QR을 읽어 주세요.', 'err'); photo(); });
}
/** 친구 추가: 위에 QR 스캔·연락처·아이디·추천 친구, 가운데 내 QR과 공유 */
export function openAddFriend(c: MatrixClient, preset = '', by: '' | 'id' | 'qr' = '') {
  const me = c.session.userId;
  const input = h('input', { class: 'inp', 'aria-label': '친구 아이디', placeholder: '친구 아이디', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', required: true, value: preset });
  const lookUp = async (v: string) => { const id = await findId(c, v); if (!id) throw new Error('없는 아이디예요. 친구 아이디를 다시 확인해 주세요.'); if (id === me) throw new Error('내 아이디예요. 친구 아이디를 적어 주세요.'); await askAdd(c, id, () => m.close()); };
  const byId = h('div', { class: 'add-id', hidden: !preset }, input, actBtn('찾기', 'btn--block', () => lookUp(input.value)));
  const showId = () => { byId.hidden = false; input.focus(); };
  const got = (text: string) => { const v = addIdOf(text); if (!v) { toast('까까바톡 친구 QR이 아니에요. 다른 주소는 열지 않아요.', 'err'); return; } void lookUp(v).catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'err')); };
  const photo = h('input', { type: 'file', accept: 'image/*', hidden: true });
  photo.addEventListener('change', () => { const f = photo.files?.[0]; photo.value = ''; if (!f) return;
    void import('../ui/qr.ts').then((x) => x.readQr(f)).then((t) => { if (t) got(t); else toast('사진에서 QR을 읽지 못했어요. 이 기기에서는 휴대폰 카메라 앱으로 친구의 QR을 찍어 주세요.', 'err'); }); });
  const tile = (icon: LucideName, label: string, run: () => unknown) => h('button', { class: 'add-tile', type: 'button', onclick: () => void Promise.resolve(run()).catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'err')) }, h('span', { class: 'add-tile__i' }, lucide(icon)), h('span', {}, label));
  const tiles = h('div', { class: 'add-tiles' },
    tile('qr-code', 'QR 스캔', () => scanQr(got, () => photo.click())),
    tile('phone', '연락처', async () => { const x = await import('./phonebook.ts'); m.close(); x.openPhonebook(c, true); }),
    tile('at-sign', '아이디', () => showId()),
    tile('user-plus', '추천 친구', async () => { const x = await import('./suggest.ts'); m.close(); x.openSuggest(c); }));
  const card = h('div', { class: 'add-card' }, h('p', { class: 'muted' }, '내 QR을 불러오고 있어요.'));
  void myAddLink(c).then((mine) => {
    const name = c.me?.name || '';
    if (!mine) { set(card, h('b', {}, raw(name)), h('p', { class: 'muted' }, '내가 쓸 아이디를 정하면 친구 추가 QR이 생겨요.'), actBtn('내 아이디 정하기', 'btn--block', async () => { (await import('./nick.ts')).openMyId(c, () => { m.close(); openAddFriend(c); }); })); return; }
    const share = actBtn('공유하기', 'btn--block', async () => { const text = `${tr('까까바톡에서 친구해요!')} ${mine.link}`; try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('친구 추가 주소를 복사했어요. 문자나 다른 앱에 붙여 넣어 주세요.'); } } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) throw e; } });
    void import('../ui/qr.ts').then((x) => set(card, h('b', {}, raw(name)), h('small', {}, `@${mine.id}`), x.qrImg(mine.link, '내 친구 추가 QR 코드', 220), h('p', { class: 'muted' }, '친구가 까까바톡이나 휴대폰 카메라로 찍으면 나를 친구로 추가할 수 있어요.'), share));
  }, () => set(card, h('p', { class: 'muted' }, '내 QR을 만들지 못했어요. 잠시 뒤에 다시 열어 주세요.')));
  const more = h('div', { class: 'add-more' });
  void Promise.all([import('./phone-sync.ts'), import('./people-more.ts')]).then(([ps, pm]) => {
    const draw = () => {
      const d = friendsOf(c), book = ps.contactFriends(c).slice(0, 5), near = pm.maybeFriends(c, 5).filter((x) => !d.friends[x.id] && !book.some((b) => b.id === x.id)).slice(0, 5 - Math.min(5, book.length));
      const row = (id: string, name: string, why: string, go: () => Promise<unknown>) => h('li', { class: 'talk-row' }, avatar(name, undefined, id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, why)), actBtn('추가', 'btn--sm', async () => { await go(); toast('친구로 추가했어요.'); draw(); }));
      set(more, ...(book.length || near.length ? [h('h3', { class: 'x-h' }, '추천 친구'), h('ul', { class: 'talk-list' }, ...book.map((x) => row(x.id, x.name || shortId(x.id, me), '내 연락처에 있어요', () => ps.addContacts(c, [x.id]))), ...near.map((x) => row(x.id, [...c.rooms.values()].find((r) => r.members[x.id])?.members[x.id]?.name ?? shortId(x.id, me), x.why, () => befriend(c, x.id))))] : []),
        actBtn('추천 친구 모두 보기', 'btn--ghost btn--block', async () => { const x = await import('./suggest.ts'); m.close(); x.openSuggest(c); }));
    };
    draw();
  }, () => {});
  const m = openModal(h('section', { class: 'sheet talk-ask add-friend' }, h('h2', {}, '친구 추가'), tiles, photo, byId, card, actBtn('직함과 기술로 사람 찾기', 'btn--ghost btn--block', async () => { const x = await import('../pages/career.ts'); m.close(); x.findPeople(c); }), more), { label: '친구 추가' });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) (byId.querySelector('button') as HTMLButtonElement | null)?.click(); });
  if (by === 'id') showId(); else if (by === 'qr') scanQr(got, () => photo.click());
  if (preset) void lookUp(preset).catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'err'));
}
