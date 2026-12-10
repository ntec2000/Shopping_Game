import { EngineError, type DiscountResult, type RatePicker, type Round, type Status } from './types.ts';

export const MIN_RATE_PERMILLE = 1; // 0.1%
export const MAX_RATE_PERMILLE = 100; // 10.0%

/**
 * P × permille / 1000 을 정수로 만든다.
 * ASSUMPTION(A-11): 정수가 아니면 내림. 정책이 바뀌면 이 함수만 고친다.
 */
export function permilleOf(amount: bigint, permille: number): bigint {
  if (!Number.isInteger(permille) || permille < 0) {
    throw new EngineError('INVALID_PERMILLE', `permille은 0 이상 정수여야 합니다: ${permille}`);
  }
  return (amount * BigInt(permille)) / 1000n; // bigint 나눗셈은 0 방향 버림 = 양수에서 내림
}

/** 판정: |C − B| ≤ T 이면 WON (우선), C < B − T 이면 BUSTED, 아니면 ACTIVE. */
export function judge(current: bigint, bid: bigint, tolerance: bigint): Status {
  const diff = current >= bid ? current - bid : bid - current;
  if (diff <= tolerance) return 'WON';
  if (current < bid - tolerance) return 'BUSTED';
  return 'ACTIVE';
}

export interface CreateRoundInput {
  startPrice: bigint;
  bidPrice: bigint;
  /** 허용 오차 비율 (permille). 기본 0 */
  tolerancePermille?: number;
}

/** 새 라운드를 만든다. 0 < B < P 를 검증한다. */
export function createRound(input: CreateRoundInput): Round {
  const { startPrice, bidPrice } = input;
  if (typeof startPrice !== 'bigint' || startPrice <= 0n) {
    throw new EngineError('INVALID_PRICE', '시작가는 0보다 큰 정수여야 합니다');
  }
  if (typeof bidPrice !== 'bigint' || bidPrice <= 0n || bidPrice >= startPrice) {
    throw new EngineError('INVALID_BID', '입찰가는 0보다 크고 시작가보다 작아야 합니다');
  }
  return {
    startPrice,
    bidPrice,
    currentPrice: startPrice,
    tolerance: permilleOf(startPrice, input.tolerancePermille ?? 0),
    status: 'ACTIVE',
    requestCount: 0,
  };
}

/**
 * 할인 요청 1회를 적용한다. 순수 함수: 입력 라운드를 바꾸지 않고 새 라운드를 돌려준다.
 * 감소액은 항상 시작가 기준: P × r.
 */
export function applyDiscount(round: Round, pickRate: RatePicker): DiscountResult {
  if (round.status !== 'ACTIVE') {
    throw new EngineError('ROUND_FINISHED', `이미 끝난 라운드입니다 (${round.status})`);
  }
  const rate = pickRate();
  if (!Number.isInteger(rate) || rate < MIN_RATE_PERMILLE || rate > MAX_RATE_PERMILLE) {
    throw new EngineError('INVALID_RATE', `할인율은 1~100 permille 정수여야 합니다: ${rate}`);
  }
  const cap = round.rateCap ?? MAX_RATE_PERMILLE;
  const effective = cap >= MAX_RATE_PERMILLE ? rate : Math.ceil((rate * cap) / MAX_RATE_PERMILLE); // 1~100 균등 → 1~cap 균등(cap이 100의 약수일 때)
  const decrease = permilleOf(round.startPrice, effective);
  const currentPrice = round.currentPrice - decrease;
  const status = judge(currentPrice, round.bidPrice, round.tolerance);
  if (status === 'BUSTED' && round.shield) {
    return { ratePermille: effective, decrease: 0n, shielded: true, round: { ...round, shield: false, requestCount: round.requestCount + 1 } };
  }
  return {
    ratePermille: effective,
    decrease,
    shielded: false,
    round: { ...round, currentPrice, status, requestCount: round.requestCount + 1 },
  };
}

/** '할인 상한' 아이템: 남은 요청의 할인율을 0.1%~(cap/10)%로 줄인다. */
export function applyRateCap(round: Round, capPermille: number): Round {
  if (round.status !== 'ACTIVE') throw new EngineError('ROUND_FINISHED', `이미 끝난 라운드입니다 (${round.status})`);
  if (!Number.isInteger(capPermille) || capPermille < MIN_RATE_PERMILLE || capPermille > MAX_RATE_PERMILLE) throw new EngineError('INVALID_PERMILLE', `상한은 1~100 permille: ${capPermille}`);
  return { ...round, rateCap: capPermille };
}

/** '가격 보호' 아이템: 다음에 아웃될 요청 1회를 막는다 (가격 유지). */
export function armShield(round: Round): Round {
  if (round.status !== 'ACTIVE') throw new EngineError('ROUND_FINISHED', `이미 끝난 라운드입니다 (${round.status})`);
  return { ...round, shield: true };
}

/**
 * '범위 확장' 아이템: T = P × permille / 1000 으로 넓힌다.
 * ASSUMPTION(A-27): 넓힌 즉시 현재가로 다시 판정한다 (범위 안이면 바로 WON).
 */
export function applyTolerance(round: Round, permille: number): Round {
  if (round.status !== 'ACTIVE') {
    throw new EngineError('ROUND_FINISHED', `이미 끝난 라운드입니다 (${round.status})`);
  }
  const tolerance = permilleOf(round.startPrice, permille);
  return { ...round, tolerance, status: judge(round.currentPrice, round.bidPrice, tolerance) };
}
