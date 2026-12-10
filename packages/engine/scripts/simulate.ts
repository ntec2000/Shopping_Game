/**
 * 시뮬레이터: 입찰가 90/70/50/30/10% × 범위 확장 유무, 조합마다 N회.
 * 사용: node scripts/simulate.ts [회수=200000] [시드=20261210]
 * 시드 PRNG를 쓰므로 결과는 재현 가능하다. 운영 서버는 CSPRNG를 쓴다.
 */
import { applyDiscount, createRound, seededRatePicker } from '../src/index.ts';

const N = Number(process.argv[2] ?? 200_000);
const SEED = Number(process.argv[3] ?? 20261210);
const P = 1_000_000n;
const BIDS = [90, 70, 50, 30, 10];
const EXT_PERMILLE = 2;

const rows: string[] = [];
rows.push('| 입찰가(P 대비) | 범위 확장 | 승률 | 평균 요청 횟수 | 낙찰 시 평균 | 아웃 시 평균 |');
rows.push('|---|---|---|---|---|---|');
const started = Date.now();
for (const bidPct of BIDS) {
  for (const ext of [false, true]) {
    const pick = seededRatePicker(SEED + bidPct * 10 + (ext ? 1 : 0));
    const bid = (P * BigInt(bidPct)) / 100n;
    let wins = 0, reqs = 0, winReqs = 0, lossReqs = 0;
    for (let i = 0; i < N; i++) {
      let r = createRound({ startPrice: P, bidPrice: bid, tolerancePermille: ext ? EXT_PERMILLE : 0 });
      while (r.status === 'ACTIVE') r = applyDiscount(r, pick).round;
      reqs += r.requestCount;
      if (r.status === 'WON') { wins++; winReqs += r.requestCount; } else lossReqs += r.requestCount;
    }
    rows.push(`| ${bidPct}% | ${ext ? '있음 (±0.2%)' : '없음'} | ${(wins / N * 100).toFixed(2)}% | ${(reqs / N).toFixed(2)} | ${wins ? (winReqs / wins).toFixed(2) : '-'} | ${(lossReqs / (N - wins)).toFixed(2)} |`);
  }
}
console.log(`시뮬레이션: P=${P}원, 조합당 ${N.toLocaleString()}회, seed=${SEED}, 소요 ${((Date.now() - started) / 1000).toFixed(1)}초\n`);
console.log(rows.join('\n'));
