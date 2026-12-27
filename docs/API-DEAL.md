# 즉시 구매, 가격 제안, 견적 서버 약속 (Codex가 만들 것): 기능 이름 `deals`

화면: `apps/game-web/src/pages/deals.ts`. 자료 모양과 검사: `src/market/deal.ts`. 예시 동작: `src/api/deal-mock.ts`. 모든 응답은 `Deals` 전체다.

| 요청 | 하는 일 |
|---|---|
| GET `/v1/deals` | 지금 열린 상품과 내 견적 |
| POST `/v1/deals/item/:id/buy` | 즉시 구매 가격의 할인권 받기 |
| POST `/v1/deals/item/:id/offer` `{amount}` | 가격 제안. 매장 최저가 이상이면 바로 수락 |
| POST `/v1/deals/ask` `{what, budget}` | 견적 요청. 한 번에 3개, 48시간 |
| POST `/v1/deals/ask/:id/pick` `{quote}` | 견적 하나 고르기. 한 번만 |
| POST `/v1/deals/ask/:id/close` | 내 견적 지우기 |

1. 앱은 돈을 받지 않는다. 정해진 가격의 **매장 할인권**을 내 지갑에 넣고 결제는 매장에서 한다.
2. 매장이 정한 최저가는 어떤 응답에도 넣지 않는다. 거절할 때도 얼마나 모자란지 알려 주지 않는다.
3. 제안은 같은 상품에 하루 3번, 즉시 구매 가격의 30% 이상이고 그보다 낮게. 금액과 횟수는 서버가 다시 센다.
4. 남은 개수는 행 잠금으로 줄인다. `Idempotency-Key`를 지키고, 끝났거나 이미 받은 상품은 409 `CLOSED`.
5. 19세 미만은 막는다. 견적 글은 개인정보를 가리고, 남의 견적은 404로 답한다.
6. 매장 답은 매장 주인 관리자만 쓴다. 자기 매장 이름으로, 요청 하나에 한 번.
