# ADR 0005. 리워드 포인트는 별도 자산, 운영 지급 기본 OFF

- 상태: 제안 (2026-12-10) · 구현 시기: 명세 9장 3단계 이후

## 결정
- 리워드 포인트와 기존 ADP/MAP/할인권은 별도 자산으로 관리합니다. 포인트는 현금 출금·송금이 불가하고 할인권 교환 전용입니다 (제안).
- 포인트 원장은 append-only, 정수 bigint, 음수 잔액 금지, 취소는 역분개. `unique(source_key)`로 중복 지급을 막습니다.
- 교환은 hold → outbox → 까까바 할인권 API 멱등 발급 → settle / 확정 실패 시 release (ADR 0003과 같은 원칙).
- `REWARDS_PAYOUT_ENABLED` 기본값은 false입니다. 승인된 설정만 운영에 반영합니다.
