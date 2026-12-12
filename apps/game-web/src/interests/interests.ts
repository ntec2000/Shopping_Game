// 관심사 맞춤: 사람들이 많이 찾는 4가지 관심사(재테크·건강·기술·여가)를 고르면
// 퀴즈 분야·습관 미션·홍보 문구를 그에 맞춰 먼저 보여 준다. 고른 값은 이 기기에만 저장(서버 전송 없음).

export type Interest = 'money' | 'health' | 'tech' | 'leisure';
export interface InterestDef { id: Interest; icon: string; name: string; desc: string; quiz: string[]; habits: string[] }

export const INTERESTS: InterestDef[] = [
  { id: 'money', icon: '💰', name: '재테크·절약', desc: '경제 상식, 할인 계산, 앱테크', quiz: ['economy', 'discount', 'currency'], habits: ['오늘 아낀 돈 한 줄 기록', '출석 체크하기', '할인 계산 퀴즈 1판'] },
  { id: 'health', icon: '🏃', name: '건강·운동', desc: '걷기, 식단, 수면', quiz: ['body', 'food', 'sports'], habits: ['물 8잔 마시기', '스트레칭 3분', '밤 12시 전에 자기'] },
  { id: 'tech', icon: '🤖', name: 'AI·기술', desc: 'IT 용어, 과학, 외국어', quiz: ['it', 'science', 'english'], habits: ['영어 단어 5개 외우기', 'IT 용어 퀴즈 1판', '새 앱 기능 하나 써 보기'] },
  { id: 'leisure', icon: '🎬', name: '여가·문화', desc: '영화·책·여행·맛집', quiz: ['movie', 'book', 'ktravel'], habits: ['영상 1편 보기', '오늘의 운세 보기', '무료 게임 1판'] },
];
/** 나중에 정식 연결할 습관 미션 (앱 기능·기기 연동 필요, 지금은 안내만) */
export const HABIT_LATER = ['만보기(앱 걸음 수 연동)', '가계부 절약 팁', '물 마시기 알림', '러닝 크루 같은 관심사 모임'];

const KEY = 'kkb-interests', DONE = 'kkb-habits';
export function loadInterests(): Interest[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter((x): x is Interest => INTERESTS.some((d) => d.id === x)) : []; } catch { return []; }
}
export function saveInterests(v: Interest[]) { try { localStorage.setItem(KEY, JSON.stringify([...new Set(v)])); } catch { /* 무시 */ } }

/** 고른 관심사의 퀴즈 분야 (겹치면 한 번만, 관심사 순서대로) */
export const quizFor = (sel: Interest[]) => [...new Set(sel.flatMap((s) => INTERESTS.find((d) => d.id === s)!.quiz))];
/** 홍보 문구 정렬: 관심사 태그가 맞는 문구를 앞으로 (원래 순서 유지) */
export function rankByInterest<T extends { tags?: Interest[] }>(lines: T[], sel: Interest[]): T[] {
  const score = (l: T) => (l.tags ?? []).some((t) => sel.includes(t)) ? 0 : 1;
  return lines.map((l, i) => [l, i] as const).sort((a, b) => score(a[0]) - score(b[0]) || a[1] - b[1]).map(([l]) => l);
}

/** 오늘 체크한 습관 (날짜가 바뀌면 비움) */
export function habitsToday(day: string): string[] {
  try { const v = JSON.parse(localStorage.getItem(DONE) || '{}'); return v.day === day && Array.isArray(v.done) ? v.done : []; } catch { return []; }
}
export function toggleHabit(day: string, name: string): string[] {
  const cur = habitsToday(day), next = cur.includes(name) ? cur.filter((x) => x !== name) : [...cur, name];
  try { localStorage.setItem(DONE, JSON.stringify({ day, done: next })); } catch { /* 무시 */ }
  return next;
}
