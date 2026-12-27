/**
 * 한 사람에게 같은 광고를 하루에 몇 번까지 보일지(노출 횟수 제한). 이 기기에서만 세고 어디로도 보내지 않는다.
 * 가게가 예약한 광고는 하루 5번. 관리자가 올린 광고는 횟수(perDay)를 정했을 때만 제한한다.
 */
import type { Ad } from '../api/types.ts';

export const SLOT_CAP = 5;
const KEY = 'kkb-ad-seen';
type Seen = { d: string; n: Record<string, number> };
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** 하루 횟수. 0이면 제한 없음 */
export const capOf = (ad: Pick<Ad, 'id' | 'perDay'>) => Number.isInteger(ad.perDay) && ad.perDay! > 0 ? ad.perDay! : ad.id.startsWith('slot-') ? SLOT_CAP : 0;

const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
function read(s: Store, day: string): Seen {
  try { const v = JSON.parse(s.getItem(KEY) ?? 'null') as Seen | null; if (v?.d === day && v.n && typeof v.n === 'object') return v; } catch { /* 깨진 값은 새로 센다 */ }
  return { d: day, n: {} }; // 날이 바뀌면 0부터
}
const box = (): Store | null => { try { return localStorage; } catch { return null; } }; // 저장소를 막아 둔 기기: 제한 없이 보인다

export function adLeft(ad: Pick<Ad, 'id' | 'perDay'>, s = box(), day = today()): boolean {
  const cap = capOf(ad); return !cap || !s || (read(s, day).n[ad.id] ?? 0) < cap;
}
export function countAd(id: string, s = box(), day = today()) {
  if (!s) return; const v = read(s, day); v.n[id] = (v.n[id] ?? 0) + 1;
  try { s.setItem(KEY, JSON.stringify(v)); } catch { /* 저장소가 꽉 참: 세지 않는다 */ }
}
/** 광고가 절반 넘게 1초 동안 보이면 한 번으로 센다(통계의 노출과 같은 기준) */
export function watchCap(el: HTMLElement, ad: Ad) {
  if (!capOf(ad)) return;
  let wait = 0;
  const io = new IntersectionObserver((xs) => { clearTimeout(wait); if (xs.at(-1)?.isIntersecting) wait = window.setTimeout(() => { io.disconnect(); if (el.isConnected) countAd(ad.id); }, 1000); }, { threshold: .5 });
  io.observe(el);
}
