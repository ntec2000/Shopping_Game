# 한 줄 공지 티커 (준비안, 미배포)

화면 위에 긴급 공지·소식을 한 줄로 흘려 보여 주는 부품. 리워드 앱(홍보 문구 바로 아래)과 다른 페이지(삽입 코드)가 같은 코드를 씁니다.
2026-12-12 사용자 결정: **간단한 기능만** → 관리자가 직접 쓰는 공지만. 외부 뉴스 연동은 보류.

## 동작
- 관리자: `기능 켜기·끄기 > 한 줄 공지` 로 켜고 끔(**기본 꺼짐**). `한 줄 공지` 메뉴에서 공지 5줄(문구 80자, 링크, 끝나는 때, 긴급 표시)과 속도.
- 서버 `GET /api/v1/news` → `{on, speed, items:[{title, href, urgent}]}`. 긴급이 먼저, 끝난 공지는 자동으로 빠짐. 링크는 `#/` 앱 주소나 https만.
- 앱: 홍보 문구 아래 얇은 줄(홍보 문구와 겹치지 않음). 공지가 없거나 꺼지면 자리도 차지하지 않음.
- 접근성: 일시정지 버튼, 마우스·포커스 시 멈춤, "움직임 줄이기"면 5초마다 한 건씩.
- 설정은 `kg_app_config` 의 `news` 행 → **새 SQL 필요 없음**.

## 다른 페이지에 넣기
```html
<div data-kg-news></div>
<script src="https://kkakkaba.com/reward/news-ticker.js" defer></script>
```
- `data-label="속보"` 이름표 바꾸기, `data-api="/api"` API 위치.
- 색: CSS 변수 `--kg-news-bg`, `--kg-news-fg`, `--kg-news-tag-bg`, `--kg-news-tag-fg`, `--kg-news-urgent`, `--kg-news-h` (`embed-example.css` 참고).
- 그림자 DOM이라 페이지 CSS와 섞이지 않고, 인라인 스타일 없이 동작(CSP style-src 'self' 확인).

## 보류: 외부 뉴스 연동 (조사 메모)
- 언론사 RSS(신문협회 이용규칙)는 "개인 구독용, 제3자 재RSS 금지" → 제휴 없이 앱에 다시 보여 주면 안 됨. 연합뉴스도 같음.
- 정책브리핑(korea.kr) RSS는 2026-07-01 중단.
- 나중에 한다면: 네이버 검색 API(뉴스, 하루 25,000회 무료, 약관 확인 필요) 또는 제휴 언론사 RSS를 서버가 5분 캐시해서 같은 `/v1/news`로 내보내면 화면 코드는 그대로.

## 배포 시 (확인 후)
1. `/kg-api/src` 에 `Services/News.php` + 바뀐 `App.php`·`Services/Admin.php`·`Config.php`.
2. `/www/reward/` 에 새 빌드(`news-ticker.js` 포함).
3. 관리자에서 공지 쓰고 켜기.
