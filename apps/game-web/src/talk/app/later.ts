/**
 * 예약의 계산. 서버가 받아 주는 기간(보통 24시간) 안이면 바로 서버에 맡기고, 더 먼 날은 내 계정에 적어 두었다가
 * 앱을 열었을 때 기간 안으로 들어오면 서버에 맡긴다. 지난 것은 저절로 보내지 않고 물어본다.
 */
export const LATER = 'com.kkakkabatalk.later', PLAN_MAX = 30, PLAN_BYTES = 48_000, FAR = 366 * 86_400_000, SOON = 60_000;
export interface Plan { id: string; room: string; at: number; content: Record<string, unknown> }
export function readPlans(v: unknown): Plan[] {
  return (Array.isArray(v) ? v : []).slice(0, PLAN_MAX).flatMap((x): Plan[] => { const o = x as Plan | null; return o && typeof o === 'object' && typeof o.id === 'string' && /^[\w.-]{4,64}$/.test(o.id) && typeof o.room === 'string' && o.room.startsWith('!') && Number.isFinite(o.at) && o.content && typeof o.content === 'object' ? [{ id: o.id, room: o.room, at: o.at, content: o.content }] : []; });
}
/** ready: 지금 서버에 맡길 것, missed: 때를 놓친 것, wait: 더 기다릴 것 */
export function sortPlans(list: readonly Plan[], now: number, limit: number) {
  const missed = list.filter((p) => p.at - now < SOON), ready = list.filter((p) => p.at - now >= SOON && p.at - now <= limit), wait = list.filter((p) => p.at - now > limit); return { missed, ready, wait };
}
export function addPlan(list: readonly Plan[], p: Plan): Plan[] {
  const next = [...list.filter((x) => x.id !== p.id), p]; if (next.length > PLAN_MAX) throw new Error('먼 날 예약은 30개까지예요.');
  if (new TextEncoder().encode(JSON.stringify(next)).length > PLAN_BYTES) throw new Error('먼 날 예약에 담을 자리가 모자라요. 예약함에서 몇 개를 지워 주세요.'); return next;
}
const at = (now: number, days: number, hour: number) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d.getTime(); };
/** 바로 고르는 시각. 오늘 저녁은 한 시간 넘게 남았을 때만 */
export const quick = (now: number): [string, number][] => [['1시간 뒤', Math.ceil((now + 3600_000) / 60_000) * 60_000], ...(at(now, 0, 19) - now > 3600_000 ? [['오늘 저녁 7시', at(now, 0, 19)] as [string, number]] : []), ['내일 아침 9시', at(now, 1, 9)], ['내일 낮 12시', at(now, 1, 12)]];
/** 기념일 아침 9시. 이미 지났으면 0(바로 보내기) */
export const morning = (now: number, daysLeft: number) => { const t = at(now, daysLeft, 9); return t - now > SOON ? t : 0; };
/** 고르기 칸에 넣을 이 기기 시각 */
export const local = (ms: number) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
