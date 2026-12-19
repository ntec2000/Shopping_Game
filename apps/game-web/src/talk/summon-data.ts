/** 경매 긴급 호출의 규칙. 하루 3번, 같은 경매는 한 번, 한 번에 5곳까지 */
import { cardContent, readCard, type Card } from './kit/card.ts';
export const SUMMON = 'com.kkakkabatalk.summon', SUMMON_DAY = 3, SUMMON_MAX = 5;
export interface Summon { route: '#/live' | '#/bid'; title: string; at: number }
const dayOf = (now: number) => Math.floor((now + 9 * 3600_000) / 86_400_000), keyOf = (s: Summon) => `${s.route}|${s.at}`;

export const summonContent = (s: Summon) => ({ ...cardContent({ kind: s.route === '#/live' ? 'live' : 'bid', title: s.title, sub: '🚨 긴급 호출', emoji: '🚨', route: s.route }), [SUMMON]: { at: s.at } });
export function readSummon(content: Record<string, unknown> | undefined): (Card & { at: number }) | null {
  const c = content?.[SUMMON] ? readCard(content) : null, at = (content?.[SUMMON] as { at?: unknown } | undefined)?.at;
  return c && (c.route === '#/live' || c.route === '#/bid') && typeof at === 'number' && at > 0 && at <= 8.64e15 ? { ...c, at } : null;
}
/** 오늘 부른 경매 목록. 날이 바뀌면 비운다 */
const usedOf = (v: Record<string, unknown> | undefined, now: number) => v?.day === dayOf(now) && Array.isArray(v.used) ? v.used.filter((x): x is string => typeof x === 'string') : [];
/** 부를 수 없으면 이유, 부를 수 있으면 빈 글 */
export function summonWrong(v: Record<string, unknown> | undefined, s: Summon, now: number) {
  const used = usedOf(v, now);
  return s.at <= now ? '이미 시간이 지난 경매예요.' : used.includes(keyOf(s)) ? '이 경매는 이미 불렀어요.' : used.length >= SUMMON_DAY ? '긴급 호출은 하루 3번까지 할 수 있어요.' : '';
}
export const summonUsed = (v: Record<string, unknown> | undefined, s: Summon, now: number) => ({ ...v, day: dayOf(now), used: [...usedOf(v, now), keyOf(s)] });
