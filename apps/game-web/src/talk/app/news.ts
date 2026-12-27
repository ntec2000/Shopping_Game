/** 까까바톡 소식 채널: 누구에게 무엇이 보이는지와 안 읽은 수 */
import type { Notice } from '../desk.ts';
/** 내 계정 자료: 어디까지 읽었는지(seen)와 소식 알림 끄기(mute). mute는 서버(Admins.php)도 읽는다 */
export const NEWS = 'com.kkakkabatalk.news';
export interface NewsMark { seen?: number; mute: boolean }
export function readNews(v: unknown): NewsMark { const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; return { ...(Number.isSafeInteger(o.seen) && { seen: o.seen as number }), mute: o.mute === true }; }
/** 광고는 광고 받기에 동의한 회원에게만 보인다 */
export const newsFor = (list: readonly Notice[], ads: boolean) => list.filter((n) => n.to === 'all' && (n.kind !== 'ad' || ads));
/** 처음 보는 회원에게는 지난 소식을 모두 세지 않고 가장 새 것 하나만 센다 */
export const unreadNews = (list: readonly Notice[], seen: number | undefined) => seen === undefined ? Math.min(1, list.length) : list.filter((n) => n.id > seen).length;
