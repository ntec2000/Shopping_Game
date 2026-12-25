/**
 * 모의 추첨 셈 (재미·참고용). 실제 돈·포인트와 이어지지 않는다.
 * 확률은 45개 중 6개를 뽑는 경우의 수로, 당첨금은 판매액의 절반을 나누는 6/45 규칙으로 셈한 이론 평균이다
 * (4등 5만 원·5등 5천 원 고정, 남은 돈의 75%·12.5%·12.5%가 1·2·3등). 실제 1~3등 금액은 회차마다 다르다.
 */
import { MAX, PICK, rank, secureInt, type Rng } from './lotto.ts';

export const PRICE = 1000;
/** 8,145,060가지 가운데 등수마다 맞는 가짓수. 0번은 낙첨 */
export const TOTAL = 8_145_060;
const WAYS = [0, 1, 6, 228, 11_115, 182_780];
WAYS[0] = TOTAL - WAYS.reduce((a, b) => a + b, 0);
export const chance = (r: number) => WAYS[r]! / TOTAL;

const pool = TOTAL * PRICE / 2 - WAYS[4]! * 50_000 - WAYS[5]! * 5_000;
/** 등수별 이론 평균 당첨금 (원). 0번은 낙첨 */
export const PRIZE = [0, pool * 0.75, pool * 0.125 / WAYS[2]!, pool * 0.125 / WAYS[3]!, 50_000, 5_000].map(Math.round);

export interface Tally { draws: number; games: number; hits: number[] }
export const emptyTally = (): Tally => ({ draws: 0, games: 0, hits: [0, 0, 0, 0, 0, 0] });
export const won = (t: Tally) => t.hits.reduce((s, c, r) => s + c * PRIZE[r]!, 0);
export const spent = (t: Tally) => t.games * PRICE;

/**
 * 같은 번호(lines)로 추첨을 여러 번 돌려 t에 더한다. stopAtFirst면 1등이 나온 회차에서 멈추고 true.
 * 수백만 번 도는 자리라 배열을 새로 만들지 않고 45칸 표만 다시 쓴다.
 */
export function play(t: Tally, lines: readonly (readonly number[])[], draws: number, stopAtFirst = false, rng: Rng = secureInt): boolean {
  const mark = new Uint8Array(MAX + 1), got = new Uint8Array(PICK);
  for (let d = 0; d < draws; d++) {
    for (let i = 0; i < PICK;) { const n = rng(MAX) + 1; if (mark[n]) continue; mark[n] = 1; got[i++] = n; }
    let bonus = 0, first = false;
    for (const l of lines) {
      let hit = 0;
      for (let i = 0; i < PICK; i++) hit += mark[l[i]!]!;
      let r = 0;
      if (hit === 6) { r = 1; first = true; }
      else if (hit === 5) { while (!bonus) { const n = rng(MAX) + 1; if (!mark[n]) bonus = n; } r = l.includes(bonus) ? 2 : 3; }
      else if (hit === 4) r = 4;
      else if (hit === 3) r = 5;
      t.hits[r]!++;
    }
    for (let i = 0; i < PICK; i++) mark[got[i]!] = 0;
    t.draws++; t.games += lines.length;
    if (first && stopAtFirst) return true;
  }
  return false;
}

/** 한 번 추첨한 결과를 줄마다: 맞은 번호 수와 등수 */
export const checkLines = (lines: readonly (readonly number[])[], d: { main: readonly number[]; bonus: number }) =>
  lines.map((l) => ({ hit: l.filter((n) => d.main.includes(n)).length, rank: rank(l, d) }));
