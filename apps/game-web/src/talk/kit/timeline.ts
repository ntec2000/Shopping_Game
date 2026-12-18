/**
 * 대화 화면 줄 만들기: 날짜 구분선, 같은 사람이 같은 분에 보낸 메시지 묶기.
 * 묶음의 첫 메시지에만 이름·사진, 마지막 메시지에만 시각을 보여 준다 (메신저 화면에서 흔한 방식).
 */
export interface TimelineMsg { id: string; sender: string; ts: number }
export type Row<T extends TimelineMsg> =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'msg'; key: string; msg: T; mine: boolean; showName: boolean; showTime: boolean; time: string };

const KST = 9 * 3600_000;
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** KST 날짜 키 (예: 2026-12-18) */
export function kstDayKey(ts: number): string { return new Date(ts + KST).toISOString().slice(0, 10); }
/** 예: 2026년 12월 18일 금요일 */
export function dayLabel(ts: number): string {
  const d = new Date(ts + KST);
  return `${d.getUTCFullYear()}년 ${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${DAYS[d.getUTCDay()]}요일`;
}
/** 예: 오후 10:30 */
export function timeLabel(ts: number): string {
  const d = new Date(ts + KST), h = d.getUTCHours(), m = d.getUTCMinutes();
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(m).padStart(2, '0')}`;
}
const minuteKey = (ts: number) => Math.floor((ts + KST) / 60_000);

export function buildRows<T extends TimelineMsg>(msgs: readonly T[], me: string): Row<T>[] {
  const rows: Row<T>[] = [];
  msgs.forEach((m, i) => {
    const prev = msgs[i - 1], next = msgs[i + 1];
    const day = kstDayKey(m.ts);
    if (!prev || kstDayKey(prev.ts) !== day) rows.push({ kind: 'day', key: 'day:' + day, label: dayLabel(m.ts) });
    const samePrev = !!prev && prev.sender === m.sender && minuteKey(prev.ts) === minuteKey(m.ts);
    const sameNext = !!next && next.sender === m.sender && minuteKey(next.ts) === minuteKey(m.ts);
    const mine = m.sender === me;
    rows.push({ kind: 'msg', key: m.id, msg: m, mine, showName: !mine && !samePrev, showTime: !sameNext, time: timeLabel(m.ts) });
  });
  return rows;
}

/** 대화 목록에 보일 시각: 오늘이면 "오후 3:04", 어제면 "어제", 올해면 "12월 3일", 그 전이면 "2025. 12. 3." */
export function listTime(ts: number, now: number): string {
  const day = kstDayKey(ts), today = kstDayKey(now);
  if (day === today) return timeLabel(ts);
  if (day === kstDayKey(now - 86_400_000)) return '어제';
  const d = new Date(ts + KST);
  if (day.slice(0, 4) === today.slice(0, 4)) return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
  return `${d.getUTCFullYear()}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()}.`;
}
