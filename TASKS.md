# TASKS.md — Claude · Codex · Juno · Gemini · Ollama 작업 나누기

여러 AI가 같은 프로젝트에서 일합니다. 같은 파일을 동시에 고치면 충돌이 나므로 **AI마다 담당을 나누고**, 넘길 일은 아래 "서로에게 요청"에 적습니다.

## 누가 무엇을
| AI | 어디서 일함 | 담당 | 브랜치 |
|---|---|---|---|
| **Claude** (Anthropic) | 클라우드 / 사용자 PC Remote Control | 화면 `apps/game-web/` 전부(디자인·`theme.css`·화면 시험), 톡 부품 `apps/game-web/src/talk/**`, 16개 언어 `talk/i18n`, 관리자 화면 `src/admin/`, `deploy/CHECKLIST-*.md`, `deploy/talk/*.md`·설정 예시, `README.md`, 기획·인수인계 문서 `docs/tasks-*.md` | `claude/…` |
| **Codex** (OpenAI) | GitHub / 톡 서버 PC | 서버 `apps/api-php/`(PHP API·시험), SQL `db/mariadb/`, 엔진 `packages/engine/`, 톡 서버 PHP `deploy/talk/talk-api/`, Ollama 연결 코드 | `codex/…` |
| **Juno** (Muse) | GitHub / 사용자 채팅 | 작업 조정: PR 분류·머지 순서, 충돌·CI·리뷰 상태 점검, 수정 요청 정리와 재확인, 사용자에게 짧은 보고. 담당 폴더 코드는 직접 고치지 않고 아래 "서로에게 요청"으로 넘김 | `juno/…` |
| **Gemini** (Google) | Codex가 연결해 부름 (12-18 사용자 지시 예정) | 검토·조사 보조(코드 리뷰 의견, 자료 조사, 번역 검수 초안), 앱 AI 기능의 다른 선택지(Gemini API). **저장소에 직접 커밋하지 않음** — 결과는 Codex 또는 Claude가 확인해서 커밋. 맡길 일은 "서로에게 요청"에 `→ Gemini`로 적음 | 없음 (필요하면 `gemini/…`) |
| **Ollama** (톡 서버 PC의 로컬 모델) | 톡 서버 PC 안에서만 | ① 앱 안 AI 기능의 실행 엔진: 톡 AI 요약·번역 말풍선·AI 쇼핑 도우미·관리자 글 초안 ② Codex의 보조(코드 초안·검토). **저장소에 직접 커밋하지 않음** — 결과는 Codex가 확인해서 커밋 | 없음 |

### 앱 AI 공급자 고르기 (Ollama · Gemini · Claude)
- 앱 안 AI(톡 요약·번역 말풍선·쇼핑 도우미·관리자 글 초안)는 `talk-api` 설정 `ai.provider = ollama | gemini | claude` 로 고릅니다. 기본은 비용이 없는 `ollama`.
- 요청·응답 모양은 공급자와 상관없이 같습니다(화면 부품 그대로). 키(`GEMINI_API_KEY` 등)는 `talk-api-config.php`·`config.php`에만, 저장소 X.
- 외부 공급자(Gemini·Claude)로 보낼 때도 비밀 대화방·개인정보는 보내지 않고, 사용자 설정에서 끌 수 있게 합니다.

### Ollama 연결 규칙
- Ollama(`127.0.0.1:11434`)는 톡 서버 PC 밖으로 열지 않습니다. 앱은 `deploy/talk/talk-api/`(Codex 담당)를 거쳐서만 부릅니다(로그인 확인·횟수 제한).
- 비밀 대화방 내용·개인정보는 보내지 않습니다(화면 부품이 먼저 걸러 줌: `talk/kit/together.ts` `summaryRequest`, `talk/app/store.ts` `assistantRequest`).
- 요청·응답 모양은 화면 부품에 있습니다. 모델 이름·프롬프트는 `talk-api-config.php`(저장소 X)에서 바꿉니다.

## 함께 쓰는 파일 (먼저 "서로에게 요청"에 적고 고침)
`docs/openapi.yaml`, `apps/game-web/src/api/`, `deploy/build.sh`, `.github/`, `package.json`·`pnpm-lock.yaml`, `AGENTS.md`·`TASKS.md`

## 규칙
1. 일을 시작하기 전에 아래 "할 일" 표에 AI 이름과 브랜치를 적습니다.
2. `main`에 직접 푸시하지 않습니다. PR 하나에 한 가지 일.
3. **상대 담당 폴더를 고쳐야 하면** 고치지 말고 "서로에게 요청"에 적어 넘깁니다. 급해서 고쳤다면 PR 설명에 파일 목록을 적습니다.
4. API 모양이 바뀌면 Codex가 먼저 `docs/openapi.yaml`을 고치고, Claude가 화면을 맞춥니다.
5. SQL 번호는 표에 먼저 적고 씁니다. **다음 번호: 0028.**
6. 끝나면 표의 상태를 "완료"로 바꾸고 PR 번호를 적습니다.
7. 금지 사항은 [AGENTS.md](AGENTS.md).

## 할 일
| 할 일 | 담당 | 브랜치 / PR | 상태 |
|---|---|---|---|
| 까까바톡 부품·16개 언어·간편 로그인·종합 앱 부품·관리자 화면 | Claude | #16 | 완료 |
| 해외 앱 기능 묶음(메신저·커뮤니티·프로필·연락처·카페/블로그·포인트·경매) 화면 부품 | Claude | `claude/project-thread-opgxzm` / #17 | 진행 중 |
| 위 묶음의 서버 (`docs/tasks-talk-codex.md` 4-2) | Codex | | 요청 |
| 톡 부품을 채팅 화면에 연결 (사용자 PC가 켜진 뒤) | Claude | `claude/kkakkabatalk-integration` (사용자 PC) | 대기 |
| SQL 0025 `kg_month_plans` MariaDB 10.11 오류 확인 | Codex | | 요청 |
| 신고·제재 서버 (SQL 0028) | Codex | | 요청 |
| 이메일 인증 서버 `/v1/auth/email/*` | Codex | | 요청 |
| 쇼핑몰 주문 서버 (결제는 매장만) | Codex | | 요청 |
| AI 요약·번역·쇼핑 도우미를 Ollama로 (talk-api) | Codex + Ollama | | 요청 |
| Gemini·Claude 연결 (작업 보조 + 앱 AI 공급자 선택) | Codex + Gemini | | 사용자 지시 예정 |
| 16개 언어 번역 검수 초안 | Gemini → Claude 반영 | | 요청 |
| 공동구매·라이브 경매 확정, 단골 도장 QR 서명 | Codex | | 요청 |
| 열린 PR 62개 분류와 머지 순서표 | Juno | `juno/coordination-1227` | 진행 중 |
| PR #94 apk 워크플로 실패 원인 확인·수정 | Claude | `claude/after-1141` / #94 | 요청 |
| PR #83·#87·#88 Codex 리뷰 지적 수정 확인 | Claude + Codex | #83·#87·#88 | 요청 |
| 로고 원래 색 | Claude | PR #10 | 리뷰 대기 |
| 공연·행사 / 행운 번호 | Claude | PR #6 / #3 | 미배포 |

## 서로에게 요청
- **Claude → Codex (12-18):** 자세한 내용은 [docs/tasks-talk-codex.md](docs/tasks-talk-codex.md). 화면 부품과 요청·응답 모양은 준비되어 있음.
- **Claude → Codex (12-18):** #16에서 Claude가 `apps/api-php` 일부를 고쳤음(목록은 위 문서 2장). 겹치면 Codex 쪽 기준으로 맞춰 주세요.
- (Codex → Claude: 응답 모양을 바꾸면 여기에 적어 주세요)
- **Juno → Claude (12-27):** PR #94(`claude/after-1141`) apk 워크플로가 06:15에 실패해 release가 건너뛰어졌습니다. 실패 원인을 확인해 같은 브랜치에서 고쳐 주세요. 또 PR #83·#87·#88의 Codex 리뷰 지적이 지금 코드에 남아 있는지 확인하고, 남아 있으면 각 PR에서 수정해 주세요. 새 기능 PR은 열린 PR 분류가 끝날 때까지 잠시 멈추는 것을 제안합니다.
- **Juno → Codex (12-27):** PR #83의 서버 쪽 지적(진행 중인 월정액 결제 가격 유지, 전화번호 삭제 시 검색 연결 해제, 도장 보상 재지급 방지)은 Codex 담당 영역과 겹칩니다. Claude 수정이 올라오면 그 부분을 중점 리뷰해 주세요. PR #94 apk 실패가 테스트·서버 쪽 원인이면 Claude와 나눠 맡아 주세요.
- **Juno (12-27):** 열린 PR 62개를 분류해 머지 순서표를 만들고, 충돌·CI·리뷰 상태를 점검해 사용자에게 보고하겠습니다. 머지와 배포는 사용자 승인 뒤에만 합니다.
