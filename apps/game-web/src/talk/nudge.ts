/** 콕 찌르기: 프로필, 메시지 메뉴, 받은 콕 카드에서 바로 보낸다. 받을 사람을 고르는 창은 없다 */
import { toast, tr } from '../ui/dom.ts';
import { nudgeContent } from './kit/world.ts';
import { mutual, pokesIn, pokeWait } from './app/pokes.ts';
import { MatrixError, type MatrixClient } from './matrix.ts';
import { txnId } from './session.ts';

let last = 0;
/** room이 없으면 그 사람과의 1:1 방으로 보낸다 */
export async function nudge(c: MatrixClient, to: string, name: string, room?: string): Promise<void> {
  const id = room ?? await c.openDm(to), r = c.rooms.get(id), me = c.session.userId, now = Date.now(); if (r?.encrypted) throw new Error('비밀 대화방에서는 콕 찌르기를 쓸 수 없어요.');
  const all = pokesIn(r?.msgs ?? []), wait = pokeWait(all, me, to, now); if (wait) throw new Error(tr('이미 찔렀어요. 답이 오거나 {0}분이 지나면 다시 찌를 수 있어요.').replace('{0}', String(Math.ceil(wait / 60_000))));
  try { await c.event(id, 'm.room.message', nudgeContent(me, to, c.me.name.slice(0, 30), name.slice(0, 30), '', last), txnId()); }
  catch (e) { throw e instanceof MatrixError && (e.code === 'M_FORBIDDEN' || e.code === 'M_LIMIT_EXCEEDED') ? new Error('지금은 콕 찌를 수 없어요. 답을 기다리거나 나중에 다시 해 주세요.') : e; } // 상대가 받지 않기로 했는지는 알려 주지 않는다
  last = Date.now();
  toast(tr(mutual([...all, { id: '', from: me, to, ts: now }], { id: '', from: me, to, ts: now }) ? '{0}님과 서로 콕 찔렀어요!' : '{0}님을 콕 찔렀어요.').replace('{0}', () => name));
}
