# ADR 0003. 까까바 할인권: hold/settle/release와 mock 클라이언트

- 상태: 제안 (2026-12-10)

## 배경
할인권 원장은 까까바가 가집니다. 실제 까까바 API와 계약 문서는 아직 없습니다.

## 결정
- `KakkabaClient` 인터페이스를 정의합니다: `hold(userId, amount, idempotencyKey)`, `settle(holdId, key)`, `release(holdId, key)`, `getHold(key)`.
- 1단계 구현은 `MockKakkabaClient` 하나입니다. 테스트에서 지연, 타임아웃, 잔액 부족, 중복 키를 흉내 낼 수 있게 합니다.
- 게임 DB의 `coupon_ledger`는 호출 기록과 대사용 참조만 저장합니다. 이 테이블로 잔액을 계산하지 않습니다.
- 타임아웃은 `UNKNOWN` 상태로 남기고, 같은 멱등키로 조회한 뒤 재시도합니다. 결과를 확인하기 전에 release하지 않습니다.
- `KAKKABA_CLIENT_MODE=real`은 구현하지 않습니다. 실제 API 계약을 받은 뒤 계약 테스트와 함께 추가합니다.

## 결과
- 모든 보고서와 README에 "까까바 연동은 mock"이라고 명시합니다. 운영 연동 완료로 보고하지 않습니다.
