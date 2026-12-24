/** 활동 포인트 규칙. 얼마를 주고 하루 한도를 둘지는 서버(관리자 설정)가 정한다. 후기와 게임 결과(이기고 짐)에는 주지 않고, 끝까지 한 것에만 준다 */
import { ARTICLE } from './app/blog.ts';
import { ANSWER } from './app/club3.ts';
import { STORY } from './kit/feed.ts';
import { W, W_CLOCK } from './work-data.ts';

export const ACTS = {
  talk: ['첫 대화 보내기', '#/talk'], post: ['모임이나 스토리에 글쓰기', '#/club'], comment: ['댓글 남기기', '#/club'], answer: ['투표, 설문, 예약에 답하기', '#/club'],
  market: ['중고 물건 올리기', '#/market'], work: ['할 일 끝내기, 출퇴근 적기', '#/work'], news: ['카드 뉴스 끝까지 보기', '#/cards'], ai: ['AI 비서에게 묻기', '#/ai'],
  card: ['명함 담기', '#/namecards'], money: ['가계부 적기', '#/ledger'], pet: ['반려동물 기록하기', '#/pets'],
  friend: ['새 친구 추가하기 (QR 포함)', '#/friends'], game: ['미니 게임 한 판 끝내기', '#/arcade'],
} as const;
export type Act = keyof typeof ACTS;

/** 활동 하나마다 주는 포인트의 종류(서버 Activity::event). 값은 서버 표가 정한다 */
export type EventKind = 'like' | 'comment' | 'post' | 'media' | 'blog' | 'chonAsk' | 'friend' | 'share';
/** 보낸 것이 활동 포인트 몇 번째 종류인지. 대화 글(talk)은 따로 1분씩 모아서 센다 */
export function eventOf(type: string, content: object): { kind: EventKind; short?: boolean } | null {
  const c = content as Record<string, unknown>, rel = c['m.relates_to'] as { rel_type?: string; key?: string } | undefined;
  if (type === 'm.reaction') return rel?.rel_type === 'm.annotation' && rel.key !== 'repost' && rel.key !== '▼' ? { kind: 'like' } : null;
  if (type !== 'm.room.message' || rel?.rel_type === 'm.replace') return null;
  if (rel?.rel_type === 'm.thread') return { kind: 'comment' };
  const art = c[ARTICLE] as { body?: unknown; photos?: unknown; repost?: unknown } | undefined;
  if (art?.repost) return { kind: 'share' }; // 남의 글을 옮긴 것은 글쓰기가 아니라 나눔으로 센다
  if (!art && !c[STORY] && !c['com.kkakkabatalk.post']) return null;
  const text = String(art?.body ?? c.body ?? ''), media = (Array.isArray(art?.photos) && art.photos.length > 0) || !!(c[STORY] as { photos?: unknown[] } | undefined)?.photos?.length || c.msgtype === 'm.image' || c.msgtype === 'm.video';
  return text.length >= 300 ? { kind: 'blog' } : media ? { kind: 'media' } : { kind: 'post', short: text.trim().length < 20 };
}
/** 반응이나 리포스트가 향한 글. 포인트는 이 글마다 한 번이라 껐다 켜도 늘지 않는다 */
export const targetOf = (type: string, content: object): string => {
  const c = content as Record<string, unknown>, v = type === 'm.reaction' ? (c['m.relates_to'] as { event_id?: unknown } | undefined)?.event_id : (c[ARTICLE] as { repost?: { eventId?: unknown } } | undefined)?.repost?.eventId;
  return typeof v === 'string' ? v : '';
};
/** 톡 서버로 보낸 것이 어떤 활동인지. 고친 글과 모르는 것은 세지 않는다 */
export function actOf(type: string, content: object): Act | null {
  if (type === ANSWER || type === 'com.kkakkabatalk.quickvote') return 'answer';
  if (type === W_CLOCK || type === W.done) return 'work';
  if (type !== 'm.room.message') return null;
  const c = content as Record<string, unknown>, rel = (c['m.relates_to'] as { rel_type?: string } | undefined)?.rel_type;
  if (rel === 'm.replace') return null;
  if ((c[ARTICLE] as { repost?: unknown } | undefined)?.repost) return null;
  if (c['com.kkakkabatalk.listing']) return 'market';
  if (rel === 'm.thread') return 'comment';
  return c[ARTICLE] || c[STORY] || c['com.kkakkabatalk.post'] ? 'post' : 'talk';
}
