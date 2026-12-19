import '../club.css';
import { h, set, raw as own } from '../ui/dom.ts';
import { talkPage, txnId } from '../talk/session.ts';
import { kindOf, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { board, postContent, commentContent, POST } from '../talk/kit/community.ts';
import { can } from '../talk/kit/groups.ts';
import { KitError } from '../talk/kit/errors.ts';
import { relOf, bodyOf } from '../talk/kit/event.ts';
import { votes, sortHot, withTags, TAGS } from '../talk/app/community2.ts';
import { ARTICLE, BOARD, POST_KINDS, article, boardRule, levelOf, canDo, readingMinutes, claps, clapContent, CLAP, canRepost, quoteNote, reviewLink, type PostKind } from '../talk/app/blog.ts';
import { openReport } from '../talk/room-tools.ts';
import { record, str, strings, href, link, panel, field, action, dialog, confirmAction, power, events, safeText, photoInput, uploadPhotos, photos, inviteButton, clubGate, ownerOf } from './club.ts';

const names: Record<PostKind, string> = { free: '자유 글', question: '질문', review: '후기', photo: '사진', notice: '공지', info: '정보' };
function level(r: Room, me: string) {
  const mine = events(r).filter((e) => e.sender === me && !e.redacted && e.type === 'm.room.message');
  const joined = r.state.get(`m.room.member|${me}`)?.origin_server_ts ?? Date.now();
  const manual = record(stateOf(r, 'com.kkakkabatalk.level').users)[me];
  return levelOf({ days: Math.max(0, Math.floor((Date.now() - joined) / 86400000)), read: strings(r.mine.get('com.kkakkabatalk.read')?.ids, 1000).length, posts: mine.filter((e) => !relOf(e).rel_type).length, likes: Math.max(0, [...votes(events(r)).entries()].filter(([id]) => mine.some((e) => e.event_id === id)).reduce((s, [, x]) => s + x.up, 0)), sanctioned: false }, Number.isInteger(manual) && Number(manual) >= 0 && Number(manual) <= 3 ? Number(manual) : 0);
}
function rule(r: Room) {
  const raw = stateOf(r, BOARD);
  const kinds = strings(raw.kinds).filter((x): x is PostKind => POST_KINDS.includes(x as PostKind));
  return boardRule(kinds.length ? kinds : [...POST_KINDS], ['photo'], typeof raw.minLevel === 'number' && Number.isInteger(raw.minLevel) ? raw.minLevel : 0, strings(raw.rules, 10));
}
function write(c: MatrixClient, r: Room) {
  const title = field('제목', 80), body = field('내용', 20000, true), tag = field('꼬리표 (쉼표로 구분)', 100), file = photoInput(), store = field('후기에 연결할 매장 아이디 (선택)', 40);
  const rating = h('select', { 'aria-label': '후기 별점' }, ...[5, 4, 3, 2, 1].map((n) => h('option', { value: n }, `${n}점`)));
  const kind = h('select', { 'aria-label': '글 종류' }, ...rule(r).kinds.filter((k) => k !== 'notice' || power(r, c.session.userId) >= 50).map((k) => h('option', { value: k }, names[k])));
  const lv = level(r, c.session.userId);
  dialog('글 쓰기', [kind, title, body, tag, store, rating, h('p', {}, '매장 연결은 후기에서만 가능해요. 실제 서버의 내 방문 도장을 확인하며, 글 내용은 쇼핑 서버로 보내지 않아요.'), ...(canDo(lv.lv, 'photo') || power(r, c.session.userId) >= 50 ? [file] : [h('p', {}, '일반 등급부터 사진을 올릴 수 있어요.')])], async () => {
    if (r.encrypted || r.invite) throw new KitError('invalid', '이 방에는 글을 쓸 수 없어요.');
    const t = safeText(r, c.session.userId, title.value), b = safeText(r, c.session.userId, body.value);
    const tags = tag.value.split(',').map((x) => x.trim().slice(0, 16)).filter(Boolean).slice(0, 5);
    let review: { storeId: string; rating: number } | undefined;
    if (store.value.trim()) {
      if (kind.value !== 'review' || !/^[\w-]{1,40}$/.test(store.value.trim())) throw new KitError('invalid', '후기 종류와 매장 아이디를 확인해 주세요.');
      const { api } = await import('../api/index.ts');
      if (api.mode !== 'http') throw new KitError('invalid', '실제 쇼핑 서버 연결 후 매장 후기를 연결할 수 있어요.');
      const stamps = await api.stamps();
      const stores = (Array.isArray(stamps.stores) ? stamps.stores : []).filter((x) => typeof x.storeId === 'string' && (Number.isFinite(x.stamps) && x.stamps > 0 || Number.isFinite(x.rewards) && x.rewards > 0)).map((x) => x.storeId);
      const checked = reviewLink(store.value.trim(), undefined, stores, []);
      review = { storeId: checked.storeId, rating: Number(rating.value) };
    }
    const input = { kind: kind.value as PostKind, title: t, body: b, tags, membersOnly: true, review };
    // 사진 업로드 전에 글 권한과 필수 내용을 확인한다.
    article({ ...rule(r), needPhoto: [] }, input, lv.lv, power(r, c.session.userId));
    const urls = await uploadPhotos(c, r, file);
    const content = article(rule(r), { ...input, photos: urls }, lv.lv, power(r, c.session.userId));
    safeText(r, c.session.userId, content.body);
    await c.event(r.id, 'm.room.message', withTags({ ...postContent(t, b), ...content }, tags, tags), txnId());
  });
}

/** 다른 앱을 위해 본문 첫 줄에 제목을 함께 넣어 보내므로, 우리 화면에서는 한 번만 보인다 */
const withoutTitle = (body: string, title: string) => body.startsWith(`${title}\n`) ? body.slice(title.length).trim() : body;

export function boardPage(id: string, eventId?: string) {
  const search = field('게시판 안에서 검색', 100), tag = field('꼬리표로 찾기', 16), order = h('select', { 'aria-label': '글 정렬' }, h('option', { value: 'new' }, '최신순'), h('option', { value: 'hot' }, '인기순'));
  const list = panel(), seen = new Set<string>();
  return talkPage('게시판', (c) => {
    const r = c.rooms.get(id), root = h('div', { class: 'club' }, link('커뮤니티', '#/club'));
    if (!r || r.encrypted || !['board', 'market', 'guestbook'].includes(kindOf(r))) { root.append(h('p', {}, '열 수 없는 게시판이에요.')); return [root]; }
    root.append(h('h2', {}, own(str(r.title, 80))));
    const gate = clubGate(c, r); if (gate) { root.append(gate); return [root]; }
    if (r.invite) { root.append(inviteButton(c, r)); return [root]; }
    if (kindOf(r) === 'market') {
      root.append(link('장터 열기', `#/market-talk/${encodeURIComponent(r.id)}`)); return [root];
    }
    const me = c.session.userId, raw = events(r), evs = raw.filter((e) => {
      if (e.type !== 'm.room.message') return true;
      const title = record(e.content[POST]).title;
      return (title === undefined || (typeof title === 'string' && title.length <= 100)) && typeof e.content.body === 'string' && e.content.body.length <= 21000;
    });
    const posts = board(evs, strings(r.pinned, 100));
    if (!eventId) {
      const lv = level(r, me);
      root.append(h('p', {}, `내 등급: ${lv.name} · 불러온 활동 기준`), action('글 쓰기', async () => { write(c, r); }), search, tag, order, list);
      if (power(r, me) >= 50) root.append(action('회원 등급 지정', async () => {
        const who = field('회원 아이디', 401), select = h('select', { 'aria-label': '등급' }, ...['새내기', '일반', '정회원', '우수회원'].map((name, i) => h('option', { value: i }, name)));
        dialog('회원 등급', [who, select], async () => {
          if (r.members[who.value]?.membership !== 'join') throw new KitError('invalid', '가입한 회원을 골라 주세요.');
          await c.setState(r.id, 'com.kkakkabatalk.level', { users: { ...record(stateOf(r, 'com.kkakkabatalk.level').users), [who.value]: Number(select.value) } });
        });
      }));
      const show = () => {
        const filtered = posts.filter((p) => (p.title + ' ' + bodyOf(evs.find((e) => e.event_id === p.id)!)).toLowerCase().includes(search.value.toLowerCase()) && (!tag.value || strings(evs.find((e) => e.event_id === p.id)?.content[TAGS]).includes(tag.value)));
        const sorted = order.value === 'hot' ? sortHot(filtered, votes(evs)) : [...filtered].sort((a, b) => b.ts - a.ts);
        sorted.sort((a, b) => Number(b.pinned) - Number(a.pinned));
        set(list, ...(sorted.length ? sorted.map((p) => panel(link(`${p.pinned ? '📌 ' : ''}${p.title}`, href('board', id, p.id)), h('p', {}, p.preview), h('small', {}, `댓글 ${p.comments} · 추천 ${votes(evs).get(p.id)?.score ?? 0}`))) : [h('p', {}, '아직 글이 없어요.') ]));
      };
      search.oninput = show; tag.oninput = show; order.onchange = show; show();
    } else {
      root.append(link('글 목록', href('board', id)));
      const e = evs.find((e) => e.event_id === eventId && !e.redacted && record(e.content[POST]).title);
      if (!e) { root.append(h('p', {}, '글이 삭제됐거나 아직 불러오지 못했어요.')); }
      else {
        const a = record(e.content[ARTICLE]), title = str(record(e.content[POST]).title, 100), applause = claps(evs, eventId);
        root.append(h('h3', {}, own(title)), h('p', { class: 'club-body' }, own(withoutTitle(bodyOf(e), title))), h('small', {}, `읽는 시간 약 ${readingMinutes(bodyOf(e))}분 · ${str(r.members[e.sender]?.name, 80) || e.sender}`), photos(c, a.photos));
        const review = record(a.review), store = str(review.storeId, 40);
        if (/^[\w-]{1,40}$/.test(store)) root.append(link('후기 매장 보기', `#/store/${encodeURIComponent(store)}`));
        root.append(action(`추천 ${votes(evs).get(eventId)?.score ?? 0}`, async () => { await c.event(id, 'm.reaction', { 'm.relates_to': { rel_type: 'm.annotation', event_id: eventId, key: '▲' } }, txnId()); }), action(`박수 ${applause.total}`, async () => { await c.event(id, CLAP, clapContent(eventId, claps(events(r), eventId).mine(me), 1), txnId()); }));
        if (stateOf(r, 'm.room.join_rules').join_rule === 'public' && canRepost(e)) root.append(action('내 스토리에 인용', async () => {
          const own = [...c.rooms.values()].find((x) => !x.invite && !x.encrypted && kindOf(x) === 'story' && ownerOf(x) === me);
          if (!own) throw new KitError('required', '스토리 화면에서 내 스토리를 먼저 만들어 주세요.');
          const note = field('덧붙일 말', 500);
          dialog('인용하기', [note], async () => {
            const fresh = events(r).find((x) => x.event_id === e.event_id); if (!fresh || !canRepost(fresh)) throw new KitError('noForward', '퍼 올 수 없는 글이에요.');
            await c.event(own.id, 'm.room.message', { ...quoteNote(safeText(own, me, note.value), { roomId: id, eventId, title }), 'com.kkakkabatalk.story': { short: true } }, txnId());
          });
        }));
        if (can('pin', power(r, me), 0, Number(stateOf(r, 'm.room.power_levels').state_default) || 50)) root.append(action(r.pinned.includes(eventId) ? '공지 해제' : '공지 고정', async () => { await c.setPinned(id, { pinned: r.pinned.includes(eventId) ? r.pinned.filter((x) => x !== eventId) : [...r.pinned, eventId].slice(-100) }); }));
        const controls = (target: typeof e) => {
          const m = r.msgs.find((x) => x.id === target.event_id)!;
          const box = h('div', { class: 'club-row' }, action('신고', async () => { openReport(c, r, m); }));
          if (target.sender === me || can('redactOthers', power(r, me), 0, Number(stateOf(r, 'm.room.power_levels').redact) || 50)) box.append(action('삭제', async () => { confirmAction('이 글을 모두에게서 삭제할까요? 되돌릴 수 없어요.', async () => { await c.remove(id, target.event_id, txnId()); }); }));
          return box;
        };
        root.append(controls(e));
        for (const reply of evs.filter((x) => !x.redacted && x.type === 'm.room.message' && relOf(x).rel_type === 'm.thread' && relOf(x).event_id === eventId)) root.append(panel(h('b', {}, own(str(r.members[reply.sender]?.name, 80) || reply.sender)), h('p', { class: 'club-body' }, own(bodyOf(reply).slice(0, 1000))), controls(reply)));
        root.append(action('댓글 쓰기', async () => {
          const body = field('댓글', 1000, true);
          dialog('댓글 쓰기', [body], async () => { const text = safeText(r, me, body.value.trim()); if (!text) throw new KitError('required', '댓글을 넣어 주세요.'); await c.event(id, 'm.room.message', commentContent(eventId, text), txnId()); });
        }));
        if (!seen.has(eventId)) { seen.add(eventId); const ids = [...new Set([...strings(r.mine.get('com.kkakkabatalk.read')?.ids, 1000), eventId])].slice(-1000); void c.setAccount('com.kkakkabatalk.read', { ids }, id).catch(() => { seen.delete(eventId); }); }
      }
    }
    if (r.prev) root.append(action('더 보기', async () => { await c.older(r); }));
    root.append(h('p', {}, '검색·인기순은 불러온 글 안에서만 적용돼요.'));
    return [root];
  });
}
