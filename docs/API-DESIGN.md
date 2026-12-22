# 화면 연동 계약 2330

GET /v1/features에서 아래 스위치를 읽는다. 모두 기본 0. 톡 주문 계열은 shoporders도 필요하다. 시각은 Unix 밀리초, 영업일은 한국 기준, 금액은 원, 주문과 가게 ID는 문자열이다. 로그인과 POST의 Idempotency-Key를 기존처럼 사용한다. 개인정보와 대화는 보내지 않는다.

## shopdeals
- POST /v1/shop-deals {shop,kind:sale|group|truck,title,was,steps:[{goal,now}],stock,perPerson,until,area,cat} → 상세. 목표는 참여 인원 오름차순, 가격은 내림차순. 첫 목표 달성 전에는 첫 가격을 예상가로 표시한다.
- GET /v1/shop-deals?area=&cat=&before= → {deals:[상세],before}. 다음 쪽은 반환된 before 사용.
- GET /v1/shop-deals/{id} → {id,shop,kind,title,was,area,cat,state:open|closed|failed,joined,goal,left,now,next:{goal,now}|null,until,serverNow,faces:[첫 글자],mine:수량}. left는 재고 수량이다.
- POST /v1/shop-deals/{id}/join {qty} 또는 /leave {}, 주인 /close {} → 상세. 한 사람 한 번 참여. 마감 시 첫 목표 미달이면 실패.
- POST /v1/shop-orders {shop,channel:"pickup",deal} → 기존 주문. 성공 마감 뒤 참여자가 한 번 주문한다. 수량과 가격은 서버 확정값이다.

- 진행 중인 sale/truck 예약은 join 후 POST /v1/shop-orders에 가게 shop, 서버 특가 번호 deal, channel(pickup 또는 visit), 선택값 at, until, deposit을 보낸다. 상품명, 값, 수량은 서버에서 정한다. 일반 주문에는 deal을 넣지 않는다.
- POST /v1/shop-orders/{id}/reject {} → 기존 주문 응답(state=rejected). 참여와 수량은 주문과 함께 한 번만 풀린다. 마감된 특가의 성공 여부와 확정 단가는 유지한다. 이미 연결된 주문은 손님 취소 후에만 마감 전 leave가 가능하다.

## shopqr
- POST /v1/shop-orders/{id}/code {} → {code,expiresAt}. 수락한 픽업·방문·여행·선물, 선물은 받는 사람만. 2분 뒤 만료. 같은 발급 요청 재전송은 409 REISSUE_REQUIRED. 재발급은 새 요청 키로 하고 이전 번호는 폐기한다.
- POST /v1/shop-orders/check {shop,code} → 주문 상세. POST /v1/shop-orders/{id}/used {code} → 완료된 주문. 잘못된 번호·가게 404, 과도한 확인 429.

## slots
- POST /v1/shop-slots {shop,goods,unit:hour|day|night,at,capacity} → {shop,goods,unit,at,capacity,left}. 단위별 시작 시각마다 등록. 하루와 숙박은 한국 자정 기준.
- GET /v1/shop-slots?shop=&goods=&from=&to= → {slots:[같은 모양]}. 끝 시각 제외.
- POST /v1/shop-orders 기존 visit 또는 trip 주문에 at, until과 단일 상품 lines를 보낸다. 자리 등록 상품은 전 구간의 수량이 있어야 한다. 부족하면 409 FULL. 취소·거절 시 복구.

## shopdashboard, shopreviews, mehome
- GET /v1/shop-orders/summary?month=YYYYMM&shop= → 기존 rows와 daily:[{day,won}],today,tasks:{delivery,parcel,gift,trip,returns},repeatRate(완료 고객 중 재구매 비율 %, 전체 기간). daily는 오늘까지 7일.
- POST /v1/shop-orders/{id}/review {stars:1~5,text} → {stars,text}. GET /v1/talk-shops?ids=가게1,가게2 → {shops:[{shop,stars,reviews}]}. 최대 20곳. 견적 선택은 기존 POST /v1/shop-orders channel=quote.
- GET /v1/me/home → {points,coupons,savedMonth,openOrders,giftsWaiting}. coupons는 발급 할인권 수, savedMonth는 이번 달 완료한 특가 주문 정상가 차액과 쇼핑몰 주문 할인액의 합계.
- 기존 GET /v1/rewards/coupon-catalog, POST /v1/rewards/exchanges {itemId} → {id,itemId,status,couponCode}, GET /v1/rewards/coupons, GET /v1/rewards/ledger 사용.

## designadmin
- 기존 관리자 세션과 변경 보호 헤더 적용. GET /v1/admin/home → {daily:[{day,views,points}],channels:[{channel,count,percent}],tasks:{orders,returns,campaigns}}.
- GET·POST /v1/admin/reward-policy → {points,dailyLimit}. POST도 같은 모양. daily는 확인 광고의 날짜별 지급 건수와 지급 당시 금액, channels는 7일간 톡 주문 기준이다. 확인 광고 한 번 0~100P, 하루 0~10회. 기존 전체 한도 유지.
- GET /v1/admin/coupon-issues → {issues:[{member,itemId,status,at}]}. 최근 100건, 회원 표시 앞 두 글자만 노출.
- 새 캠페인 등록·켜기·끄기와 전체 조회는 톡 총관리자 권한과 adcpc, shopmall도 필요. GET /v1/mall/review/campaigns?all=1, POST 같은 주소 {shop,title,url,keywords,cpc,dailyLimit}, POST /v1/mall/review/campaigns/{id}/enable 또는 /disable {} → {campaigns:[...]}. 기존 approve와 판매자 등록 주소 유지. 관리자 외부 차단 설정 유지.

## 12-22 특가 주문 취소
기존 POST /v1/shop-orders/{id}/cancel은 허용된 구매자·판매자 상태에서 canceled를 반환한다. deal 주문은 거절과 마찬가지로 당사자 예약량을 한 번만 반환한다. 종료된 행사는 재개하지 않는다. 주문 연결 불일치 시 409 DEAL_UNAVAILABLE과 함께 변경 전체를 취소한다. 같은 요청 키 재전송은 최초 응답을 재사용한다.
