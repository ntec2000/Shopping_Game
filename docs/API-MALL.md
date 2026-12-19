# 쇼핑몰 서버 약속 (Codex가 만들 것)

화면: `apps/game-web/src/mall/`, `src/pages/mall.ts`, `src/pages/mall-seller.ts`. 자료 모양은 `src/mall/product.ts`(`Product`, `Shop`, `Coupon`)와 `src/mall/api.ts`가 기준이다. 미리보기 동작은 `src/mall/mock.ts`.

`GET /v1/features`가 `shopmall: true`를 주기 전까지 화면은 준비 중으로 보인다.

| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| GET `/v1/mall` | 승인된 가게와 파는 중인 상품(상세 `page`는 빈 배열) | `{now, shops, products, coupons}` (`coupons`: 내가 받은 할인권 번호) |
| GET `/v1/mall/items/:id` | 상품 하나 | `{product, shop, reviews, asks, canReview}` |
| GET `/v1/mall/mine` | 내 가게 전체 | `{shop, products, orders, asks}` |
| POST `/v1/mall/shop` | 가게 만들기·고치기 | `Shop` (처음에는 `PENDING`) |
| POST `/v1/mall/items` | 상품 저장 (`id`가 비면 새로) | `Product` |
| POST `/v1/mall/items/:id/remove` | 상품 지우기 | `{ok}` |
| POST `/v1/mall/photos` `{image}` | 사진 올리기 (data URL) | `{src: "uploads/..."}` |
| POST `/v1/mall/coupons/:id/claim` | 할인권 받기 (한 사람 한 장) | `{ok}` |
| POST `/v1/mall/items/:id/ask` `{text, secret}` | 상품 문의 | `{ok}` |
| POST `/v1/mall/asks/:id/answer` `{text}` | 답하기 | `{ok}` |
| POST `/v1/mall/items/:id/review` `{stars, text}` | 후기 | `{ok}` |
| POST `/v1/mall/orders` `{shopId, lines, couponId, expectTotal, pickupAt, memo}` | 매장 결제 주문 | 주문 |
| POST `/v1/mall/orders/:id/:action` | `accept` `ready` `picked` `noshow` `cancel` | 주문 |

`GET /v1/orders`에도 쇼핑몰 주문을 함께 준다.

## 서버가 꼭 지킬 것
1. **로그인 필수.** 로그인하지 않으면 모든 주소가 401.
2. **자기 가게만.** `shopId`는 화면이 보낸 값을 믿지 않고 로그인한 사람의 가게로 정한다. 상품, 주문, 문의를 바꿀 때마다 가게 주인이 맞는지 본다. 아니면 404.
3. 가게 공개는 총관리자 승인 뒤. 이름, 사업자 정보, 주소가 바뀌면 다시 확인 대기로.
4. 값은 서버가 다시 계산한다. `expectTotal`과 다르면 409. 상품 값, 옵션 값, 타임딜 시각, 할인권 기한과 최소 금액을 모두 서버 시각으로 본다.
5. 재고는 한 번에 확인하고 뺀다(`UPDATE … SET stock = stock - ? WHERE stock >= ?`). 취소하면 되돌린다.
6. 상세 페이지는 HTML이 아니라 블록 자료다. `src/mall/blocks.ts`의 `cleanPage`와 같은 허용 목록으로 다시 검사하고 60개, 200KB를 넘으면 거절한다. 영상 주소는 https만. `go`(바로 가기)는 `to`가 정해진 이름이고 `id`가 번호 모양일 때만 받는다.
7. 사진은 다시 인코딩해서 저장하고(위치 정보 제거), 확장자를 서버가 정한다. 상품 하나에 10장.
8. 후기는 그 상품을 받아 간(`picked`) 사람만 주문마다 한 번. **후기에는 포인트를 주지 않는다**(표시광고법: 대가를 받은 후기는 밝혀야 함).
9. 상태는 `placed → accepted → ready → picked/noshow`, 손님 취소는 `accepted` 전까지. 바꾼 사람과 시각을 남긴다.
10. 앱은 돈을 받지 않는다. 온라인 결제는 결제대행사(PG) 계약 뒤에 따로.

## 한 기기 로그인 (함께 해야 할 것)
비밀번호 로그인은 화면이 `POST /_matrix/client/v3/delete_devices`로 전 기기를 로그아웃시킨다. 간편 로그인(SSO)과 QR 로그인은 비밀번호가 없어서 서버가 해야 한다: 로그인이 끝난 사용자의 나머지 기기를 Synapse 관리자 API `POST /_synapse/admin/v2/users/{id}/delete_devices`로 지운다.
