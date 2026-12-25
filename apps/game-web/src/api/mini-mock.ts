/** 개발용 미니게임 판정. 서버(Services/MiniPlay.php)와 같이 동작 기록을 다시 돌려 점수를 정한다. 게임마다 하루 3판은 30P, 그다음은 1P */
import { MINI_IDS, replay, type Log, type MiniId } from '../games/mini/rules.ts';
const open = new Map<MiniId, number>();
export function miniMock(path: string, body: Record<string, unknown>, o: { day: string; points: () => number; has: (key: string) => boolean; credit: (a: number, why: string, key: string) => number }): unknown {
  const id = body.game as MiniId, fail = (code: string, message: string) => { throw { status: 422, code, message }; };
  if (!MINI_IDS.includes(id)) fail('INVALID_REQUEST', '없는 게임이에요');
  const key = (n: number) => `activity:${o.day}:${id}:${n}`; let n = 0; while (o.has(key(n))) n++;
  if (path.endsWith('mini-start')) { const seed = 1 + Math.floor(Math.random() * 2147483645); open.set(id, seed); return { seed, points: n < 3 ? 30 : 1, left: Math.max(0, 3 - n) }; }
  const seed = open.get(id); if (!seed) fail('GAME_NOT_STARTED', '게임을 다시 시작해 주세요'); open.delete(id);
  const sim = replay(id, seed!, body.log as Log, Number(body.end)); if (!sim) return fail('GAME_MISMATCH', '기록이 맞지 않아요');
  const credited = sim.passed() ? o.credit(n < 3 ? 30 : 1, '활동: 게임', key(n)) : 0;
  return { score: sim.score, passed: sim.passed(), credited, left: Math.max(0, 3 - n - (credited ? 1 : 0)), balance: o.points() };
}
