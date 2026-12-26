/** 예시 서버: 내 계급. 값은 서버 Config의 처음 값과 같다 */
import { RANKS } from '../ui/rank.ts';

const BONUS = [0, 10, 20, 30, 50, 50, 70, 100, 100, 200, 200, 300, 300, 400, 500, 700, 800, 1000, 1500];
export const rankMock = (earned: number) => ({ rank: RANKS.filter(([, at]) => earned >= at).length - 1, earned, at: RANKS.map(([, at]) => at), bonus: BONUS, due: [] });
