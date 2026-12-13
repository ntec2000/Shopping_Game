# apps/api

NestJS 기반 API 서버 자리입니다. **아직 구현 전**이며, 구현 계획 승인 후 작성합니다 ([docs/plan.md](../../docs/plan.md)).

1단계 범위(부록 A 5장):
- 마이그레이션: `auction_items`, `rounds`, `round_events`, `coupon_ledger`, `app_config`
- `POST /v1/rounds`, `POST /v1/rounds/:id/discount`, `POST /v1/rounds/:id/boost`, `GET /v1/auctions`
- `KakkabaClient` 인터페이스와 mock 구현 (실제 까까바 API 연동 아님)
- 같은 라운드 동시 요청 100개 테스트
