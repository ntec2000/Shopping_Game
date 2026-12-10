# 까까바 쇼핑 게임 · 리워드

까까바 앱에 붙일 리워드 센터(출석, 20분 타이머, 영상 시청, 예약, 초대)와 경매 할인 게임 "게임 쇼핑 라이트"의 모노레포입니다.

> **현재 상태 (2026-12-10)**: 게임 엔진, 화면, PHP API가 동작합니다. PHP API는 로컬 MariaDB에서 테스트를 통과했지만 **kkakkaba.com에는 아직 배포·연결하지 않았습니다.** 화면은 기본적으로 브라우저 안 mock으로 돌고, 실제 포인트·할인권은 지급되지 않습니다.

## 바로 보기
```bash
pnpm install
pnpm --filter @shopping-game/game-web dev     # http://localhost:5173 (모바일 화면 크기로 보세요)
pnpm test                                     # 엔진 13개 + 영상 구간 3개 테스트
pnpm --filter @shopping-game/engine simulate  # 10조합 × 20만 회 시뮬레이션
pnpm test:api                                 # PHP 엔진 309개 + API 통합·동시성 50개 + 로그인 9개 (로컬 MariaDB 필요)
```

## 구조
```
apps/game-web/      까까바 앱 WebView용 화면 (Vite + TS, 런타임 의존 0개, mock API 기본)
  src/api/          계약 타입, mock 서버, kkakkaba.com용 HTTP 클라이언트
  src/pages/        리워드 홈, 경매 목록·플레이, 영상 피드, 교환, 내역
apps/api-php/       kkakkaba.com용 PHP 8.4 API (의존성 0개, MariaDB, 엔진 PHP 이식)
packages/engine/    경매 규칙 순수 함수 (bigint 정수, CSPRNG 주입) + 시뮬레이터
packages/rewards/   (이후) 서버 리워드 도메인
apps/api, apps/mobile  만들지 않음 (서버는 PHP, 화면은 WebView로 결정. ADR 0006)
db/mariadb/         MariaDB 스키마 (로컬 10.11에서 실행·테스트, 운영 10.6 미적용)
docs/               가정, 승인 항목, ADR, OpenAPI, 연동 가이드, 시뮬레이션, 추가 제안
```

## 화면
| 경로 | 내용 |
|---|---|
| `#/` | 포인트 지갑, 오늘의 미션: 오늘의 경매, 7일 출석, 20분 타임 혜택, 영상 시청(마일스톤), 오늘 예약·내일 받기, 초대 코드 |
| `#/game`, `#/game/:id` | 경매 상품, 입찰가 정하기, 할인 요청(쿨다운), 아이템 3종, 낙찰·아웃 결과, 깎은 기록 |
| `#/videos` | 9:16 세로 피드, 스와이프, 재생/정지·음소거·자막·신고, 60초 적립 링 (영상은 mock) |
| `#/exchange`, `#/history` | 할인권 교환, 포인트 내역과 이용 조건 |

디자인: 까까바 로고의 보라(#7950EA)·민트(#30D1B4)와 둥근 굵은 획을 진행 바·가격 레일·지갑 장식에 썼습니다. TikTok 화면은 정보 구조만 참고했고 로고·캐릭터·그래픽은 쓰지 않았습니다.

## 선택한 버전 (2026-12-10)
Node.js 22 이상(권장 26 LTS), pnpm 10, TypeScript 5.9.3, Vite 8.4.2, pretendard(글꼴 자체 호스팅). 이유는 [ADR 0001](docs/adr/0001-monorepo-and-stack.md).

## 보안 점검 (화면)
- 서버 데이터는 모두 `textContent`로 출력, `innerHTML`·`eval` 없음, 문자열 `on*` 속성 차단
- CSP: 외부 스크립트·스타일·글꼴 없음, `connect-src`는 kkakkaba.com만
- 토큰은 앱 브리지에서 메모리로만 받음 (URL·localStorage 금지), 모든 POST에 Idempotency-Key
- 난수·가격·쿨다운·판정·적립은 서버 권위 (mock도 같은 순서로 흉내), 화면은 서버 값만 표시
- `pnpm audit`: 알려진 취약점 0건
- 서버 쪽 점검(인증, IDOR, rate limit)은 API 구현 때 진행

## 문서
[가정](docs/assumptions.md) · [승인 필요 항목](docs/approvals.md) · [ADR](docs/adr/README.md) · [OpenAPI](docs/openapi.yaml) · [앱 연동 가이드](docs/integration.md) · [PHP 배포 가이드](docs/deploy-php.md) · [결정 기록](docs/decisions.md) · [시뮬레이션 결과](docs/simulation-results.md) · [추가 제안·개선 방향](docs/improvements.md) · [스킬 보고](docs/skill-report.md)
