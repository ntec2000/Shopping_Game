/**
 * 커뮤니티 게시판 목록: 게시판 줄(HIT·전체·게시판들), 전체글·인기글·구독글, 주제 표, 정렬과 필터, 공지 줄, 글 줄.
 * 공개 게시판(광장) 첫 화면은 여러 게시판을 모아 보이고, 게시판 하나를 열어도 같은 모양이다.
 */
import { blank, clearBtn } from '../ui/blank.ts';
import '../forum.css';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { icon, icSearch } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import '../lay.css';
import { adTop } from '../ui/ads.ts';
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { dataUrl, message, paint, txnId } from '../talk/session.ts';
import { isSpace, kindOf, stateOf, statesOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { friendsOf, blockedOf } from '../talk/friends.ts';
import { board } from '../talk/kit/community.ts';
import { DOWN, CHANNEL, UP } from '../talk/app/community2.ts';
import { readNotice } from '../talk/app/club3.ts';
import { readSubs, shortTime, sift, SIEVE, tally, TOPICS, type Item, type Order, type Sieve } from '../talk/app/forum.ts';
import { deskInfo } from '../talk/desk.ts';
import { coverOf } from '../talk/video-cover.ts';
import { action, clubGate, href, power, record, str, strings } from './club.ts';
import { boardCard, nameOf } from './post-card.ts';
import { markRow } from '../talk/marks.ts';
import { isT16, TYPE_MARK, typeOf } from '../talk/app/type16.ts';
import { filesOf } from './post-tools.ts';
import { boardEvents, noticesOf, READ, write } from './board.ts';

const SUBS = 'com.kkakkabatalk.forum';
const icDown = icon('M6 9l6 6 6-6'), icClock = icon('M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3 2'), icSift = icon('M4 7h16', 'M4 12h10', 'M4 17h7', 'M18 14v6', 'M15 17h6'), icWrite = icon('M4 20l1-4L16 5l3 3L8 19z'), icFind = icon('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M20 20l-4-4');
export const icThumb = icon('M7 11v9H4v-9z', 'M7 11l4-8c1.700 0 2.500 1.200 2.200 3l-.700 4h6a2 2 0 0 1 2 2.400l-1.200 6A2 2 0 0 1 17.300 20H7');
let square = '', asked = false;
/** 관리자가 만든 공개 게시판인지. 서버가 알려 준 방만 믿는다 */
export function isSquare(id: string | undefined): boolean {
  if (!asked) { asked = true; void deskInfo().then((d) => { if (d.square) { square = d.square; paint(); } }); }
  return !!id && id === square;
}
/** 이 게시판에서 고를 수 있는 주제: 운영진이 정한 말머리, 없으면 공개 게시판은 정해 둔 주제 */
export const topicsOf = (r: Room, space: Room | undefined): readonly string[] => { const t = strings(record(stateOf(r, CHANNEL)).tags, 20); return t.length ? t : isSquare(space?.id) ? TOPICS : []; };

/* 조회 수: 서버가 회원마다 하루 한 번 센 합계. 통계가 꺼져 있거나 예전 서버면 보이지 않는다 */
const reads = new Map<string, { at: number; n: Record<string, number> | null }>();
function viewsOf(id: string, owner: boolean) {
  const had = reads.get(id); if (had && Date.now() - had.at < 60_000) return had.n;
  reads.set(id, { at: Date.now(), n: had?.n ?? null });
  void Promise.resolve().then(loadFeatures).then(async () => { if (!featureOn('stats')) return; if (owner && !had) await api.raw('GET', `/v1/stats?kind=board&scope=${encodeURIComponent(id)}&days=7`).catch(() => {}); /* 방장이 한 번 열어야 서버가 세기 시작한다 */ const x = await api.raw<{ reads: Record<string, number> }>('GET', `/v1/stats/board-reads?room=${encodeURIComponent(id)}`); reads.set(id, { at: Date.now(), n: x.reads ?? {} }); paint(); }).catch(() => {});
  return had?.n ?? null;
}
/* 활동 포인트 표에서 추천 한 번의 값. 꺼져 있으면 0 */
let likeP = 0, likeAt = 0;
export function likePoint() {
  if (Date.now() - likeAt > 600_000) { likeAt = Date.now(); void Promise.resolve().then(loadFeatures).then(async () => { if (!featureOn('activity') || !featureOn('actevents')) { likeP = 0; return; } const x = await api.raw<{ rows: { id: string; points: number }[] }>('GET', '/v1/activity/events'); const n = x.rows.find((r) => r.id === 'like')?.points ?? 0; if (n !== likeP) { likeP = n; paint(); } }).catch(() => {}); }
  return likeP;
}
/** 추천이나 반대. 같은 것을 다시 누르면 취소하고, 다른 것을 누르면 바꾼다 */
export async function vote(c: MatrixClient, r: Room, id: string, key: typeof UP | typeof DOWN) {
  const t = tally(boardEvents(r), c.session.userId)(id), same = t.mine.some((x) => x.key === key);
  for (const x of t.mine) await c.remove(r.id, x.id, txnId());
  if (!same) await c.event(r.id, 'm.reaction', { 'm.relates_to': { rel_type: 'm.annotation', event_id: id, key } }, txnId());
}
export function voteButtons(c: MatrixClient, r: Room, id: string, t: ReturnType<ReturnType<typeof tally>>, points = 0) {
  const one = (key: typeof UP | typeof DOWN, label: string, n: number, extra = '') => { const b = h('button', { type: 'button', class: key === UP ? 'fm-up' : 'fm-down', 'aria-pressed': String(t.voted === key) }, icThumb(), h('span', {}, label), h('b', { class: 'num' }, String(n)), extra ? h('small', {}, extra) : null); b.addEventListener('click', () => { b.disabled = true; void vote(c, r, id, key).catch((e) => toast(message(e), 'err')).finally(() => { b.disabled = false; }); }); return b; };
  return [one(UP, '추천', t.up, points && !t.voted ? `+${points}P` : ''), one(DOWN, '반대', t.down)];
}

const pics = new Map<string, string>();
function thumb(c: MatrixClient, x: Row) {
  const key = x.url || x.clip?.url || ''; if (!key) return null; const img = h('img', { alt: '', loading: 'lazy' }) as HTMLImageElement, had = pics.get(key);
  if (had) img.src = had; else void (x.url ? c.image(x.url).then(dataUrl) : coverOf(c, x.clip!)).then((s) => { if (pics.size > 200) pics.delete(pics.keys().next().value!); pics.set(key, s); img.src = s; }, () => { img.hidden = true; });
  return h('span', { class: x.url ? 'fm-pic' : 'fm-pic is-clip' }, img);
}
interface Row extends Item { room: Room; where: string; name: string; url: string; clip?: ReturnType<typeof filesOf>[number] }
function rowsOf(c: MatrixClient, boards: readonly Room[], many: boolean): Row[] {
  const me = c.session.userId, pals = friendsOf(c).friends, off = new Set(blockedOf(c));
  return boards.flatMap((room) => {
    const evs = boardEvents(room), byId = new Map(evs.map((e) => [e.event_id, e])), t = tally(evs, me), done = new Set(strings(room.mine.get(READ)?.ids, 1000)), views = viewsOf(room.id, power(room, me) >= 100);
    return board(evs, noticesOf(room, evs)).filter((p) => !off.has(p.sender)).map((p): Row => {
      const e = byId.get(p.id)!, card = boardCard(e), tags = card.tags ?? [], clip = filesOf(e).find((f) => /^video\/(mp4|webm|quicktime)$/.test(f.type)), url = card.photos[0] ?? '';
      return { id: p.id, ts: p.ts, title: p.title || (card.text ?? '').slice(0, 60), text: card.text ?? '', topic: tags[0] ?? '', tags, sender: p.sender, up: t(p.id).up, comments: p.comments, ...(views ? { views: views[p.id] ?? 0 } : {}), photo: !!url, video: !!clip, mine: p.sender === me, friend: !!pals[p.sender], read: done.has(p.id), pin: p.pinned ? readNotice(e.content).must ? 2 : 1 : 0, ...(isT16(e.content[TYPE_MARK]) ? { t16: e.content[TYPE_MARK] } : {}), room, where: many ? str(room.title, 40) : '', name: nameOf(room, p.sender), url, clip };
    });
  });
}

const rowOf = (c: MatrixClient, x: Row) => h('li', {}, h('a', { class: x.read ? 'fm-row is-read' : 'fm-row', href: href('board', x.room.id, x.id) },
      h('span', { class: 'fm-t' }, h('span', { class: 'fm-line' }, x.pin ? h('em', { class: 'fm-pin' }, x.pin === 2 ? '필독' : '공지') : x.topic || x.where ? h('em', {}, raw(`[${x.topic ? tr(x.topic) : x.where}]`)) : null, h('b', {}, raw(x.title)), x.comments ? h('i', { class: 'fm-n num', 'aria-label': tr('댓글 {0}개').replace('{0}', String(x.comments)) }, `(${x.comments})`) : null, Date.now() - x.ts < 86_400_000 ? h('i', { class: 'fm-new', 'aria-label': '새 글' }, 'N') : null),
        h('small', { class: 'num' }, h('span', {}, raw(x.name)), markRow(c, x.sender), x.t16 ? h('span', {}, raw(x.t16)) : null, h('span', {}, shortTime(x.ts, Date.now(), (n) => n ? tr('{0}분 전').replace('{0}', String(n)) : tr('방금'))), x.views === undefined ? null : h('span', {}, `${tr('조회')} ${x.views}`), h('span', {}, `${tr('추천')} `, x.up ? h('strong', {}, String(x.up)) : '0'))),
      thumb(c, x)));
/** 커뮤니티 첫 화면의 공개 게시판 새 글: 고정 글 먼저. 가입 규칙을 확인하지 않은 게시판은 빼고, 글이 없으면 null */
export function squareNews(c: MatrixClient, sq: Room, n = 5) {
  const boards = statesOf(sq, 'm.space.child').map((x) => c.rooms.get(x.state_key)).filter((x): x is Room => !!x && !x.invite && !x.encrypted && kindOf(x) === 'board' && !clubGate(c, x)), l = rowsOf(c, boards, true).sort((a, b) => b.pin - a.pin || b.ts - a.ts).slice(0, n);
  return l.length ? h('ul', { class: 'fm-list' }, ...l.map((x) => rowOf(c, x))) : null;
}
/** 커뮤니티 첫 화면: 들어간 모임과 공개 게시판의 글을 한 줄로. 가입 규칙을 확인하지 않은 모임의 글은 빼고 확인하는 곳을 알려 준다. 묶음은 게시판 이름과 말머리로 고른다 */
const KINDS: [string, RegExp | null][] = [['전체', null], ['동네 소식', /동네|소식|정보|후기|공지|행사/], ['취미 모임', /취미|모임|운동|음악|책|게임|공예|문화|공부|여행|반려/], ['나눔', /나눔|무료|드려요|드립니다/]];
let kind = 0;
export function clubFeed(c: MatrixClient, spaces: readonly Room[], start: () => unknown): HTMLElement {
  const found = [...new Set(spaces.flatMap((s) => statesOf(s, 'm.space.child').map((x) => c.rooms.get(x.state_key))))].filter((x): x is Room => !!x && !x.invite && !x.encrypted && kindOf(x) === 'board'), gates = found.map((r) => clubGate(c, r)), boards = found.filter((_, i) => !gates[i]), gate = gates.find((g) => g !== null), can = boards.filter((r) => str(record(stateOf(r, CHANNEL)).kind) !== 'notice' || power(r, c.session.userId) >= 50);
  const root = h('div', { class: 'ly' }), all = rowsOf(c, boards, true).sort((a, b) => b.ts - a.ts), marks = new Map(boards.map((r) => [r.id, tally(boardEvents(r), c.session.userId)]));
  const card = (x: Row) => { const t = marks.get(x.room.id)!(x.id), up = h('button', { type: 'button', 'aria-pressed': String(t.voted === UP), 'aria-label': `${tr('추천')} ${t.up}`, onclick: () => { up.disabled = true; void vote(c, x.room, x.id, UP).catch((e) => toast(message(e), 'err')).finally(() => { up.disabled = false; }); } }, emoji3d('👍', 18), h('span', { class: 'num' }, String(t.up)));
    return h('article', { class: 'ly-post' }, h('a', { href: href('board', x.room.id, x.id) }, h('small', {}, raw(`${x.where} · ${shortTime(x.ts, Date.now(), (n) => n ? tr('{0}분 전').replace('{0}', String(n)) : tr('방금'))}`)), h('b', {}, raw(x.title)), x.text && x.text !== x.title ? h('p', {}, raw(x.text.slice(0, 200))) : null, thumb(c, x)), h('div', {}, up, h('a', { href: href('board', x.room.id, x.id) }, emoji3d('💬', 18), h('span', { class: 'num' }, tr('댓글 {0}').replace('{0}', String(x.comments)))))); };
  const draw = () => { const re = KINDS[kind]![1], list = all.filter((x) => !re || re.test(`${x.where} ${x.tags.join(' ')} ${x.title}`));
    set(root, h('div', { class: 'ly-pick is-row', role: 'group', 'aria-label': '글 종류' }, ...KINDS.map(([n], i) => h('button', { type: 'button', 'aria-pressed': String(i === kind), onclick: () => { kind = i; draw(); } }, n))),
      h('div', {}, action('글쓰기', async () => { if (can.length) await write(c, can); else await start(); }, 'btn--sm')), gate, ...list.slice(0, 20).map(card), list.length ? null : h('p', { class: 'bd-empty' }, all.length ? '여기에 맞는 글이 없어요.' : '모임에 들어가거나 공개 게시판을 열면 글이 여기에 보여요.')); };
  draw(); return root;
}
/** 위젯용: 공개 게시판의 새 글 제목 */
export async function latest(c: MatrixClient, n: number) { square ||= (await deskInfo()).square ?? ''; const sq = [...c.rooms.values()].find((r) => isSpace(r) && !r.invite && isSquare(r.id)), boards = sq ? statesOf(sq, 'm.space.child').map((x) => c.rooms.get(x.state_key)).filter((x): x is Room => !!x && !x.invite && !x.encrypted && kindOf(x) === 'board') : []; return rowsOf(c, boards, true).sort((a, b) => b.ts - a.ts).slice(0, n).map((x) => ({ title: x.title, href: href('board', x.room.id, x.id) })); }

let hitNext = false; // 게시판 화면의 HIT을 누르고 넘어올 때
const ORDERS: [Order, string][] = [['new', '최신순'], ['up', '추천순'], ['talk', '댓글 많은 순'], ['view', '조회순']];
/** 화면을 다시 그려도 고른 것이 남게 밖에서 한 번 만들고, 그릴 때마다 돌려받은 함수를 부른다 */
export function forum(onView?: (v: 'gallery' | 'days') => void) {
  let s: Sieve = { ...SIEVE }, hit = false, shown = 30, wide = false, finding = false; const search = h('input', { class: 'inp', type: 'search', maxlength: 100, placeholder: tr('제목과 내용에서 찾기'), 'aria-label': '게시판 안에서 검색' }) as HTMLInputElement, ads = [adTop(1), adTop(2)];
  return (c: MatrixClient, boards: readonly Room[], space: Room | undefined, siblings: readonly Room[], here?: string): HTMLElement => {
    if (hitNext && !here) { hitNext = false; hit = true; }
    const root = h('div', { class: 'fm' }), many = boards.length > 1, me = c.session.userId, subs = readSubs(c.account.get(SUBS)), all = rowsOf(c, boards, many);
    const topics = [...new Set(boards.flatMap((r) => topicsOf(r, space)))], list0 = (many && isSquare(space?.id) ? TOPICS : topics.length ? topics : [...new Set(all.flatMap((x) => x.tags))]).slice(0, 24);
    const writable = boards.filter((r) => str(record(stateOf(r, CHANNEL)).kind) !== 'notice' || power(r, me) >= 50), list = h('div', { class: 'fm-body' });
    const redraw = () => { const y = root.querySelector('.fm-nav')?.scrollLeft ?? 0, next = build(); set(root, ...next); const n = root.querySelector('.fm-nav'); if (n) n.scrollLeft = y; root.querySelector('.fm-topics [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); };
    const pickTab = (tab: Sieve['tab']) => { s = { ...s, tab }; shown = 30; redraw(); };
    const body = () => {
      const now = Date.now(), base = hit ? { ...s, tab: 'hot' as const } : s, { notices, posts } = sift(all, { ...base, subs }, now), rows = posts as Row[], cut = rows.slice(0, shown), more = rows.length - cut.length;
      set(list, ...(s.tab === 'sub' && !hit ? [subBox()] : []), ...(notices.length ? [h('ul', { class: 'fm-list is-notice' }, ...(notices as Row[]).slice(0, 5).map((x) => rowOf(c, x)))] : []),
        ...(cut.length ? [h('ul', { class: 'fm-list' }, ...cut.slice(0, 7).map((x) => rowOf(c, x))), ...(cut.length > 7 ? [ads[0]!, h('ul', { class: 'fm-list' }, ...cut.slice(7).map((x) => rowOf(c, x)))] : [])] : [s.q || s.topic || s.photo || s.video || s.mine || s.unread || s.t16 ? blank(icSearch, '찾는 글이 없어요.', '', clearBtn(() => { s = { ...SIEVE, tab: s.tab, order: s.order, hideNotice: s.hideNotice }; search.value = ''; finding = false; shown = 30; redraw(); })) : blank(icWrite, hit || s.tab === 'hot' ? '아직 인기글이 없어요. 마음에 드는 글에 추천을 눌러 보세요.' : s.tab === 'sub' ? '구독한 주제의 글과 친구가 쓴 글이 여기에 모여요.' : '첫 글을 남겨 보세요.')]),
        ...(more > 0 ? [h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => { shown += 30; body(); } }, tr('더 보기 ({0}개 남음)').replace('{0}', String(more)))] : []),
        ...(boards.some((r) => r.prev) ? [action('지난 글 더 불러오기', async () => { await Promise.all(boards.filter((r) => r.prev).map((r) => c.older(r))); }, 'btn--ghost btn--block')] : []), ads[1]!);
    };
    const save = (next: string[]) => c.setAccount(SUBS, { subs: next.slice(0, 50) }).catch((e) => toast(message(e), 'err'));
    const subBox = () => h('section', { class: 'fm-subs' }, h('b', {}, '구독할 주제를 골라요'), h('div', {}, ...list0.map((t) => { const on = subs.includes(t); return h('button', { type: 'button', 'aria-pressed': String(on), onclick: (e: Event) => { (e.currentTarget as HTMLButtonElement).disabled = true; void save(on ? subs.filter((x) => x !== t) : [...subs, t]); } }, raw(tr(t))); })));
    const sieve = () => {
      const box = (key: 'photo' | 'video' | 'mine' | 'unread' | 'hideNotice', label: string) => { const i = h('input', { type: 'checkbox', checked: s[key] }) as HTMLInputElement; i.onchange = () => { s = { ...s, [key]: i.checked }; }; return h('label', { class: 'fm-check' }, h('span', {}, label), i); };
      const kinds = [...new Set(all.flatMap((x) => x.t16 ? [x.t16] : []))].sort(), mine = typeOf(c.me.extra), type = h('select', { class: 'inp', 'aria-label': '성격 유형으로 보기' }, h('option', { value: '' }, '모든 유형'), ...kinds.map((t) => h('option', { value: t }, raw(t === mine ? tr('{0} (나와 같음)').replace('{0}', t) : t)))); type.value = s.t16; type.onchange = () => { s = { ...s, t16: type.value }; };
      const m = openModal(h('div', { class: 'sheet fm-sieve' }, h('h2', {}, '필터'), box('photo', '사진 있는 글만'), box('video', '영상 있는 글만'), box('mine', '내가 쓴 글만'), box('unread', '안 읽은 글만'), box('hideNotice', '공지 숨기기'), kinds.length ? h('label', { class: 'fm-check' }, h('span', {}, '글쓴이 성격 유형'), type) : null,
        ...(onView ? [h('div', { class: 'fm-views' }, h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => { m.close(); onView('gallery'); } }, '사진으로 보기'), h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => { m.close(); onView('days'); } }, '날짜별로 보기'))] : []),
        h('button', { type: 'button', class: 'btn btn--block', onclick: () => { m.close(); } }, '적용하기')), { label: '필터', onClose: () => { shown = 30; redraw(); } });
    };
    const writeBtn = () => { const b = action('글 쓰기', () => write(c, writable), ''); b.className = 'fm-write'; b.prepend(icWrite()); return b; };
    const build = (): HTMLElement[] => {
      const nav = h('nav', { class: 'fm-nav', 'aria-label': '게시판' }), home = space ? href('club', space.id) : '#/club', tab = (label: string | Text, on: boolean, run: () => void) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: run }, label);
      if (here) nav.append(h('a', { href: home, onclick: () => { hitNext = true; } }, 'HIT'), h('a', { href: home }, '전체')); else nav.append(tab('HIT', hit, () => { hit = true; redraw(); }), tab('전체', !hit, () => { hit = false; redraw(); }));
      if (isSquare(space?.id) && featureOn('boardrank')) nav.append(h('a', { href: '#/ranking/board' }, '커뮤니티 순위'));
      nav.append(...siblings.map((r) => h('a', { href: href('board', r.id), ...(r.id === here ? { 'aria-current': 'page' } : {}) }, raw(str(r.title, 20)))));
      const order = h('select', { 'aria-label': '정렬' }, ...ORDERS.filter(([k]) => k !== 'view' || all.some((x) => x.views !== undefined)).map(([k, t]) => h('option', { value: k }, t))) as HTMLSelectElement; order.value = s.order; order.onchange = () => { s = { ...s, order: order.value as Order }; shown = 30; body(); };
      const on = [s.photo, s.video, s.mine, s.unread, s.hideNotice, s.t16].filter(Boolean).length; body();
      return [nav, ...(hit ? [h('p', { class: 'fm-hit' }, '이번 주에 추천과 댓글을 많이 받은 글이에요.')] : [h('div', { class: 'fm-tabs', role: 'group', 'aria-label': '글 모음' }, tab('전체글', s.tab === 'all', () => pickTab('all')), tab('인기글', s.tab === 'hot', () => pickTab('hot')), tab('구독글', s.tab === 'sub', () => pickTab('sub'))),
        ...(list0.length && s.tab !== 'sub' ? [h('div', { class: wide ? 'fm-top is-wide' : 'fm-top' }, h('div', { class: 'fm-topics', role: 'group', 'aria-label': '주제' }, ...['', ...list0].map((t) => tab(t ? raw(tr(t)) : '전체 주제', s.topic === t, () => { s = { ...s, topic: t }; shown = 30; redraw(); }))), list0.length > 4 ? h('button', { type: 'button', class: 'fm-wide', 'aria-expanded': String(wide), 'aria-label': wide ? '주제 접기' : '주제 모두 보기', onclick: () => { wide = !wide; redraw(); } }, icDown()) : null)] : [])]),
        h('div', { class: 'fm-bar' }, h('span', { class: 'fm-order' }, icClock(), hit || s.tab === 'hot' ? h('span', {}, '인기순') : order, hit || s.tab === 'hot' ? null : icDown()), h('button', { type: 'button', class: 'fm-sift', onclick: sieve }, icSift(), '필터', on ? h('b', { class: 'num' }, String(on)) : null),
          h('button', { type: 'button', class: 'fm-find', 'aria-expanded': String(finding || !!s.q), 'aria-label': '게시판 안에서 검색', onclick: () => { finding = !(finding || s.q); if (!finding) { search.value = ''; s = { ...s, q: '' }; } redraw(); if (finding) search.focus(); } }, icFind())),
        ...(finding || s.q ? [search] : []), list, ...(writable.length ? [writeBtn()] : [])];
    };
    search.oninput = () => { s = { ...s, q: search.value }; shown = 30; body(); };
    set(root, ...build()); return root;
  };
}
