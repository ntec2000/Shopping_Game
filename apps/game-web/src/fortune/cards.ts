/** 타로 펼치기 방식. 풀이는 tarot.ts의 문장을 쓰고, 여기서는 자리 이름과 예·아니요만 정한다 */
export const SPREADS = [
  { id: 'day', name: '오늘의 한 장', slots: ['오늘'], ask: '오늘 하루를 떠올리며 한 장을 고르세요. 하루에 한 장이에요.' },
  { id: 'time', name: '과거 현재 미래', slots: ['과거', '현재', '미래'], ask: '마음속으로 질문을 떠올리고 석 장을 고르세요.' },
  { id: 'love', name: '마음', slots: ['내 마음', '상대 마음', '한마디'], ask: '떠오르는 사람을 생각하며 석 장을 고르세요.' },
  { id: 'work', name: '일과 돈', slots: ['지금', '걸림돌', '해 볼 일'], ask: '요즘 고민하는 일을 생각하며 석 장을 고르세요.' },
  { id: 'yes', name: '예 아니요', slots: ['답'], ask: '예나 아니요로 답할 수 있는 질문을 떠올리고 한 장을 고르세요.' },
] as const;
export interface Pick { i: number; rev: boolean }
const WAIT = [12, 15, 16, 18]; // 매달린 사람, 유혹, 탑, 달
export const yesNo = ({ i, rev }: Pick) => rev ? '아니요에 가까워요' : WAIT.includes(i) ? '조금 더 기다려 보세요' : '예에 가까워요';
/** 카드 22장을 고르게 섞는다. rnd(n)은 0 이상 n 미만 */
export function shuffle(rnd: (n: number) => number): Pick[] {
  const a = Array.from({ length: 22 }, (_, i) => ({ i, rev: rnd(4) === 0 }));
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}
/** 오늘 뽑아 둔 카드 (기기에만). 날짜가 다르거나 모양이 틀리면 없음 */
export function savedDay(text: string | null, day: string): Pick | null {
  try { const v = JSON.parse(text ?? '') as { day?: unknown; i?: unknown; rev?: unknown }; return v.day === day && Number.isInteger(v.i) && (v.i as number) >= 0 && (v.i as number) < 22 ? { i: v.i as number, rev: v.rev === true } : null; } catch { return null; }
}
