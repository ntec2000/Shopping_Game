/** 활동 포인트 규칙. 얼마를 주고 하루 한도를 둘지는 서버(관리자 설정)가 정한다. 후기와 게임 결과(이기고 짐)에는 주지 않고, 끝까지 한 것에만 준다 */
import { ARTICLE } from './app/blog.ts';
import { PHOTO } from './app/album.ts';
import { CARD } from './app/anniv.ts';
import { CALL_LOG } from './p2p/signal.ts';
import { ANSWER } from './app/club3.ts';
import { STORY } from './kit/feed.ts';
import { W, W_CLOCK } from './work-data.ts';

export const ACTS = {
  talk: ['첫 대화 보내기', '#/talk'], post: ['모임이나 스토리에 글쓰기', '#/club'], comment: ['댓글 남기기', '#/club'], answer: ['투표, 설문, 예약에 답하기', '#/club'],
  market: ['중고 물건 올리기', '#/market-talk'], work: ['할 일 끝내기, 출퇴근 적기', '#/work'], news: ['카드 뉴스 끝까지 보기', '#/cards'], ai: ['AI 비서에게 묻기', '#/ai'],
  card: ['명함 담기', '#/namecards'], money: ['가계부 적기', '#/ledger'], pet: ['반려동물 기록하기', '#/pets'],
  friend: ['새 친구 추가하기 (QR 포함)', '#/friends'], game: ['미니 게임 한 판 끝내기', '#/arcade'],
} as const;
export type Act = keyof typeof ACTS;

/** 활동 하나마다 주는 포인트의 종류(서버 Activity::event). 값은 서버 표가 정한다 */
export const EVENTS = {
  like: '좋아요 누르기', comment: '댓글 쓰기', post: '짧은 글 쓰기', media: '사진·영상 글 올리기', blog: '긴 글 쓰기', share: '공유와 리포스트', browse: '남의 글 끝까지 읽기',
  friend: '새 친구 추가하기', chonAsk: '1촌 신청하기', chon: '1촌 맺기', join: '모임에 들어가기', call: '1분 넘게 통화하기', greet: '축하 카드 보내기', photo: '사진첩에 사진 담기', air: '방송 5분 넘게 하기',
  plan: '일정과 예약 적기', test: '성격 유형 테스트', sing: '노래방에서 노래하기', play: '얼굴 놀이와 윷놀이', walk: '걷기 기록', sleep: '잠 기록',
} as const;
export type EventKind = keyof typeof EVENTS;
/** 보낸 것이 활동 포인트 몇 번째 종류인지. 대화 글(talk)은 따로 1분씩 모아서 센다 */
export function eventOf(type: string, content: object): { kind: EventKind; short?: boolean } | null {
  const c = content as Record<string, unknown>, rel = c['m.relates_to'] as { rel_type?: string; key?: string } | undefined;
  if (type === 'm.reaction') return rel?.rel_type === 'm.annotation' && rel.key !== 'repost' && rel.key !== '▼' ? { kind: 'like' } : null;
  if (type === PHOTO) return Array.isArray(c.items) && c.items.length ? { kind: 'photo' } : null;
  if (type !== 'm.room.message' || rel?.rel_type === 'm.replace') return null;
  if (c[CARD]) return { kind: 'greet' };
  if (c[CALL_LOG]) return Number((c[CALL_LOG] as { sec?: unknown }).sec) >= 60 ? { kind: 'call' } : null;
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
/** 보낸 글 하나의 자리: 방 번호와 글 번호 */
export interface Spot { room: string; id: string }
/** 확인할 글을 방마다 20개씩 묶는다. 서버는 10분 안의 글만 받으므로 9분이 지난 것은 뺀다 */
export function batches(list: readonly (Spot & { at: number })[], now: number): (Spot & { at: number })[][] {
  const by = new Map<string, (Spot & { at: number })[]>(); for (const x of list) if (now - x.at < 540_000) by.set(x.room, [...(by.get(x.room) ?? []), x]);
  return [...by.values()].flatMap((v) => Array.from({ length: Math.ceil(v.length / 20) }, (_, i) => v.slice(i * 20, i * 20 + 20)));
}
