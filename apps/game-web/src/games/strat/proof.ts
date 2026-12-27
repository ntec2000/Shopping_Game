/**
 * 전략 보드의 적립. 서버가 켜져 있으면(boardplay) 서버가 준 씨앗으로 두고, 끝나면 기보를 보내 서버가 처음부터 다시 두어 본다.
 * 끝까지 둔 판이 맞을 때만 그날 값을 준다. 이기고 진 것으로 값이 바뀌지 않는다. 서버가 꺼져 있으면 다른 게임과 같은 활동 적립을 쓴다.
 */
import { api } from '../../api/index.ts';
import { fmtNum, toast } from '../../ui/dom.ts';
import { featureOn, loadFeatures } from '../../ui/features.ts';
import type { Move } from './core.ts';

const local = () => ({ seed: 1 + Math.floor(Math.random() * 2147483645), sid: '' });
export async function startPlay(game: string): Promise<{ seed: number; sid: string }> {
  await loadFeatures(); if (!featureOn('boardplay')) return local();
  const ask = api.raw<{ id: string; seed: number }>('POST', '/v1/board/start', { game }).then((r) => (Number.isInteger(r.seed) && typeof r.id === 'string' ? { seed: r.seed, sid: r.id } : local()));
  return Promise.race([ask, new Promise<never>((_, no) => setTimeout(no, 4000))]).catch(local); // 로그인 전이거나 연결이 없어도 놀 수 있다
}
export async function finishPlay(game: string, sid: string, moves: Move[]) {
  if (!sid) { if (!featureOn('boardplay')) await (await import('../../ui/earn.ts')).earn('game', undefined, game); return; }
  const r = await api.raw<{ credited: number; balance: number }>('POST', '/v1/board/finish', { id: sid, moves });
  if (r.credited > 0) { toast(`활동 포인트 ${fmtNum(r.credited)}P`); void (await import('../../ui/shell.ts')).refreshPoints(r.balance); }
}
