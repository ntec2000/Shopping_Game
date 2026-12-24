/** 짧은 영상 올리기: 내 스토리나 모임 게시판에. 보는 화면은 videos.ts */
import '../club.css';
import { h, raw, set, toast } from '../ui/dom.ts';
import { pickVideo, sendVideo } from './video-up.ts';
import { openModal } from '../ui/modal.ts';
import { dataUrl, txnId } from '../talk/session.ts';
import { isSpace, kindOf, roomTitle, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { FILES } from '../talk/app/club3.ts';
import { shortPost, STORY } from '../talk/kit/feed.ts';
import { ARTICLE } from '../talk/app/blog.ts';
import { action, field, href, needOf, ownerOf, power, record, safeText } from './club.ts';

/** 게시판 이름만으로는 어느 모임인지 알 수 없어 모임 이름을 앞에 붙인다 */
const placeOf = (c: MatrixClient, r: Room) => { const club = [...c.rooms.values()].find((x) => isSpace(x) && x.state.has(`m.space.child|${r.id}`)); return [club && roomTitle(club, c.session.userId), roomTitle(r, c.session.userId)].filter(Boolean).join(' · '); };
const spots = (c: MatrixClient) => [...c.rooms.values()].filter((r) => !r.invite && !r.encrypted && ['story', 'board'].includes(kindOf(r) ?? ''));

export function upload(c: MatrixClient, done: (id: string) => void) {
  const me = c.session.userId, open = spots(c).filter((r) => kindOf(r) === 'story' ? ownerOf(r) === me : kindOf(r) === 'board' && power(r, me) >= needOf(r)).sort((a, b) => Number(kindOf(b) === 'story') - Number(kindOf(a) === 'story')), say = field('한마디 (#꼬리표도 돼요)', 300, true), where = h('select', { class: 'inp', 'aria-label': '올릴 곳' }, ...open.map((r) => h('option', { value: r.id }, kindOf(r) === 'story' ? (stateOf(r, 'm.room.join_rules').join_rule === 'public' ? '내 스토리 (전체 공개)' : '내 스토리 (초대한 친구만)') : raw(placeOf(c, r)))));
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
