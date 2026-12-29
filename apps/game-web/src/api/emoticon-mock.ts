/** 개발용 이모티콘 샵 */
import { setOf } from '../talk/emoticon-data.ts';
const KEY = 'kkb-emo-mock', err = (status: number, code: string, message: string) => ({ status, code, message });
export function emoticonMock(method: string, p: string, body: Record<string, unknown>, o: { points: () => number; credit: (a: number, why: string, key: string) => unknown }): unknown {
  let owned: string[] = []; try { owned = JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]; } catch { /* 처음 */ }
  if (method === 'GET') return { paid: ['live'], owned, popular: ['posil-day', 'mallang-love', 'kabi-day', 'kkumul-meal'] };
  const s = setOf(p.split('/')[3]); if (!s?.price) throw err(404, 'NOT_FOUND', '없는 이모티콘이에요'); if (!body.to && owned.includes(s.id)) throw err(409, 'ALREADY_OWNED', '이미 가지고 있어요'); if (o.points() < s.price) throw err(422, 'INSUFFICIENT_POINTS', '포인트가 부족해요');
  o.credit(-s.price, body.to ? '이모티콘 선물' : '이모티콘 받기', `emo:${s.id}:${crypto.randomUUID()}`); if (!body.to) localStorage.setItem(KEY, JSON.stringify([...owned, s.id])); return { ok: true };
}
