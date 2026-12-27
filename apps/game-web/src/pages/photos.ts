/**
 * 사진첩(#/photos): 앨범, 내 스토리, 대화에서 주고받은 사진을 이 기기에서 모아 본다. 모은 목록은 서버로 보내지 않는다.
 * 앨범은 초대한 사람만 들어오는 방이고 그 안에 다시 앨범을 둘 수 있다. 비밀 대화의 사진은 열쇠가 새지 않게 모으지 않는다.
 */
import '../club.css';
import './photos.css';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { saveFile } from '../ui/app-shell.ts';
import { icGear, icon } from '../ui/icons.ts';
import { shrinkKeep } from '../ui/image.ts';
import { avatar, jpegBlob, message, paint, talkPage, txnId } from '../talk/session.ts';
import { isChat, KIND, kindOf, stateOf, type MatrixClient, type Msg, type Room } from '../talk/matrix.ts';
import { friendList } from '../talk/kit/contacts.ts';
import { friendsOf } from '../talk/friends.ts';
import { mediaName, STICKER } from '../talk/media-name.ts';
import { dropLater, hiddenIds } from '../talk/unsend.ts';
import { openPhotos } from '../talk/photo-view.ts';
import { ALBUM_ROOM, byMonth, DEPTH, mark, oneEach, onThisDay, PER_POST, PHOTO, PHOTO_MARKS, PICK_MAX, readMarks, shotsOf, takenAt, trail, under, type Marks, type Shot } from '../talk/app/album.ts';
import { action, confirmAction, dialog, events, field, ownerOf, power, record, str } from './club.ts';
import { storyPhotos } from './post-card.ts';
import { rowsSheet } from './story-head.ts';

type Tab = 'all' | 'albums' | 'fav' | 'put';
const TABS: [Tab, string][] = [['all', '사진'], ['albums', '앨범'], ['fav', '즐겨찾기'], ['put', '보관함']];
const icCheck = icon('M5 12.5l4.500 4.500L19 7.500'), icPlusBig = icon('M12 5v14', 'M5 12h14');
const albumsOf = (c: MatrixClient) => [...c.rooms.values()].filter((r) => kindOf(r) === 'album'), upOf = (r: Room) => str(stateOf(r, ALBUM_ROOM).up, 300);
const inAlbum = (r: Room) => shotsOf(r.id, events(r), (u) => power(r, u) >= 50), canAdd = (c: MatrixClient, r: Room) => power(r, c.session.userId) >= Number(record(stateOf(r, 'm.room.power_levels')).events_default ?? 0);
const people = (r: Room) => Object.entries(r.members).filter(([, m]) => m.membership === 'join' || m.membership === 'invite');
const linkOf = (id = '') => `#/photos${id ? `?a=${encodeURIComponent(id)}` : ''}`;

/** 작게 줄인 그림만 들고 있는다. 큰 사진을 수백 장 펼치면 전화기가 느려진다 */
const small = new Map<string, Promise<string>>();
function thumb(c: MatrixClient, url: string): Promise<string> {
  let p = small.get(url); if (p) return p;
  p = c.image(url).then(async (b) => { const pic = await createImageBitmap(b), k = Math.max(320 / pic.width, 320 / pic.height), w = Math.min(1, k) * pic.width, t = Math.min(1, k) * pic.height, cv = h('canvas', { width: Math.round(w), height: Math.round(t) }); cv.getContext('2d')!.drawImage(pic, 0, 0, cv.width, cv.height); pic.close(); return cv.toDataURL('image/jpeg', 0.8); });
  p.catch(() => small.delete(url)); small.set(url, p); if (small.size > 800) small.delete(small.keys().next().value!); return p;
}
const see = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { see.unobserve(e.target); (e.target as HTMLElement).dispatchEvent(new Event('look')); } }, { rootMargin: '300px' });
const pic = (c: MatrixClient, url: string) => { const img = h('img', { alt: '' }); img.addEventListener('look', () => void thumb(c, url).then((s) => { img.src = s; }, () => img.closest('button')?.classList.add('is-gone')), { once: true }); see.observe(img); return img; };

/** 이 기기에 불러온 사진 모두 */
/** 위젯에 보일 사진 하나: 몇 년 전 오늘이 먼저, 없으면 가장 최근. 보관한 사진은 빼고 */
export function memory(c: MatrixClient): { url: string; years: number } | null { const put = new Set(readMarks(c.account.get(PHOTO_MARKS)).put), all = oneEach(gather(c)).filter((s) => !put.has(s.url)), old = onThisDay(all)[0]; return old ? { url: old.shots[0]!.url, years: old.years } : all[0] ? { url: all[0].url, years: 0 } : null; }
function gather(c: MatrixClient): Shot[] {
  const me = c.session.userId, hide = hiddenIds(), out: Shot[] = [];
  for (const r of c.rooms.values()) {
    if (r.invite || r.encrypted) continue;
    if (kindOf(r) === 'album') out.push(...inAlbum(r));
    else if (kindOf(r) === 'story' && ownerOf(r) === me) for (const e of events(r)) { if (!e.redacted && e.sender === me) out.push(...storyPhotos(e).map((url): Shot => ({ url, ts: e.origin_server_ts, by: me, room: r.id, id: e.event_id, from: 'story' }))); }
    else if (isChat(r)) for (const m of r.msgs) if (m.image && !m.deleted && !hide.has(m.id) && !(m.content && STICKER in m.content)) out.push({ url: m.image.mxc, ts: m.ts, by: m.sender, room: r.id, id: m.id, from: 'chat' });
  }
  return oneEach(out);
}
const whole = new Set<string>();
/** 앨범의 지난 사진까지 받는다. 방마다 이 창에서 한 번 */
async function loadAll(c: MatrixClient, rooms: readonly Room[]) { for (const r of rooms) { if (r.invite || whole.has(r.id)) continue; whole.add(r.id); try { for (let i = 0; r.prev && i < 40; i++) await c.older(r); } catch { whole.delete(r.id); } } }

const marksOf = (c: MatrixClient) => readMarks(c.account.get(PHOTO_MARKS));
async function setMark(c: MatrixClient, kind: keyof Marks, urls: readonly string[], on: boolean) {
  let next: Marks; try { next = mark(marksOf(c), kind, urls, on); } catch { throw new Error('즐겨찾기와 보관함에는 600장까지 담을 수 있어요. 앨범을 만들어 나눠 주세요.'); }
  await c.setAccount(PHOTO_MARKS, next as unknown as Record<string, unknown>);
}

/** 앨범에 올리기. 찍은 날만 남기고 위치 정보는 지운다 */
async function upload(c: MatrixClient, r: Room, files: File[], say: (n: number) => void) {
  if (files.length > PICK_MAX) throw new Error('한 번에 50장까지 올릴 수 있어요.');
  const items: { u: string; d: number }[] = []; let bad = 0;
  const flush = async (force: boolean) => { while (items.length >= PER_POST || (force && items.length)) await c.event(r.id, PHOTO, { items: items.splice(0, PER_POST) }, txnId()); };
  for (const [i, f] of files.entries()) {
    say(i + 1); let b: Blob; const d = takenAt(new Uint8Array(await f.slice(0, 131072).arrayBuffer()), f.lastModified);
    try { b = jpegBlob(await shrinkKeep(f, 2400)); } catch { bad++; continue; }
    items.push({ u: await c.upload(b, 'photo.jpg'), d }); await flush(false);
  }
  await flush(true); if (bad) toast(tr('사진 {0}장은 읽지 못했어요. 15MB 이하 JPG·PNG·WEBP만 올릴 수 있어요.').replace('{0}', String(bad)), 'err');
}
function addPhotos(c: MatrixClient, r: Room) {
  const f = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true });
  f.onchange = () => {
    const files = [...f.files ?? []]; if (!files.length) return; const say = h('p', { role: 'status', class: 'num' }), meter = h('progress', { max: files.length, value: 0 }), m = openModal(h('div', { class: 'club' }, h('h2', {}, '사진 올리기'), say, meter), { label: '사진 올리기' });
    void upload(c, r, files, (n) => { say.textContent = `${n} / ${files.length}`; meter.value = n; }).then(() => { m.close(); toast('앨범에 올렸어요.'); }, (e: unknown) => { m.close(); toast(message(e), 'err'); });
  };
  f.click();
}

/** 함께 볼 친구 고르기 */
function friendPick(c: MatrixClient, skip: readonly string[] = []) {
  const names = new Map<string, string>(); for (const r of c.rooms.values()) for (const [id, p] of Object.entries(r.members)) names.set(id, p.name);
  const all = friendList(friendsOf(c), names, []).filter((f) => !skip.includes(f.id)).map((f) => ({ f, el: h('input', { type: 'checkbox' }) }));
  return { box: all.length ? h('ul', { class: 'talk-list talk-pick' }, ...all.map(({ f, el }) => h('li', {}, h('label', { class: 'talk-row' }, avatar(f.name, undefined, f.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(f.name))), el)))) : h('p', { class: 'muted' }, '초대할 친구가 없어요. 친구를 먼저 추가해 주세요.'), picked: () => all.filter((x) => x.el.checked).map((x) => x.f.id) };
}
/** 초대하고 1:1 대화로 알린다 */
async function invite(c: MatrixClient, id: string, name: string, users: readonly string[]) {
  let bad = 0;
  for (const u of users) try { await c.invite(id, u); await c.send(await c.openDm(u), [tr('사진 앨범 "{0}"에 초대했어요. 사진첩에서 열어 보세요.').replace('{0}', name), location.origin + location.pathname + linkOf(id)].join('\n'), txnId()); } catch { bad++; }
  if (bad) toast(tr('{0}명은 초대하지 못했어요. 앨범 설정에서 다시 해 주세요.').replace('{0}', String(bad)), 'err');
}
function newAlbum(c: MatrixClient, up = '') {
  const name = field('앨범 이름', 30), open = h('input', { type: 'checkbox', checked: true }), who = friendPick(c);
  dialog(up ? '이 앨범 안에 새 앨범' : '새 앨범', [name, h('h3', {}, '함께 볼 친구 (안 고르면 나만 봐요)'), who.box, h('label', { class: 'talk-check' }, open, h('span', {}, '친구도 사진을 올릴 수 있게 하기'))], async () => {
    const n = name.value.trim(), me = c.session.userId; if (!n) throw new Error('앨범 이름을 적어 주세요.');
    const id = await c.create({ name: n, preset: 'private_chat', initial_state: [{ type: KIND, state_key: '', content: { kind: 'album' } }, { type: ALBUM_ROOM, state_key: '', content: { up } }, { type: 'm.room.history_visibility', state_key: '', content: { history_visibility: 'shared' } }],
      power_level_content_override: { users: { [me]: 100 }, events_default: open.checked ? 0 : 50, state_default: 50, invite: 50, kick: 50, redact: 50 } });
    await c.seen(id); await invite(c, id, n, who.picked()); location.hash = linkOf(id);
  }, '만들기');
}
function settings(c: MatrixClient, r: Room) {
  const me = c.session.userId, boss = power(r, me) >= 100, name = str(r.title, 30), rows: [string, () => unknown][] = [];
  if (boss) rows.push(['이름 바꾸기', () => { const n = field('앨범 이름', 30); n.value = name; dialog('이름 바꾸기', [n], async () => { if (!n.value.trim()) throw new Error('앨범 이름을 적어 주세요.'); await c.setState(r.id, 'm.room.name', { name: n.value.trim() }); }, '저장'); }],
    ['친구 초대하기', () => { const w = friendPick(c, people(r).map(([u]) => u)); dialog('친구 초대하기', [w.box], async () => { await invite(c, r.id, name, w.picked()); }, '초대'); }],
    [canOpen(r) ? '나만 사진 올리기' : '친구도 사진 올리기', async () => { await c.setState(r.id, 'm.room.power_levels', { ...stateOf(r, 'm.room.power_levels'), events_default: canOpen(r) ? 50 : 0 }); toast('바꿨어요.'); }],
    ['다른 앨범 안으로 옮기기', () => {
      const mine = albumsOf(c).filter((x) => !x.invite).map((x) => ({ id: x.id, up: upOf(x), title: x.title })), sel = h('select', { 'aria-label': '옮길 곳' }, h('option', { value: '' }, '맨 위'), ...mine.filter((x) => !trail(mine, x.id).includes(r.id) && trail(mine, x.id).length < DEPTH).map((x) => h('option', { value: x.id, selected: x.id === upOf(r) }, raw(x.title))));
      dialog('다른 앨범 안으로 옮기기', [sel, h('p', { class: 'muted' }, '윗 앨범을 함께 보지 않는 친구에게는 맨 위에 보여요.')], async () => { await c.setState(r.id, ALBUM_ROOM, { up: sel.value }); }, '옮기기');
    }]);
  rows.push(['함께 보는 사람', () => { const box = h('div', { class: 'club' }, h('h2', {}, '함께 보는 사람')), m = openModal(box, { label: '함께 보는 사람' });
    box.append(...people(r).map(([u, p]) => h('div', { class: 'talk-row' }, avatar(p.name, p.avatar, u), h('span', { class: 'talk-row__t' }, h('b', {}, raw(p.name)), h('small', {}, u === ownerOf(r) ? '앨범 주인' : p.membership === 'invite' ? '초대를 기다려요' : canOpen(r) ? '보고 올릴 수 있어요' : '볼 수 있어요')), boss && u !== me ? action('내보내기', async () => { await c.kick(r.id, u); m.close(); toast('내보냈어요.'); }, 'btn--sm btn--ghost') : null))); }]);
  rows.push(boss ? ['앨범 지우기', () => confirmAction('이 앨범을 지울까요? 함께 보던 친구도 더는 볼 수 없고 내가 올린 원본도 지워져요. 안에 있던 앨범은 맨 위로 나와요.', async () => {
    await loadAll(c, [r]); const mine = inAlbum(r).filter((s) => s.by === me && !kept(c, r.id, s.url)); for (const [u] of people(r)) if (u !== me) await c.kick(r.id, u);
    await dropLater(c, r.id, mine.map((s) => ({ eventId: s.id, url: s.url }))); await c.leave(r.id); location.hash = linkOf(); toast('앨범을 지웠어요.');
  })] : ['앨범에서 나가기', () => confirmAction('이 앨범에서 나갈까요? 다시 보려면 초대를 받아야 해요.', async () => { await c.leave(r.id); location.hash = linkOf(); })]);
  rowsSheet(name, [['', rows]]);
}
const canOpen = (r: Room) => Number(record(stateOf(r, 'm.room.power_levels')).events_default ?? 0) === 0;
/** 이 사진을 쓰는 다른 앨범, 내 스토리, 대화가 있는지. 있으면 원본은 남긴다 */
const kept = (c: MatrixClient, but: string, url: string) => [...c.rooms.values()].some((r) => r.id !== but && !r.invite && (kindOf(r) === 'album' ? inAlbum(r).some((s) => s.url === url) : r.msgs.some((m) => m.image?.mxc === url) || events(r).some((e) => !e.redacted && kindOf(r) === 'story' && storyPhotos(e).includes(url))));

/** 고른 사진 다루기 */
function putIn(c: MatrixClient, urls: readonly Shot[], done: () => void, here = '') {
  const list = albumsOf(c).filter((r) => !r.invite && r.id !== here && canAdd(c, r)); if (!list.length) { toast('먼저 앨범을 만들어 주세요.', 'err'); return; }
  const sel = h('select', { 'aria-label': '앨범' }, ...list.map((r) => h('option', { value: r.id }, raw(r.title))));
  dialog('앨범에 담기', [sel, h('p', { class: 'muted' }, '앨범을 함께 보는 친구에게도 보여요.')], async () => {
    const r = c.rooms.get(sel.value)!, have = new Set(inAlbum(r).map((s) => s.url)), items = urls.filter((s) => !have.has(s.url)).map((s) => ({ u: s.url, d: s.ts }));
    for (let i = 0; i < items.length; i += PER_POST) await c.event(r.id, PHOTO, { items: items.slice(i, i + PER_POST) }, txnId());
    toast(items.length ? tr('{0}장을 담았어요.').replace('{0}', String(items.length)) : '이미 모두 담겨 있어요.'); done();
  }, '담기');
}
function erase(c: MatrixClient, r: Room, list: readonly Shot[], done: () => void) {
  const me = c.session.userId, ok = list.filter((s) => s.by === me || power(r, me) >= 50); if (!ok.length) { toast('내가 올린 사진만 뺄 수 있어요.', 'err'); return; }
  confirmAction(tr('사진 {0}장을 앨범에서 뺄까요? 내가 올렸고 다른 곳에 없는 사진은 원본도 지워져요.').replace('{0}', String(ok.length)), async () => {
    const gone = ok.filter((s) => s.by === me && !kept(c, r.id, s.url)); await c.event(r.id, PHOTO, { del: ok.map((s) => s.url) }, txnId());
    await dropLater(c, r.id, gone.map((s) => ({ eventId: s.id, url: s.url }))); if (ok.length < list.length) toast('다른 사람이 올린 사진은 그대로 두었어요.'); done();
  });
}

export function photosPage(album = ''): ReturnType<typeof talkPage> {
  let tab: Tab = 'all', picking = false, asked = false, last = '', limit = 180, out: HTMLElement[] = []; const sel = new Map<string, Shot>();
  const again = () => { last = ''; paint(); }, stop = () => { picking = false; sel.clear(); again(); };
  return talkPage('사진첩', (c) => {
    const rooms = albumsOf(c), mine = rooms.filter((r) => !r.invite), rows = mine.map((r) => ({ id: r.id, up: upOf(r), r })), marks = marksOf(c), put = new Set(marks.put), here = album ? mine.find((r) => r.id === album) : undefined;
    if (!asked) { asked = true; void loadAll(c, here ? [here, ...mine] : mine).then(again); }
    const all = here ? inAlbum(here) : tab === 'albums' ? [] : gather(c), shots = here ? all : tab === 'fav' ? all.filter((s) => marks.fav.includes(s.url)) : tab === 'put' ? all.filter((s) => put.has(s.url)) : all.filter((s) => !put.has(s.url));
    const sign = JSON.stringify([tab, picking, limit, marks, shots.map((s) => s.url), rooms.map((r) => [r.id, r.title, r.invite, upOf(r), people(r).length, canOpen(r), tab === 'albums' || here ? inAlbum(r).length : 0])]); if (sign === last) return out; last = sign;
    const root = h('div', { class: 'club phs' }); out = [root];
    const view = (s: Shot, list: readonly Shot[], from: HTMLImageElement | null) => openPhotos(c, list.map((x): Msg => ({ id: x.url, sender: x.by, body: '', ts: x.ts, image: { mxc: x.url } })), s.url, null, false, (m) => { const on = marksOf(c).fav.includes(m.id); return [action(on ? '즐겨찾기 빼기' : '즐겨찾기', async () => { await setMark(c, 'fav', [m.id], !on); }, 'btn--ghost btn--sm')]; }, from);
    const cell = (s: Shot, list: readonly Shot[]) => {
      const b = h('button', { type: 'button', 'aria-label': tr('{0} 사진').replace('{0}', new Date(s.ts).toLocaleDateString(locale())), ...(picking && { 'aria-pressed': String(sel.has(s.url)) }), onclick: () => { if (!picking) { view(s, list, b.querySelector('img')); return; } if (sel.has(s.url)) sel.delete(s.url); else sel.set(s.url, s); b.setAttribute('aria-pressed', String(sel.has(s.url))); bar(); } }, pic(c, s.url), marks.fav.includes(s.url) ? h('i', { class: 'phs-fav', role: 'img', 'aria-label': '즐겨찾기' }, raw('★')) : null, picking ? h('i', { class: 'phs-tick', 'aria-hidden': 'true' }, icCheck()) : null);
      return b;
    };
    const tools = h('div', { class: 'phs-bar', role: 'toolbar', 'aria-label': '고른 사진' }), urls = () => [...sel.keys()], got = () => [...sel.values()];
    const bar = () => { const n = sel.size, allFav = n > 0 && urls().every((u) => marks.fav.includes(u)), act = (label: string, run: () => Promise<unknown>) => { const b = action(label, async () => { if (sel.size) await run(); }, 'btn--sm btn--ghost'); b.disabled = !n; return b; };
      set(tools, h('b', { role: 'status', class: 'num' }, tr('{0}장 골랐어요').replace('{0}', String(n))), h('div', {}, act(allFav ? '즐겨찾기 빼기' : '즐겨찾기', async () => { await setMark(c, 'fav', urls(), !allFav); stop(); }), act('앨범에 담기', async () => putIn(c, got(), stop, album)),
        here ? act('앨범에서 빼기', async () => erase(c, here, got(), stop)) : act(tab === 'put' ? '보관함에서 꺼내기' : '보관하기', async () => { await setMark(c, 'put', urls(), tab !== 'put'); toast(tab === 'put' ? '다시 사진에 보여요.' : '보관함으로 옮겼어요. 사진 목록에서는 보이지 않아요.'); stop(); }),
        act('기기에 저장', async () => { let i = 0; for (const s of got()) { const b = await c.image(s.url); await saveFile(mediaName(b.type || 'image/jpeg', s.ts, ++i), b); } toast('저장했어요.'); stop(); }))); };
    const grid = (list: readonly Shot[]) => h('div', { class: 'phs-grid' }, ...list.map((s) => cell(s, shots)));
    const months = () => { const cut = shots.slice(0, limit), f = new Intl.DateTimeFormat(locale(), { year: 'numeric', month: 'long' });
      return [...byMonth(cut).map((m) => h('section', {}, h('h3', {}, raw(f.format(m.ts))), grid(m.shots))), ...(shots.length > limit ? [action('더 보기', async () => { limit += 180; again(); })] : [])]; };
    const pickBtn = () => shots.length ? h('button', { type: 'button', class: 'phs-pick', onclick: () => { if (picking) stop(); else { picking = true; again(); } } }, picking ? '그만 고르기' : '고르기') : null;
    const count = (r: Room) => { const n = tr('{0}장').replace('{0}', String(inAlbum(r).length)), w = people(r).length; return w > 1 ? `${n} · ${tr('{0}명이 함께 봐요').replace('{0}', String(w))}` : n; };
    const tiles = (list: { r: Room }[]) => h('div', { class: 'phs-albums' }, ...list.map(({ r }) => { const first = inAlbum(r)[0] ?? under(rows, r.id).map((x) => inAlbum(x.r)[0]).find(Boolean); return h('a', { href: linkOf(r.id) }, h('span', {}, first ? pic(c, first.url) : icPlusBig()), h('b', {}, raw(r.title)), h('small', { class: 'num' }, raw(count(r)))); }));

    if (album && !here) { root.append(...rooms.filter((r) => r.invite && r.id === album).map((r) => asks(c, r)), h('p', { class: 'bd-empty' }, '초대를 받지 않았거나 지워진 앨범이에요.'), h('a', { class: 'btn btn--ghost', href: linkOf() }, '사진첩으로 가기')); return out; }
    if (here) {
      const path = trail(rows, here.id), subs = under(rows, here.id);
      root.append(h('nav', { class: 'phs-path', 'aria-label': '앨범 위치' }, h('a', { href: linkOf() }, '사진첩'), ...path.slice(0, -1).map((id) => h('a', { href: linkOf(id) }, raw(c.rooms.get(id)!.title)))),
        h('header', { class: 'phs-head' }, h('div', {}, h('h2', {}, raw(here.title)), h('small', { class: 'num' }, raw(count(here)))), h('button', { type: 'button', class: 'icon-btn', 'aria-label': '앨범 설정', onclick: () => settings(c, here) }, icGear())),
        h('div', { class: 'phs-acts' }, ...(canAdd(c, here) ? [action('사진 올리기', async () => addPhotos(c, here), 'btn--primary')] : []), ...(path.length < DEPTH ? [action('안에 앨범 만들기', async () => newAlbum(c, here.id))] : [])));
      if (subs.length) root.append(tiles(subs));
      root.append(...(shots.length ? [h('div', { class: 'phs-line' }, pickBtn()), ...months()] : [h('p', { class: 'bd-empty' }, '아직 사진이 없어요. 첫 사진을 올려 보세요.')]));
    } else {
      root.append(h('div', { class: 'phs-line' }, h('nav', { class: 'phs-tabs', 'aria-label': '사진첩 보기' }, ...TABS.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === tab), onclick: () => { tab = v; picking = false; sel.clear(); limit = 180; again(); } }, t))), pickBtn()));
      if (tab === 'albums' || tab === 'all') root.append(...rooms.filter((r) => r.invite).map((r) => asks(c, r)));
      if (tab === 'albums') root.append(action('새 앨범', async () => newAlbum(c), 'btn--primary'), mine.length ? tiles(under(rows, '')) : h('p', { class: 'bd-empty' }, '앨범이 없어요. 여행이나 모임 사진을 앨범으로 모아 친구와 함께 보세요.'));
      else {
        if (tab === 'all' && !picking) for (const y of onThisDay(shots).slice(0, 3)) root.append(h('section', { class: 'phs-day' }, h('h3', {}, raw(tr('{0}년 전 오늘').replace('{0}', String(y.years)))), h('div', {}, ...y.shots.slice(0, 12).map((s) => cell(s, y.shots)))));
        root.append(...(shots.length ? months() : [h('p', { class: 'bd-empty' }, tab === 'fav' ? '즐겨찾기한 사진이 없어요. 사진을 열어 즐겨찾기를 눌러 보세요.' : tab === 'put' ? '보관한 사진이 없어요.' : '대화에서 주고받은 사진과 앨범 사진이 여기에 모여요.')]));
      }
    }
    if (picking) { root.append(tools); bar(); }
    return out;
  });
}
const asks = (c: MatrixClient, r: Room) => h('section', { class: 'phs-ask' }, h('span', {}, h('b', {}, raw(str(r.title, 30) || tr('사진 앨범'))), h('small', {}, '함께 보자고 초대했어요')), action('거절', async () => { await c.leave(r.id); }, 'btn--sm btn--ghost'), action('들어가기', async () => { await c.join(r.id); location.hash = linkOf(r.id); }, 'btn--sm btn--primary'));
