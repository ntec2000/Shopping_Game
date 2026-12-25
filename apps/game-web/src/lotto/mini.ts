/**
 * 작은 복권 놀이 두 가지의 규칙 (순수 함수). 값도 상품도 포인트도 없다.
 * - 9칸 긁기: 같은 공이 3개 나오면 성공. 다섯 장에 한 장꼴로 성공하고 화면에도 그렇게 적는다.
 * - 조·번호 뽑기: 1~5조와 숫자 6자리. 끝자리부터 몇 자리가 이어서 맞았는지로 등수를 정한다.
 */
import { MAX, sample, secureInt, type Rng } from './lotto.ts';

export const SCRATCH_ODDS = 5;
export interface Scratch { cells: number[]; hit: number | null }

export function scratchCard(rng: Rng = secureInt): Scratch {
  const win = rng(SCRATCH_ODDS) === 0;
  const kinds = sample(Array.from({ length: MAX }, (_, i) => i + 1), win ? 5 : 6, rng);
  // 성공: 3·2·2·1·1, 아니면 2·2·2·1·1·1 (아깝게 두 개씩만 겹친다)
  const count = win ? [3, 2, 2, 1, 1] : [2, 2, 2, 1, 1, 1];
  return { cells: sample(kinds.flatMap((n, i) => new Array<number>(count[i]!).fill(n)), 9, rng), hit: win ? kinds[0]! : null };
}

export interface Ticket { group: number; digits: number[] }
export const GROUPS = 5, DIGITS = 6;
export const ticket = (rng: Rng = secureInt): Ticket => ({ group: rng(GROUPS) + 1, digits: Array.from({ length: DIGITS }, () => rng(10)) });

/** 끝자리부터 이어서 맞은 자릿수 */
export function tail(a: readonly number[], b: readonly number[]): number {
  let k = 0;
  while (k < DIGITS && a[DIGITS - 1 - k] === b[DIGITS - 1 - k]) k++;
  return k;
}
/** 1등: 조와 6자리, 2등: 6자리, 3~7등: 끝 5~1자리, 0: 낙첨 */
export function ticketRank(mine: Ticket, won: Ticket): number {
  const k = tail(mine.digits, won.digits);
  return k === DIGITS ? (mine.group === won.group ? 1 : 2) : k ? 8 - k : 0;
}
