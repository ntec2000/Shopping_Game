# 광고 배너 관리: 서버에 더할 것 (Codex)

화면은 먼저 만들어 두었다. 아래가 서버에 없으면 새 칸은 보이지 않고 지금처럼 동작한다.
표와 규칙은 지금 있는 것(`kg_ads`, `kg_ad_slots`, `Stats`)을 이어 쓴다. 바깥 광고 서버는 설치하지 않는다.

## 이미 있어서 그대로 쓰는 것
- 관리자 배너의 시작·끝·순서·켜기(`kg_ads`), 가게 광고 자리 예약과 승인(`adslots`), 대상과 사람 수 한도(`adtarget`), 키워드 광고(`chatads`), 광고별 통계(`stats`)
- 광고 보기 포인트: 10초(광고줄), 같은 광고는 하루 한 번. 바꾸지 않는다. 배너를 보거나 누른 것으로는 포인트를 주지 않는다
- 광고비 충전·차감(`adcpc`, `pay`)은 결제 계약 전이라 꺼 둔다

## 1. SQL (다음 빈 번호)
```sql
ALTER TABLE kg_ads
  ADD COLUMN IF NOT EXISTS per_day  TINYINT UNSIGNED NULL,  -- 한 사람에게 하루에 보일 횟수. NULL이면 제한 없음
  ADD COLUMN IF NOT EXISTS max_show INT UNSIGNED NULL;      -- 전체 노출 한도. NULL이면 제한 없음
```

## 2. 관리자 `GET·POST /v1/admin/ads` (`Admin.php`)
- GET: `{ caps: true, ads: [...] }`. 줄마다 `per_day`, `max_show`, `show_n`, `click_n`을 더한다. `show_n`·`click_n`은 `kg_stat_n`에서 `sc('ad', 'b-' + id)`의 `show`·`click` 합계
- POST: `perDay`(정수 1~100 또는 null), `maxShow`(정수 1~100000000 또는 null). `caps: true`일 때만 화면이 보낸다
- `saveAd`가 `REPLACE`라서 새 칸을 빼고 저장하면 값이 지워진다. 두 칸도 함께 적는다

## 3. 공개 목록 `GET /v1/ads` (`Ads::list`)
- `per_day`가 있으면 `perDay`(정수)로 보낸다. 하루 횟수는 회원 기기가 세고, 서버로 보내지 않는다
- `stats`가 켜져 있으면 `kg_ads`에서 온 배너에 `track: true`를 붙인다. 없으면 앱은 배너 노출을 보내지 않는다
- 노출 합계가 `max_show`에 닿은 배너는 뺀다. 60초 캐시라 조금 넘을 수 있다
- 칸이 아직 없을 때(SQL 전)도 지금 목록이 그대로 나와야 한다

## 4. 통계 `POST /v1/stats/seen` (`Stats.php`)
- 앱이 `{k:'ad', s:'b-<배너 id>', w:'show'|'click'}`를 보낸다
- `countable`: `b-[\w-]{1,40}`이면 지금 나가는 `kg_ads`(켜짐, 기간 안)일 때만 센다. 주인이 없으므로 `guest` 확인은 건너뛴다
- 하루에 한 사람 한 번, 누가 봤는지 남기지 않는 규칙은 그대로
- `GET /v1/stats?kind=ad&scope=b-…`는 가게 주인에게 열지 않는다(관리자 목록에서만 합계)

## 5. 있으면 좋은 것
- `POST /v1/mall/ads/slots`가 `days: [..]`(4일까지)를 한 번에 받기. 지금은 앱이 하루씩 보내고, 자리가 찬 날은 건너뛴다
- `GET /v1/mall/ads/slots`의 `perPerson`: 가게 광고의 한 사람 하루 횟수(지금은 앱에 5로 정함)

## 시험할 것
- 칸이 없을 때 목록이 그대로인지, `REPLACE` 저장 뒤 두 값이 남는지
- `max_show`에 닿으면 목록에서 빠지는지, 끝난 배너와 없는 배너의 노출은 세지 않는지
- 같은 사람이 같은 날 두 번 보내도 한 번만 세는지
