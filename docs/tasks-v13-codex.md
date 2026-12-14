# v13 서버 작업 (Codex 담당)

화면(apps/game-web)은 Claude가 v13에서 끝냈습니다. 아래 서버 작업이 들어가면 예시 값이 실제 값으로 바뀝니다.
담당 폴더 규칙은 TASKS.md(PR #11)를 따릅니다: `apps/api-php/`, `db/mariadb/`는 Codex, 화면은 Claude.
화면 쪽 응답 모양은 이미 정해져 있으니 **아래 JSON 모양을 그대로** 맞춰 주세요 (화면 코드: 괄호 안 파일).
브랜치는 `codex/v13-server`, SQL 번호는 0023부터.

## 1. 닉네임 — `POST /v1/me/nickname` (src/ui/nick.ts)
- 요청 `{ "nickname": "행운여우" }` → 응답 `{ "nickname": "행운여우" }`
- 규칙: 2~10자 `^[가-힣A-Za-z0-9_]+$`, 금칙어(관리자·운영자·까까바·욕설), 대소문자 무시 중복 금지, 바꾸기는 7일에 한 번.
- 오류: 중복 `409 NICK_TAKEN`, 규칙 위반 `422 NICK_INVALID`, 7일 안 `429 NICK_COOLDOWN`.
- SQL `0023_nickname.sql`: 회원 표(kg_members 등 회원 행이 있는 kg_ 표)에 `nickname VARCHAR(20) NULL`, `nickname_at DATETIME NULL`, 유니크 인덱스(`nickname`). 코바지갑(kova_*) 표는 건드리지 않음.
- `GET /v1/summary`(또는 `/v1/me`)에 `nickname` 필드 추가.

## 2. 랭킹에 닉네임 — `GET /v1/ranking` (src/pages/extras.ts)
- `top[].name`: 닉네임이 있으면 닉네임, 없으면 지금처럼 가린 아이디. 응답 모양은 그대로.

## 3. 실시간 입찰 — `GET /v1/bid/rooms`, `POST /v1/bid/{id}` (src/pages/bid.ts, 규칙 예시: src/api/bid-mock.ts)
- 회차: 5분, 동시에 3방. 상품은 관리자 경매 상품에서 고름(사진 `img` 선택).
- 입찰은 **무료**(포인트를 쓰지 않음). 낙찰자는 `winPoints`(기본 300P)를 `auction` 분류로 받음. 실제 결제·배송 없음.
- 최소 입찰가 = 현재가 + `step`, `step` 단위만. 이미 최고 입찰자면 `409 BID_LEADING`, 낮으면 `409 BID_LOW`, 단위 틀리면 `409 BID_STEP`, 끝났으면 `409 BID_ENDED`.
- 막판 연장: 마감 30초 안 입찰이면 마감을 지금+30초로.
- 자동 입찰: `{ "max": 9000 }`이면 남이 부를 때마다 한 단위 위로 대신 입찰(최대가까지). `{ "max": null }`은 끔.
- 관심: `{ "watch": true|false }` → `watching` 반영, `watchers`는 관심 수 + 보는 사람 수.
- 응답 모양 (`GET`은 `{ now, rooms: BidRoom[] }`, `POST`는 `BidRoom` 하나):
```json
{ "id": "b0-1797300000", "item": { "name": "제철 딸기 1kg", "emoji": "🍓", "img": null },
  "startPrice": 3000, "step": 100, "top": 3400, "leader": "행운여우", "leaderMe": false,
  "startsAt": "…", "endsAt": "…", "status": "live", "watchers": 21, "myMax": null, "watching": false, "winPoints": 300,
  "bids": [{ "nick": "행운여우", "amount": 3400, "at": "…", "me": false, "auto": false }] }
```
- 닉네임이 없는 회원은 입찰 불가 `403 NICK_REQUIRED` (화면이 닉네임 카드를 먼저 보여 줌).
- SQL `0024_bid.sql`: `kg_bid_rounds(id, item_id, start_price, step, starts_at, ends_at, status, winner_member_id, win_price)`, `kg_bids(id, round_id, member_id, amount, auto, created_at)`, `kg_bid_watch(round_id, member_id)`, `kg_bid_proxy(round_id, member_id, max_amount)`. 같은 회차 입찰은 `SELECT … FOR UPDATE`로 순서 보장.
- 기능 스위치 `features.bid` (기본 켬). 꺼지면 `403 FEATURE_OFF` → 화면은 "곧 열려요" 안내를 보여 줌.
- 1초에 2번 넘는 입찰은 `429`.

## 4. 맨 위 실시간 줄 — `GET /v1/feed/live` (src/ui/livebar.ts, 예시: src/api/live-feed-sample.ts)
```json
{ "updatedAt": "…",
  "news": [{ "title": "…", "url": "https://…", "source": "연합뉴스", "at": "…" }],
  "weather": { "city": "서울", "temp": 3, "sky": "sun|cloud|rain|snow", "text": "맑음", "pm10": 18, "pm10Grade": "좋음" },
  "shows": { "count": 142, "items": [{ "title": "…", "place": "…", "url": "#/events" }] } }
```
- **뉴스: 제목·출처·원문 링크만**(본문·사진 저장 금지). 추천 출처: 네이버 검색 API 뉴스(`openapi.naver.com/v1/search/news.json`, 무료 하루 25,000회, 키 `KG_NAVER_ID`/`KG_NAVER_SECRET`), 검색어 "생활 경제", "날씨", "지역 축제" 등 3~4개, 최신순 10건, `<b>` 태그 제거, 중복 제목 제거. 언론사 RSS를 다시 배포하는 방식은 쓰지 않음.
- 날씨: 기상청 초단기실황(공공데이터포털 `VilageFcstInfoService_2.0/getUltraSrtNcst`, 서울 nx=60 ny=127) + 에어코리아 실시간 측정(`ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty`, 측정소 "중구"). 키 `KG_DATA_GO_KEY`.
- 공연: 이미 있는 KOPIS 캐시(`/v1/events`)에서 이번 주 건수와 4건.
- 캐시: 뉴스 10분, 날씨 30분, 공연 6시간 (kg_app_config 또는 파일 캐시). 바깥 API가 실패하면 마지막 캐시를 돌려줌, 아무것도 없으면 해당 칸 `null`.
- 키가 비어 있으면 그 칸만 `null` (화면은 칩을 숨김).

## 5. 로또 지난 당첨번호 — `GET /v1/lotto/draws` (이미 있음, 확인만)
- 동행복권 사이트가 개편돼 `common.do?method=getLottoNumber&drwNo=` 주소가 바뀌었을 수 있음. 서버에서 한 번 호출해 보고, 안 되면 새 공개 주소로 바꾸거나 관리자 "로또 당첨 번호" 붙여 넣기를 씀. 응답 모양은 그대로 `[회차, 날짜, n1..n6, 보너스]`.
- 1회차부터 전체(약 1,200회)를 한 번 모아 두면 화면의 분석(출현 지도·궁합수·역대 등수 확인)이 실제 값으로 나옴.

## 6. 문구
- PHP 쪽 사용자에게 보이는 문구에서 "가상"이라는 말 빼기 (예: "가상 매장" → "동네 매장"). 주석은 그대로 둬도 됨.

## 완료 확인
- `apps/api-php/tests` 에 위 오류 코드·막판 연장·자동 입찰 테스트 추가.
- `docs/openapi.yaml`에 4개 경로 추가 (함께 쓰는 파일이라 PR 설명에 적기).
