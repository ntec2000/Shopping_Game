# ADR 0004. 라운드 동시성: 행 잠금과 멱등키

- 상태: 제안 (2026-12-10)

## 결정
할인 요청 한 건은 하나의 트랜잭션에서 다음 순서로 처리합니다.
1. `Idempotency-Key`로 기존 처리 결과 조회. 같은 키·같은 payload면 저장된 응답, 다른 payload면 409.
2. `SELECT … FROM rounds WHERE id = $1 FOR UPDATE`
3. 소유권 확인 (요청 사용자 = 라운드 사용자, 아니면 404)
4. 상태 확인 (ACTIVE가 아니면 409)
5. 쿨다운 확인: `now() >= next_request_at` (아니면 429와 남은 시간)
6. 엔진 `applyDiscount` 호출
7. `round_events`에 (round_id, seq, rate_permille, before, after, status, idempotency_key) 기록. `unique(round_id, seq)`, `unique(round_id, idempotency_key)`
8. `rounds` 갱신 (current_price, status, next_request_at, version)
9. 커밋

## 검증
- 같은 라운드에 서로 다른 키로 동시 요청 100개 → 쿨다운 안에서는 정확히 1건만 성공, 나머지는 429.
- 같은 키로 동시 요청 100개 → 이벤트 1건, 모두 같은 응답.
