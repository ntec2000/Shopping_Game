/** 여행 계획의 규칙: 렌터카, 숙소, 맛집의 날짜와 예상 금액. 예약은 가게 톡의 견적 요청으로 한다 */
import { kitError } from '../kit/errors.ts';

export const TRIPS = 'com.kkakkabatalk.trips';
export const TRIP = { car: '렌터카', stay: '숙소', food: '맛집' } as const;
export type TripKind = keyof typeof TRIP;
export interface Trip { id: string; kind: TripKind; place: string; name: string; start: number; end: number; people: number; price: number; memo: string }
const DAY = 86_400_000, dayNo = (ms: number) => { const d = new Date(ms); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); };
/** 렌터카는 빌린 날과 돌려주는 날을 모두 세고, 숙소는 밤을 센다 */
export const spanOf = (t: Pick<Trip, 'kind' | 'start' | 'end'>) => t.kind === 'food' ? 1 : dayNo(t.end) - dayNo(t.start) + (t.kind === 'car' ? 1 : 0);
export const costOf = (t: Trip) => t.price * (t.kind === 'food' ? t.people : spanOf(t));
const text = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\r\n]+/g, ' ').trim().slice(0, n) : '';

export function newTrip(x: Trip, now: number): Trip {
  const t = { ...x, place: text(x.place, 40), name: text(x.name, 40), memo: text(x.memo, 200), end: x.kind === 'food' ? x.start : x.end };
  if (!t.place) throw kitError('required', '어디로 가는지 적어 주세요.');
  if (!(t.start > now && t.start < now + 365 * DAY)) throw kitError('invalid', '날짜는 지금부터 1년 안으로 골라 주세요.');
  if (!Number.isFinite(t.end) || t.end < t.start || spanOf(t) < 1 || spanOf(t) > 30) throw kitError('invalid', t.kind === 'stay' ? '나가는 날은 들어가는 날 다음 날부터 30일 안으로 골라 주세요.' : '돌려주는 때는 빌리는 때 뒤로 30일 안에 골라 주세요.');
  if (!Number.isInteger(t.people) || t.people < 1 || t.people > 50) throw kitError('invalid', '인원은 1명부터 50명까지예요.');
  if (!Number.isInteger(t.price) || t.price < 0 || t.price > 10_000_000) throw kitError('invalid', '금액을 숫자로 적어 주세요.');
  return t;
}
export function readTrips(v: unknown): Trip[] {
  const list = (v as { items?: unknown } | undefined)?.items;
  return (Array.isArray(list) ? list : []).slice(0, 50).filter((x) => x && typeof x.id === 'string' && typeof x.kind === 'string' && Object.hasOwn(TRIP, x.kind) && text(x.place, 40) && [x.start, x.end, x.people, x.price].every(Number.isFinite))
    .map((x) => ({ id: x.id, kind: x.kind, place: text(x.place, 40), name: text(x.name, 40), start: x.start, end: x.end, people: x.people, price: x.price, memo: text(x.memo, 200) }));
}
