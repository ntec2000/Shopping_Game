/** 활동을 마치면 서버에 알리고 포인트를 받는다. 무엇을 썼는지는 보내지 않고 활동 이름만 보낸다 */
import { api } from '../api/index.ts';
import type { Act } from '../talk/earn-data.ts';
import { fmtNum, toast } from './dom.ts';
import { featureOn, loadFeatures } from './features.ts';
import { refreshPoints } from './shell.ts';

const done = new Set<string>();
export async function earn(act: Act | null) {
  if (!act) return;
  const key = `${act}:${new Date(Date.now() + 32_400_000).toISOString().slice(0, 10)}`; if (done.has(key)) return;
  await loadFeatures(); if (!featureOn('activity') || done.has(key)) return;
  done.add(key);
  try { const r = await api.raw<{ credited: number; balance: number }>('POST', '/v1/activity', { act }); if (r.credited > 0) { toast(`활동 포인트 ${fmtNum(r.credited)}P`); void refreshPoints(r.balance); } }
  catch { done.delete(key); } // 포인트 때문에 하던 일이 멈추면 안 된다. 다음 활동 때 다시 알린다
}
