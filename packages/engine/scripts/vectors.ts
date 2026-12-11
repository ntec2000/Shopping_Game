/** PHP 이식 검증용 테스트 벡터 생성: node scripts/vectors.ts > ../../apps/api-php/tests/vectors.json */
import { applyDiscount, applyRateCap, applyTolerance, armShield, createRound, seededRatePicker } from '../src/index.ts';

const out: unknown[] = [];
const pick = seededRatePicker(7);
const prices = [1_000_000n, 189_000n, 59_000n, 12_345n, 999n, 987_654_321_000n];
for (let i = 0; i < 300; i++) {
  const P = prices[i % prices.length]!;
  const B = (P * BigInt(1 + (i * 37) % 99)) / 100n || 1n;
  const ext = i % 3 === 0;
  let r = createRound({ startPrice: P, bidPrice: B >= P ? P - 1n : B });
  if (ext) r = applyTolerance(r, 2);
  const cap = i % 4 === 1, shield = i % 5 === 2;
  if (cap) r = applyRateCap(r, 50);
  if (shield) r = armShield(r);
  let shieldedAt = -1;
  const rates: number[] = [];
  const steps: string[] = [];
  while (r.status === 'ACTIVE' && rates.length < 200) {
    const raw = pick(); // PHP는 같은 원시 난수를 받아 같은 상한·보호 규칙을 적용해야 한다
    const res = applyDiscount(r, () => raw);
    if (res.shielded) shieldedAt = rates.length;
    rates.push(raw);
    steps.push(res.round.currentPrice.toString());
    r = res.round;
  }
  out.push({ P: P.toString(), B: r.bidPrice.toString(), ext, cap, shield, shieldedAt, rates, steps, status: r.status, tolerance: r.tolerance.toString() });
}
console.log(JSON.stringify(out));
