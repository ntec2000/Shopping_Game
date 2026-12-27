/** 습관 정원의 규칙: 지킨 날이 쌓이면 화분의 식물이 자란다. 기록은 이 기기에만 두고, 스스로 적는 것이라 포인트는 없다 */
import { isDay } from '../talk/app/own.ts';

export const PLANTS = { sunflower: '해바라기', tulip: '튤립', cactus: '선인장', monstera: '몬스테라', lavender: '라벤더', tomato: '방울토마토' } as const;
export type PlantKind = keyof typeof PLANTS;
export const KINDS = Object.keys(PLANTS) as PlantKind[];
export interface Habit { name: string; days: string[]; plant?: PlantKind }
export const MAX_HABITS = 30;

/** 지킨 날 수로 정하는 자란 정도: 씨앗, 새싹, 잎, 봉오리, 꽃 */
export const STEPS = [0, 1, 4, 10, 21] as const;
export const STEP_NAMES = ['씨앗', '새싹', '잎', '봉오리', '꽃'] as const;
export const stageOf = (total: number) => STEPS.filter((n) => total >= n).length - 1;
/** 다음 모습까지 남은 날. 다 자랐으면 0 */
export const toNext = (total: number) => Math.max(0, (STEPS[stageOf(total) + 1] ?? total) - total);

const back = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
/** 그제부터 물을 안 줬으면 고개를 숙인다. 죽지는 않고 한 번만 지켜도 다시 선다 */
export const thirsty = (h: Habit, today: string) => h.days.length > 0 && !h.days.some((d) => d >= back(today, 2));
export const kindOf = (h: Habit, i: number): PlantKind => h.plant && Object.hasOwn(PLANTS, h.plant) ? h.plant : KINDS[i % KINDS.length]!;
export const toggleDay = (h: Habit, day: string): Habit => ({ ...h, days: h.days.includes(day) ? h.days.filter((d) => d !== day) : [...h.days, day].sort().slice(-1000) });
/** 최근 n주를 일요일부터 한 주씩. 앞날은 빈 칸('')으로 둔다 */
export function weeks(today: string, n = 12): string[][] {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  return Array.from({ length: n }, (_, w) => Array.from({ length: 7 }, (_, d) => { const ago = (n - 1 - w) * 7 + dow - d; return ago < 0 ? '' : back(today, ago); }));
}
export function readHabits(v: unknown): Habit[] {
  return (Array.isArray(v) ? v : []).flatMap((x): Habit[] => x && typeof x.name === 'string' && x.name.trim() && Array.isArray(x.days) ? [{ name: x.name.slice(0, 30), days: [...new Set((x.days as unknown[]).filter(isDay))].sort(), ...(Object.hasOwn(PLANTS, String(x.plant)) && { plant: x.plant }) }] : []).slice(0, MAX_HABITS);
}
/* 생활 도구의 '습관'에 있던 기록을 그대로 이어 쓴다 */
const key = (user: string) => `kkb-tool:habits:${user}`;
export function loadHabits(user: string): Habit[] { try { return readHabits(JSON.parse(localStorage.getItem(key(user)) ?? 'null')); } catch { return []; } }
export function saveHabits(user: string, v: Habit[]): boolean { try { localStorage.setItem(key(user), JSON.stringify(v)); return true; } catch { return false; } }
