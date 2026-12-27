/** 친구 목록에 보일 상태 메시지, 오늘 생일, 새로 바꾼 프로필. 넷씩만 받아 10분 동안 기억한다 */
import type { DDay } from './ddays.ts';
import { birthdaysToday } from './kit/profile2.ts';
import { readLook } from './look-data.ts';
import type { MatrixClient } from './matrix.ts';
import { readProfileExtra } from './profile-extra-data.ts';
import { paint } from './session.ts';

interface Peek { got: number; status: string; birthday: boolean; /** 본인이 공개한 생일과 D-Day만 */ born?: { m: number; d: number }; days: readonly DDay[]; /** 하루 안에 바꿨으면 그때, 아니면 0 */ at: number }
const seen = new Map<string, Peek>(), queue: string[] = [], KEEP = 600_000; let busy = 0, who = '';
const next = (c: MatrixClient) => {
  while (busy < 4 && queue.length) {
    const id = queue.shift()!; busy++;
    void c.profile(id).then((p) => {
      const b = readProfileExtra(p.extra).birthday, at = Number((p.extra as { look?: { at?: unknown } } | null | undefined)?.look?.at) || 0, now = Date.now(), look = readLook((p.extra as { look?: unknown } | null | undefined)?.look);
      seen.set(id, { got: now, status: p.status, ...(b && { born: { m: b.m, d: b.d } }), days: look.days ?? (look.day ? [{ k: 'own', t: look.day.t, on: look.day.on, r: false }] : []), birthday: !!b && birthdaysToday([{ id, birthday: b }], now).length > 0, at: at <= now && now - at < 86_400_000 ? at : 0 });
    }, () => {}).finally(() => { busy--; if (queue.length) next(c); else if (!busy) paint(); });
  }
};
export function peek(c: MatrixClient, id: string): Peek {
  if (who !== c.session.userId) { who = c.session.userId; seen.clear(); queue.length = 0; }
  let x = seen.get(id);
  if (!x || Date.now() - x.got > KEEP) { x = { status: '', birthday: false, days: [], at: 0, ...x, got: Date.now() }; seen.set(id, x); queue.push(id); setTimeout(() => next(c)); } // 실패해도 10분 뒤에 다시
  return x;
}
