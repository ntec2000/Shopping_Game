import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDiscount, applyTolerance, createRound, cryptoRatePicker, EngineError, judge,
  permilleOf, seededRatePicker, sequenceRatePicker, applyRateCap, armShield,
} from '../src/index.ts';

const P = 1_000_000n;

test('원본 예시: 7% → 930,000, 5% → 880,000 이면 BUSTED', () => {
  const pick = sequenceRatePicker([70, 50]);
  const r0 = createRound({ startPrice: P, bidPrice: 900_000n });
  const r1 = applyDiscount(r0, pick);
  assert.equal(r1.round.currentPrice, 930_000n);
  assert.equal(r1.round.status, 'ACTIVE');
  assert.equal(r1.decrease, 70_000n);
  const r2 = applyDiscount(r1.round, pick);
  assert.equal(r2.round.currentPrice, 880_000n);
  assert.equal(r2.round.status, 'BUSTED');
  assert.equal(r2.round.requestCount, 2);
});

test('정확히 일치하면 WON', () => {
  const r = applyDiscount(createRound({ startPrice: P, bidPrice: 950_000n }), () => 50);
  assert.equal(r.round.currentPrice, 950_000n);
  assert.equal(r.round.status, 'WON');
});

test('입찰가 아래로 1원이라도 내려가면 (T=0) BUSTED', () => {
  const r = applyDiscount(createRound({ startPrice: P, bidPrice: 999_999n }), () => 1);
  assert.equal(r.round.currentPrice, 999_000n);
  assert.equal(r.round.status, 'BUSTED');
});

test('감소액은 항상 시작가 기준 (현재가 기준 아님)', () => {
  const pick = sequenceRatePicker([100, 100]);
  const r1 = applyDiscount(createRound({ startPrice: P, bidPrice: 100_000n }), pick);
  const r2 = applyDiscount(r1.round, pick);
  assert.equal(r2.decrease, 100_000n);
  assert.equal(r2.round.currentPrice, 800_000n);
});

test('범위 확장 ±0.2% 경계: T = 2,000 에서 B±2,000 은 WON, 밖은 아님', () => {
  const ext = (bid: bigint) => createRound({ startPrice: P, bidPrice: bid, tolerancePermille: 2 });
  assert.equal(ext(900_000n).tolerance, 2_000n);
  // C=990,000 으로 만들기 (10%... 아님, 1% = 10,000)
  const down1 = (bid: bigint) => applyDiscount(ext(bid), () => 10).round; // C = 990,000
  assert.equal(down1(988_000n).status, 'WON'); // C − B = +2,000 (위쪽 경계)
  assert.equal(down1(992_000n).status, 'WON'); // C − B = −2,000 (아래쪽 경계)
  assert.equal(down1(987_999n).status, 'ACTIVE'); // +2,001
  assert.equal(down1(992_001n).status, 'BUSTED'); // −2,001
});

test('낙찰 판정이 아웃 판정보다 우선', () => {
  assert.equal(judge(898_000n, 900_000n, 2_000n), 'WON');
  assert.equal(judge(897_999n, 900_000n, 2_000n), 'BUSTED');
});

test('끝난 라운드에 재요청하면 ROUND_FINISHED 오류', () => {
  const won = applyDiscount(createRound({ startPrice: P, bidPrice: 950_000n }), () => 50).round;
  assert.throws(() => applyDiscount(won, () => 1), (e: unknown) => e instanceof EngineError && e.code === 'ROUND_FINISHED');
  const busted = applyDiscount(createRound({ startPrice: P, bidPrice: 999_999n }), () => 1).round;
  assert.throws(() => applyDiscount(busted, () => 1), (e: unknown) => e instanceof EngineError && e.code === 'ROUND_FINISHED');
});

test('입력 검증: 0 < B < P, 할인율 1~100 정수', () => {
  const bad = (bid: bigint) => () => createRound({ startPrice: P, bidPrice: bid });
  assert.throws(bad(0n), EngineError);
  assert.throws(bad(P), EngineError);
  assert.throws(bad(P + 1n), EngineError);
  assert.throws(() => createRound({ startPrice: 0n, bidPrice: 0n }), EngineError);
  const r = createRound({ startPrice: P, bidPrice: 500_000n });
  for (const rate of [0, 101, 1.5, Number.NaN]) {
    assert.throws(() => applyDiscount(r, () => rate), (e: unknown) => e instanceof EngineError && e.code === 'INVALID_RATE');
  }
});

test('정수가 아닌 감소액은 내림 (A-11)', () => {
  assert.equal(permilleOf(12_345n, 7), 86n); // 86.415 → 86
  assert.equal(permilleOf(999n, 1), 0n);
});

test('순수 함수: 입력 라운드를 바꾸지 않는다', () => {
  const r0 = createRound({ startPrice: P, bidPrice: 500_000n });
  const snapshot = { ...r0 };
  applyDiscount(r0, () => 30);
  assert.deepEqual(r0, snapshot);
});

test('범위 확장을 나중에 쓰면 즉시 재판정 (A-27)', () => {
  const r = applyDiscount(createRound({ startPrice: P, bidPrice: 989_000n }), () => 10).round; // C=990,000
  assert.equal(r.status, 'ACTIVE');
  assert.equal(applyTolerance(r, 2).status, 'WON');
});

test('CSPRNG 추출기: 1~100 범위, 양 끝값 등장', () => {
  const pick = cryptoRatePicker();
  const seen = new Set<number>();
  for (let i = 0; i < 20_000; i++) {
    const v = pick();
    assert.ok(Number.isInteger(v) && v >= 1 && v <= 100);
    seen.add(v);
  }
  assert.equal(seen.size, 100);
});

test('시드 추출기는 재현 가능', () => {
  const a = seededRatePicker(42), b = seededRatePicker(42);
  for (let i = 0; i < 100; i++) assert.equal(a(), b());
});

test('할인 상한 5%: 100→50, 1→1, 99→50, 51→26', () => {
  const r = applyRateCap(createRound({ startPrice: P, bidPrice: 100_000n }), 50);
  for (const [raw, eff] of [[100, 50], [1, 1], [99, 50], [51, 26], [2, 1]] as const) {
    const res = applyDiscount(r, () => raw);
    assert.equal(res.ratePermille, eff);
    assert.equal(res.decrease, permilleOf(P, eff));
  }
});

test('가격 보호: 아웃될 요청 1회를 막고 가격 유지, 두 번째는 아웃', () => {
  let r = armShield(createRound({ startPrice: P, bidPrice: 950_000n }));
  const a = applyDiscount(r, () => 80);
  assert.equal(a.shielded, true);
  assert.equal(a.round.status, 'ACTIVE');
  assert.equal(a.round.currentPrice, P);
  assert.equal(a.round.requestCount, 1);
  assert.equal(a.round.shield, false);
  const b = applyDiscount(a.round, () => 80);
  assert.equal(b.round.status, 'BUSTED');
  r = armShield(createRound({ startPrice: P, bidPrice: 950_000n }));
  const c = applyDiscount(r, () => 50);
  assert.equal(c.round.status, 'WON');
  assert.equal(c.shielded, false);
  assert.equal(c.round.shield, true);
});
