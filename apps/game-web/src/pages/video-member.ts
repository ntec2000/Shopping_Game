/** 회원이 스토리와 커뮤니티에 올린 영상을 세로 영상 화면에 보인다. 영상은 이미 볼 수 있는 방의 것만, 서버에 따로 모으지 않는다 */
import { h, raw, toast, tr } from '../ui/dom.ts';
import { icChat, icon } from '../ui/icons.ts';
import { avatar, client, message, onTalk } from '../talk/session.ts';
import { kindOf, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { blockedOf, friendsOf } from '../talk/friends.ts';
import { bodyOf, relOf, type TEvent } from '../talk/kit/event.ts';
import { commentCount } from '../talk/app/blog.ts';
import { OPTS, readOpts, readSaved, SAVED, toggleSaved } from '../talk/app/story-opts.ts';
import type { ClubFile } from '../talk/app/club3.ts';
import { action, events, friends, ownerOf } from './club.ts';
import { openModal } from '../ui/modal.ts';
import { openReport } from '../talk/room-tools.ts';
import '../club.css';
import { feel, nameOf } from './post-card.ts';
import { icHeart, icSend, isStory, linkTo, openComments, openRepost, reposts, sendTo, shareable } from './post-bar.ts';
import { feels } from './post-count.ts';
import { filesOf } from './post-tools.ts';

export interface MemberClip { id: string; room: Room; e: TEvent; file: ClubFile; from: 'friend' | 'club' | 'other' }
const PLAYS = /^video\/(mp4|webm|quicktime)$/, icKeep = icon('M6 4h12v17l-6-4.5L6 21z'), icNote = icon('M9 18V5l10-2v13', 'M9 18a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z', 'M19 16a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z');

/** 새 글이 먼저. 내가 들어가 있는 방 가운데 잠그지 않은 스토리와 커뮤니티만 */
export function memberClips(c: MatrixClient): MemberClip[] {
  const off = new Set(blockedOf(c)), pals = new Set([...Object.keys(friendsOf(c).friends), ...friends(c)]), me = c.session.userId, out: MemberClip[] = [];
  for (const room of c.rooms.values()) {
    if (room.invite || room.encrypted) continue; const mine = isStory(room), host = mine ? ownerOf(room) : '';
    if (!mine && kindOf(room) !== 'board') continue;
    for (const e of events(room)) { const file = filesOf(e).find((f) => PLAYS.test(f.type) && f.size <= 20_000_000); if (file && !off.has(e.sender)) out.push({ id: e.event_id, room, e, file, from: !mine ? 'club' : host === me || pals.has(host) ? 'friend' : 'other' }); }
  }
  return out.sort((a, b) => b.e.origin_server_ts - a.e.origin_server_ts).slice(0, 100);
}
/** 톡 연결이 준비되면 부른다. 친구의 공개 스토리에도 들어가 둔다. 돌려준 함수로 그만 듣는다 */
export function whenReady(run: (c: MatrixClient) => void): () => void {
  let asked = false; const go = () => { const c = client; if (!c?.ready) return; if (!asked) { asked = true; void import('./story.ts').then((m) => m.joinFriends(c)).catch(() => {}); } run(c); };
  return onTalk(go);
}

const fail = (e: unknown) => toast(message(e), 'err');
/** 오른쪽 단추 줄과 아래 설명. paint는 좋아요와 댓글 수를 새로 그린다 */
export function clipFace(c: MatrixClient, x: MemberClip, sound: HTMLElement) {
  const { room: r, e } = x, me = c.session.userId, rail = h('div', { class: 'vd-rail' }), name = friendsOf(c).friends[e.sender]?.name || nameOf(r, e.sender), text = bodyOf(e).trim(); let seen = '';
  const btn = (cls: string, label: string, pic: Node, count: string, run: () => unknown, on?: boolean) => h('button', { type: 'button', class: cls, 'aria-label': tr(label) + (count ? ` ${count}` : ''), 'aria-pressed': on === undefined ? undefined : String(on), onclick: () => { try { void Promise.resolve(run()).catch(fail); } catch (er) { fail(er); } } }, pic, count ? h('span', { class: 'num' }, count) : null);
  const more1 = () => {
    const row = (label: string, run: () => unknown) => action(label, async () => { m.close(); await run(); }), can = shareable(r, e), msg = r.msgs.find((y) => y.id === e.event_id);
    const m = openModal(h('div', { class: 'sheet pc-menu' }, ...(can ? [row('친구에게 보내기', () => sendTo(c, r, e))] : []), ...(can && !(e.sender === me && isStory(r)) ? [row(reposts(events(r), e.event_id, me).mine ? '리포스트 취소' : '리포스트', () => openRepost(c, r, e))] : []),
      row('글 보기', () => { location.hash = linkTo(r, e.event_id); }), ...(msg && e.sender !== me ? [row('신고', () => openReport(c, r, msg))] : [])), { label: '더 보기' });
  };
  const paint = () => {
    const evs = events(r), f = feels(evs, e.event_id, me), n = commentCount(evs, e.event_id), kept = readSaved(c.account.get(SAVED)).some((y) => y.e === e.event_id), quiet = isStory(r) && e.sender !== me && readOpts(stateOf(r, OPTS)).hideLikes, key = [f.total, f.mine?.event_id, n, kept, quiet].join('|');
    if (key === seen) return; seen = key;
    const likes = quiet ? 0 : f.total;
    rail.replaceChildren(h('a', { class: 'vd-who', href: `#/story/${encodeURIComponent(e.sender)}`, 'aria-label': tr('{0}님의 화면').replace('{0}', name) }, avatar(name, r.members[e.sender]?.avatar, e.sender)),
      btn('is-heart', f.mine ? '내 반응 취소' : '좋아요', icHeart(), likes ? String(likes) : '', () => feel(c, r, e.event_id, f.mine ? relOf(f.mine).key! : '❤️', f.mine), !!f.mine),
      btn('', '댓글', icChat(), n ? String(n) : '', () => openComments(c, r, e.event_id)),
      btn('is-save', kept ? '저장한 글에서 빼기' : '저장하기', icKeep(), '', () => c.setAccount(SAVED, { list: toggleSaved(readSaved(c.account.get(SAVED)), { r: r.id, e: e.event_id }) }).then(() => { paint(); }), kept),
      btn('', '보내기와 더 보기', icSend(), '', more1), sound);
  };
  paint();
  const words = text ? h('p', {}, raw(text)) : null, more = text.length > 60 ? h('button', { type: 'button', class: 'vd-more', 'aria-expanded': 'false', onclick: () => { const on = say.classList.toggle('is-open'); more!.textContent = tr(on ? '접기' : '더 보기'); more!.setAttribute('aria-expanded', String(on)); } }, '더 보기') : null;
  const say = h('div', { class: 'vd-say is-member' }, h('b', {}, raw(name)), words, more, h('small', { class: 'vd-song' }, icNote(), h('span', {}, raw(tr('원래 소리 · {0}').replace('{0}', name)))));
  return { rail, say, paint, name, title: text.slice(0, 60) || tr('영상') };
}
