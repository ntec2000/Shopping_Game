/**
 * 내 관심사: 직접 고른 것과, 동의한 뒤 내가 쓴 말에서 이 기기가 찾은 것.
 * 이 기기에만 두고 서버로 보내지 않는다. 카드 목록을 통째로 받아 여기서 고른다.
 */
import { CTX_DEFAULT, matchText, type CtxEntry, type CtxPrefs } from './context-ads.ts';
import type { AgeBand } from './safety.ts';

type Hobby = readonly [id: string, icon: string, label: string, words: readonly string[]];
/** 분류별 좋아하는 것. id는 저장된 값과 카드 분류라 바꾸지 않는다. 병원·돈·정치·종교·술은 넣지 않는다 */
export const HOBBY_GROUPS: readonly (readonly [name: string, items: readonly Hobby[]])[] = [
  ['먹고 마시기', [
    ['food', '🍽️', '맛집·요리', ['맛집', '요리', '치킨', '피자', '고기', '돈가스', '국밥', '초밥']], ['cafe', '☕', '카페·빵', ['커피', '카페', '라떼', '케이크', '빵집']],
    ['homecook', '🍚', '집밥·반찬', ['집밥', '반찬', '밀키트', '도시락']], ['baking', '🥐', '빵 굽기', ['베이킹', '오븐', '반죽', '쿠키 굽']],
    ['noodle', '🍜', '면·분식', ['떡볶이', '라면', '냉면', '파스타', '김밥']], ['grill', '🥩', '고기·바비큐', ['삼겹살', '갈비', '바비큐', '스테이크']],
    ['dessert', '🍰', '디저트·간식', ['디저트', '아이스크림', '마카롱', '빙수']], ['tea', '🍵', '차·전통차', ['녹차', '홍차', '전통차', '찻집']],
  ]],
  ['보고 듣기', [
    ['movie', '🎬', '영화·공연', ['영화', '극장', '콘서트', '뮤지컬', '드라마']], ['music', '🎵', '음악', ['노래', '음악', '기타 연습', '피아노']],
    ['variety', '📺', '예능·방송', ['예능', '정주행', '본방송']], ['comics', '📖', '만화·애니', ['만화', '웹툰', '애니메이션']],
    ['idol', '🌟', '아이돌·팬 활동', ['아이돌', '팬미팅', '응원봉', '컴백 무대']], ['exhibit', '🖼️', '전시·박물관', ['전시회', '미술관', '박물관']],
    ['classic', '🎻', '클래식·국악', ['클래식', '국악', '오케스트라', '판소리']],
  ]],
  ['여행과 나들이', [
    ['travel', '✈️', '여행', ['여행', '호텔', '비행기', '제주', '캠핑']], ['camping', '⛺', '캠핑·차박', ['차박', '글램핑', '텐트', '캠핑장']],
    ['festival', '🎪', '축제·행사', ['축제', '불꽃놀이', '플리마켓']], ['drive', '🚗', '드라이브', ['드라이브', '해안 도로', '휴게소']],
    ['staycation', '🏨', '호캉스·펜션', ['호캉스', '리조트', '펜션']], ['trail', '👣', '걷기·둘레길', ['둘레길', '산책로', '걷기']],
  ]],
  ['운동', [
    ['sports', '⚽', '운동', ['운동', '헬스', '축구', '야구', '등산', '러닝', '수영']], ['hiking', '⛰️', '등산·트레킹', ['산악회', '등산화', '트레킹', '정상 찍']],
    ['running', '🏃', '달리기·마라톤', ['마라톤', '조깅', '달리기']], ['cycling', '🚴', '자전거', ['자전거', '라이딩']],
    ['swimming', '🏊', '물놀이·서핑', ['물놀이', '서핑', '스노클링']], ['golf', '⛳', '골프', ['골프', '스크린골프']],
    ['yoga', '🧘', '요가·필라테스', ['요가', '필라테스', '스트레칭']], ['ballgame', '🏀', '농구·배구·풋살', ['농구', '배구', '풋살', '볼링']],
    ['racket', '🏸', '배드민턴·테니스', ['배드민턴', '테니스', '탁구']], ['dance', '💃', '춤·댄스', ['댄스', '발레', '줌바']],
    ['snow', '🏂', '스키·보드', ['스키장', '스노보드', '눈썰매']],
  ]],
  ['취미와 만들기', [
    ['game', '🎮', '게임', ['게임', '플스', '스위치']], ['book', '📚', '책·공부', ['책 읽', '독서', '서점', '영어 공부']],
    ['boardgame', '🎲', '보드게임·퍼즐', ['보드게임', '퍼즐', '방탈출']], ['photo', '📷', '사진 찍기', ['사진 찍', '출사', '필름 카메라']],
    ['drawing', '🎨', '그림·색칠', ['그림 그리', '수채화', '색칠']], ['knitting', '🧶', '뜨개질·바느질', ['뜨개질', '바느질', '자수']],
    ['models', '🧱', '블록·모형', ['프라모델', '피규어', '블록 조립']], ['instrument', '🎸', '악기 배우기', ['우쿨렐레', '드럼', '바이올린', '악기']],
    ['writing', '✍️', '글쓰기·손글씨', ['글쓰기', '손글씨', '캘리그라피', '다이어리 꾸미']], ['plants', '🪴', '식물 키우기', ['다육이', '텃밭', '분갈이', '식물 키우']],
    ['fishing', '🎣', '낚시', ['낚시', '낚싯대']],
  ]],
  ['꾸미기', [
    ['fashion', '👕', '옷·패션', ['원피스', '운동화', '코트', '패션', '쇼핑']], ['beauty', '💄', '미용', ['화장품', '립스틱', '미용실', '네일']],
    ['home', '🏠', '집 꾸미기', ['인테리어', '가구', '이케아', '화분']], ['shoesbag', '👟', '신발·가방', ['스니커즈', '구두', '핸드백', '백팩']],
    ['jewelry', '💍', '시계·장신구', ['목걸이', '귀걸이', '손목시계']], ['fragrance', '🕯️', '향수·향초', ['향수', '향초', '디퓨저']],
    ['tidy', '🧹', '정리·살림', ['정리 정돈', '살림 꿀팁', '수납', '대청소']],
  ]],
  ['배움과 디지털', [
    ['language', '🗣️', '외국어', ['외국어', '회화 공부', '일본어', '중국어']], ['coding', '💻', '코딩·인공지능', ['코딩', '프로그래밍', '인공지능']],
    ['gadget', '📱', '전자 기기', ['태블릿', '노트북', '이어폰', '스마트워치']], ['video', '🎞️', '영상 만들기', ['영상 편집', '브이로그', '쇼츠 만들']],
    ['science', '🔭', '과학·우주', ['과학관', '천문대', '별자리', '우주선']], ['history', '🏯', '역사·문화유산', ['역사책', '고궁', '문화유산', '한옥']],
  ]],
  ['가족과 동네', [
    ['pet', '🐶', '반려동물', ['강아지', '고양이', '산책 시키', '사료']], ['baby', '🍼', '육아', ['육아', '어린이집', '기저귀', '유모차']],
    ['auction', '🔨', '경매·중고', ['경매', '중고', '나눔']], ['car', '🚙', '자동차', ['자동차', '세차', '전기차']],
    ['volunteer', '🤝', '봉사·나눔 활동', ['자원봉사', '봉사활동']], ['bargain', '🏷️', '할인·알뜰 장보기', ['할인 행사', '장보기', '특가', '전통시장']],
    ['eco', '♻️', '환경·재활용', ['재활용', '분리수거', '텀블러']], ['gifting', '🎁', '선물·기념일', ['생일 선물', '기념일', '꽃다발']],
  ]],
  ['시사·예술·문화·엔터', [ // 시사는 상식·헤드라인까지만. 정치 말은 matchText가 민감한 말로 거른다
    ['current', '📰', '시사·상식', ['시사 상식', '헤드라인', '신문 읽']], ['arts', '🎭', '예술·연극', ['연극', '오페라', '갤러리']],
    ['culture', '🏮', '문화 체험', ['문화센터', '전통 공예', '인문학']], ['enter', '🎤', '연예·엔터', ['연예인', '시상식', '오디션']],
  ]],
];
export const HOBBIES: readonly Hobby[] = HOBBY_GROUPS.flatMap(([, items]) => items);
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
