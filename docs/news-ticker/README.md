# 한 줄 뉴스 티커 (준비안, 미배포)

화면 위에 실시간·긴급 소식을 한 줄로 흘려 보여 주는 부품. 리워드 앱(홍보 문구 아래)과 다른 페이지(삽입 코드) 둘 다 같은 코드를 씁니다.

## 어떻게 동작하나
- 화면 → 우리 서버 `GET /api/v1/news` 만 부름 (CSP `connect-src 'self'` 그대로).
- 서버(PHP, `apps/api-php/src/Services/News.php`)가 외부 소스를 **5분에 한 번만** 가져와 파일 캐시. 외부가 죽으면 마지막 결과를 최대 1시간 사용.
- 보여 주는 것: **제목 + 출처 이름 + 원문 링크**만. 본문·사진 복제 없음. 링크는 https만, 새 창.
- 관리자: `기능 켜기·끄기 > 한 줄 뉴스` 로 켜고 끔(**기본 꺼짐**). `한 줄 뉴스` 메뉴에서 긴급 공지(최대 5줄, 끝나는 시각), 소스(최대 6개, 분야 지정), 속도·개수 설정, "미리 가져오기"로 소스 확인.
- 분야: 종합·경제·연예·스포츠·생활 (+긴급). `?cat=entertainment` 처럼 한 분야만, 공지·속보는 어느 분야에도 함께 나옴.
- 접근성: 일시정지 버튼, 마우스·포커스 시 멈춤, "움직임 줄이기"면 5초마다 한 건씩, 화면 읽기용 목록 따로.
- 설정 저장은 `kg_app_config` 의 `news` 행 → **새 SQL 필요 없음**.

## 소스 조사 결과 (2026-12-12)
| 소스 | 무료 | 앱에 다시 보여 주기 | 메모 |
|---|---|---|---|
| 언론사 RSS (경향·뉴시스 등, 신문협회 이용규칙) | O | **X (허락 필요)** | "개인 구독용, 제3자 재RSS 금지" 명시. 제목 링크 모음도 상업 이용 시 손해배상 위험 문구 있음 → 제휴(이용 허락) 받은 주소만 넣기 |
| 연합뉴스 RSS | O | X (허락 필요) | 같은 규칙. 콘텐츠 제휴는 유료 |
| 정책브리핑(korea.kr) RSS | - | - | **2026-07-01 RSS 중단** |
| 네이버 검색 API(뉴스) | O (하루 25,000회) | △ 약관 확인 필요 | 제목·원문 링크 제공. 키 발급 후 `KG_NAVER_ID/SECRET`. 연예·경제 등은 검색어로 분야 구성 (예: "연예", "속보") |
| 관리자 직접 공지 | O | O | 긴급 공지·이벤트. 지금 바로 합법 |
| 행안부 긴급재난문자(재난안전데이터 공유플랫폼) | O(키) | O(공공, 확인 필요) | 정식 연결은 다음 단계 후보 |

추천: 1) 관리자 공지로 시작 → 2) 네이버 검색 API 약관 확인 뒤 키 연결 → 3) 언론사 제휴가 생기면 RSS 추가.

## 다른 페이지에 넣기
```html
<div data-kg-news></div>
<script src="https://kkakkaba.com/reward/news-ticker.js" defer></script>
```
- `data-label="속보"` 이름표, `data-cat="entertainment"` 한 분야, `data-tabs` 분야 탭, `data-api="/api"` API 위치.
- 색: CSS 변수 `--kg-news-bg`, `--kg-news-fg`, `--kg-news-tag-bg`, `--kg-news-tag-fg`, `--kg-news-urgent`, `--kg-news-h` … (`embed-example.css` 참고)
- 그림자 DOM이라 페이지 CSS와 섞이지 않고, 인라인 스타일 없이 동작(CSP style-src 'self' 확인).

## 배포 시 (확인 후)
1. `/kg-api/src` 에 `News.php` + 바뀐 `App.php`·`Admin.php`·`Config.php`, `/www/api/index.php`.
2. `/www/reward/` 에 새 빌드(`news-ticker.js` 포함).
3. 선택: `config.php` 에 `KG_NAVER_ID`, `KG_NAVER_SECRET`, `KG_CACHE_DIR`. 서버 PHP에 curl 확장 필요.
4. 관리자에서 켜기.
