/**
 * 내 관심사: 직접 고른 것과, 동의한 뒤 내가 쓴 말에서 이 기기가 찾은 것.
 * 이 기기에만 두고 서버로 보내지 않는다. 카드 목록을 통째로 받아 여기서 고른다.
 */
import { CTX_DEFAULT, matchText, type CtxEntry, type CtxPrefs } from './context-ads.ts';
import type { AgeBand } from './safety.ts';

export const HOBBIES = [
  ['food', '🍽️', '맛집·요리', ['맛집', '요리', '치킨', '피자', '고기', '돈가스', '국밥', '초밥']], ['cafe', '☕', '카페·빵', ['커피', '카페', '라떼', '케이크', '빵집']],
  ['movie', '🎬', '영화·공연', ['영화', '극장', '콘서트', '뮤지컬', '드라마']], ['music', '🎵', '음악', ['노래', '음악', '기타 연습', '피아노']],
  ['travel', '✈️', '여행', ['여행', '호텔', '비행기', '제주', '캠핑']], ['sports', '⚽', '운동', ['운동', '헬스', '축구', '야구', '등산', '러닝', '수영']],
  ['game', '🎮', '게임', ['게임', '플스', '스위치']], ['fashion', '👕', '옷·패션', ['원피스', '운동화', '코트', '패션', '쇼핑']],
  ['beauty', '💄', '미용', ['화장품', '립스틱', '미용실', '네일']], ['pet', '🐶', '반려동물', ['강아지', '고양이', '산책 시키', '사료']],
  ['book', '📚', '책·공부', ['책 읽', '독서', '서점', '영어 공부']], ['home', '🏠', '집 꾸미기', ['인테리어', '가구', '이케아', '화분']],
  ['baby', '🍼', '육아', ['육아', '어린이집', '기저귀', '유모차']], ['auction', '🔨', '경매·중고', ['경매', '중고', '나눔']],
] as const;
const IDS = new Set<string>(HOBBIES.map((x) => x[0]));
export interface Likes { picked: string[]; seen: Record<string, number>; at: number; asked: boolean }
export const NO_LIKES: Likes = { picked: [], seen: {}, at: 0, asked: false };
export function readLikes(raw: unknown): Likes {
  const v = raw && typeof raw === 'object' ? raw as Partial<Likes> : {};
  return { picked: Array.isArray(v.picked) ? [...new Set(v.picked)].filter((x) => IDS.has(x)) : [], at: typeof v.at === 'number' ? v.at : 0, asked: v.asked === true,
    seen: Object.fromEntries(Object.entries(v.seen && typeof v.seen === 'object' ? v.seen : {}).filter(([k, n]) => IDS.has(k) && Number.isInteger(n) && n > 0)) };
}
const WORDS: CtxEntry[] = HOBBIES.map(([id, , title, words]) => ({ id, kind: 'info', topic: id, words: [...words], title, route: '#/stores' }));
/** 내가 쓴 말에서 관심사 하나를 센다. 민감한 말과 개인 정보가 든 말은 matchText가 거른다. 글은 남기지 않는다 */
export function learn(l: Likes, text: string, ts: number, p: CtxPrefs, band: AgeBand): Likes {
  if (ts <= l.at) return l; // 같은 글을 두 번 세지 않는다
  const topic = matchText(text, WORDS, { ...CTX_DEFAULT, muted: p.muted }, band, ts)?.entry.topic;
  return { ...l, at: ts, seen: topic ? { ...l.seen, [topic]: Math.min(999, (l.seen[topic] ?? 0) + 1) } : l.seen };
}
/** 세 번 넘게 말한 것만 관심사로 본다 */
export const liked = (l: Likes) => [...new Set([...l.picked, ...Object.entries(l.seen).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).map(([k]) => k)])];
/** 관심사에 맞는 카드가 먼저 걸리게 */
export const boost = (cards: readonly CtxEntry[], l: Likes): CtxEntry[] => { const on = new Set(liked(l)); return cards.map((e) => on.has(e.topic) ? { ...e, weight: (e.weight ?? 1) + 3 } : e); };
export function forMe(cards: readonly CtxEntry[], l: Likes, p: CtxPrefs, band: AgeBand, now: number, max = 3): CtxEntry[] {
  const order = liked(l);
  return cards.filter((e) => order.includes(e.topic) && !p.muted.includes(e.topic) && (e.kind === 'info' || p.ads) && (!e.adultOnly || band === 'adult') && (e.until === undefined || e.until > now))
    .sort((a, b) => order.indexOf(a.topic) - order.indexOf(b.topic) || (b.weight ?? 1) - (a.weight ?? 1)).slice(0, max);
}
