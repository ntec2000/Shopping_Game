# 전국 공연·행사 (준비만, 미배포)

앱 `#/events` 에서 전국 공연·축제·행사를 날짜(오늘부터 14일 + 30일 전체)·지역(17개 시도)·종류(공연 / 축제·행사)로 골라 보고,
카드를 누르면 원래 사이트(KOPIS 상세, 대한민국 구석구석 검색)로 이동한다.

## 어떻게 자동으로 바뀌나
- 서버(PHP)가 공공 Open API에서 가져와 **파일 캐시**에 저장한다. 기본 60분마다 (관리자에서 30분~하루).
- cron 없이도 동작: 캐시가 오래되면 첫 요청 하나만 새로 가져오고, 나머지는 옛 캐시를 바로 받는다.
- 한 소스가 실패해도 그 소스의 옛 데이터를 남기고 10분 뒤 다시 시도한다.
- 화면은 우리 서버(`/api/v1/events`)에서만 받는다 → CSP 그대로, 사용자 기기가 외부 API에 직접 접속하지 않음.
- 키가 없으면 `data/events-sample.json` 예시(날짜는 오늘 기준)로 동작하고, 화면에 "예시 데이터" 안내가 뜬다.

## API 키 발급 (무료, 사용자가 직접)
1. **공연 – KOPIS**: kopis.or.kr → 상단 "공연예술통합전산망 Open API" → 회원가입·로그인 → 서비스키 신청(사용 목적: 앱 안 공연 정보 안내). 받은 키를 `KG_KOPIS_KEY` 에.
2. **축제·행사 – 한국관광공사 TourAPI**: data.go.kr 로그인 → "한국관광공사_국문 관광정보 서비스_GW" 검색 → 활용신청(자동 승인) → 마이페이지의 **일반 인증키(Decoding)** 를 `KG_TOUR_KEY` 에. (Encoding 키를 넣어도 서버가 알아서 풀어 씀)
3. `/kg-api/config.php` 에 두 줄 추가 (웹 루트 밖, **반드시 /kg-api/ 폴더 안**):
   ```php
   'KG_KOPIS_KEY' => '여기에 KOPIS 키',
   'KG_TOUR_KEY'  => '여기에 TourAPI Decoding 키',
   'KG_CACHE_DIR' => '',   // 비우면 시스템 임시 폴더. 원하면 /kg-api/cache 처럼 쓰기 가능한 폴더
   ```
4. 관리자 → 기능 켜기·끄기 → "전국 공연·행사" 켜기 → 관리자 → 공연·행사 → "지금 새로고침".

## 이용조건 (게시 전 확인)
- 두 API 모두 공공데이터로 재표시 가능, **출처 표시 필수** → 화면 아래에 "출처: (재)예술경영지원센터 공연예술통합전산망(KOPIS)", "한국관광공사 TourAPI" 자동 표시.
- 포스터·사진은 **쓰지 않는다** (공연 포스터 저작권은 기획사). 글자 정보 + 원본 링크만.
- 일정이 바뀔 수 있다는 안내를 화면에 넣었다. 키 발급 때 나오는 약관(상업적 이용 범위)을 한 번 더 확인할 것.

## 파일
- 서버: `apps/api-php/src/Services/Events.php`, 라우트 `GET /v1/events?region=&kind=&from=&to=`, 관리자 `GET·POST /v1/admin/events`, `POST /v1/admin/events/refresh`
- 선택 cron: `php /kg-api/bin/events-refresh.php` (매시)
- 설정: `kg_app_config` 의 'events' 행(JSON) — **새 SQL 없음**. 기능 스위치 `features.events` 기본 꺼짐.
- 화면: `apps/game-web/src/pages/events.ts`, `src/events/events.ts`, 게임 탭 재미 메뉴의 "🎭 공연·행사" 타일
- 테스트: `php apps/api-php/tests/EventsTest.php` (18개), `apps/game-web/test/events.test.ts`

## 배포할 때 (확인 후)
- `/kg-api/` 안: `src/Services/Events.php`, `src/App.php`, `src/Services/Admin.php`, `src/Config.php`, `bin/events-refresh.php`, `data/events-sample.json`
- `/www/api/index.php` (키 3줄 읽기 추가), `/www/reward/` 화면 묶음
