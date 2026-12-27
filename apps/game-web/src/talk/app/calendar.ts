/**
 * 캘린더: 내 일정 + 단체방 공유 일정. 반복·알림, 그리고 일정이 되면 할 일(경매 열기·모임 출석·예약 메시지 등)을 연결한다.
 * - 내 일정: 계정 데이터 com.kkakkabatalk.calendar (500개까지)
 * - 방 일정: 방 상태 com.kkakkabatalk.event (state_key = 올린 사람, items 안에 일정 id) → 방 사람 모두의 달력에 보인다
 * - 시각은 기기 시간대 기준(Date의 지역 시각), 저장은 ms.
 */
import { kitError } from '../kit/errors.ts';

export const CAL = 'com.kkakkabatalk.calendar', ROOM_EVENT = 'com.kkakkabatalk.event';
export type Freq = 'daily' | 'weekly' | 'monthly' | 'yearly';
export type CalKind = 'personal' | 'auction' | 'meetup' | 'scheduled' | 'groupbuy' | 'challenge' | 'live';
export interface CalEvent {
  id: string; title: string; start: number; end?: number; allDay?: boolean; place?: string;
  repeat?: { freq: Freq; interval?: number; until?: number; count?: number; byDay?: number[] }; // byDay: 0=일..6=토 (weekly)
  remind?: number[];          // 몇 분 전 알림 (0 = 정각)
  kind: CalKind; route?: string; roomId?: string; color?: string;
}
export interface Occurrence { ev: CalEvent; start: number; end: number }

const ROUTE = /^#\/[a-z0-9/_?=&-]{1,80}$/;
export function validate(e: CalEvent): CalEvent {
  const title = e.title.replace(/[\r\n]+/g, ' ').trim().slice(0, 60);
  if (!title) throw kitError('required', '일정 이름을 넣어 주세요');
  if (!Number.isFinite(e.start) || (e.end !== undefined && e.end < e.start)) throw kitError('invalid', '시간이 맞지 않아요');
  if (e.end !== undefined && e.end - e.start > 31 * 86_400_000) throw kitError('limit', '일정은 31일까지예요', { n: 31 });
  if (e.route && !ROUTE.test(e.route)) throw kitError('screen', '연결할 수 없는 화면이에요');
  const remind = [...new Set((e.remind ?? []).filter((m) => Number.isInteger(m) && m >= 0 && m <= 10_080))].sort((a, b) => a - b).slice(0, 5);
  const r = e.repeat ? { ...e.repeat, interval: Math.min(Math.max(1, Math.floor(e.repeat.interval ?? 1)), 99), byDay: e.repeat.byDay?.filter((d) => d >= 0 && d <= 6) } : undefined;
  return { ...e, title, remind, repeat: r, place: e.place?.slice(0, 80) };
}

/** from~to 사이에 걸치는 모든 회차 (최대 limit개). 매월 31일처럼 없는 날은 건너뛴다 */
export function expand(events: readonly CalEvent[], from: number, to: number, limit = 1000): Occurrence[] {
  const out: Occurrence[] = [];
  for (const ev of events) {
    const dur = (ev.end ?? ev.start) - ev.start;
    const push = (s: number) => { if (s + dur >= from && s < to) out.push({ ev, start: s, end: s + dur }); };
    if (!ev.repeat) { push(ev.start); continue; }
    const { freq, interval = 1, until = Infinity, count = Infinity, byDay } = ev.repeat;
    const base = new Date(ev.start);
    let n = 0;
    for (let i = 0; n < count && out.length < limit && i < 5000; i++) {
      let starts: number[] = [];
      if (freq === 'daily') starts = [new Date(base.getFullYear(), base.getMonth(), base.getDate() + i * interval, base.getHours(), base.getMinutes()).getTime()];
      else if (freq === 'weekly') {
        const wk = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay() + i * 7 * interval, base.getHours(), base.getMinutes());
        starts = (byDay?.length ? byDay : [base.getDay()]).slice().sort().map((d) => new Date(wk.getFullYear(), wk.getMonth(), wk.getDate() + d, wk.getHours(), wk.getMinutes()).getTime()).filter((s) => s >= ev.start);
      } else {
        const m = freq === 'monthly' ? base.getMonth() + i * interval : base.getMonth();
        const y = freq === 'yearly' ? base.getFullYear() + i * interval : base.getFullYear();
        const d = new Date(y, m, base.getDate(), base.getHours(), base.getMinutes());
        if (d.getDate() === base.getDate()) starts = [d.getTime()]; // 2월 30일 같은 날은 건너뜀
      }
      let stop = false;
      for (const s of starts) {
        if (s > until || n >= count) { stop = true; break; }
        n++;
        if (s >= to) { stop = true; break; }
        push(s);
      }
      if (stop) break;
    }
  }
  return out.sort((a, b) => a.start - b.start).slice(0, limit);
}

/** 지난 확인(lastCheck) 이후 지금까지 울려야 할 알림 */
export function dueReminders(events: readonly CalEvent[], lastCheck: number, now: number) {
  const occ = expand(events, lastCheck, now + 7 * 86_400_000 + 1);
  const out: { ev: CalEvent; start: number; minutes: number; at: number }[] = [];
  for (const o of occ) for (const m of o.ev.remind ?? []) {
    const at = o.start - m * 60_000;
    if (at > lastCheck && at <= now) out.push({ ev: o.ev, start: o.start, minutes: m, at });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** 일정이 되면 할 일: 화면 열기 버튼 문구와 주소 */
export function actionOf(ev: CalEvent): { label: string; route: string } | null {
  const r = ev.route;
  if (!r) return ev.roomId ? { label: '대화방 열기', route: `#/talk/${encodeURIComponent(ev.roomId)}` } : null;
  const label: Record<CalKind, string> = { auction: '경매 들어가기', live: '라이브 보기', meetup: '출석 체크', groupbuy: '공동구매 보기', challenge: '오늘 기록하기', scheduled: '예약 메시지 보기', personal: '열기' };
  return { label: label[ev.kind], route: r };
}

/* 다른 기능에서 일정 만들기 */
export const fromAuction = (roundId: number, startsAt: number, item: string): CalEvent =>
  validate({ id: `auction-${roundId}`, title: `${item} 경매`, start: startsAt, end: startsAt + 15 * 60_000, kind: 'auction', route: '#/live', remind: [5] });
export const fromMeetup = (roomId: string, id: string, title: string, start: number, place?: string): CalEvent =>
  validate({ id: `meetup-${id}`, title, start, end: start + 2 * 3_600_000, place, kind: 'meetup', roomId, remind: [60, 1440] });

/** 달력 칸: weekStart 0=일요일 시작, 6주 × 7일 */
export function monthGrid(year: number, month0: number, weekStart: 0 | 1 = 0) {
  const first = new Date(year, month0, 1);
  const lead = (first.getDay() - weekStart + 7) % 7;
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(year, month0, 1 - lead + i);
    return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate(), inMonth: d.getMonth() === month0, ms: d.getTime() };
  });
}

/** 다른 달력 앱으로 보내기 (.ics, RFC 5545) */
export function toIcs(events: readonly CalEvent[], now = Date.now()): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const dt = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const fold = (l: string) => { const o: string[] = []; let s = l; while (new TextEncoder().encode(s).length > 75) { let k = 74; while (new TextEncoder().encode(s.slice(0, k)).length > 74) k--; o.push(s.slice(0, k)); s = ' ' + s.slice(k); } o.push(s); return o.join('\r\n'); };
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//kkakkabatalk//calendar//KO'];
  for (const e of events) {
    L.push('BEGIN:VEVENT', `UID:${e.id}@kkakkabatalk`, `DTSTAMP:${dt(now)}`, `DTSTART:${dt(e.start)}`, `DTEND:${dt(e.end ?? e.start + 3_600_000)}`, `SUMMARY:${esc(e.title)}`);
    if (e.place) L.push(`LOCATION:${esc(e.place)}`);
    if (e.repeat) {
      const days = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
      L.push(`RRULE:FREQ=${e.repeat.freq.toUpperCase()};INTERVAL=${e.repeat.interval ?? 1}${e.repeat.count ? `;COUNT=${e.repeat.count}` : ''}${e.repeat.until ? `;UNTIL=${dt(e.repeat.until)}` : ''}${e.repeat.byDay?.length ? `;BYDAY=${e.repeat.byDay.map((d) => days[d]).join(',')}` : ''}`);
    }
    for (const m of e.remind ?? []) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:-PT${m}M`, 'END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
/** 내 일정 목록 고치기 (같은 id는 바꾸기, 500개까지) */
export function upsert(list: readonly CalEvent[] | undefined, e: CalEvent): CalEvent[] {
  const v = validate(e), cur = (list ?? []).filter((x) => x.id !== v.id);
  if (cur.length >= 500) throw kitError('limit', '일정은 500개까지예요', { n: 500 });
  return [...cur, v].sort((a, b) => a.start - b.start);
}
