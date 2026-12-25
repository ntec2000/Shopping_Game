# 서버 계약 2220

로그인과 기존 변경 요청 멱등 키가 필요하다. 결제사 웹훅만 별도 서명 검증을 거친다. 시각은 밀리초, 금액은 정수 원이다.

**코덱스 3. 회원 월정액 (셈만, `features.membership` 기본 0)**
- `GET /v1/membership` → `{"on":false,"price":9900,"points":9900,"active":false,"until":null,"status":"none","payPermille":{"normal":100,"member":10}}`. `status`는 none·active·ending(해지함, 기간 끝까지 씀)·ended. `payPermille`은 낙찰했을 때 내는 비율(90% 할인은 100, 99% 할인은 10).
- `GET /v1/membership/perks` → 상태, 낸 기간, 받은 혜택. `POST /v1/membership/quit|resume` → 해지와 되돌리기. 저절로 다시 결제하지 않음.
- `GET·POST /v1/mall/review/membership` → 관리자 현황, 회원 낙찰 비율(총괄 관리자만, 10~100).
- 충전 포인트는 모은 포인트와 다른 장부. 경매 아이템, 뽑기, 게임, 다른 회원에게 보내기에 쓰지 못함. 실제 결제, 실제 낙찰 구매는 만들지 않음(결제 회사 계약과 법률 확인이 먼저).

**코덱스 4. 가게 광고 (셈만, `features.adcpc` 기본 0)**
- 선충전은 지금의 `kg_ad_orders`와 `kg_ad_ledger`를 그대로 씀. 관리자가 입금을 확인해야 생김.
- 캠페인: 내 가게만. 제목 40자, 앱 안 주소(`#/`)만, 검색어 10개까지, 클릭 한 번 값, 하루 한도, 관리자 승인. `GET·POST /v1/mall/ads/campaigns`, `POST /v1/mall/ads/campaigns/{id}/pause`.
- `GET /v1/ads/search?q=` → 최대 2개, `label`은 늘 '광고'. `POST /v1/ads/click {"id"}` → 회원·캠페인마다 하루 한 번만 값을 뺌. 자기 가게, 잔액 부족, 한도 초과는 빼지 않음.
- 수수료 셈: 그 달에 선충전 광고비를 쓴 가게 5%, 무료로 보여 준 뒤 생긴 매출 10%. 정산 화면에 숫자로만.

**코덱스 5. 광고 확인 포인트**
- `POST /v1/ads/confirm {"id"}` → `{"awarded":10,"left":9}`. 서버의 광고 목록에 있는 것만, 광고마다 하루 한 번, 하루 열 번까지, 하루 전체 한도 안. 너무 빨리 이어 누르면 429. 광고를 보기 시작한 때는 `POST /v1/ads/view {"id"}`로 서버가 적고 5초가 지나야 줌.

각 항목마다 남의 것, 두 번 누르기, 동시에 누르기 시험을 넣고, 계약을 `docs/API-CORE.md`에 먼저 올려 주세요. 화면은 새 칸이 없으면 지금처럼 보이게 만들어 두므로 순서가 달라도 됩니다.

## 12-21 21:50 결제 흐름 (사용자 지시 21:40)

사용자 말: "결제 기능은 나중에 피지사하고 계약이 되면 피지를 붙일 거니까 기능을 만들어 놔야 돼." 앞의 '코덱스 3, 4'에서 결제를 만들지 않는다고 한 부분은 이 내용으로 바꿉니다. **주문부터 환불까지 모두 만들고, 결제 회사를 부르는 한 부분만 비워 둡니다.** 계약 전에는 `features.pay` 기본 0. 이 일을 코덱스의 첫 번째로 합니다. 화면은 클로드가 맡습니다.

**결제 회사 자리**: `src/Pay/Gateway.php`(interface)
`name()`, `client(order)`(결제창에 넘길 공개 값만), `approve(token, order)`, `lookup(order)`, `cancel(order, amount, key)`, `webhook(headers, body)`.
`refundState(order, key)`: 그 번호의 돌려주기를 결제사에서 조회해 'done'(돌려줌)·'none'(없음)·null(모름).

**돌려주기(환불) 규칙** (12-24)
- 장부를 먼저 반영하고 번호(`id-r`+회원·요청 키 해시)를 저장한 뒤, 거래 밖에서 그 번호로 결제사에 부탁해요. 같은 결제는 한 번에 한 요청만 불러요.
- 결제사가 분명히 거절하고 조회도 '없음'일 때만 장부를 되돌려요. 시간 초과·오류 뒤의 '없음'은 열어 두고, 새벽·5분 작업(sweep)이 같은 번호로 다시 물어요.
- 끝나지 않은 돌려주기는 기한 없이 `GET /v1/mall/review/payments/problems`의 `refundAsking`에 보여요. 총관리자는 결제사 화면을 확인한 뒤 `POST /v1/mall/review/payments/{id}/refund-resolve` `{"result":"done"|"none","reason":"..."}`로 닫아요(이유·누가 했는지 남음). `done`인데 결제사 조회가 '돌려줌'이 아니면 409 `PG_NONE`(기록 없음)·`PG_UNKNOWN`(답 없음)이고, 다시 확인한 뒤 `"sure":true`를 넣어 보내면 닫혀요. 같은 회원의 이용권 결제가 `checking`이면 이용권 환불은 409 `PAY_CHECKING`으로 미뤄요.
- 이용권 환불을 확인하는 동안에는 그 회원의 새 이용권 결제를 409 `REFUND_PENDING`으로 막아요.

**결제사에 물을 것** (계약 전)
- 멱등 키(우리가 보내는 주문 번호·돌려주기 번호)를 며칠 기억하는지. 그 기간 안에 같은 번호로 다시 부탁하면 두 번 처리하지 않는지.
- 돌려주기 번호로 조회하는 API가 있는지, 처리 중일 때 무엇이라고 답하는지.
- 부분 환불을 여러 번 할 수 있는지, 하루·건별 한도가 있는지.
- `OffGateway`: 기본. 모두 503 `PAY_OFF`.
- `TestGateway`: 시험용. 설정 파일에 `KG_PAY_TEST=1`이 있고 요청 주소가 localhost일 때만. 운영에서 고르면 서버가 `PAY_OFF`로 답함.
- 진짜 회사는 계약 뒤 파일 하나를 더하고 설정의 `KG_PAY_PROVIDER`를 바꿈. 비밀 값은 설정 파일에만.

**API** (로그인, 같은 출처, 멱등 키는 지금 규칙과 같음)
| 길 | 하는 일 |
|---|---|
| `GET /v1/pay/info` | `{"on":false,"provider":"","membership":{"price":9900,"points":9900,"active":false,"until":null,"payPermille":{"normal":100,"member":10}},"charged":0}` |
| `POST /v1/pay/orders` `{"kind","ref","amount"}` | 주문 만들기. `kind`는 `membership`(ref 빈칸), `deposit`·`ticket`(ref는 톡 가게 주문 번호), `adcharge`(ref는 내 가게 번호), `mall`(ref는 쇼핑몰 주문 번호). 금액은 서버가 셈하고 `adcharge`만 `amount`를 씀. 응답은 아래 '주문 모양'과 `client` |
| `POST /v1/pay/orders/{id}/confirm` `{"token"}` | 결제창이 준 값으로 승인. 결제 회사가 답한 금액과 주문 번호가 같아야 `paid`. 답이 끊기면 `lookup`으로 확인하고, 모르면 `checking`으로 두고 다시 확인 |
| `POST /v1/pay/orders/{id}/cancel` `{"reason"}` | 손님 취소. `ready`면 바로 닫음, `paid`면 아래 환불 규칙 |
| `GET /v1/pay/orders?before=`, `GET /v1/pay/orders/{id}` | 내 것만 30건씩 |
| `POST /v1/pay/webhook/{provider}` | 로그인 없음. 서명 확인 뒤 내용은 믿지 않고 `lookup`으로 다시 확인. 여러 번 와도 한 번만 |
| `GET /v1/mall/review/payments?state=&before=`, `POST /v1/mall/review/payments/{id}/refund` `{"amount","reason"}` | 톡의 쇼핑 관리 권한. 전부 또는 일부 환불 |

주문 모양: `{"id","kind","title","amount","refunded","state","at","paidAt","expiresAt","canCancel","events":[{"at","what","amount"}]}`. `state`는 `ready`, `checking`, `paid`, `part`(일부 환불), `refunded`, `canceled`, `failed`, `expired`. 만들고 30분 안에 결제하지 않으면 `expired`.

더 정한 것: `TestGateway`는 `token`이 `test-ok`일 때만 승인합니다. `features.pay`가 1일 때 `POST /v1/shop-orders` 본문에 `deposit`(원, 전체 금액 안)이 올 수 있고, 있으면 `kind=deposit`의 금액으로 씁니다. 없으면 `kind=ticket`이 전체 금액입니다. `info.on`은 스위치가 켜져 있고 결제 회사가 준비됐을 때만 true입니다.

**지킬 것**
- 카드 번호, 계좌 번호, 비밀번호는 받지도 저장하지도 않음. 결제 회사의 거래 번호, 방법 이름, 금액, 시각만. 기록 표(`kg_pay_events`)는 더하기만 하고 고치거나 지우지 않음. 거래 기록은 5년.
- 돈이 들어온 뒤의 일은 같은 DB 거래 안에서 한 번만: `membership`은 한 달과 충전 포인트 9,900P, `adcharge`는 `kg_ad_ledger`의 DEPOSIT, `deposit`·`ticket`·`mall`은 주문에 '결제됨' 표시(가게의 확정은 따로).
- 충전 포인트는 모은 포인트와 다른 장부. 경매 아이템, 뽑기, 게임, 회원에게 보내기에 쓰지 못하고 현금으로 바꾸지 않음. 환불은 쓰지 않은 만큼만, 관리자가 정한 환불 규정에 따름.
- `deposit`과 `ticket`은 이용 시작 전 취소하면 전액. 시작한 뒤에는 관리자 환불로만. 이미 끝난 주문은 만들 수 없음.
- 같은 주문을 동시에 두 번 승인해도 한 번만 `paid`. 금액이 다르면 `failed`로 두고 결제 회사에 취소를 요청.
- 시험: 금액 바꾸기, 남의 주문, 두 번 승인, 알림만 먼저 옴, 승인 뒤 응답이 끊김, 일부 환불의 합이 결제액을 넘음, 시험용 결제가 운영에서 막히는지.


목록은 orders 배열, before는 마지막 주문 시각. 광고 캠페인은 title, url, keywords, cpc, dailyLimit를 받으며 campaigns 배열로 조회한다. 관리자 POST /v1/mall/review/campaigns/{id}/approve 로 승인한다. 검색은 ads 배열, 클릭은 charged 금액, 보기 시작은 startedAt을 반환한다. 흥정 취소는 기존 cancelled와 itemsLeft를 유지한다.
