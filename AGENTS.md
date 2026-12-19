# AGENTS.md — 이 저장소에서 일하는 AI(Claude·Codex·Gemini·Ollama) 공통 규칙

까까바 흥정 게임쇼핑 + 까까바톡: 게임으로 포인트를 모아 동네 매장 할인권으로 바꾸는 웹 앱(PWA)과,
톡(Matrix 메신저)·게임·쇼핑·경매·흥정을 합친 종합 커뮤니티 앱.
사용자는 한국어를 씁니다. 커밋 메시지·PR 설명·주석은 한국어로, 짧고 쉽게 씁니다.
작업을 나누는 방법과 할 일 목록은 [TASKS.md](TASKS.md)를 봅니다.

## 저장소 구조
| 폴더 | 내용 |
|---|---|
| `apps/game-web/` | 화면. TypeScript 5.9 + Vite 8, 프레임워크 없음(`h()`로 DOM 구성). 기본은 기기 안 mock API, `VITE_API_MODE=http`면 서버 연결 |
| `apps/game-web/src/api/` | 화면 쪽 API 클라이언트(mock·http). 서버 응답 모양이 바뀌면 같이 맞춤 |
| `apps/api-php/` | PHP 8.4 API (`/v1/*`, `/v1/admin/*`, `/v1/owner/*`). 외부 라이브러리 0개 |
| `packages/engine/` | 경매 규칙 순수 함수(bigint 정수). PHP 쪽 `Engine.php`와 같은 규칙 |
| `apps/game-web/src/talk/` | 까까바톡 부품: `kit`(대화 기능), `p2p`(파일 P2P), `i18n`(16개 언어), `app`(캘린더·동네·중고·쇼핑몰·안전 제한 등) |
| `db/mariadb/` | MariaDB 10.6 SQL. 번호 순서대로 실행(현재 마지막 0027, 다음 0028) |
| `deploy/talk/` | 톡 서버 PC용 설정 예시·PHP(`talk-api/`)·`SERVER-TODO.md`(사용자가 실행) |
| `deploy/` | 배포 묶음 스크립트(`build.sh`)·버전별 체크리스트 |
| `docs/` | 기획서, 결정 기록(`decisions.md`), ADR, `openapi.yaml`(API 계약) |

## 명령
```bash
pnpm install --frozen-lockfile
pnpm --filter @shopping-game/game-web dev        # 화면 개발 서버 :5173
cd apps/game-web && npx tsc --noEmit && node --test test/*.test.ts   # 화면 타입·테스트
pnpm test                                        # 엔진·화면 규칙 테스트 전체
find apps/api-php -name '*.php' -print0 | xargs -0 -n1 php -l   # PHP 문법
php apps/api-php/tests/EngineTest.php            # PHP 엔진 테스트
bash apps/api-php/tests/run-api.sh               # API 통합 테스트(로컬 MariaDB root 필요)
bash deploy/build.sh                             # out/kkakkaba-reward-날짜.zip
```
PR을 올리기 전에 고친 쪽의 테스트를 돌립니다. GitHub Actions(`.github/workflows/`)가 같은 검사를 합니다.
첫 화면 JS(gzip)는 70KB 이하여야 합니다.

## 코드 규칙
- 화면: `innerHTML` 금지, `style` 속성 대신 CSSOM(CSP `style-src 'self'`). 색은 `theme.css` 변수 사용.
- 서버 판정·서버 적립: 포인트·보상은 서버가 계산합니다. 화면 값을 믿지 않습니다.
- 모든 POST는 `Idempotency-Key`를 받습니다. SQL은 PDO 준비문만 씁니다.
- 새 DB 변경은 `db/mariadb/`에 다음 번호 파일로 추가합니다. 이미 있는 번호 파일은 고치지 않습니다.
- API 모양을 바꾸면 `docs/openapi.yaml`과 `apps/game-web/src/api/`도 같이 맞춥니다.
- 비밀값(DB 비밀번호, API 키)은 커밋하지 않습니다. `config.example.php`, `.env.example`만 둡니다.
- 복잡한 것보다 간단한 것. 필요 없는 의존성을 추가하지 않습니다.

## 금지 사항
- **`kova_*` 표(까까바 코바지갑)는 읽기·쓰기·변경 모두 하지 않습니다.** 우리 표는 `kg_*`만 씁니다.
- **현금화 기능 금지:** 포인트를 현금·상품권·계좌로 바꾸는 기능, 유료 입찰권, 실결제 경매.
- **확률형(사행성) 기능 금지:** 돈이나 포인트를 걸고 무작위로 보상받는 구조, 유료 뽑기, 게임 경품.
  (이미 있는 룰렛 등은 무료·고정 상한이며, 이 성격을 바꾸지 않습니다.)
- **다른 사이트 상품 사진 금지:** 직접 만든 일러스트나 자유 라이선스(위키미디어 등, 출처 표시) 사진만.
- 구인처럼 법적 검토가 필요한 기능은 사용자 확인 없이 만들지 않습니다.
- 커뮤니티(동네 소식판·중고 거래·밴드식 모임)는 12-18 사용자가 넣기로 함: 안전 제한(`talk/app/safety.ts`: 나이·신고·도배·개인정보 가리기·금지 품목·내기 금지)을 반드시 거칩니다.
- 공동구매·회비·중고 거래의 돈은 앱이 받지 않습니다. 쇼핑몰 결제는 PG 계약 전까지 매장 결제(픽업)만.

## 배포
- 서버(kkakkaba.com) 반영은 **사용자가 FTP로 직접** 합니다. 톡 서버 PC 명령도 사용자가 `deploy/talk/SERVER-TODO.md` 순서로 실행합니다.
- AI는 서버에 접속하거나 배포하지 않습니다(사용자가 Remote Control로 맡긴 경우만 예외).
- AI는 배포 묶음(zip)과 체크리스트(`deploy/CHECKLIST-*.md`)까지만 만듭니다.
- `main`에 직접 푸시하지 않습니다. 작업 브랜치를 만들고 PR로 올립니다.
