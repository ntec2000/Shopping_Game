# v14 서버 작업 (Codex 담당)

화면(apps/game-web)은 Claude가 v14에서 끝냈습니다. 서버가 아래 주소를 만들면 화면이 바로 실제 데이터로 움직입니다.
담당 규칙은 TASKS.md(PR #11)대로: `apps/api-php/`, `db/mariadb/`는 Codex, 화면은 Claude. v13 작업(docs/tasks-v13-codex.md)이 먼저입니다.
**응답 JSON 모양은 화면 mock과 똑같이** 맞춰 주세요 (괄호 안 파일이 기준). 브랜치 `codex/v14-server`, SQL은 v13 다음 번호부터.
화면 문구에 "가상"이라는 말은 쓰지 않습니다. 서버 응답·시드 데이터에서도 빼 주세요 (`Services/MiniGames.php`, `tests/ApiTest.php`에 남아 있음).

## 1. 로또 지난 당첨번호 실제 수집 — `GET /v1/lotto/draws` (src/pages/lotto.ts, src/lotto/stats.ts)
- 지금 "자료 준비 중"으로 나오는 이유: 동행복권 사이트가 바뀌어 예전 주소(`common.do?method=getLottoNumber`)가 안 됩니다.
- 새 주소(공개 npm 패키지 `k-lotto` 0.2.0이 쓰는 것): `https://www.dhlottery.co.kr/lt645/selectPstLt645InfoNew.do?srchDir=center&srchLtEpsd={회차}`
  - 응답 목록에서 `ltEpsd`(회차), `ltRflYmd`(추첨일 YYYYMMDD), `tm1WnNo`~`tm6WnNo`(당첨번호), `bnsWnNo`(보너스).
  - 최신 회차: `https://www.dhlottery.co.kr/lt645/result` 페이지에서 찾기.
- 1회부터 최신 회차까지 한 번에 채우고(1초에 1건 정도로 천천히), 그 뒤로는 6시간마다 새 회차만. `KG_LOTTO_URL` 설정으로 주소를 바꿀 수 있게.
- 응답 모양은 지금 그대로: `{ source, count, draws: [[회차, "YYYY-MM-DD", n1..n6, 보너스], …], sample: false }`.
- 화면이 짝·3짝 번호, 번호별 기록, 궁합수를 이 자료로 직접 계산하므로 서버 계산은 필요 없습니다.

## 2. 포인트 정책 바꾸기 (app_config, src/config.ts의 DEV_POLICY와 같게)
- 하루 적립 상한 `50,000P`, 분야별 상한은 config.ts `daily.caps` 값(예전 값의 2배, 라운지 3,000P 추가).
- **출석은 하루 상한 밖**: 1~7일차 `3000, 3000, 4000, 4000, 5000, 5000, 6000P`, 7일 완성 보너스 `70,000P` (한 주 합계 10만P).
- 할인권 교환: `1,000P → 까까바 1,000원 할인권` (5만P = 50장). 사용자 요청 값. 운영 전 매장 정산 금액을 꼭 확인.
- 라운지 게임 완성 보상 `POST /v1/lounge/clear` (src/games/kit.ts `loungeReward`):
  - 요청 `{ "game": "breakout", "level": 1, "ms": 48000 }` → 응답 `{ "credited": 1000, "points": 12345, "left": 2 }`
  - `breakout`만, 판 하나에 20초 이상 걸려야 인정, 하루 3번, 분류 `lounge`. 조건이 안 맞으면 `credited: 0`(오류 아님).

## 3. 경품 돌림판 (무료 응모) + 내 지갑 (src/pages/prize.ts, 규칙: src/api/prize-mock.ts)
사용자 결정(12-14): 게임 결과로 경품을 주지 않고 **무료 응모 추첨**으로. 돈·포인트를 쓰지 않고, 매장마다 하루 1번. 결과는 서버가 뽑고 돌리기·활쏘기는 연출입니다.
- `GET /v1/prize/wheel?store={id}` → `{ storeId, storeName, slices: PrizeSlice[], entered, resultId, plan }`
  - `PrizeSlice = { id, kind: "miss"|"taste"|"item"|"voucher"|"discount", label, img, weight, itemId? }`. 칸 크기 = `weight`.
  - 칸은 그 매장이 월정액 광고(5번)로 등록한 경품에서 만들고, 그날 매장 상품 중 무작위로 골라 사진·이름을 넣습니다. 꽝 칸은 항상 가장 크게.
- `POST /v1/prize/draw { storeId, mode: "spin"|"bow" }` → `{ sliceId, win, coupon: WalletCoupon|null }`
  - 같은 날 같은 매장 두 번째면 `409 PRIZE_DONE`. 경품 수량이 다 떨어진 칸은 뽑지 않음. CSPRNG + 가중치.
- `GET /v1/wallet` → `{ coupons: WalletCoupon[] }` (사용 가능한 것만)
  - `WalletCoupon = { code(10자리), storeId, storeName, title, kind, img, validUntil("YYYY-MM-DD"), status }`
- 쿠폰은 v10의 경품 쿠폰 표를 그대로 쓰면 됩니다. 사장님 화면의 기존 `POST /v1/owner/prizes/redeem {code}`로 사용 처리 → 지갑에서 빠짐.
  - 손님 QR에는 `…/reward/#/owner?redeem={code}` 주소가 들어갑니다(화면이 코드를 채워 줌). 서버는 매장 코드와 쿠폰 매장이 같은지 꼭 확인.
- mock 전용 `POST /v1/wallet/test-redeem`은 서버에 만들지 마세요.

## 4. 흥정 경매 (테스트용) — `GET /v1/haggle/state`, `POST /v1/haggle/aim`, `POST /v1/haggle/wide` (src/pages/haggle.ts, 규칙·계산: src/api/haggle-mock.ts `simulate`)
- 5분 회차. 처음 60초 목표가 정하기 → 3초마다 가격이 0.5~3% 무작위 하락(100원 단위, 최저 30%).
- 가격 C가 참가자 범위 `|C − B| ≤ T` 안에 들면 그 순간 범위 안에서 `|C − B|`가 가장 작은 사람(같으면 먼저 참가한 사람)이 낙찰. `C < B − T`면 탈락.
  `T = B × 5‰`, 범위 확장 아이템을 쓰면 `20‰`. 목표 바꾸기 아이템은 가격 하락 중 1번, 지금 가격보다 낮게만.
- 아이템은 하루 3개 무료(테스트). 실제 돈·포인트 없음. 가격 하락 난수는 회차 시작 때 서버가 정해 DB에 저장(모두 같은 가격을 봄).
- 응답 `HgState` 모양 그대로 (`history: [[ms, 가격], …]`, `me`, `winner`, `itemsLeft`, `changed`). 오류 코드도 mock과 같게 (`HG_RANGE`, `HG_DONE`, `HG_CHANGED`, `HG_NO_ITEM`, `HG_LOW`, `HG_JOIN`, `HG_USED`).
- 실제 사용자만 참가자로 셉니다. 시험용 참가자는 관리자 설정 `haggle.bots`(기본 0)로만 켜기.

## 5. 매장 월정액 광고 — `POST /v1/owner/plan` (src/pages/owner.ts)
- 요청 `{ month: "2027-01", depositor: "홍길동", prizes: "비빔밥 무료 시식권 10장, 1천원 할인권 30장" }` → `{ note }`
- 월 50,000원(설정값), 계좌 입금 확인은 관리자가 함 → 승인되면 그 달 동안: 앱 광고 노출(15분마다 돌아가며), 경품 돌림판 칸 생성, 쿠폰 사용 처리.
- 관리자 화면에 "월정액 신청" 목록(승인·거절) API: `GET /admin/plans`, `POST /admin/plans/{id}/approve|reject`. (관리자 화면은 Claude가 붙임)

## 6. 관리자 상품 사진 여러 장·상세 (src/admin/main.ts)
- `POST /admin/stores/{sid}/items` 요청에 `detail`(500자) 추가, 응답에 새 상품 `id`.
- `POST /admin/stores/{sid}/items/{iid}/photos { image }` 상품 사진 추가(최대 8장, 첫 장이 대표, 경매 사진과 같은 저장 방식·검사).
- `POST /admin/stores/{sid}/items/{iid}/meta { detail }`.
- 매장 목록 응답의 상품에 `photos: string[]`, `detail` 추가. 경매 상품 사진 여러 장은 이미 있음.

## 확인 방법
- `php -l`, 기존 `tests/ApiTest.php` 통과, 새 주소마다 테스트 1개 이상.
- 화면은 `VITE_API_MODE=http`로 빌드한 `deploy/reward-v14.zip`을 올리면 위 주소를 부릅니다.
