/** 광고 자리 예약의 날짜 셈과 광고 합계(화면 없음, 시험은 test/ad-days.test.ts) */
import type { AdRow } from '../stats/calc.ts';

/** 시작한 날부터 이어지는 n일 */
export const spanDays = (from: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(`${from}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));

const LIVE = ['approved', 'targeted'];
/** 승인된 광고는 날짜에 따라 나누어 보인다 */
export const slotPhase = (state: string, day: string, today: string) => !LIVE.includes(state) ? state : day < today ? 'ended' : day === today ? 'running' : state;

/** 이 날만 안 되는 까닭이면 다른 날은 계속 신청한다. 그 밖(금지어·횟수 제한 등)은 거기서 멈춘다 */
export const dayOnly = (code: string) => ['SAME_DAY', 'FULL', 'MONTH_LIMIT', 'BAD_DAY'].includes(code);

/** 내 광고 합계. 대상 광고는 어림수라 더하지 않는다 */
export function sumAds(ads: AdRow[]) {
  const own = ads.filter((a) => !a.targeted);
  return { ads: ads.length, show: own.reduce((n, a) => n + (a.show ?? 0), 0), click: own.reduce((n, a) => n + (a.click ?? 0), 0), targeted: ads.length - own.length };
}
