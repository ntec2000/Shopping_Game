/** 매장 근태 규칙: 근무표, 쉬는 시간, 지각, 연차, 주 근무 시간, 매장 QR. 화면은 pages/work-time.ts */
import { dayOf, type Doc, type Shift } from './work-data.ts';
import { csv } from './app/own.ts';
import { isHoliday } from './app/holidays.ts';

/** 근무표는 관리자만 적는다(사람마다 한 칸, 이름표는 @를 뺀 아이디). 확인 글도 관리자의 것만 센다 */
export const W_PLAN = 'com.kkakkabatalk.workplan', W_OK = 'com.kkakkabatalk.workok';
export const planKey = (user: string) => user.slice(1);
const MIN = 60_000, H = 3_600_000, DAY = 86_400_000, KST = 9 * H;

/* 근무표: 하루의 몇 분째부터 몇 분째까지. 끝이 시작보다 이르면 다음 날 끝난다 */
export type Range = [from: number, to: number];
export interface Plan { week: (Range | null)[]; days: Record<string, Range | null> }
const range = (v: unknown): Range | null => Array.isArray(v) && v.length === 2 && v.every((x) => Number.isInteger(x) && x >= 0 && x < 1440) && v[0] !== v[1] ? [v[0], v[1]] : null;
export function readPlan(v: Record<string, unknown> | undefined): Plan {
  const w = Array.isArray(v?.week) ? v.week : [], d = v?.days && typeof v.days === 'object' ? v.days as Record<string, unknown> : {};
  return { week: Array.from({ length: 7 }, (_, i) => range(w[i])), days: Object.fromEntries(Object.entries(d).filter(([k]) => /^\d{4}-\d\d-\d\d$/.test(k)).slice(0, 200).map(([k, x]) => [k, range(x)])) };
}
export const dateOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
export const dowOf = (day: number) => (day + 4) % 7; // 1970년 1월 1일은 목요일
export const mondayOf = (day: number) => day - (dowOf(day) + 6) % 7;
export function planOn(p: Plan, day: number): { from: number; to: number } | null {
  const k = dateOf(day), r = Object.hasOwn(p.days, k) ? p.days[k] : p.week[dowOf(day)]; if (!r) return null;
  const at = day * DAY - KST; return { from: at + r[0] * MIN, to: at + (r[1] > r[0] ? r[1] : r[1] + 1440) * MIN };
}
/** 고른 요일에 근무(또는 쉬는 날)를 넣는다. 날짜를 주면 그 사이만, 안 주면 매주. 60일이 지난 날짜는 치운다 */
export function setPlan(p: Plan, dows: readonly number[], r: Range | null, from: number, to: number, today: number): Plan {
  if (!from) return { ...p, week: p.week.map((x, i) => dows.includes(i) ? r : x) };
  const days = Object.fromEntries(Object.entries(p.days).filter(([k]) => k >= dateOf(today - 60)));
  for (let d = from; d <= to; d++) if (dows.includes(dowOf(d))) days[dateOf(d)] = r;
  return { ...p, days };
}

/* 시간 셈: 일한 시간 4시간에 30분, 8시간에 1시간을 쉰 것으로 본다. 경계에서 더 오래 있던 사람이 덜 일한 것이 되지 않게 이어 붙인다 */
export const restOf = (ms: number) => ms >= 9 * H ? H : ms > 8.5 * H ? ms - 8 * H : ms >= 4.5 * H ? H / 2 : ms > 4 * H ? ms - 4 * H : 0;
export const netOf = (x: Shift, rest: boolean, now = 0) => { const ms = Math.max(0, (x.out || now || x.in) - x.in); return ms - (rest ? restOf(ms) : 0); };
export const WARN = 48 * H;
/** 이번 주(월요일부터) 일한 시간. 지금 일하는 중이면 지금까지 */
export const weekOf = (all: readonly Shift[], user: string, now: number, rest: boolean) => all.filter((x) => x.user === user && x.day >= mondayOf(dayOf(now))).reduce((a, x) => a + netOf(x, rest, x === all.filter((y) => y.user === user).at(-1) && now - x.in < 16 * H ? now : 0), 0);

/* 승인된 고치기: 그날의 기록을 바꾸고, 고치기 전 기록은 was에 남긴다 */
export type Fixed = Shift & { was?: Shift[] };
export function applyFix(all: readonly Shift[], fixes: readonly Pick<Doc, 'by' | 'from' | 'to'>[]): Fixed[] {
  let out: Fixed[] = [...all];
  for (const f of fixes) {
    const day = dayOf(f.from), hit = (x: Shift) => x.user === f.by && x.day === day, was = out.filter(hit).flatMap((x) => x.was ?? [x]);
    out = [...out.filter((x) => !hit(x)), { user: f.by, day, in: f.from, out: f.to, was }];
  }
  return out.sort((a, b) => a.in - b.in);
}

/* 휴가: 반차는 0.5일. 근무표가 있으면 일하는 날만, 없으면 공휴일이 아닌 월~금만 뺀다 */
export function leaveDays(docs: readonly Doc[], user: string, p: Plan, year: number): number {
  const works = (d: number) => Object.values(p.days).length + p.week.filter(Boolean).length ? !!planOn(p, d) : dowOf(d) % 6 !== 0 && !isHoliday(dateOf(d));
  let n = 0;
  for (const d of docs) {
    if (d.by !== user || d.how === 'off') continue;
    for (let x = dayOf(d.from); x <= dayOf(d.to) && x - dayOf(d.from) < 366; x++) if (dateOf(x).startsWith(`${year}-`) && works(x)) { n += d.how ? 0.5 : 1; if (d.how) break; }
  }
  return n;
}
export const onLeave = (docs: readonly Doc[], user: string, day: number) => docs.find((d) => d.by === user && dayOf(d.from) <= day && dayOf(d.to) >= day);

/** 그날 근무표보다 늦은 분. 쉬는 날이거나 휴가를 낸 날은 0 */
export function lateOf(x: Shift, all: readonly Shift[], p: Plan, leave: readonly Doc[]): number {
  const at = planOn(p, x.day); if (!at || onLeave(leave, x.user, x.day) || all.some((y) => y.user === x.user && y.day === x.day && y.in < x.in)) return 0;
  return Math.max(0, Math.floor((x.in - at.from) / MIN));
}
/** 근무표보다 일찍 나간 분(그날 마지막 기록 기준, 10분까지는 봐준다). 휴가·반차 날은 0 */
export function earlyOf(x: Shift, all: readonly Shift[], p: Plan, leave: readonly Doc[]): number {
  const at = planOn(p, x.day); if (!at || !x.out || onLeave(leave, x.user, x.day) || all.some((y) => y.user === x.user && y.day === x.day && y.in > x.in)) return 0;
  const m = Math.floor((at.to - x.out) / MIN); return m > 10 ? m : 0;
}
/** 결근: 근무표가 있던 날이 끝났는데 기록도 휴가도 없다 */
export function absentDays(user: string, all: readonly Shift[], p: Plan, leave: readonly Doc[], from: number, to: number, now: number): number[] {
  const out: number[] = [];
  for (let d = dayOf(from); d <= dayOf(to - 1); d++) { const at = planOn(p, d); if (at && at.to < now && !onLeave(leave, user, d) && !all.some((y) => y.user === user && y.day === d)) out.push(d); }
  return out;
}
/** 교대 틀: 근무표 짜기에서 시각을 한 번에 채운다 */
export const SHIFTS: [string, string, string][] = [['주간', '09:00', '18:00'], ['오전조', '07:00', '15:00'], ['오후조', '15:00', '23:00'], ['야간조', '23:00', '07:00']];
export type Now = 'leave' | 'away' | 'work' | 'absent' | 'soon' | 'done' | 'none';
export function nowOf(user: string, all: readonly Shift[], p: Plan, leave: readonly Doc[], now: number): Now {
  const mine = all.filter((x) => x.user === user), last = mine.at(-1), day = dayOf(now), at = planOn(p, day), off = onLeave(leave, user, day);
  if (last && !last.out && now - last.in < 16 * H) return last.away ? 'away' : 'work';
  if (off && !off.how) return 'leave';
  if (mine.some((x) => x.day === day)) return 'done';
  if (off) return 'leave';
  return !at || now >= at.to ? 'none' : now >= at.from ? 'absent' : 'soon';
}
/** 적는 것을 잊었는지: 시작 10분 뒤부터 1시간, 끝나고 10분 뒤부터 2시간 동안. key는 한 번만 알리는 데 쓴다 */
export function forgot(user: string, all: readonly Shift[], p: Plan, leave: readonly Doc[], now: number): { v: 'in' | 'out'; key: string } | null {
  for (const day of [dayOf(now) - 1, dayOf(now)]) {
    const at = planOn(p, day), mine = all.filter((x) => x.user === user && x.day === day); if (!at) continue;
    if (!mine.length && !onLeave(leave, user, day) && now >= at.from + 10 * MIN && now < Math.min(at.to, at.from + 70 * MIN)) return { v: 'in', key: `${day}-in` };
    if (mine.length && !mine.at(-1)!.out && now >= at.to + 10 * MIN && now < at.to + 130 * MIN) return { v: 'out', key: `${day}-out` };
  }
  return null;
}

/* 매장 QR: 매장 화면만 아는 번호를 30초마다 바꾼다. 찍은 사람은 번호에 자기 아이디를 섞은 값을 남기고, 매장 화면이 맞춰 본 뒤 확인 글을 올린다. 방의 다른 사람은 그 값으로 번호를 알 수 없다 */
export const QR_MS = 30_000, QR_KEEP = 90_000, CODE = /(?:^|\/in\/)([A-HJ-NP-Z2-9]{8})$/;
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32자라 치우치지 않는다
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((x) => ABC[x % 32]).join('');
export async function proofOf(code: string, user: string, room: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([code, user, room])));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** 엑셀에서 열리는 한 달 기록 */
/** 야간(22~06시)·휴일(일요일·공휴일)·연장(하루 8시간 넘김) 시간(ms). 급여 셈은 하지 않고 시간만 모은다 */
export function extraOf(x: Shift, rest: boolean): { night: number; holiday: number; over: number } {
  if (!x.out) return { night: 0, holiday: 0, over: 0 };
  let night = 0;
  for (let d = dayOf(x.in) - 1; d <= dayOf(x.out); d++) { const a = d * DAY - KST + 22 * H, b = a + 8 * H; night += Math.max(0, Math.min(b, x.out) - Math.max(a, x.in)); }
  const net = netOf(x, rest);
  return { night: Math.min(night, net), holiday: dowOf(x.day) === 0 || isHoliday(dateOf(x.day)) ? net : 0, over: Math.max(0, net - 8 * H) };
}
export function timeCsv(list: readonly Fixed[], o: { rest: boolean; name: (u: string) => string; late: (x: Shift) => number; early?: (x: Shift) => number; leave: readonly Doc[]; over: readonly Doc[] }): string {
  const hm = (t: number) => t ? new Date(t + KST).toISOString().slice(11, 16) : '', h = (ms: number) => (ms / H).toFixed(2), days = (d: Doc) => dayOf(d.from) === dayOf(d.to) ? '' : `${dateOf(dayOf(d.to))}까지`;
  const rows = [...list.map((x) => ({ at: x.in, r: [o.name(x.user), dateOf(x.day), hm(x.in), hm(x.out), x.out && o.rest ? String(Math.round(restOf(x.out - x.in) / MIN)) : '0', x.out ? h(netOf(x, o.rest)) : '', ...(['night', 'holiday', 'over'] as const).map((k) => { const v = extraOf(x, o.rest)[k]; return v ? h(v) : ''; }), [x.was ? '고침' : x.qr ? '매장 확인' : x.away ? '외근' : '', o.late(x) ? `지각 ${o.late(x)}분` : '', o.early?.(x) ? `조퇴 ${o.early(x)}분` : '', x.out ? '' : '퇴근 기록 없음'].filter(Boolean).join(', ')] })),
    ...o.leave.map((d) => ({ at: d.from, r: [o.name(d.by), dateOf(dayOf(d.from)), '', '', '', '', '', '', '', [d.how === 'am' ? '오전 반차' : d.how === 'pm' ? '오후 반차' : '휴가', days(d)].filter(Boolean).join(' ')] })),
    ...o.over.map((d) => ({ at: d.from, r: [o.name(d.by), dateOf(dayOf(d.from)), hm(d.from), hm(d.to), '', '', '', '', '', `추가 근무 승인 ${h(d.to - d.from)}시간`] }))];
  return csv([['이름', '날짜', '출근', '퇴근', '쉰 시간(분)', '일한 시간', '야간', '휴일', '연장', '표시'], ...rows.sort((a, b) => a.r[0]!.localeCompare(b.r[0]!) || a.at - b.at).map((x) => x.r)]);
}
