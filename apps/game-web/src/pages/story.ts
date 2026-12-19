import '../club.css';
import { h, raw } from '../ui/dom.ts';
import { talkPage, txnId, paint } from '../talk/session.ts';
import { kindOf, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { storyRoom, guestbookRoom, storyPost, shortPost, feed, STORY } from '../talk/kit/feed.ts';
import { KitError } from '../talk/kit/errors.ts';
import { ARTICLE, article, boardRule, readingMinutes, claps, clapContent, CLAP, SUBSCRIBE, subscribeRecord, canRepost, quoteNote } from '../talk/app/blog.ts';
import { openReport } from '../talk/room-tools.ts';
import { kindState, record, str, href, link, field, panel, action, dialog, confirmAction, events, safeText, photoInput, uploadPhotos, photos, friends, inviteButton, roomId, ownerOf } from './club.ts';

const owner = ownerOf;
const story = (r: Room) => kindOf(r) === 'story' || stateOf(r, 'm.room.create')[STORY] === true;
function compose(c: MatrixClient, r: Room) {
  const mode = h('select', { 'aria-label': '글 종류' }, h('option', { value: 'story' }, '스토리'), h('option', { value: 'short' }, '짧은 글 (500자)'), h('option', { value: 'blog' }, '블로그 긴 글'));
  const title = field('긴 글 제목', 80), body = field('내용', 20000, true), file = photoInput();
  dialog('내 글 쓰기', [mode, title, body, file], async () => {
    const text = safeText(r, c.session.userId, body.value);
    let content: Record<string, unknown>;
    if (mode.value === 'short') content = shortPost(text);
    else if (mode.value === 'blog') {
      const t = safeText(r, c.session.userId, title.value);
      article(boardRule(['free'], [], 0), { kind: 'free', title: t, body: text }, 3, 100);
      const urls = await uploadPhotos(c, r, file);
      content = { ...article(boardRule(['free'], [], 0), { kind: 'free', title: t, body: text, photos: urls, membersOnly: true }, 3, 100), [STORY]: { photos: urls.map((url) => ({ url })) } };
    } else {
      if (text.length > 2000) throw new KitError('tooLong', '스토리는 2,000자까지예요. 긴 글을 골라 주세요.');
      const urls = await uploadPhotos(c, r, file); content = storyPost(text, urls.map((url) => ({ url })));
    }
    safeText(r, c.session.userId, str(content.body, 21000));
    await c.event(r.id, 'm.room.message', { ...content, [ARTICLE]: { ...record(content[ARTICLE]), membersOnly: true } }, txnId());
  });
}
export function storyPage(id?: string) {
  let moment: typeof import('../talk/moment-ui.ts') | undefined, disposed = false;
  void import('../talk/moment-ui.ts').then((m) => { if (!disposed) { moment = m; paint(); } }).catch(() => {});
  const page = talkPage('스토리·블로그', (c) => {
    const root = h('div', { class: 'club' }, id ? link('피드', '#/story') : null), me = c.session.userId;
    const rooms = [...c.rooms.values()].filter((r) => !r.encrypted && story(r));
    const mine = rooms.find((r) => !r.invite && owner(r) === me);
    if (moment && (!id || rooms.some((r) => r.id === id && !r.invite))) root.append(moment.momentPanel(c));
    if (!mine) root.append(action('내 스토리 만들기', async () => {
      const checks = friends(c).map((user) => ({ user, input: h('input', { type: 'checkbox', 'aria-label': `${user} 초대` }) }));
      dialog('친구를 골라 주세요', [h('p', {}, '내가 초대한 친구만 읽을 수 있어요.'), ...checks.map((x) => h('label', {}, x.input, x.user))], async () => {
        const selected = checks.filter((x) => x.input.checked).map((x) => x.user), request = storyRoom(me, selected);
        const storyId = await c.create({ ...request, initial_state: [...request.initial_state, kindState('story')], power_level_content_override: { ...request.power_level_content_override, events: { ...request.power_level_content_override.events, [CLAP]: 0 } } });
        location.hash = href('story', storyId);
        const guestId = await c.create({ ...guestbookRoom(me, selected), initial_state: [kindState('guestbook')] });
        await c.setState(storyId, 'com.kkakkabatalk.guestbook', { roomId: guestId });
      });
    }));
    else root.append(link('내 스토리', href('story', mine.id)), action('내 글 쓰기', async () => { compose(c, mine); }));
    const current = id ? rooms.filter((r) => r.id === id) : rooms;
    if (id && !current.length) root.append(h('p', {}, '초대를 받지 않았거나 열 수 없는 스토리예요.'));
    for (const r of current) {
      if (r.invite) { root.append(panel(h('h2', {}, `${str(r.title, 80)} 초대`), inviteButton(c, r))); continue; }
      const box = panel(link(str(r.members[owner(r)]?.name, 80) || '스토리', href('story', r.id)));
      const subscription = record(c.account.get(SUBSCRIBE)?.blogs), subscribed = !!subscription[r.id];
      box.append(action(subscribed ? '구독 표시 끄기' : '구독 표시 켜기', async () => {
        const blogs = { ...record(c.account.get(SUBSCRIBE)?.blogs) }; if (blogs[r.id]) delete blogs[r.id]; else blogs[r.id] = subscribeRecord(r.id, null);
        await c.setAccount(SUBSCRIBE, { blogs });
      }), h('small', {}, '구독은 내 계정의 표시예요. 메일·푸시 발송은 제공하지 않아요.'));
      const guestId = str(stateOf(r, 'com.kkakkabatalk.guestbook').roomId, 401);
      if (roomId(guestId)) box.append(link('방명록', href('board', guestId)));
      if (owner(r) === me) {
        if (!guestId) box.append(action('방명록 만들기', async () => {
          const peers = Object.keys(r.members).filter((u) => u !== me && /^(join|invite)$/.test(r.members[u]!.membership));
          const g = await c.create({ ...guestbookRoom(me, peers), initial_state: [kindState('guestbook')] }); await c.setState(r.id, 'com.kkakkabatalk.guestbook', { roomId: g });
        }));
        box.append(action('친구 더 초대', async () => {
          const checks = friends(c).filter((u) => r.members[u]?.membership !== 'join').map((user) => ({ user, input: h('input', { type: 'checkbox', 'aria-label': `${user} 초대` }) }));
          dialog('친구 초대', checks.map((x) => h('label', {}, x.input, x.user)), async () => { for (const x of checks.filter((x) => x.input.checked)) { await c.invite(r.id, x.user); if (roomId(guestId)) await c.invite(guestId, x.user); } });
        }));
      }
      const evs = events(r).filter((e) => typeof e.content.body !== 'string' || e.content.body.length <= 21000);
      const items = feed([{ roomId: r.id, owner: owner(r), events: evs }], 500);
      for (const it of items) {
        const e = evs.find((e) => e.event_id === it.id)!, a = record(e.content[ARTICLE]), applause = claps(evs, it.id);
        const card = panel(h('p', { class: 'club-body' }, raw(it.text)), photos(c, it.photos.map((p) => p.url)));
        if (a.title) card.prepend(h('h3', {}, raw(str(a.title, 100))), h('small', {}, `읽는 시간 약 ${readingMinutes(it.text)}분`));
        const repost = record(a.repost), sourceRoom = str(repost.roomId, 401), sourceEvent = str(repost.eventId, 512);
        if (roomId(sourceRoom) && /^\$[^\s/#?]{1,511}$/.test(sourceEvent)) {
          const source = c.rooms.get(sourceRoom), original = source && !source.encrypted && !source.invite ? events(source).find((x) => x.event_id === sourceEvent && !x.redacted) : undefined;
          card.append(original ? link('원글 보기', href(story(source!) ? 'story' : 'board', sourceRoom, story(source!) ? '' : sourceEvent)) : h('p', {}, '원글이 삭제됐거나 아직 확인할 수 없어요.'));
        }
        card.append(action(`박수 ${applause.total}`, async () => { await c.event(r.id, CLAP, clapContent(it.id, claps(events(r), it.id).mine(me), 1), txnId()); }));
        if (mine && mine.id !== r.id && stateOf(r, 'm.room.join_rules').join_rule === 'public' && canRepost(e) && a.membersOnly !== true) card.append(action('내 스토리에 인용', async () => {
          const note = field('덧붙일 말', 500);
          dialog('인용하기', [note], async () => {
            const fresh = events(r).find((x) => x.event_id === it.id); if (!fresh || !canRepost(fresh)) throw new KitError('noForward', '퍼 올 수 없는 글이에요.');
            await c.event(mine.id, 'm.room.message', { ...quoteNote(safeText(mine, me, note.value), { roomId: r.id, eventId: it.id, title: str(a.title, 60) || it.text.slice(0, 60) }), [STORY]: { short: true } }, txnId());
          });
        }));
        const msg = r.msgs.find((m) => m.id === it.id);
        if (msg) card.append(action('신고', async () => { openReport(c, r, msg); }));
        if (it.sender === me) card.append(action('삭제', async () => { confirmAction('이 글을 모두에게서 삭제할까요? 되돌릴 수 없어요.', async () => { await c.remove(r.id, it.id, txnId()); }); }));
        box.append(card);
      }
      if (!items.length) box.append(h('p', {}, '아직 글이 없어요.'));
      if (r.prev) box.append(action('더 보기', async () => { await c.older(r); }));
      root.append(box);
    }
    // 방명록만 초대가 남아 있어도 수락할 수 있어야 한다.
    for (const r of c.rooms.values()) if (r.invite && !r.encrypted && kindOf(r) === 'guestbook') root.append(panel(h('p', {}, '방명록 초대'), inviteButton(c, r)));
    return [root];
  });
  const timer = setInterval(() => { if (!document.hidden) paint(); }, 30000);
  return { ...page, dispose: () => { disposed = true; clearInterval(timer); page.dispose?.(); } };
}
