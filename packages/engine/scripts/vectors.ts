/** PHP 이식 검증용 테스트 벡터 생성: node scripts/vectors.ts > ../../apps/api-php/tests/vectors.json */
import { applyDiscount, applyTolerance, createRound, seededRatePicker } from '../src/index.ts';

const out: unknown[] = [];
const pick = seededRatePicker(7);
const prices = [1_000_000n, 189_000n, 59_000n, 12_345n, 999n, 987_654_321_000n];
for (let i = 0; i < 300; i++) {
  const P = prices[i % prices.length]!;
  const B = (P * BigInt(1 + (i * 37) % 99)) / 100n || 1n;
  const ext = i % 3 === 0;
  let r = createRound({ startPrice: P, bidPrice: B >= P ? P - 1n : B });
  if (ext) r = applyTolerance(r, 2);
  const rates: number[] = [];
  const steps: string[] = [];
  while (r.status === 'ACTIVE' && rates.length < 200) {
    const res = applyDiscount(r, pick);
    rates.push(res.ratePermille);
    steps.push(res.round.currentPrice.toString());
    r = res.round;
  }
  out.push({ P: P.toString(), B: r.bidPrice.toString(), ext, rates, steps, status: r.status, tolerance: r.tolerance.toString() });
}
console.log(JSON.stringify(out));
