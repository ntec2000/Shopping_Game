/** 건강 체크 규칙. 기록은 이 기기(localStorage)에만 두고 서버에는 보내지 않는다. 참고용이며 의학적 진단이 아님. */
export interface HealthDay { steps: number; water: number; stretch: number; meditate: number; sleep: number | null;
  /** 잠든 시각·일어난 시각(ms), 잠 만족(1~5), 메모, 체중(kg), 걷기 시간(분) */ bed?: number; wake?: number; rate?: number; tags?: string[]; weight?: number; walkMin?: number }
export interface HealthGoals { steps: number; water: number }
export const DEFAULT_GOALS: HealthGoals = { steps: 6000, water: 8 };
export const KEY = 'kkb-health-v1';
export const empty = (): HealthDay => ({ steps: 0, water: 0, stretch: 0, meditate: 0, sleep: null });

/** 오늘 달성한 체크 수 (걷기·물·스트레칭·명상·수면 7시간 이상) */
export function doneCount(d: HealthDay, g: HealthGoals) {
  return [d.steps >= g.steps, d.water >= g.water, d.stretch >= 1, d.meditate >= 1, d.sleep !== null && d.sleep >= 7].filter(Boolean).length;
}
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : 0)));

interface Store { goals: HealthGoals; days: Record<string, HealthDay> }
function read(): Store {
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s && typeof s === 'object' && s.days) return { goals: { ...DEFAULT_GOALS, ...s.goals }, days: s.days }; } catch { /* 무시 */ }
  return { goals: { ...DEFAULT_GOALS }, days: {} };
}
function write(s: Store) {
  const keep = Object.keys(s.days).sort().slice(-400); // 한 해 조금 넘게 남긴다
  s.days = Object.fromEntries(keep.map((k) => [k, s.days[k]!]));
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장 공간 없음 */ }
}
export const loadHealth = () => read();
export function updateDay(day: string, fn: (d: HealthDay) => HealthDay) { const s = read(); s.days[day] = fn({ ...empty(), ...s.days[day] }); write(s); return s; }
export function setGoals(g: HealthGoals) { const s = read(); s.goals = { steps: clamp(g.steps, 1000, 30000), water: clamp(g.water, 1, 15) }; write(s); return s; }
export function clearHealth() { try { localStorage.removeItem(KEY); } catch { /* 무시 */ } }
/** 최근 7일 기록 (없는 날은 빈 값) */
export function week(s: Store, today: string) {
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.parse(`${today}T00:00:00Z`) - (6 - i) * 86_400_000).toISOString().slice(0, 10);
    return { day, d: { ...empty(), ...s.days[day] } };
  });
}

export const HEALTH_QUIZ: { q: string; a: string[]; ok: number; why: string }[] = [
  { q: '세계보건기구(WHO)가 성인에게 권하는 주당 중간 강도 신체활동은?', a: ['30분 이상', '150분 이상', '600분 이상'], ok: 1, why: 'WHO는 주 150~300분의 중간 강도 활동을 권해요.' },
  { q: '오래 앉아 있을 때 도움이 되는 습관은?', a: ['한 번에 몰아서 쉬기', '30분~1시간마다 일어나 움직이기', '다리 꼬고 앉기'], ok: 1, why: '자주 일어나 몸을 움직이면 좋아요.' },
  { q: '물을 마시기 좋은 방법은?', a: ['한 번에 많이', '조금씩 자주', '목마를 때만'], ok: 1, why: '조금씩 나눠 마시는 것이 편해요.' },
  { q: '잠들기 전에 피하면 좋은 것은?', a: ['밝은 화면 오래 보기', '가벼운 스트레칭', '방 조명 낮추기'], ok: 0, why: '자기 전 밝은 화면은 잠드는 데 방해가 될 수 있어요.' },
  { q: '스트레칭할 때 바른 방법은?', a: ['아플 때까지 세게', '반동을 크게 주기', '숨 쉬며 천천히 15~30초 유지'], ok: 2, why: '통증 없이 천천히 늘리는 게 좋아요.' },
  { q: '복식 호흡에서 숨을 들이쉴 때 부푸는 곳은?', a: ['배', '어깨', '목'], ok: 0, why: '배가 부풀도록 천천히 들이쉬어요.' },
  { q: '채소·과일을 고를 때 좋은 습관은?', a: ['한 가지 색만', '여러 색을 골고루', '주스로만'], ok: 1, why: '여러 색을 골고루 먹으면 다양한 영양소를 얻어요.' },
  { q: '계단 오르기는 어떤 활동일까요?', a: ['쉬는 활동', '일상 속 유산소 운동', '근력과 무관'], ok: 1, why: '일상에서 쉽게 할 수 있는 활동이에요.' },
];

/* ── 수면: 점수는 참고용(진단 아님). 시간 40점(8시간에 가까울수록) + 규칙성 30점(잠든 시각이 고를수록) + 만족 30점 ── */
export const SLEEP_TAGS = ['커피', '운동', '늦은 식사', '스트레스', '기분 좋음', '술'] as const;
const bedMin = (t: number) => { const m = (new Date(t + 9 * 3_600_000).getUTCHours() * 60 + new Date(t).getUTCMinutes() + 720) % 1440; return m; }; // 낮 12시를 0으로 놓아 자정 앞뒤가 이어지게
export function sleepScore(d: HealthDay, recentBeds: readonly number[]): number | null {
  if (d.sleep === null || d.sleep <= 0) return null;
  const len = 40 * Math.max(0, 1 - Math.abs(d.sleep - 8) / 4);
  const ms = recentBeds.map(bedMin), avg = ms.reduce((a, b) => a + b, 0) / (ms.length || 1), sd = ms.length > 1 ? Math.sqrt(ms.reduce((a, b) => a + (b - avg) ** 2, 0) / ms.length) : 0;
  const reg = ms.length > 1 ? 30 * Math.max(0, 1 - sd / 90) : 15, q = d.rate ? 30 * (d.rate - 1) / 4 : 15;
  return Math.round(len + reg + q);
}
/** 메모별 평균 점수 비교: 그 메모가 있던 날과 없던 날 */
export function tagCompare(days: readonly { d: HealthDay; score: number | null }[]) {
  return SLEEP_TAGS.flatMap((t) => { const on = days.filter((x) => x.score !== null && x.d.tags?.includes(t)).map((x) => x.score!), off = days.filter((x) => x.score !== null && !x.d.tags?.includes(t)).map((x) => x.score!);
    const mean = (l: number[]) => Math.round(l.reduce((a, b) => a + b, 0) / l.length); return on.length && off.length ? [{ tag: t, on: mean(on), off: mean(off), n: on.length }] : []; });
}
/** 걸음 세기: 흔들림 크기의 봉우리를 센다(0.3초 안의 두 번은 하나로) */
export function stepCounter(threshold = 11.5) { let last = -Infinity, up = false, n = 0; return { push(g: number, t: number) { if (!up && g > threshold && t - last > 300) { up = true; n++; last = t; } else if (g < threshold - 1) up = false; return n; }, get count() { return n; } }; }
/* ── 걸음 수 화면: 걸음에서 어림한 값(걸음마다 0.65m, 0.04kcal, 1분에 100보) ── */
export const MEASURES = { step: { name: '걸음', unit: '보', by: 1 }, km: { name: '거리', unit: 'km', by: .00065 }, kcal: { name: '칼로리', unit: 'kcal', by: .04 }, min: { name: '시간', unit: '분', by: .01 } } as const;
export type Measure = keyof typeof MEASURES;
/** 일요일에 시작하는 한 주, 또는 한 달의 날짜들. back은 몇 번 앞인지 */
export function periodOf(span: 'week' | 'month', back: number, today: string): string[] {
  const t = new Date(`${today}T00:00:00Z`), y = t.getUTCFullYear(), m = t.getUTCMonth(), from = span === 'week' ? Date.UTC(y, m, t.getUTCDate() - t.getUTCDay() - back * 7) : Date.UTC(y, m - back, 1), n = span === 'week' ? 7 : new Date(Date.UTC(y, m - back + 1, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => new Date(from + i * 86_400_000).toISOString().slice(0, 10));
}
