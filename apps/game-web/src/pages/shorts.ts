/** 짧은 영상(#/shorts): 내가 들어간 스토리와 모임에 올라온 1분 이하 영상을 위아래로 넘겨 본다. 모르는 사람에게는 보이지 않는다 */
import '../club.css';
import '../own.css';
import { h, prefersReducedMotion, raw, set, toast, tr } from '../ui/dom.ts';
import { pickVideo, sendVideo } from './video-up.ts';
import { burst } from '../ui/fx.ts';
import { openModal } from '../ui/modal.ts';
import { dataUrl, talkPage, txnId } from '../talk/session.ts';
import { isSpace, kindOf, roomTitle, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { bodyOf, type TEvent } from '../talk/kit/event.ts';
import { FILES, type ClubFile } from '../talk/app/club3.ts';
import { shortPost, STORY } from '../talk/kit/feed.ts';
import { ARTICLE } from '../talk/app/blog.ts';
import { feels } from './post-count.ts';
import { feel, nameOf } from './post-card.ts';
import { openComments, openRepost, reposts, sendTo, shareable } from './post-bar.ts';
import { relOf } from '../talk/kit/event.ts';
import { filesOf } from './post-tools.ts';
import { action, events, field, href, link, needOf, ownerOf, power, record, safeText } from './club.ts';

const VIDEO = /^video\/(mp4|webm|quicktime)$/;
/** 게시판 이름만으로는 어느 모임인지 알 수 없어 모임 이름을 앞에 붙인다 */
const placeOf = (c: MatrixClient, r: Room) => { const club = [...c.rooms.values()].find((x) => isSpace(x) && x.state.has(`m.space.child|${r.id}`)); return [club && roomTitle(club, c.session.userId), roomTitle(r, c.session.userId)].filter(Boolean).join(' · '); };
const spots = (c: MatrixClient) => [...c.rooms.values()].filter((r) => !r.invite && !r.encrypted && ['story', 'board'].includes(kindOf(r) ?? ''));
interface Clip { r: Room; e: TEvent; f: ClubFile }
const clips = (c: MatrixClient): Clip[] => spots(c).flatMap((r) => events(r).flatMap((e) => filesOf(e).filter((f) => VIDEO.test(f.type) && f.size <= 20_000_000).slice(0, 1).map((f) => ({ r, e, f })))).sort((a, b) => b.e.origin_server_ts - a.e.origin_server_ts).slice(0, 100);

export function upload(c: MatrixClient, done: (id: string) => void) {
  const me = c.session.userId, open = spots(c).filter((r) => kindOf(r) === 'story' ? ownerOf(r) === me : kindOf(r) === 'board' && power(r, me) >= needOf(r)), say = field('한마디 (#꼬리표도 돼요)', 300, true), where = h('select', { class: 'inp', 'aria-label': '올릴 곳' }, ...open.map((r) => h('option', { value: r.id }, kindOf(r) === 'story' ? (stateOf(r, 'm.room.join_rules').join_rule === 'public' ? '내 스토리 (전체 공개)' : '내 스토리 (초대한 친구만)') : raw(placeOf(c, r)))));
  say.rows = 2;
  if (!open.length) { const m = openModal(h('div', { class: 'sheet club' }, h('p', {}, '영상은 내 스토리나 모임 게시판에 올려요. 먼저 스토리를 만들어 주세요.'), action('스토리 만들러 가기', async () => { m.close(); location.hash = href('story'); }, 'btn--primary')), { label: '영상 올리기' }); return; }
  pickVideo((p, body, close) => {
    // ③ 한마디·올릴 곳 → 올리기
    const third = () => { const go = h('button', { type: 'button', class: 'btn btn--primary btn--block btn--lg' }, '올리기'); const cover = h('img', { class: 'vu__cover', alt: '고른 표지' }) as HTMLImageElement; void dataUrl(p.cover).then((u) => { cover.src = u; }); set(body, cover, say, where, go);
      go.onclick = async () => { const r = c.rooms.get(where.value); if (!r) { toast('올릴 곳을 골라 주세요.', 'err'); return; }
        try { const text = safeText(r, me, say.value.trim() || '짧은 영상'), { url, thumb } = await sendVideo(c, p, body), post = shortPost(text);
          done(await c.event(r.id, 'm.room.message', { ...post, [STORY]: record((post as Record<string, unknown>)[STORY]), [ARTICLE]: { membersOnly: true, tags: [...new Set([...text.matchAll(/#([\p{L}\p{N}_]{1,16})/gu)].map((x) => x[1]!))].slice(0, 5) }, [FILES]: [{ url, thumb, name: p.name.slice(0, 120), size: p.file.size, type: p.type }] }, txnId())); toast('올렸어요.'); close();
        } catch (e) { if ((e as Error).name !== 'AbortError') toast((e as Error).message || '잠시 후 다시 시도해 주세요.', 'err'); third(); } }; };
    third();
  });
}
export function shortsPage() {
  const made = new Map<string, HTMLElement>(), urls = new Map<HTMLVideoElement, string>(), box = h('div', { class: 'sh-feed', tabindex: 0, 'aria-label': '짧은 영상' }), from = new Map<HTMLVideoElement, ClubFile>(), foot = new Map<string, () => void>(); let mine = '', quiet = true, cl: MatrixClient | null = null;
  const drop = (v: HTMLVideoElement) => { v.pause(); const u = urls.get(v); if (u) { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); urls.delete(v); } };
  // 보이는 영상만 내려받아 틀고, 지나간 것은 바로 비워 메모리와 데이터를 아낀다
  const eye = new IntersectionObserver((list) => { for (const x of list) {
    const v = x.target as HTMLVideoElement; if (!x.isIntersecting) { drop(v); delete v.dataset.on; continue; } if (v.dataset.on) continue; v.dataset.on = '1';
    void cl!.media(from.get(v)!.url).then((b) => { if (!v.dataset.on || !v.isConnected) return; const u = URL.createObjectURL(new Blob([b], { type: from.get(v)!.type })); urls.set(v, u); v.src = u; v.muted = quiet; void v.play().catch(() => {}); }, () => toast('영상을 불러오지 못했어요.', 'err'));
  } }, { root: box, threshold: .6 });
  const one = (c: MatrixClient, x: Clip) => {
    const v = h('video', { loop: true, playsinline: true, 'aria-label': `${nameOf(x.r, x.e.sender)}님의 영상` }); v.muted = true; v.onclick = () => { if (quiet) { quiet = false; for (const y of urls.keys()) y.muted = false; } else if (v.paused) void v.play(); else v.pause(); }; from.set(v, x.f);
    const like = h('button', { type: 'button', onclick: () => void (async () => { const f = feels(events(x.r), x.e.event_id, c.session.userId); if (!f.mine && !prefersReducedMotion()) burst(like, 10); await feel(c, x.r, x.e.event_id, f.mine ? relOf(f.mine).key! : '❤️', f.mine); })().catch(() => toast('다시 눌러 주세요.', 'err')) });
    foot.set(x.e.event_id, () => { const f = feels(events(x.r), x.e.event_id, c.session.userId); like.setAttribute('aria-pressed', String(!!f.mine)); like.setAttribute('aria-label', tr(`좋아요 ${f.total}`)); like.replaceChildren(h('span', { 'aria-hidden': 'true' }, '♥'), String(f.total)); });
    const el = h('article', { class: 'sh-one' }, v, h('div', { class: 'sh-say' }, h('b', {}, raw(nameOf(x.r, x.e.sender))), h('p', {}, raw(bodyOf(x.e)))), h('div', { class: 'sh-side' }, like, h('button', { type: 'button', onclick: () => openComments(c, x.r, x.e.event_id) }, '댓글'), ...(shareable(x.r, x.e) ? [...(x.e.sender === c.session.userId && kindOf(x.r) === 'story' ? [] : [h('button', { type: 'button', onclick: () => void openRepost(c, x.r, x.e).catch(() => toast('다시 시도해 주세요.', 'err')) }, reposts(events(x.r), x.e.event_id, c.session.userId).mine ? '리포스트 취소' : '리포스트')]), h('button', { type: 'button', onclick: () => void sendTo(c, x.r, x.e).catch(() => toast('다시 시도해 주세요.', 'err')) }, '보내기')] : []), h('a', { href: kindOf(x.r) === 'story' ? href('story', x.r.id) : href('board', x.r.id, x.e.event_id) }, '글 보기')));
    eye.observe(v); return el;
  };
  const page = talkPage('짧은 영상', (c) => {
    cl = c; const list = clips(c), ids = new Set(list.map((x) => x.e.event_id)), top = h('div', { class: 'mr-acts' }, action('영상 올리기', async () => upload(c, (id) => { if (made.has(id)) box.scrollTop = 0; else mine = id; }), 'btn--primary'), link('스토리', href('story')));
    for (const [id, el] of made) if (!ids.has(id)) { const v = el.querySelector('video')!; eye.unobserve(v); drop(v); el.remove(); made.delete(id); foot.delete(id); }
    for (const x of list) if (!made.has(x.e.event_id)) made.set(x.e.event_id, one(c, x));
    const next = list.map((x) => made.get(x.e.event_id)!); next.forEach((n, i) => { if (box.children[i] !== n) box.insertBefore(n, box.children[i] ?? null); }); // 보던 영상이 멈추지 않게 새것만 끼워 넣는다
    if (list[0] && list[0].e.event_id === mine) { mine = ''; box.scrollTop = 0; }
    for (const f of foot.values()) f();
    return list.length ? [top, box] : [top, h('p', { class: 'bd-empty' }, '아직 영상이 없어요. 1분 안쪽 영상을 올려 친구와 나눠 보세요.')];
  });
  return { ...page, dispose: () => { eye.disconnect(); for (const v of [...urls.keys()]) drop(v); page.dispose?.(); } };
}
