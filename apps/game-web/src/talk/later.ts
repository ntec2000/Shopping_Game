/** 예약 맡기기, 목록, 취소. 화면은 pages/later.ts */
import { toast, tr } from '../ui/dom.ts';
import { delayedAction } from './kit/schedule.ts';
import { MatrixError, type MatrixClient } from './matrix.ts';
import { addPlan, FAR, LATER, readPlans, SOON, sortPlans, type Plan } from './app/later.ts';
import { W_BOT } from './work-data.ts';
import { txnId } from './session.ts';

const plans = (c: MatrixClient) => readPlans(c.account.get(LATER)?.items), keep = (c: MatrixClient, items: Plan[]) => c.setAccount(LATER, { items: items as unknown as Record<string, unknown>[] });
export interface Queued { id: string; room: string; at: number; content: Record<string, unknown>; /** server: 서버가 보낸다, plan: 앱이 맡아 두었다 */ by: 'server' | 'plan' }
/** 정한 시각에 보내게 한다. 서버 기간 안이면 server, 더 멀면 plan */
export async function book(c: MatrixClient, room: string, content: Record<string, unknown>, at: number, id = txnId()): Promise<Queued['by']> {
  const left = at - Date.now(); if (!(left >= SOON)) throw new Error('1분 뒤부터 예약할 수 있어요'); if (left > FAR) throw new Error('1년 안으로만 예약할 수 있어요');
  if (c.rooms.get(room)?.encrypted) throw new Error('암호화된 방에서는 예약할 수 없어요.');
  void import('./talk-points.ts').then((m) => m.evt('plan', id)).catch(() => {});
  if (left <= await c.scheduleLimit()) { await c.schedule(room, content, id, at); return 'server'; }
  await keep(c, addPlan(plans(c), { id, room, at, content })); return 'plan';
}
export async function queue(c: MatrixClient): Promise<Queued[]> {
  const list = (await c.call<{ delayed_events?: { delay_id: string; room_id: string; type: string; delay: number; running_since: number; content: Record<string, unknown> }[] }>('GET', '/_matrix/client/unstable/org.matrix.msc4140/delayed_events')).delayed_events ?? [];
  return [...list.filter((x) => x.type === 'm.room.message' && !(W_BOT in x.content)).map((x): Queued => ({ id: x.delay_id, room: x.room_id, at: x.running_since + x.delay, content: x.content, by: 'server' })), ...plans(c).map((p): Queued => ({ ...p, by: 'plan' }))].sort((a, b) => a.at - b.at);
}
export async function drop(c: MatrixClient, q: Queued) {
  if (q.by === 'plan') { await keep(c, plans(c).filter((p) => p.id !== q.id)); return; }
  const a = delayedAction(q.id, 'cancel'); try { await c.call(a.method, a.path, a.body); } catch (e) { if (e instanceof MatrixError && e.status === 404) throw new Error('이미 보냈거나 취소한 예약이에요.'); throw e; }
}
export async function sendNow(c: MatrixClient, q: Queued) {
  if (q.by === 'plan') { await c.event(q.room, 'm.room.message', q.content, q.id); await drop(c, q); return; } // 같은 번호로 보내 두 번 눌러도 한 번만 간다
  const a = delayedAction(q.id, 'send'); await c.call(a.method, a.path, a.body);
}
/** 새 예약을 맡긴 뒤에 옛 예약을 거둔다: 중간에 끊겨도 글이 사라지지 않게 */
export async function change(c: MatrixClient, q: Queued, content: Record<string, unknown>, at: number) { await book(c, q.room, content, at); await drop(c, q); }
let told = '';
async function hand(c: MatrixClient) {
  const list = plans(c); if (!list.length || !await c.supportsSchedule()) return;
  const { missed, ready } = sortPlans(list, Date.now(), await c.scheduleLimit());
  for (const p of ready) if (c.rooms.has(p.room)) { await c.schedule(p.room, p.content, p.id, p.at); await keep(c, plans(c).filter((x) => x.id !== p.id)); }
  const key = missed.map((p) => p.id).join(); if (key && key !== told) { told = key; toast(tr('시각이 지난 예약이 있어요. 메뉴의 예약함에서 지금 보내거나 지울 수 있어요.')); }
}
/** 앱이 열려 있는 동안 10분마다, 그리고 다시 볼 때 먼 날 예약을 서버로 넘긴다 */
export function watchLater(c: MatrixClient): () => void {
  let busy = false; const run = () => { if (busy || document.hidden) return; busy = true; void hand(c).catch(() => {}).finally(() => { busy = false; }); };
  const first = setTimeout(run, 8000), t = setInterval(run, 600_000); document.addEventListener('visibilitychange', run);
  return () => { clearTimeout(first); clearInterval(t); document.removeEventListener('visibilitychange', run); };
}
