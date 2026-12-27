# 주문을 서버에 모으기 (Codex가 만들 것)

지금 배달, 택배, 선물, 예약, 견적은 손님과 가게의 대화방에만 남습니다(`apps/game-web/src/talk/app/shop.ts`의 `Ask`, `Book`, `Quote`, `Answer`, `Told`). 그래서 관리자가 전체를 볼 수 없고, 판매자별 정산도 못 합니다. 이 문서는 같은 주문을 쇼핑 서버에 모으는 약속입니다.

- 기능 이름은 `shoporders`. `GET /v1/features`가 `true`를 주기 전에는 화면이 지금처럼 대화방만 씁니다.
- **만들고 시험만 합니다.** 쇼핑 서버에 올리는 일은 사용자가 허락한 뒤입니다.
- 매장에서 돈을 내는 픽업 예약(`kg_store_orders`, `/v1/orders`)은 이미 있으니 그대로 둡니다. 새 표는 SQL `0035`부터 씁니다.

## 주소

| 요청 | 누가 | 하는 일 |
|---|---|---|
| POST `/v1/talk-shops` `{room, name, biz}` | 사장님 | 톡 가게를 등록. `room`은 톡 방 번호. 방을 만든 사람이 나인지 톡 서버에 물어 확인 |
| POST `/v1/shop-orders` | 손님 | 주문 만들기 |
| GET `/v1/shop-orders?as=buyer\|seller&shop=&channel=&state=&before=` | 손님, 사장님 | 내 주문, 내 가게 주문. 50개씩 |
| GET `/v1/shop-orders/:id` | 손님, 사장님 | 주문 하나와 바뀐 기록 |
| POST `/v1/shop-orders/:id/:do` | 아래 표 | 상태 바꾸기 |
| GET `/v1/shop-orders/summary?shop=&month=YYYYMM` | 사장님 | 길마다 건수, 매출, 돌려준 돈 |
| GET `/v1/admin/shop-orders`, `/v1/admin/shop-orders/summary?month=` | 관리자 | 전체 관제와 판매자별 합계 |

주문 만들기 본문: `{shop, channel, lines:[{goods, name, price, qty}], tip, at?, until?, gift?, total}`. `channel`은 `delivery parcel pickup visit gift trip quote`. 서버가 `total`을 다시 셈해 다르면 409 `PRICE_CHANGED`.

돌려주는 주문: `{id, shop, shopName, channel, state, lines, tip, total, refunded, at, until, parcel:{carrier, no}|null, created, updated, log:[{at, by, do}]}`. 시각은 밀리초, `by`는 `buyer seller admin system`.

## 상태는 하나의 표로만 바꾼다

| 지금 | 할 수 있는 일 | 누가 | 다음 |
|---|---|---|---|
| `placed` | `accept` / `reject` | 사장님 | `accepted` / `rejected` |
| `placed` | `cancel` | 손님 | `canceled` |
| `accepted` | `cook` (배달, 픽업만) | 사장님 | `cooking` |
| `accepted`, `cooking` | `ship` (배달, 택배, 택배 선물. 택배는 송장 필수) | 사장님 | `shipped` |
| `accepted` | `cancel` (예약은 이용 시각 전까지, 택배는 보내기 전까지) | 손님 | `canceled` |
| `accepted`, `cooking`, `shipped` | `done` | 사장님 | `done` |
| `done` | `return` (받은 날부터 7일, 이유 필수) | 손님 | `returning` |
| `returning` | `approve` / `deny` (거절은 이유 필수) | 사장님 | `refunded` / `done` |

표에 없는 일은 409 `BAD_STATE`. 서버는 돈을 받거나 돌려주지 않습니다. `refunded`는 가게가 직접 돌려줬다고 적은 기록입니다.

## 서버가 꼭 지킬 것

1. 로그인과 톡 계정 연결 필수. 손님과 그 가게 사장님이 아니면 404. 관리자 주소는 지금 관리자 권한 검사를 그대로 씁니다.
2. 모든 POST는 `Idempotency-Key`. 상태를 바꿀 때 행을 잠그고, 바뀐 기록은 지우거나 고칠 수 없는 표에 덧붙입니다.
3. **받지 않는 것**: 받을 주소, 전화번호, 요청 글, 계좌번호, 주민등록번호. 주소는 지금처럼 대화방에만 둡니다. 본문에 모르는 칸이 있으면 400.
4. 관리자 목록에서 손님은 톡 아이디의 앞 두 글자만 보입니다. 관리자가 주문 하나를 열어 본 것도 기록합니다.
5. 가게 하나에 하루 주문 1,000건, 손님 한 사람의 대기 주문 20건까지. 5년이 지난 기록을 지우는 작업도 함께 만듭니다.
6. 합계는 `done`만 셈합니다. `refunded`는 돌려준 돈에 더합니다. 수수료율은 톡 서버의 정책 값이라 여기서는 셈하지 않습니다.
7. 선물은 보낸 사람과 받는 사람을 따로 적고, 보낸 사람의 답에는 받는 사람의 송장번호를 넣지 않습니다.

## 판매자별 정산 표

`GET /v1/admin/shop-orders/summary?month=`는 `{rows:[{shop, shopName, owner, channels:{delivery:{n, won, back}, …}, waiting}]}`. 모양을 지금 톡 서버의 가게 실적(`deploy/talk/talk-api/Care.php`의 `share`)과 맞췄으니, 켜지면 화면은 스스로 보낸 숫자 대신 이 숫자를 보입니다. 실제 송금과 정산 계좌는 만들지 않습니다.

## 광고 시청 검사 (이미 있는 코드 점검)

`Videos.php`에 시작 번호, 시청 신호, 본 구간 셈이 이미 있습니다. 새로 만들지 말고 아래를 시험으로 확인하고 빠진 것만 채웁니다.

- 화면이 보낸 "다 봤다"는 말로 적립하지 않는다. 서버 시간으로 잰 구간만 인정한다.
- 같은 광고로 두 번 적립되지 않는다. 하루 한도는 서버가 막는다.
- 시작 번호는 만든 사람만 쓰고, 끝난 번호는 다시 못 쓴다.
- 한 사람이 동시에 두 개를 보면 하나만 인정한다.
- 막힌 시도는 이유와 함께 남기고, 관리자가 최근 100건을 볼 수 있다(`GET /v1/admin/reward-blocks`). 접속 주소는 원래 값 대신 열쇠를 섞은 해시로 30일만 둔다.

## 1802 관리자 보완 (시험 전용, 0041)

- GET /v1/admin/reward-blocks → {rows:[{at,reason,ipHash}]}. 최근 30일 안에 막힌 영상 적립 시도 100개. at은 밀리초, ipHash는 키가 없거나 접속 주소를 확인하지 못하면 null. 매일 db/maintenance/purge_reward_blocks.sql 실행.
- GET /v1/shop-orders/hidden-gifts?shop=가게번호 → {goods:[상품번호]}. 선물 목록에서 뺄 번호들이다.
- POST /v1/admin/shop-orders/gift-visibility 본문과 응답은 {shop,goods,hidden}. 관리자 로그인, X-KG-Admin과 Idempotency-Key 필수. 숨긴 상품이 든 새 선물 주문은 409 GIFT_HIDDEN. 과거 주문·반품은 유지한다.

## 끝났다고 볼 기준

격리한 시험 DB에서 ① 상태 표의 되는 일과 안 되는 일 전부 ② 다른 사람의 주문 읽기와 바꾸기가 404 ③ 같은 `Idempotency-Key` 두 번 ④ 동시에 취소와 받기 ⑤ 금액 바꿔 보내기 ⑥ SQL 설치와 되돌리기가 통과하고, `docs/openapi.yaml`에 주소가 적혀 있으면 끝입니다.

## 통합 관리자 목록

기존 관리자 세션으로 GET /v1/admin/all-orders를 호출한다. source는 mall, store, talk 중 선택이며 생략하면 전체이다. channel, state, limit(기본 50, 최대 100), offset(기본 0)을 선택할 수 있다. 반품 요청은 state=returning이다. rows는 source, id, shop, channel, state, total, created(밀리초)를 담고 next는 다음 offset 또는 null이다. 수령 코드, 구매자, 주소, 메모는 노출하지 않는다. 읽기 전용이며 별도 상세 및 매출 API는 유지한다.

## 12-21 19:05 가게 취소

POST /v1/shop-orders/{id}/cancel에 빈 객체를 보낸다. 가게 주인은 accepted 또는 cooking 주문만 canceled로 바꿀 수 있다. placed는 기존 reject를 쓴다. 손님 예약 취소 시간 제한은 손님에게만 적용한다. 다른 계정은 404, 상태 불일치는 409다. 톡 가게는 별도 쇼핑몰 알림을 보내지 않는다.

## 맞춤 경매와 흥정 경매 추가 약속

- 기존 경매 목록에 activeParticipants(진행 중인 고유 참여자 수)를 더한다. 누적 participants와 todayParticipants는 유지한다. 맞춤 경매는 상품별로 언제든 자신의 입찰가로 시작한다.
- 게임 설정 pointCost는 timeCut 200, extend 1000, auto 1000, restart 1000. POST /v1/rounds/{id}/boost 요청에 item과 정수 expectedPoints를 보낸다. 불일치는 409 PRICE_CHANGED. cap, shield는 기존 할인권으로 유지한다. extend는 입찰가의 ±0.2%로 원 미만 버림. restart는 진행 중만 가능하고 같은 상품과 입찰가로 새 회차를 반환한다. 요청 재시도는 같은 Idempotency-Key를 쓴다.
- GET /v1/haggle/state에서 startsAt은 모집 시작, dropAt은 가격 하락 시작. minPlayers=20, cancelled=true이면 phase=done이고 낙찰자는 없다. 같은 회차 중복 참여는 1명으로 처리한다.
