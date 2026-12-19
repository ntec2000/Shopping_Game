/** 알람·타이머 규칙. 알람은 내 계정 설정에 저장돼 다른 기기에서도 보이고, 타이머는 이 기기에만 둔다 */
import { kitError } from '../kit/errors.ts';

export const ALARMS = 'com.kkakkabatalk.alarms', ALARM_MAX = 50;
export interface Alarm {
  id: string; label: string; on: boolean; tone: string; volume: number; gentle: boolean; buzz: boolean;
  /** 다시 알림 간격(분). 0이면 없음 */
  snooze: number;
  /** 시각 알람: h시 m분, days(0=일)가 비면 한 번만. 맞춤 알람: h:m부터 until(분)까지 every분마다 */
  h: number; m: number; days: number[]; every: number; until: number;
  /** 한 번만 울리는 알람이 울릴 시각 */
  once?: number;
}
const int = (v: unknown, a: number, b: number, or: number) => typeof v === 'number' && Number.isInteger(v) && v >= a && v <= b ? v : or;
export function cleanAlarm(v: unknown): Alarm | null {
  const o = v as Record<string, unknown> | null; if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !/^[\w.-]{1,64}$/.test(o.id)) return null;
  const h = int(o.h, 0, 23, -1), m = int(o.m, 0, 59, -1); if (h < 0 || m < 0) return null;
  const every = int(o.every, 0, 720, 0);
  return { id: o.id, label: typeof o.label === 'string' ? o.label.replace(/[\r\n]+/g, ' ').trim().slice(0, 40) : '', on: o.on !== false, tone: typeof o.tone === 'string' ? o.tone.slice(0, 20) : 'morning', volume: typeof o.volume === 'number' ? Math.min(1, Math.max(.1, o.volume)) : .7, gentle: o.gentle === true, buzz: o.buzz !== false,
    snooze: [0, 5, 10, 15].includes(o.snooze as number) ? o.snooze as number : 5, h, m, days: Array.isArray(o.days) ? [...new Set(o.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [], every: every && every < 5 ? 5 : every, until: int(o.until, 0, 1439, 1439), ...(typeof o.once === 'number' && Number.isFinite(o.once) ? { once: o.once } : {}) };
}
export const readAlarms = (v: unknown): Alarm[] => Array.isArray(v) ? v.slice(0, ALARM_MAX).flatMap((x) => cleanAlarm(x) ?? []) : [];
/** now 다음에 울릴 시각. 꺼져 있거나 지난 한 번짜리면 null */
export function nextRing(a: Alarm, now: number): number | null {
  if (!a.on) return null;
  if (!a.every && !a.days.length) return a.once && a.once > now ? a.once : null;
  const start = a.h * 60 + a.m, marks = a.every ? Array.from({ length: Math.max(1, Math.floor((a.until - start) / a.every) + 1) }, (_, i) => start + i * a.every).filter((x) => x <= Math.max(start, a.until)) : [start];
  const d = new Date(now);
  for (let i = 0; i <= 7; i++) for (const x of marks) {
    const at = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, Math.floor(x / 60), x % 60);
    if ((!a.days.length || a.days.includes(at.getDay())) && at.getTime() > now) return at.getTime();
  }
  return null;
}
/** 저장하기 전에: 한 번짜리는 다음 그 시각을 정해 둔다 */
export function setAlarm(list: readonly Alarm[], v: unknown, now: number): Alarm[] {
  const a = cleanAlarm(v); if (!a) throw kitError('invalid', '시각을 다시 확인해 주세요.');
  if (a.every && a.until <= a.h * 60 + a.m) throw kitError('invalid', '끝나는 시각을 시작보다 뒤로 정해 주세요.');
  if (!a.every && !a.days.length) { const d = new Date(now), at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), a.h, a.m).getTime(); a.once = at > now ? at : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, a.h, a.m).getTime(); } else delete a.once;
  const rest = list.filter((x) => x.id !== a.id); if (rest.length >= ALARM_MAX) throw kitError('limit', '알람은 50개까지예요.', { n: ALARM_MAX });
  return [...rest, a].sort((x, y) => x.h * 60 + x.m - y.h * 60 - y.m);
}
/** from 뒤부터 now까지 울렸어야 할 알람. 1분 넘게 지난 것은 울리지 않는다 (노트북을 닫았다 연 때) */
export const dueAlarms = (list: readonly Alarm[], from: number, now: number) => list.filter((a) => { const at = nextRing(a, Math.max(from, now - 60_000)); return at !== null && at <= now; });
/** 남은 시간: 1:02:03 또는 02:03 */
export function clockText(ms: number) { const s = Math.max(0, Math.ceil(ms / 1000)), p = (n: number) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`; }
