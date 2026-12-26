/** 예시 서버: 내 계급. 값은 서버 Config의 처음 값과 같다 */
import { RANKS } from '../ui/rank.ts';

export const rankMock = (earned: number) => ({ rank: RANKS.filter(([, at]) => earned >= at).length - 1, earned, at: RANKS.map(([, at]) => at), bonus: RANKS.map(([, , b]) => b), due: [] });
