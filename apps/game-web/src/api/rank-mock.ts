/** 예시 서버: 내 계급과 활동 안내. 값은 서버 Config의 처음 값과 같다 */
import { RANKS } from '../ui/rank.ts';
import { DEV_POLICY as C } from '../config.ts';

const BONUS = [0, 10, 20, 30, 50, 50, 70, 100, 100, 200, 200, 300, 300, 400, 500, 700, 800, 1000, 1500];
const EXTRA = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 31, 35, 40, 45, 50];
export function rankMock(path: string, earned: number): unknown {
  if (path === '/v1/ranks') return { rank: RANKS.filter(([, at]) => earned >= at).length - 1, earned, at: RANKS.map(([, at]) => at), bonus: BONUS, due: [], extra: EXTRA, extraDay: 2000, extraToday: 0 };
  const caps = C.daily.caps, one = (id: string, p: number, times: number, cap: number | null = null, max = p) => ({ id, min: p, max, times, cap });
  return { total: C.daily.total, activity: caps.activity, rows: [
    one('attendance', 50, 1, null, 150), one('attendanceWeek', C.attendanceWeekBonus, 0), one('mission', 50, 1, caps.mission), one('timer', C.timer.reward, C.timer.dailyLimit, caps.timer),
    one('roulette', C.fun.roulette, 1, caps.roulette), one('fortune', C.fun.fortune, 1, caps.fortune), one('jackpot', C.fun.spin, C.fun.dailySpins, caps.jackpot),
    ...Object.entries(C.actPoints).map(([k, p]) => one(k === 'game' ? 'game' : `act.${k}`, p, 5)),
    one('memory', 10, 3, caps.mini, 20), one('priceQuiz', C.mini.quiz.reward, 3, caps.mini), one('easy', C.mini.easy.reward, 3, caps.mini), one('quizbank', C.quizBank.pointsPerCorrect, 100, caps.quiz),
    one('auctionWin', C.game.winReward, 3, caps.auction), one('farm', 50, 0, caps.farm, 150), one('video', C.video.points, C.video.dailyLimit, caps.video), one('videoAd', C.video.adPoints, C.video.dailyLimit, caps.video),
    one('health', 20, 1, caps.health), one('invite', 500, 0), one('stamp', 1000, 0, caps.stamp),
  ] };
}
