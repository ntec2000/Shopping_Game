/** 답장 조언: 마지막 몇 마디의 낱말만 보고 이 기기에서 고른다. 켠 사람의 화면에서만 쓴다 */
export const ADVICE = 'com.kkakkabatalk.advice';
export type AdviceKind = 'trip' | 'birthday' | 'thanks' | 'meal' | 'none';
export interface Advice { kind: AdviceKind; title: string; replies: string[]; links: [string, string][] }
const HINT: [AdviceKind, RegExp][] = [
  ['birthday', /생일|케이크|birthday/i], ['trip', /여행|렌트|렌터카|숙소|호텔|펜션|풀빌라|비행기|trip|travel/i], ['thanks', /고마워|고맙|감사|thank/i], ['meal', /점심|저녁\s*(먹|어때|약속)|밥\s*(먹|한번)|맛집|술\s*한잔|lunch|dinner/i],
];
const SAY: Record<AdviceKind, Omit<Advice, 'kind'>> = {
  trip: { title: '여행 이야기가 나왔어요', replies: ['좋아! 날짜부터 정해 보자.', '숙소는 내가 찾아볼게.', '차는 어떻게 할까? 같이 알아보자.'], links: [['#/travel', '여행 계획 세우기'], ['#/shops', '렌터카·숙소 견적 받기']] },
  birthday: { title: '생일 이야기가 나왔어요', replies: ['생일 진심으로 축하해!', '오늘 하루 행복하게 보내!', '맛있는 거 먹으러 가자. 내가 살게!'], links: [['#/anniv', '축하 카드 보내기'], ['#/shops', '가게에서 선물 고르기']] },
  thanks: { title: '고마운 마음을 전했어요', replies: ['천만에! 도움이 됐다니 기뻐.', '나도 고마워!', '다음에 밥 한번 먹자.'], links: [['#/shops', '가게에서 선물 고르기']] },
  meal: { title: '식사 약속 이야기가 나왔어요', replies: ['좋아! 몇 시에 볼까?', '장소는 내가 찾아볼게.', '이번에는 어려운데 다른 날은 어때?'], links: [['#/shops', '동네 가게 찾기']] },
  none: { title: '이렇게 답해 보세요', replies: ['응, 좋아!', '확인하고 다시 말해 줄게.', '알려 줘서 고마워.'], links: [] },
};
/** 뒤에서부터 여섯 마디. 가장 최근 말에 나온 이야기를 고른다 */
export function adviceOf(lines: readonly string[]): Advice {
  for (const l of lines.slice(-6).reverse()) for (const [kind, re] of HINT) if (re.test(l)) return { kind, ...SAY[kind] };
  return { kind: 'none', ...SAY.none };
}
/** AI가 돌려준 글에서 답장 세 개만 고른다 */
export const repliesOf = (text: string) => [...new Set(text.split('\n').map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/^["“'](.*)["”']$/, '$1').trim()).filter((l) => l && l.length <= 120))].slice(0, 3);
