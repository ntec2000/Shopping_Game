/** 건강 체크 규칙. 기록은 이 기기(localStorage)에만 두고 서버에는 보내지 않는다. 참고용이며 의학적 진단이 아님. */
export interface HealthDay { steps: number; water: number; stretch: number; meditate: number; sleep: number | null }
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
  const keep = Object.keys(s.days).sort().slice(-14); // 최근 2주만 남김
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
