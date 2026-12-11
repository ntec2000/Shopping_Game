/** 라운드 상태. WON/BUSTED는 종료 상태다. */
export type Status = 'ACTIVE' | 'WON' | 'BUSTED';

/** 금액은 모두 원 단위 정수(bigint). 부동소수점을 쓰지 않는다. */
export interface Round {
  /** 시작가 P */
  readonly startPrice: bigint;
  /** 입찰가 B (0 < B < P) */
  readonly bidPrice: bigint;
  /** 현재가 C */
  readonly currentPrice: bigint;
  /** 허용 오차 T (기본 0) */
  readonly tolerance: bigint;
  readonly status: Status;
  /** 지금까지 처리된 할인 요청 수 */
  readonly requestCount: number;
  /** '할인 상한' 아이템: 할인율 최대값 (permille). 없으면 100 */
  readonly rateCap?: number;
  /** '가격 보호' 아이템이 준비된 상태: 다음에 아웃될 요청 1회를 막는다 */
  readonly shield?: boolean;
}

/**
 * 할인율 추출 함수. 1~100 사이 permille 정수(0.1%~10.0%)를 돌려줘야 한다.
 * 서버는 CSPRNG를 주입하고, 테스트는 고정 시퀀스를 주입한다.
 */
export type RatePicker = () => number;

export interface DiscountResult {
  readonly round: Round;
  /** 이번 요청에서 뽑힌 할인율 (permille) */
  readonly ratePermille: number;
  /** 이번 요청의 감소액 = P × r (내림) */
  readonly decrease: bigint;
  /** 가격 보호가 아웃을 막았는지 (막으면 가격은 그대로, 요청 수만 1 증가) */
  readonly shielded: boolean;
}

export type EngineErrorCode =
  | 'INVALID_PRICE'
  | 'INVALID_BID'
  | 'INVALID_RATE'
  | 'INVALID_PERMILLE'
  | 'ROUND_FINISHED';

export class EngineError extends Error {
  readonly code: EngineErrorCode;
  constructor(code: EngineErrorCode, message: string) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
  }
}
