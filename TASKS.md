# TASKS.md — Claude와 Codex 작업 나누기

두 AI가 같은 저장소에서 일합니다. 같은 파일을 동시에 고치면 충돌이 나므로 **폴더 단위로 담당**을 나눕니다.

## 담당 폴더
| 담당 | 폴더 |
|---|---|
| **Claude** | `apps/game-web/` (화면·디자인·`theme.css`·화면 테스트), `deploy/CHECKLIST-*.md`, `README.md` |
| **Codex** | `apps/api-php/` (PHP API·테스트), `db/mariadb/` (SQL), `packages/engine/` |
| **함께 (먼저 말하고 고침)** | `docs/openapi.yaml`, `apps/game-web/src/api/`, `deploy/build.sh`, `.github/`, `package.json`·`pnpm-lock.yaml` |

## 규칙
1. 일을 시작하기 전에 아래 표에 내 이름(Claude/Codex)과 브랜치를 적습니다.
2. 브랜치 이름: Claude는 `claude/…`, Codex는 `codex/…`. `main`에 직접 푸시하지 않습니다.
3. **같은 파일을 동시에 고치지 않습니다.** 상대 담당 폴더를 고쳐야 하면 TASKS.md에 요청을 적고 넘깁니다.
4. API 모양이 바뀌면 Codex가 먼저 `docs/openapi.yaml`을 고친 PR을 올리고, Claude가 화면을 맞춥니다.
5. SQL 번호는 겹치지 않게, 새 번호를 쓰기 전에 표에 적어 둡니다(다음 번호: 0023).
6. PR 하나에 한 가지 일. 끝나면 표의 상태를 "완료"로 바꿉니다.
7. 금지 사항은 [AGENTS.md](AGENTS.md)를 따릅니다.

## 할 일
| 할 일 | 담당 | 브랜치 / PR | 상태 |
|---|---|---|---|
| 흰 배경 디자인 개편 (사용자가 색 조합 고르는 중) | Claude | 디자인 스레드 | 진행 중 |
| 로고 원래 색으로 보이게 | Claude | PR #10 | 리뷰 대기 |
| 전국 공연·행사 정보 (공공데이터 캐시) | Claude | PR #6 | 미배포 |
| 행운 번호 뽑기 (재미용) | Claude | PR #3 | 미배포 |
| (새 서버 작업은 여기에 추가) | Codex | | |

## 서로에게 요청
- (예: "Codex → Claude: /v1/xxx 응답에 `field` 추가했음, 화면 반영 부탁")
