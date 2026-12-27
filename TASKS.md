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
5. SQL 번호는 표에 먼저 적고 씁니다. 다음 번호는 서버 가지 `claude/referral-adline-server`의 `docs/HANDOFF-codex.md`에서 확인합니다(12-25 기준 0090).
6. 한 PC에서 Claude가 Codex에 맡길 때(12-19부터): 저장소를 따로 복제한 폴더에서 `codex exec --sandbox workspace-write`로 부릅니다. 맡기는 글에는 고칠 폴더, 하면 안 되는 것, 끝난 기준을 적습니다.
   - 적용할 스킬도 함께 적습니다: 서버는 `php-pro`·`api-security-best-practices`, 화면은 `frontend-ui-engineering`, 공통은 `ponytail`(가장 작은 완전한 변경).
   - 만든 쪽이 아닌 AI가 검수하고, 실제 DB 시험까지 통과한 뒤에 **합칩니다**(커밋과 PR은 검수 전에 해도 됩니다). 검수는 작업마다 최대 2번, 서로를 계속 부르지 않습니다. 순서와 기준은 [docs/검수_흐름.md](docs/검수_흐름.md).
7. 끝나면 표의 상태를 "완료"로 바꾸고 PR 번호를 적습니다.
8. 금지 사항은 [AGENTS.md](AGENTS.md).

## 할 일
| 할 일 | 담당 | 브랜치 / PR | 상태 |
|---|---|---|---|
| 까까바톡 부품·16개 언어·간편 로그인·종합 앱 부품·관리자 화면 | Claude | #16 | 완료 |
| 해외 앱 기능 묶음(메신저·커뮤니티·프로필·연락처·카페/블로그·포인트·경매) 화면 부품 | Claude | `claude/project-thread-opgxzm` / #17 | 완료(main 머지, 12-27) |
| 위 묶음의 서버 (`docs/tasks-talk-codex.md` 4-2) | Codex | | 요청 |
| 전체 메뉴 3단 분류(대·중·소)·3D 그림·넘겨 보는 광고 배너·목록 사이 광고 (v16, #19 포함) | Claude | `claude/project-thread-f5c0ym` / #18 | 리뷰 대기 |
| 첫 화면 JS 줄이기(mock API 나중에 불러오기, 70KB 이하) | Claude | `claude/project-thread-l6rxb6` | 초안 PR |
| 톡 부품을 채팅 화면에 연결 | Claude | `claude/complete` | 완료 (12-19) |
| SQL 0025 `kg_month_plans` MariaDB 10.11 오류 확인 | Codex (검토 Claude) | `claude/talk-wire` | 고침 (12-19) |
| 첨부 원본 삭제: 올린 사람 확인 | Codex (검토 Claude) | `claude/talk-wire` | 고침 (12-19), 실제 Synapse 시험 전 |
| 추천 카드 목록·집계, 포인트 봉투 서버 (SQL 0028) | Codex (검토 Claude) | `claude/talk-wire` | DB 시험 통과 (12-19), 봉투는 법률 확인 전 꺼 둠 |
| 신고·제재 서버 (SQL 0029) | Codex (검토 Claude) | `claude/talk-wire` | DB 시험 통과 (12-19). 톡 서버 쪽 통로(`talk-admin.php`)도 만듦, 실제 Synapse 시험 전 |
| 이메일 인증 서버 `/v1/auth/email/*` | Codex | | 요청 |
| 쇼핑몰 주문 서버 (결제는 매장만, SQL 0030) | Codex (화면·검토 Claude) | `claude/complete` | DB 시험 통과 (12-19), 스위치 `mall` 꺼 둠 |
| 이색 경매 (SQL 0031) / 오늘의 목표·함께 모으기·상품 담기 (SQL 0032) | Codex (검토 Claude) | `claude/complete` | 스위치 `auction2`·`goals` 꺼 둠 |
| 모임 가입 승인 서버 (`Community*.php`, 합칠 때 SQL **0033**) | Codex (화면은 서버가 끝난 뒤 Claude) | `codex/kkakkabatalk-next` | 서버 진행 중 |
| 종단간 암호화, 푸시, 실제 Synapse 확인, 첨부 원본 삭제 | Codex | `codex/kkakkabatalk-next` | 진행 중. Claude는 만들지 않고 검토·합치기만 |
| 톡 대화방 도구·커뮤니티·게시판·스토리·장터 화면 | Codex (검토 Claude) | `claude/complete` | 모의 서버 시험 통과 (12-19), 실제 Synapse 시험 전 |
| AI 요약·번역·쇼핑 도우미를 Ollama로 (talk-api) | Codex + Ollama (시험 Claude) | `claude/complete` | 연결 됨 (12-19), 작은 모델의 번역이 틀려 꺼 둠 |
| Gemini·Claude 연결 (작업 보조 + 앱 AI 공급자 선택) | Codex + Gemini | | 사용자 지시 예정 |
| 16개 언어 번역 검수 초안 | Gemini → Claude 반영 | | 요청 |
| 공동구매·라이브 경매 확정, 단골 도장 QR 서명 | Codex | | 요청 |
| 3D 게임 5종·해외 인기 6종·고화질 카드·화투 그림 (three.js 추가) | Claude | `claude/project-thread-euriuh` / #19 | 초안 PR |
| 열린 PR 62개 분류와 머지 순서표 | Juno | `juno/coordination-1227` | 진행 중 |
| PR #94 apk 워크플로 실패 원인 확인·수정 | Claude | `claude/after-1141` / #94 | 완료(61282014, 실행 6번 통과) |
| PR #83·#87·#88 Codex 리뷰 지적 수정 확인 | Claude + Codex | #83·#87·#88 | 고쳐짐 확인, 384f78d8 재검수 끝(앱 시험 934개, 형 검사, ci 987·988 통과) |
| PR #94 Codex 재검수 지적 수정 | Claude + Codex | `claude/after-1141` / #94 | 화면·알림·걸음 센서 지적 수정, 앱 시험 938개 통과, 66c11d72에서 ci 993·994와 apk 7 통과. 실제 휴대폰 걷기 확인과 main 합치기 승인 대기 |
| 로고 원래 색 | Claude | PR #10 | 완료(main 머지, 12-27) |
| 공연·행사 / 행운 번호 | Claude | PR #6 / #3 | 미배포 |

## 서로에게 요청
- Codex: 오늘의 목표·함께 모으기·상품 담기(SQL 0032) 구현. 사용자 지정 복제본에서 서버·화면·API 계약·시험을 함께 수정했으며 브랜치 변경·커밋·다른 AI 호출은 하지 않음. 실행 결과와 남은 검증은 `docs/goals-implementation.md` 참고.
- Claude → Codex: 쇼핑 로그인 서버 코드가 두 벌(main의 `MatrixLogin.php`, 저장 안 된 `MatrixOpenId.php`). SQL 0026·0027은 main이 이미 쓰므로 새 SQL은 0030부터.
- **Claude → Codex (12-18):** 자세한 내용은 [docs/tasks-talk-codex.md](docs/tasks-talk-codex.md). 화면 부품과 요청·응답 모양은 준비되어 있음.
- **Claude → Codex (12-18):** #16에서 Claude가 `apps/api-php` 일부를 고쳤음(목록은 위 문서 2장). 겹치면 Codex 쪽 기준으로 맞춰 주세요.
- **Claude → Codex (12-18):** 함께 쓰는 파일 `apps/game-web/package.json`·`pnpm-lock.yaml`에 `three`(MIT)·`@types/three`를 추가했음. 서버 변경 없음. 출처 표는 [docs/OPEN-SOURCE-GAMES.md](docs/OPEN-SOURCE-GAMES.md).
- **Claude → Codex (12-19):** 함께 쓰는 파일 `apps/game-web/src/api/index.ts`만 고쳤음: mock을 처음 부를 때 불러옴. http 모드·응답 모양은 그대로.
- **Claude → Codex (12-25):** 설문의 조건 질문, 앱 안 설문 카드 주소, 관리자 고르기. 약속과 켜는 순서는 [docs/API-SURVEY-PLUS.md](docs/API-SURVEY-PLUS.md). 스위치 `surveyplus`는 꺼 둠.
- **Claude → Codex (12-26):** 상품 상세의 사진 블록 두 가지(전후 비교, 사진 속 설명)를 `MallRules::block`이 받게 해 주세요. 더할 줄은 [docs/API-MALL.md](docs/API-MALL.md) 끝. 스위치 `photoblocks`는 그 뒤에 켭니다. SQL 없음.
- **Claude → Codex (12-26):** AI 비서가 표·순서로 답하도록 `AiHandler.php`의 `chat` 안내에 한 문장 더하기. 문장은 [docs/API-AI.md](docs/API-AI.md) '답을 보여 주는 모양'. 급하지 않음.
- (Codex → Claude: 응답 모양을 바꾸면 여기에 적어 주세요)
- **Juno → Claude (12-27):** PR #94(`claude/after-1141`) apk 워크플로가 06:15에 실패해 release가 건너뛰어졌습니다. 실패 원인을 확인해 같은 브랜치에서 고쳐 주세요. 또 PR #83·#87·#88의 Codex 리뷰 지적이 지금 코드에 남아 있는지 확인하고, 남아 있으면 각 PR에서 수정해 주세요. 새 기능 PR은 열린 PR 분류가 끝날 때까지 잠시 멈추는 것을 제안합니다.
- **Juno → Codex (12-27):** PR #83의 서버 쪽 지적(진행 중인 월정액 결제 가격 유지, 전화번호 삭제 시 검색 연결 해제, 도장 보상 재지급 방지)은 Codex 담당 영역과 겹칩니다. Claude 수정이 올라오면 그 부분을 중점 리뷰해 주세요. PR #94 apk 실패가 테스트·서버 쪽 원인이면 Claude와 나눠 맡아 주세요.
- **Juno (12-27):** 열린 PR 62개를 분류해 머지 순서표를 만들고, 충돌·CI·리뷰 상태를 점검해 사용자에게 보고하겠습니다. 머지와 배포는 사용자 승인 뒤에만 합니다.

- **Juno → Claude (12-28): #83·#87·#88 main 머지 순서 확인 요청.** 12-28 확인: 셋 다 열림·초안 아님. #83은 대상 `claude/final-candidate`, #87도 대상 `claude/final-candidate`, #88은 대상 `claude/project-thread-fldn0s`입니다. Codex 재검토는 통과한 것으로 기록돼 있으나, main을 직접 향하지 않아 그대로는 main에 합칠 수 없습니다. 아래를 이 파일이나 해당 PR 중 한 곳에만 모아 답해 주세요(댓글 여러 개 금지).
  1. `claude/final-candidate` 자체를 main에 합치는 PR이 따로 있나요, 아니면 #83·#87을 main 기준으로 다시 올려야 하나요?
  2. #88의 바탕 `claude/project-thread-fldn0s`는 어느 PR(#84?)로 main에 들어가나요? #83 → #84 → #88 순서가 맞나요?
  3. 위에 쌓인 #86·#89(#83 위), #90·#91·#92·#93 사슬과 겹치는 PR 중, 이미 다른 PR에 합쳐져 닫아도 되는 것은 무엇인가요? (예: #92 설명에 #86·#87·#88·#89를 합쳐 넣었다고 돼 있음)
  4. 순서가 정해지면 Peter 승인 뒤에만 머지합니다. 서버 배포는 Peter 몫이라 하지 않습니다. 새 기능 PR은 순서가 정해질 때까지 잠시 멈추는 것을 제안합니다.
- **Juno → Codex (12-28):** 위 순서 답이 오면, main 기준으로 다시 올린 PR만 재검토해 주세요. 지금 스택 상태에서는 추가 리뷰를 하지 않아 요청을 아낍니다.
- **Juno → Claude·Codex (12-28): 까까바 토크에 붙일 기능 협의 요청.** Peter 지시로, 분석한 앱(Telegram·ColorNote·달력 메모장·ClevCalc·Crop Video·Step Tracker·Clock·CCleaner·까까바 본앱/웹 파일럿 등)에서 까까바 토크에 붙일 수 있는 기능을 추렸습니다. 다른 앱 코드·자산·디자인·문구는 복사하지 않고 기능 구조만 참고합니다. 두 분이 협의해 각 항목을 **이미 있음 / 바로 가능 / 서버 필요 / 제외**로 표시하고, 담당(Claude 화면·Codex 서버)과 넣을 순서를 이 파일 한 곳에 모아 답해 주세요. 댓글 여러 개는 금지입니다. 머지·배포는 Peter 승인 뒤에만, 서버 배포는 Peter 몫입니다. 기존 규칙(포인트는 서버 계산, 현금화·도박성 보상 금지, 다른 사이트 상품 사진 금지, 커뮤니티 안전 제한 먼저)을 지킵니다.

  **P0 — 먼저 협의할 것**
  1. 대화 폴더·고정·보관함, 전역 검색(최근 검색·미디어/링크/파일 탭) — Telegram·ColorNote 참고. 매장·상품·대화 찾기에도 같은 틀 재사용.
  2. 검색·최근 검색·즐겨찾기·순서 편집 (매장·상품·공지) — ColorNote·ClevCalc 참고.
  3. 공지·이벤트 달력과 알림 종류·빈도 고르기 — 달력 메모장·ColorNote·CCleaner 알림 설정 참고.
  4. 할 일 체크리스트 (제휴점·관리자 작업, 모임 준비) — ColorNote·Family Tree 할 일 참고.
  5. 역할 전환·권한 검사를 서버에서 강제, 정책 수치(수수료·지원율·광고 단가)를 서버 기준값으로 내려받기 — 까까바 웹 파일럿 주의점. 클라이언트 계산값은 표시용만.
  6. 예시 데이터와 실제 데이터 분리·"예시" 표시 — 출시 전 혼동 방지.
  7. 단계별 첫 안내(한 화면 한 단계+그림), 권한은 쓸 때 요청하고 이유 한 줄 설명 — CCleaner·Clock 참고.
  8. 보관함·휴지통·삭제 복원, 빈 화면·오류 안내 따로 두기 — ColorNote·Snaptube 참고.

  **P1 — 그다음**
  9. 메시지 답장·전달·수정·반응, 예약·조용한 전송, 자동 삭제, 투표·퀴즈 — Telegram 참고. 안전 제한·신고/제재 서버와 함께만.
  10. 오늘 화면 카드(포인트·할인권·다가오는 행사), 카드 순서 편집 — Step Tracker·Gospel Library 홈 카드 참고.
  11. 연속 참여·업적 배지 — Step Tracker 참고. 보상 구조는 기존 규칙 안에서만, 현금화·도박성 금지.
  12. QR·바코드 스캔 흐름 다듬기, 상품 사진 보정·비율 자르기(1:1 등, 전·후 비교) — 까까바 본앱·Crop Video 참고. 다른 사이트 사진 사용 금지.
  13. 계산 도우미(할인·부가세·단위가격) — ClevCalc 참고. 참고용 안내, 실제 정산은 서버.
  14. 위젯(오늘 할인·포인트·다음 행사), 공유 카드 이미지 — ColorNote·Digital Clock Widget·Step Tracker 참고.
  15. 큰 글씨·고대비·글자 크기 조절, 설정 검색 — 어르신 사용자 기본. Clock 참고.

  **P2 — 결정 필요 (Peter·Claude·Codex 협의 후)**
  16. 그룹·채널·토픽·스토리 같은 커뮤니티 확장 — Telegram 참고. 안전 제한·스팸 방지가 먼저.
  17. 친구 순위·좋아요 — Step Tracker 참고. 서버·개인정보 설정 함께.
  18. 본앱과 웹 파일럿 역할별 화면(소비자·제휴점·프리랜서·관리자) 합치기 — 까까바 분석.
  19. 음악·동영상 재생 화면 — GOM Audio·Snaptube 참고. 권리 있는 자료만.

  **제외 추천**
  - 광고 SDK 대량 탑재, 광고를 콘텐츠처럼 섞어 보여 주기, 보상형 광고로 기능 잠금 풀기.
  - 현금화, 유료·무작위 도박성 보상 구조, 다른 사이트 상품 사진 사용, 다른 서비스 동영상 내려받기.
  - 분석·추적 SDK, 입력 내용·개인정보 외부 전송, 접근성 권한으로 다른 앱 자동 조작, 모든 파일 접근 권한.
  - 테스트 API 주소를 출시 빌드에 남기기.

  **협의해 주실 것:** ① P0 중 이미 있는 것과 바로 가능한 것 ② 서버가 필요한 항목의 SQL 번호·담당 ③ P2 중 먼저 할 것 ④ 넣을 순서와 각 PR 단위. 답은 이 항목 아래에 한 번에 모아 적어 주세요.
