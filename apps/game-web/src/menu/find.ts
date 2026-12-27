/** 앱 전체 찾기의 규칙: 띄어쓰기를 무시하고, 초성과 비슷한 말까지 함께 찾는다. 화면 없는 순수 함수 */
import { choseong } from './catalog.ts';

/** 같은 뜻이거나 함께 찾을 말. 한 줄에서 하나를 찾으면 나머지도 찾는다 */
const SAME: readonly (readonly string[])[] = [
  ['고스톱', '맞고', '화투', '섯다', '코이코이'], ['포커', '홀덤', '트럼프'], ['로또', '복권', '당첨번호'], ['운세', '사주', '타로', '토정비결', '궁합'], ['체스', '장기'], ['바둑', '오목'],
  ['중고', '벼룩시장', '당근', '나눔'], ['쿠폰', '할인권', '할인'], ['포인트', '적립', '리워드'], ['택배', '배송', '송장'], ['배달', '음식 주문'], ['예약', '견적'],
  ['선물', '기프트'], ['굿즈', '아이돌', '포토카드', '응원봉'], ['모임', '밴드', '카페', '동호회', '커뮤니티'], ['단톡방', '오픈채팅', '단체방'], ['스토리', '피드'],
  ['미용실', '헤어', '머리'], ['네일', '손톱'], ['치킨', '통닭'], ['커피', '카페', '디저트'], ['고기', '삼겹살', '정육'], ['회', '초밥', '횟집'], ['빵', '베이커리', '제과'], ['꽃', '플라워', '꽃집'],
  ['운동', '헬스', '필라테스', '요가'], ['강아지', '반려견', '애견'], ['고양이', '반려묘'], ['반려동물', '펫'], ['핸드폰', '휴대폰', '스마트폰'], ['노트북', '컴퓨터'], ['옷', '의류', '패션'], ['신발', '운동화'],
  ['청소', '이사', '수리'], ['과외', '학원', '레슨'], ['여행', '숙소', '펜션'], ['아바타', '캐릭터', '프로필 사진'], ['이모티콘', '스티커'], ['차단', '신고'], ['비밀번호', '로그인'], ['전화', '통화'],
];
const flat = (s: string) => s.toLocaleLowerCase('ko').replace(/[\s·,()/[\]_-]+/g, '');
export interface Finder { /** 0이면 안 맞음. 클수록 앞에 둔다: 찾은 말 그대로 > 비슷한 말 */ (text: string): number; like: string[] }
/** 찾을 말을 한 번 풀어 두고 여러 글에 쓴다. 낱말이 여럿이면 모두 있어야 맞다 */
export function finder(q: string): Finder {
  const words = q.trim().slice(0, 60).split(/\s+/).map(flat).filter(Boolean), whole = flat(q);
  const near = (w: string) => w.length < 2 ? [] : [...new Set(SAME.filter((g) => g.some((x) => flat(x) === w)).flat().map(flat))].filter((x) => x !== w && x.length > 1);
  const sets = words.map((w) => ({ w, cho: /^[ㄱ-ㅎ]{2,}$/.test(w), near: near(w) })), all = near(whole);
  const f = ((text: string) => {
    if (!words.length) return 0; const t = flat(text); if (t.includes(whole)) return t.startsWith(whole) ? 4 : 3; if (all.some((x) => t.includes(x))) return 1;
    let score = 2, cho = '';
    for (const s of sets) { if (t.includes(s.w)) continue; if (s.cho && (cho ||= flat(choseong(text))).includes(s.w)) continue; if (!s.near.some((x) => t.includes(x))) return 0; score = 1; }
    return score;
  }) as Finder;
  f.like = [...new Set(SAME.filter((g) => g.some((x) => flat(x) === whole)).flat())].filter((x) => flat(x) !== whole).slice(0, 5);
  return f;
}
/** 맞는 것만, 잘 맞는 차례로 (같으면 원래 차례) */
export const pickBest = <T>(list: readonly T[], f: Finder, text: (x: T) => string, max = 200): T[] => list.map((x) => [x, f(text(x))] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, max).map(([x]) => x);
/** 긴 글에서 찾은 말 둘레만 보인다 */
export function around(text: string, q: string, like: readonly string[], len = 70): string {
  const t = text.replace(/\s+/g, ' ').trim(), i = [q.trim(), ...q.trim().split(/\s+/), ...like].map((w) => w ? t.toLocaleLowerCase('ko').indexOf(w.toLocaleLowerCase('ko')) : -1).find((n) => n >= 0) ?? 0;
  const from = Math.max(0, i - 20); return `${from ? '…' : ''}${t.slice(from, from + len)}${t.length > from + len ? '…' : ''}`;
}
