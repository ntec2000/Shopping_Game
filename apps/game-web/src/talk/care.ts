/** 총괄 관리자에게 보내는 것(talk-api/my-care.php): 도움 요청, 가게 실적, 답장 조언 횟수. 대화 내용은 보내지 않는다 */
import { tr } from '../ui/dom.ts';
import type { MatrixClient } from './matrix.ts';

export const KINDS = { order: '주문·환불 문제', shop: '가게나 판매자 문제', stop: '이용 정지 이의 신청', other: '그 밖의 문의' } as const;
export type Kind = keyof typeof KINDS;
export interface CareOrder { shop: string; title: string; price: number; state: string }
export interface Help { id: number; kind: Kind; text: string; order: CareOrder | null; state: 'open' | 'done'; say: string; at: number; done: number | null }
export interface Mine { helps: Help[]; why: Record<string, string>; shared: string[] }
/** 주문 카드에서 고른 주문. 도움 요청 화면이 열리면 채운다 */
export const helpFor: { v: CareOrder | null } = { v: null };
const SENT = 'kkb-care', seen = () => { try { return Number(localStorage.getItem(SENT)) || 0; } catch { return 0; } }, keep = (v: number) => { try { localStorage.setItem(SENT, String(v)); } catch { /* 다음에 다시 알린다 */ } };

export async function care<T = object>(c: MatrixClient, q: Record<string, unknown>): Promise<T> {
  const r = await fetch('/talk-api/my-care.php', { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.session.token}` }, body: JSON.stringify(q), signal: AbortSignal.timeout(20000) }).catch(() => null);
  const v = await r?.json().catch(() => null) as T & { message?: unknown } | null;
  if (!r?.ok || !v) throw new Error(typeof v?.message === 'string' ? tr(v.message) : '운영자 서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.');
  return v;
}
/** 도움 요청을 보낸 적이 있는 기기에서만 새 답을 확인한다. 값은 마지막으로 본 답의 시각(초) */
export const sentHelp = () => { if (!seen()) keep(1); };
export const sawHelp = (l: readonly Help[]) => { if (seen()) keep(Math.max(1, ...l.map((h) => h.done ?? 0))); };
export const newAnswers = (l: readonly Help[], last: number) => l.filter((h) => h.done !== null && h.done > last).length;
export const helpNews = async (c: MatrixClient) => seen() ? newAnswers((await care<Mine>(c, { do: 'mine' })).helps, seen()) : 0;
/** 누가 썼는지는 남지 않고 횟수만 센다. 실패해도 쓰는 사람에게 알리지 않는다 */
export const tip = (c: MatrixClient, k: 'show' | 'pick' | 'ai' | 'link') => { void care(c, { do: 'tip', k }).catch(() => {}); };
