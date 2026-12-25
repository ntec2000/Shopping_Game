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

### 개인 판매자 등록 계약 (12-21)

- 기존 POST /v1/mall/shop에 sellerType을 추가한다. personal은 사업자번호와 통신판매업 신고번호를 보내지 않는다. 서버도 두 값을 비운다. business는 사업자번호 10자리 또는 3-2-5 형식과 검증식을 확인한다. 기존 요청에서 유형이 생략되면 business로 처리한다.
- 이름, 연락처, 주소는 기존 입점 심사용으로 받는다. 개인 가게의 공개 목록과 상품 상세에서는 owner, phone, address, bizNo, mailOrderNo가 빈 문자열이다. 화면에서 개인 판매자임을 표시하고 빈 연락처 버튼은 숨긴다.
- 개인에서 사업자로 전환 시 기존 가게를 수정한다. 유형 변경 시 PENDING으로 돌아가며 재승인 전에는 공개하지 않는다. 등록번호 검증식만으로 사업자 인증 표시를 하지 않는다.

## 배송 주문과 사후 처리 (0037)

- 판매자는 POST /v1/mall/shop 요청에 `"shipping":{"base":3000,"freeFrom":50000,"jeju":4000,"island":6000,"islandZips":["12345"]}`를 포함한다. 생략하면 기존 정책을 유지하고 null이면 배송을 중지한다.
- POST /v1/mall/orders에서 방문 수령 시각 대신 `"shipping":{"zip":"63001"}`을 보내고 expectTotal에 배송비를 포함한다. 쿠폰을 적용한 상품 합계가 freeFrom 이상이면 기본료만 면제한다. 0이면 면제하지 않는다. 도서 우편번호가 제주 63 접두사보다 우선한다. 주문 서버는 우편번호만 받고 상세 주소는 대화방에서 별도로 전달한다.
- POST /v1/mall/orders/{id}/{action}으로 처리한다. 판매자가 accept 후 ship에 `{"carrier":"cj","no":"1234567890"}`을 보낸다. 택배사는 cj, hanjin, lotte, epost, logen이고 송장은 8~14자리 숫자 문자열이다. 구매자는 receive 후 7일 안에 return 또는 exchange에 reason을 보낸다.
- 판매자는 deny와 사유로 거절하거나 approve로 승인한다. 반품 승인 시 재고와 쿠폰을 한 번 복원하고 교환 시 reship으로 새 송장을 등록한다. 택배사 실시간 조회와 결제 환불은 연결하지 않았다.

## 0038 사진 후기와 상품 분류

- GET /v1/mall/categories 응답의 tree는 대분류 → 중분류 → 소분류 배열이다. 상품 등록 때 categoryPath에 이 경로를 문자열 배열로 1~3개 보낸다. category는 첫 단계이며 기존 한 단계 상품도 조회 가능하다. GET /v1/mall에서 category, middle, small 순으로 앞 단계부터 필터링한다.
- 기존 사진 업로드에서 받은 본인 src만 후기 POST의 photos 배열에 최대 5개 보낸다. 생략하면 빈 배열이다. 상품 상세 reviews에도 photos를 반환한다. 수령한 구매자만 주문 상품마다 한 번 작성하며 포인트는 없다.
- 톡 연동 시 KG_TALK_CONFIG는 웹 외부의 톡 설정 파일이다. 기본은 API 루트 상위의 talk-api-config.php이다. 로컬 Synapse에서 계정 상태 확인 실패 시 503, 정지 시 403이며 OpenID 연결 전과 기존 세션 모두 검사한다. 다른 서버로 관리 토큰을 전달하지 않는다.

## 배송 화면과 전체 주문 연동 (12-21, PR 34)

화면은 다 만들었고(`mall/ship.ts`, `mall/ship-ui.ts`), 서버가 제공하는 기능만 켜진다. 옛 서버에서는 보이지 않는다.

1. `GET /v1/mall/mine`에 `"can": ["personal", "shipping"]`을 더한다. `personal`이 있으면 판매자 유형을, `shipping`이 있으면 배송비 칸을 보여 준다. 가게가 아직 없는 사람에게도 보낸다.
2. 배송 주문에만 `talk`(상대의 톡 번호, `kg_matrix_accounts.matrix_user_id`)을 더한다. 손님의 `GET /v1/orders`에는 가게 주인의 번호, 가게의 `GET /v1/mall/mine`의 주문에는 손님의 번호. 취소와 탈퇴한 주문에는 보내지 않는다. 자세한 주소를 1:1 대화로 보내려면 꼭 필요하므로, 배송 연락 기능을 지원하지 않는 서버에서는 `can`에 `shipping`을 넣지 않는다. 개별 주문에서 상대 계정 연결 정보가 없으면 해당 주문의 `talk`를 생략한다. 공개 가게 목록에는 넣지 않는다.
3. 총괄 관리자의 전체 주문: `GET /v1/mall/review/orders`. 응답과 조건은 `/v1/admin/all-orders`와 같고, 권한은 `/v1/mall/review`와 같게(톡 앱의 관리자 목록) 확인한다. 톡 서버에는 `/admin/` 화면이 없어 기존 관리자 로그인을 쓸 수 없기 때문이다. 이 주소가 없으면 화면에서 칸을 숨긴다.

사진 후기와 분류 화면은 0038 서버면 그대로 켜진다(상품 상세의 `categoryPath`와 `/v1/mall/categories`로 알아본다).

전체 주문 조회는 `source`(mall, store, talk), `channel`, `state`로 거르고 `limit`(기본 50, 최대 100), `offset`(기본 0)으로 나눈다. 응답의 `rows`는 주문 목록이며 `next`는 다음 offset 또는 null이다. 관리자 목록에는 `talk`가 없다. 권한이 없으면 403 NOT_ADMIN, 잘못된 페이지 범위는 422 BAD_PAGE로 응답한다.

## 12-21 쇼핑몰 연동 계약 4~6 (시험용, 0039·0040)

0038까지 적용된 시험 DB에 0039_mall_showcase.sql, 0040_mall_pricing.sql 순서로 적용한 뒤 API를 교체한다. 되돌릴 때는 이전 API로 먼저 복귀하고 기획전과 주문 계산 자료는 보존한다.

공통 경로는 /v1/mall 이다. 기존 톡 로그인과 쇼핑몰 기능 설정을 그대로 사용한다. 변경 요청은 매번 Idempotency-Key를 보내며 같은 요청을 재시도할 때 같은 키를 쓴다. 시간은 밀리초, 금액은 원이다.

### 4. 기획전·배너·검색
- GET /review/showcase 와 POST /review/showcase 는 톡 관리자 전용이다. 전체 교체 요청과 응답은 {"banners":[{"title":"봄","image":"업로드한 사진 경로","itemId":"상품 번호"}],"events":[{"title":"특가","itemIds":["상품 번호"]}]} 이다. 제목 1~40자, 목록별 최대 10개, 기획전마다 1~50개 상품. 두 배열을 모두 보내고 빈 배열로 지운다.
- GET /showcase 는 같은 구조로 승인 가게의 공개 상품만 남긴다. 빈 기획전은 숨긴다.
- GET /v1/mall 에 sort=new 또는 sold(판매 수량 내림차순), minStars=0~5, option=옵션값 또는 조합 키, q=상품명 일부(40자 이내)를 추가한다. 재고 있는 옵션만 일치한다. 기존 분류 조건과 함께 적용하며 응답은 기존 products 형식이다.
- GET /suggest?q=검색어 는 {"rows":["상품명"]} 을 준다. 승인·공개 상품명 앞부분으로 최대 10개, 빈 검색어는 빈 목록이다.

### 5. 할인권
- POST /shop 의 coupons 각 항목에 kind를 더한다. regular(기존 기본값), first(해당 가게 첫 주문), shipping(추가료 포함 배송비 전액), tier(누적 구매액 조건) 중 하나다. tier는 spendFrom에 최소 누적액을 넣는다. shipping은 off와 pct를 0으로 두며 나머지는 기존 정액 또는 정률 규칙을 쓴다. 기존 할인권 변경은 새 ID로 발행한다.
- GET /benefits?shopId=가게번호 → {"first":true,"spent":0}. 첫 주문은 취소·반품·미방문을 제외한 이전 주문이 없을 때다. 누적액은 해당 가게에서 picked 또는 delivered인 주문의 할인 후 합계(배송비 포함)다.
- POST /orders 의 couponId 문자열 한 개만 허용한다. 발급받았어도 주문 시 조건을 재검사한다. 불가 시 409 COUPON_CHANGED. 배송 할인은 원래 배송비를 shipping.total에 유지하고 off에 반영한다. 배송비가 없으면 사용할 수 없다.

### 6. 판매자
- POST /bulk/items 또는 /bulk/shipments 에 {"rows":[...]} 형태로 1~200줄을 보낸다. 최대 5MiB. 상품은 기존 /items 한 건과 같은 형식이며 name 필수, 수정 시 id와 sold를 보낸다. 송장은 {"id":"주문 번호","carrier":"cj","no":"001234567890"} 형식이다. 응답은 {"rows":[{"row":1,"ok":true,"id":"번호"},{"row":2,"ok":false,"code":"오류 코드"}]} 이다. 유효한 줄만 반영한다.
- GET /sales?from=YYYY-MM-DD&to=YYYY-MM-DD → {"rows":[{"date":"2026-12-21","count":1,"total":12000}]}. 한국 주문일 양 끝 포함 최대 92일, 수령 완료 주문만 합산한다. 매출이 없는 날은 생략한다.
- POST /orders/{id}/partial 에 {"itemId":"상품 번호","key":"옵션 키 또는 빈 문자열","qty":1,"expectTotal":10000} 을 보낸다. 판매자가 placed 또는 accepted 상태에서 수량 일부를 취소한다. 남은 수량이 있어야 한다. 주문 당시 조건으로 배송료와 할인을 재계산하며 할인 조건 미달·금액 증가·예상 잔액 불일치·기존 주문의 계산 근거 부족은 409로 거절한다. 응답은 수정된 주문이며 재고와 판매 수량도 반영한다. 전체 취소는 기존 cancel을 쓴다.
- GET /alerts?threshold=5 → {"orders":["신규 주문 번호"],"stock":[{"itemId":"상품 번호","key":"","stock":2}]}. placed 주문과 공개 상품의 옵션별 재고가 기준 이하인 항목이다. 기준은 0~100, 기본 5다.

## A. 설치 전 격리 복구
운영 백업의 mall.sql과 checksums.json을 입력받아 SHA-256 일치를 확인한다. 외부 연결이 없는 임시 MariaDB의 별도 DB에 복구한다. 0035까지만 설치된 사본에서만 0036~0041을 순서대로 시험하고 역순으로 되돌린다. 출력은 가게·상품·주문 수, 단계별 초, 검증 결과뿐이다. 불일치 시 중단한다. 원본과 운영에는 쓰지 않는다. 다음날 03시 작업의 실제 실행 시각과 결과, 공간도 확인한다.

12-21 시험 결과. 17:38 보관본으로 시작해 가게·상품·주문 각 1건 유지. 0036→0037→0038→0039→0040→0041 적용 1.09초, 역순 되돌리기 1.11초. 복구와 DB 시작 시간은 제외했다. 열 이름·자료형·NULL 허용과 건수를 대조했다. db/restore_check.py에 백업 폴더를 인수로 준다. 운영은 별도 승인 및 직전 백업 후 쓰기를 멈추고 같은 순서로 진행한다. 새 데이터를 받은 뒤에는 자료를 잃는 역순 SQL을 실행하지 않는다. 운영 적용은 대기 중이다.

## B. 톡 관리자 전용 (0042)
모두 /v1/mall/review 아래다. showcase와 같은 톡 관리자 명단으로 검사한다. 기존 /api/v1/admin 차단은 유지한다. POST는 Idempotency-Key 필수.
- POST /gift-visibility {shop,goods,hidden} → 같은 세 필드. GET /reward-blocks → {rows:[{at,reason,ipHash}]}.
- GET /coupons → {rows:[{shop,shopName,couponId,title,issued,used,discount}]}. 현재 및 과거 발급 이력을 집계한다. 취소로 복원한 할인권은 미사용이다. 개인별 목록은 없다.
- POST /returns {source:"talk" 또는 "mall",id,reason} → {source,id,status:"processing",at}. 선물을 포함해 returning인 요청을 처리 중으로 표시하고 관리자·시각·이유를 기록한다. 같은 요청의 중복 처리는 409. 판매자의 기존 최종 처리와 실제 금액은 바꾸지 않는다. GET /returns → {rows:[{source,id,status,at}]} 최근 100개 처리 기록.
- GET /settlement?month=YYYYMM → {month,rows:[{source,shop,channel,count,total,refund,rate,fee}]}. 한국 주문월별 완료 매출과 반품액, 현재 톡 정책 퍼센트로 계산한 예상 수수료. 쇼핑몰 배송은 market, 방문 수령은 offline. 지급 기능 없음.

## C. 구매 및 판매자 연동
- 판매자의 GET /v1/mall/orders/{id}/partial?itemId=&key=&qty= → {total}. 수량 1 이상. 계산 불가 409 PARTIAL_UNAVAILABLE. POST와 조건 동일, 조회는 저장하지 않는다.
- 가게 응답에 seller를 추가한다. 기존 sellerType과 동일한 personal 또는 business이며 신청 입력은 sellerType 유지. 사업자로 변경하면 PENDING 재심사.
- /v1/mall/categories 에 재능과 생활 서비스 → 생활 도움(심부름, 줄 서기, 못 박기), 청소(에어컨 청소, 세탁기 청소, 침대 청소) 추가.
- 알림은 시험 환경의 기존 톡 게이트에 주문 이벤트 전달 가능 여부를 먼저 확인한다. 허용할 문구는 새 주문, 주문 취소, 반품 요청뿐이며 이름·주소·주문 상세는 제외한다.

## D. 권한·동시 주문·탈퇴 검사
기존 경로를 유지한다. 인증이 없으면 401, 관리자 권한 부족은 403, 다른 가게 또는 주문은 403·404, 횟수 초과는 429다. 재고 1개를 동시에 주문하면 1건만 성공하고 동일 키를 다시 보내면 같은 응답을 준다. 시험 DB에 공개 상품 2,000개를 넣고 목록·검색 시간을 잰다. POST /v1/me/withdraw 성공 시 기존 응답을 유지하며 개인 정보와 남겨야 하는 거래 기록을 분리한다.

### D 시험 결과와 탈퇴 처리

PHP 8.5.14와 MariaDB 10.11.20 격리 DB에서 0042까지 적용하고 KG_MALL_LOAD_TEST=1로 MallTest.php를 실행했다. 부하 시험은 kg_test_ 접두사가 붙은 일회용 DB 전용이다. 상품은 트랜잭션 종료 때 되돌리고 시험 계정과 취소 기록은 시험 DB 폐기 시 지운다.

- 재고 한 개에 서로 다른 50개 계정과 PHP 프로세스를 준비한 뒤 주문을 보냈다. 성공 1, 품절 49. 성공한 요청의 같은 키를 다시 보냈을 때 주문 번호가 같고 실제 증가량도 1건이었다.
- 상품 2,000개 추가 후 목록 500건과 검색 111건을 각각 11회 측정했다. 서버 내부 조회와 상품 JSON 변환 기준으로 마지막 실행 중앙값과 최대값은 목록 24.24 / 52.26 ms, 검색 18.39 / 30.05 ms였다. 앞선 실행의 목록 최대 2,229.33 ms가 다시 나타나지 않아 원인은 미확정이며 별도 색인은 추가하지 않았다. 모바일·통신 시간은 포함하지 않는다.
- 익명 요청, 타인 주문과 상품, 일반 회원의 관리자 요청, POST 분당 초과를 검사했다. GET 호출 빈도까지 제한한다는 의미는 아니다.

| 대상 | 탈퇴 확정 시 처리 |
|---|---|
| 후기·문의·찜·할인권 | 작성자·소유자의 행을 삭제한다. 주문의 할인액은 거래 내역에 남는다. |
| 사진 | 탈퇴 확정 후 해당 사용자의 쇼핑몰 사진 파일과 관리 행을 제거한다. 파일 제거 실패 시 소유자를 비워 다음 정리 대상으로 남긴다. |
| 입점몰 주문 | 발송 전 주문은 취소 후 재고 복구, 배송·교환·반품 중에는 탈퇴 보류. 완료 내역은 배송 정보와 메모를 지우고 구매자 번호를 무작위로 교체한다. |
| 톡 주문·선물 | 진행 중이면 ACTIVE_ORDER로 거절한다. 완료 후 구매자 번호를 교체하고 수령인 연결과 운송장 정보를 제거한다. |
| 가게 | 입점 가게와 상품은 삭제한다. 톡 거래에 연결된 가게는 방과 소유자 연결, 사업자 정보와 이름을 지우고 주문을 막는다. |
| 감사 기록 | 가게 심사자의 톡 ID를 지우고 반품 처리자 번호는 별도로 교체한다. 변경 금지된 주문 이력은 유지한다. 자유 입력 사유에 개인정보를 적지 않는다. |

[전자상거래법 시행령 제6조](https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1018638379)에 따른 계약·청약철회, 결제·공급 기록은 5년, 소비자 불만·분쟁 처리 기록은 3년이다. 일반 상품 문의와 분쟁 접수는 구분한다. 운영 전 별도 보존 대상과 만료 시 폐기 일정, 백업 및 자유 입력 기록을 검토한다. 이번 시험은 운영 보존 작업을 실행하지 않았다.

## 12-21 19:05 호환성과 주문 알림

- MariaDB 10.4에서는 0042 적용 직후 기존 가게의 할인권 제목을 채우기 위해 apps/api-php에서 설정된 DB 환경으로 `php bin/backfill-coupon-names.php`를 실행한다. 기존 제목은 덮어쓰지 않는다. 실패 시 같은 작업을 반복할 수 있다. 되돌릴 때는 기존 0042 역순 SQL을 사용한다. 이전에 제거된 할인권의 제목은 복구되지 않을 수 있다.
- 옵션별 재고가 양수일 때 일치한 상품만 최대 500개 반환한다.
- 정산 rows의 shopName은 톡 가게의 현재 이름 또는 입점몰의 주문 시점 가게 이름이다.
- 입점몰 주문 생성·취소·반품 요청을 저장한 뒤 가게 주인의 연결된 톡 계정으로 서명된 order-alert 요청을 한 번 시도한다. action, userId, kind(new/cancel/return)만 전송한다. 같은 키로 재전송하면 알리지 않는다. 연결이 꺼져 있거나 실패하면 주문만 유지한다. 별도 재발송은 없으며 실제 수신은 기기 구독에 달려 있다.

## 상품 설명 판 관리
기존 상품 저장 page의 순서와 head, text, rich, photo, gallery, video, button, line, gap, table, faq에 discount {text}를 추가한다. 분류, q, option, minStars, sort=new|sold는 기존 목록을 쓴다.
- GET /v1/mall/items/{id}/pages → {versions:[{id,created_at}],draft:배열 또는 null}. 가게 주인에게만 최근 20개를 표시한다.
- POST 같은 주소 {draft:블록 배열} → {draft}. 기존 상품 저장은 게시 전 설명을 보관한다.
- POST 같은 주소 {restore:판 번호} → {page}. 설명만 복원한다. 가격, 재고, 공개 상태는 유지한다.
- GET·POST /v1/favorites에서 kind=item과 ref=상품 번호를 지원한다. 쓰기는 on으로 지정한다.

## 테이블 QR 주문 (claude/server-extras, 스위치 `tableorder` 기본 꺼짐)
- 가게 저장 `POST /v1/mall/shop`에 `tables`(0~100). 빼고 저장하면 그대로 둔다.
- 주문 `POST /v1/mall/orders`에 `table`("1"~"100", 숫자 글자). 이때 `pickupAt`·`shipping`은 보내지 않는다. 가게가 연 시간이고 테이블 수 안이어야 한다(아니면 409 TABLE_CLOSED, 틀린 값은 400 BAD_TABLE).
- 결제는 매장에서. 번호표(pickupCode) 없음. 주문 보기에 `table` 숫자. SQL 없음(pricing_json에 함께 저장).

## 택배 자동 받음 (2026-12-24)
- 가게가 송장을 넣으면 `shipping.autoAt`(14일 뒤)을 적는다. 그때까지 손님이 누르지 않으면 `bin/db-tidy.php`(새벽)가 `delivered`로 바꾸고 `log`에 `by: system`을 남긴다. 반품 7일은 바뀐 때부터 센다.
- 손님은 `POST /v1/mall/orders/{id}/wait` `{}`로 그때부터 14일 뒤로 미룬다. 횟수 제한은 없다.
- `autoAt`이 없는 옛 주문은 자동으로 바꾸지 않는다. 새 SQL은 없다.

## 굿즈 (스위치 `features.goodsshop`, 기본 0)

- 대분류 `굿즈`, 중분류 앨범·포토카드·응원봉·의류·잡화·인형·문구·기타. 꺼져 있으면 분류표, 목록, 검색 추천, 손님 상세, 새 판매, 주문에서 빠진다.
- 상품 칸 `goods: { ok, used, proof }`. `ok`는 판매 전 확인 세 가지에 모두 동의했다는 뜻이고 `true`가 아니면 판매를 시작할 수 없다. `proof`는 200자까지다.
- 신고 `POST /v1/reports` `{ kind: 'goods', targetId: 상품 번호, reason: fake|brand|likeness|unofficial|scam, detail }`. 서로 다른 회원 3명이 신고하면 상품이 `hidden`이 되고 가게 주인의 `/v1/mall/mine`에 `held: true`가 온다. 관리자가 '문제 없음'으로 닫기 전에는 다시 팔거나 지울 수 없다(`GOODS_HELD`).
