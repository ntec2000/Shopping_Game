/** 활동을 마치면 서버에 알리고 포인트를 받는다. 무엇을 썼는지는 보내지 않고 활동 이름만 보낸다.
 * ref는 같은 일을 두 번 받지 않게 하는 표시(예: 친구 아이디의 해시)이고, 없으면 같은 활동은 1분에 한 번만 알린다 */
import { api } from '../api/index.ts';
import type { Act } from '../talk/earn-data.ts';
import { fmtNum, toast } from './dom.ts';
import { featureOn, loadFeatures } from './features.ts';
import { refreshPoints } from './shell.ts';

const done = new Set<string>();
let full = false; // 하루 한도 안내는 앱을 열 때마다 한 번만
export async function earn(act: Act | null, ref?: string, game?: string) {
  if (!act) return;
  const key = `${act}:${game ?? ''}:${ref ?? Math.floor(Date.now() / 60_000)}`; if (done.has(key)) return;
  await loadFeatures(); if (!featureOn('activity') || done.has(key)) return;
  if ((act === 'post' || act === 'comment' || act === 'friend') && featureOn('actevents')) return; // 이 셋은 활동별 포인트(/v1/activity/event)로 받는다
  done.add(key);
  try { const r = await api.raw<{ credited: number; balance: number }>('POST', '/v1/activity', { act, ...(ref && { ref }), ...(game && { game }) }); if (r.credited > 0) { toast(`활동 포인트 ${fmtNum(r.credited)}P`); void refreshPoints(r.balance); } else if (!full) { full = true; toast('오늘 이 활동으로 받을 포인트는 다 받았어요. 내일 다시 받을 수 있어요.'); } }
  catch { done.delete(key); } // 포인트 때문에 하던 일이 멈추면 안 된다. 다음 활동 때 다시 알린다
}
