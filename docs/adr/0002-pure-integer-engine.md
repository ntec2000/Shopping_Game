# ADR 0002. 서버 권위, 정수 기반 순수 함수 엔진

- 상태: 제안 (2026-12-10)

## 결정
- 난수, 가격 계산, 쿨다운, 판정은 모두 서버에서만 합니다. 클라이언트는 표시만 합니다.
- 금액은 원 단위 정수, 비율은 permille 정수입니다. 엔진 내부 계산은 `bigint`로 해서 큰 금액에서도 오차가 없게 합니다.
- `applyDiscount(round, rng)`는 순수 함수입니다. `rng: () => number`는 1~100 사이 permille 정수를 돌려주는 함수로 주입합니다.
  - 서버: `crypto.randomInt(1, 101)` (CSPRNG)
  - 테스트: 고정 시퀀스
  - 시뮬레이터: 시드 있는 PRNG (재현용. 운영 난수와 다르다는 점을 결과에 표시)
- 엔진은 시간을 모릅니다. 쿨다운은 API 계층이 DB 시간으로 판정합니다.
- 정수가 아닌 감소액은 내림합니다 (가정 A-11, 승인 G1 대기). 반올림 함수는 한 곳에 두어 정책이 바뀌면 한 줄만 고치게 합니다.

## 타입 초안
```ts
type Status = 'ACTIVE' | 'WON' | 'BUSTED';
interface Round {
  startPrice: bigint;     // P
  bidPrice: bigint;       // B
  currentPrice: bigint;   // C
  tolerance: bigint;      // T
  status: Status;
  requestCount: number;
}
interface DiscountResult { round: Round; ratePermille: number; decrease: bigint; }
```
