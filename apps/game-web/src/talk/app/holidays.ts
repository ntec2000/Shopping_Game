/** 관공서 공휴일(대체공휴일·선거일 포함)인지. 규칙과 날짜는 kr-days.ts */
import { krDays } from './kr-days.ts';

/** 'YYYY-MM-DD'가 공휴일인지 */
export const isHoliday = (date: string) => !!krDays(Number(date.slice(0, 4))).get(date)?.some((x) => x.kind === 'off');
