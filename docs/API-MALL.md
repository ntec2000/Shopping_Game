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
| GET `/v1/mall/review` | 입점 심사 목록. 톡 앱의 총관리자·관리자만 (`KG_TALK_ADMINS`), 아니면 403 | `{shops: [{…Shop, status, note, rev}]}` |
| POST `/v1/mall/review/:shopId` `{ok, note, rev}` | 승인 또는 보류. 그사이 가게 내용이 바뀌었으면 409 `SHOP_CHANGED` | 가게 |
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
비밀번호 로그인은 화면이 `POST /_matrix/client/v3/delete_devices`로 전 기기를 로그아웃시킨다. 간편 로그인(SSO)과 QR 로그인은 비밀번호가 없어서 톡 서버의 `talk-api/one-device.php`가 한다(클로드가 만듦, 설치는 [SERVER-TODO.md](../deploy/talk/SERVER-TODO.md) 5-1).

## 서버 구현 (12-20, 클로드)
`apps/api-php/src/Services/Mall.php`, `MallRules.php`, `db/mariadb/0035_mall.sql`, 시험 `apps/api-php/tests/MallTest.php`(59개). 기능 이름은 `shopmall`이고 기본은 꺼짐. 톡 서버 설치 프로그램(`deploy/talk/mall/setup.php`)이 켠다.
- 재고는 상품 자료 안의 옵션 조합마다 있어서, 위 5번의 `UPDATE … WHERE stock >= ?` 대신 가게 줄을 잠그고(`FOR UPDATE`) 확인한 뒤 뺀다. 같은 가게의 주문은 한 줄로 처리된다.
- 상품을 고치는 사이에 팔렸으면 409 `STOCK_CHANGED`. 화면이 다시 불러온다.
- 첫 화면에는 새 상품 500개까지 나온다. 상품이 그보다 많아지면 쪽 나누기가 필요하다.

## 배송 화면이 서버에 더 필요로 하는 것 (12-21, 코덱스에게)

화면은 다 만들었고(`mall/ship.ts`, `mall/ship-ui.ts`), 아래 두 가지가 올 때만 켜진다. 옛 서버에서는 보이지 않는다.

1. `GET /v1/mall/mine`에 `"can": ["personal", "shipping"]`을 더한다. `personal`이 있으면 판매자 유형을, `shipping`이 있으면 배송비 칸을 보여 준다. 가게가 아직 없는 사람에게도 보낸다.
2. 배송 주문에만 `talk`(상대의 톡 번호, `kg_matrix_accounts.matrix_user_id`)을 더한다. 손님의 `GET /v1/orders`에는 가게 주인의 번호, 가게의 `GET /v1/mall/mine`의 주문에는 손님의 번호. 취소와 탈퇴한 주문에는 보내지 않는다. 자세한 주소를 1:1 대화로 보내려면 꼭 필요하므로, 이것이 없으면 `can`에 `shipping`을 넣지 않는다. 공개 가게 목록에는 넣지 않는다.
3. 총괄 관리자의 전체 주문: `GET /v1/mall/review/orders`. 응답과 조건은 `/v1/admin/all-orders`와 같고, 권한은 `/v1/mall/review`와 같게(톡 앱의 관리자 목록) 확인한다. 톡 서버에는 `/admin/` 화면이 없어 기존 관리자 로그인을 쓸 수 없기 때문이다. 이 주소가 없으면 화면에서 칸을 숨긴다.

사진 후기와 분류 화면은 0038 서버면 그대로 켜진다(상품 상세의 `categoryPath`와 `/v1/mall/categories`로 알아본다).
