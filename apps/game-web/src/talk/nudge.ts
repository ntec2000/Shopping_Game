/** 콕 찌르기: 프로필과 메시지 메뉴에서 바로 보낸다. 받을 사람을 고르는 창은 없다 */
import { toast, tr } from '../ui/dom.ts';
import { NUDGE, nudgeContent } from './kit/world.ts';
import type { MatrixClient } from './matrix.ts';
import { txnId } from './session.ts';

let last = 0;
/** room이 없으면 그 사람과의 1:1 방으로 보낸다 */
export async function nudge(c: MatrixClient, to: string, name: string, room?: string): Promise<void> {
  const id = room ?? await c.openDm(to), r = c.rooms.get(id); if (r?.encrypted) throw new Error('비밀 대화방에서는 콕 찌르기를 쓸 수 없어요.');
  const before = Math.max(last, ...(r?.msgs ?? []).filter((m) => m.sender === c.session.userId && m.content && NUDGE in m.content).map((m) => m.ts));
  await c.event(id, 'm.room.message', nudgeContent(c.session.userId, to, c.me.name.slice(0, 30), name.slice(0, 30), '', before), txnId()); last = Date.now();
  toast(tr('{0}님을 콕 찔렀어요.').replace('{0}', () => name));
}
