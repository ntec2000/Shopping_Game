# 까까바톡·종합 앱 — Codex 인수인계 (2026-12-18, Claude)

> 브랜치 `claude/project-thread-opgxzm` · [PR #16](https://github.com/ntec2000/Shopping_Game/pull/16) (base `main`, 초안).
> main에는 12-18에 #12 → #13 → #14가 합쳐졌다. #16은 이 묶음이 끝나면 합친다.
> 담당 규칙은 PR #11의 `AGENTS.md`·`TASKS.md`를 따른다(화면 = Claude, `apps/api-php`·`db/mariadb`·엔진 = Codex).
> 이번 PR은 사용자 요청이 많아 Claude가 `apps/api-php`도 일부 고쳤다 → 아래 "Claude가 고친 서버 파일"을 먼저 확인해 주세요.

## 1. 환경 (사용자 설명)
- **톡 서버 = 사용자 원격 PC.** Synapse(Matrix) + XAMPP(PHP). Tailscale 내부 주소 로 시험 중, 공개 DNS·HTTPS는 아직.
- **같은 PC에 로컬 AI(Ollama)가 돌고 있고 Codex가 그것과 연결해 협업 중.**
  → AI 요약·번역·쇼핑 도우미는 외부 API 키 대신 이 Ollama를 쓸 수 있다(아래 4-4).
- 사용자 PC가 꺼져 있을 때 Claude는 클라우드에서 "서버 없이 되는 부품 + 시험"만 만들었다. 채팅 화면 코드(talk/**)는 사용자 PC 브랜치 `claude/kkakkabatalk-integration`에만 있다(GitHub 없음).
- 서버 명령은 사용자가 직접 실행: 순서는 `deploy/talk/SERVER-TODO.md`.

## 2. 이번 PR에 들어간 것 (요약)
| 영역 | 위치 | 상태 |
|---|---|---|
| 톡 계정으로 쇼핑 로그인 `/v1/auth/matrix` | `apps/api-php/src/Services/MatrixLogin.php`, SQL `0026` | 서버 시험 통과 |
| 포인트 현황 `/v1/rewards/stats`, 경매 결과 `/v1/live/results` | `Rewards.php`, `Live.php` | 시험 통과 |
| 프로필·등급·꾸미기·포인트 선물 `/v1/profile*`, `/v1/gifts` | `Social.php`, SQL `0027` | 시험 25개 |
| 첨부 원본 삭제, QR 로그인 중계함 (톡 서버 PC) | `deploy/talk/talk-api/` | 시험 17+10 |
| 톡 부품 (공감·수정·투표·예약·P2P·보안·친구·채널 등) | `apps/game-web/src/talk/kit`, `talk/p2p` | 화면 시험 |
| 16개 언어 | `apps/game-web/src/talk/i18n` | 원어민 검수 필요 |
| 간편 로그인 (카카오·네이버·구글 SSO, 이메일, PIN·지문, QR) | `talk/kit/login.ts`, `deploy/talk/homeserver-public.example.yaml` 11~12 | 실제 로그인 시험 필요 |
| 종합 앱 부품 (캘린더·동네·중고·공동구매·모임·챌린지·라이브 경매·리뷰·도장·AI 도우미·쇼핑몰·안전 제한) | `apps/game-web/src/talk/app` | 화면 시험, **서버 없음** |

### Claude가 고친 서버 파일 (Codex 담당 폴더)
`src/App.php`(라우트·기능 스위치), `src/Ledger.php`(EXEMPT에 `pgift`), `src/Config.php`(features), `src/Services/{MatrixLogin,Rewards,Live,Social}.php`, `tests/{StatsTest,SocialTest,ApiTest}.php`, `tests/run-api.sh`, `db/mariadb/0026_*.sql`, `0027_profile_social.sql`.

## 3. 알려진 문제 (Codex 확인 부탁)
- **SQL `0025_v14.sql`의 `kg_month_plans`가 MariaDB 10.11에서 ERROR 1901**(CHAR(7) + IF 생성열). 운영 DB 10.6에서도 같은지 확인하고, 생성열 타입을 `VARCHAR(7)`로 바꾸면 해결됨(로컬 확인).
- 포인트 선물: 받은 포인트도 할인권 교환이 돼서 포인트 사고팔기 위험 → 법률 확인 전까지 `features.gift` 끄는 것도 선택지.

## 4. Codex에게 넘기는 서버 작업 (화면 부품은 준비됨)
번호는 다음 SQL `0028`부터. 시작 전에 TASKS.md 표에 적어 주세요.

1. **신고·제재** — 표 `kg_reports`(대상 종류·id·신고자·사유·상태), `kg_sanctions`(경고·말 막기·정지·영구, 기한). `POST /v1/reports`(하루 20건), 관리자 `GET/POST /v1/admin/reports*`, `POST /v1/admin/users/{id}/sanction|lift`, 정지 회원은 인증 단계에서 403 `SUSPENDED`. 사유 목록은 `talk/app/safety.ts`의 `REPORT_REASONS`.
   - 톡 쪽 제재는 톡 서버 PC의 Synapse 관리자 API(계정 비활성화, 메시지 지우기, 방 막기, `event_reports` 목록)를 **talk-api에 서버 간 비밀키로** 감싸서, 쇼핑 관리자 화면이 쇼핑 PHP를 거쳐 부르게.
2. **이메일 인증** (사용자 요청 12-18) — `POST /v1/auth/email/start`(6자리 코드, 10분, 해시 저장, 5번 틀리면 끝, IP·메일당 횟수 제한), `POST /v1/auth/email/verify`. SMTP 설정은 `config.php`(저장소 X). 톡 계정 이메일은 Synapse `email:` 설정이 따로 처리(예시 12번).
3. **쇼핑몰 주문** — `talk/app/mall.ts`와 같은 금액 계산을 서버에서 다시 하고(`expectTotal` 비교), 재고 잠금, 주문 상태 흐름 `placed→accepted→ready→picked|canceled|noshow`. **결제는 PG 계약 전까지 매장 결제(픽업)만**(`PAYMENT_ENABLED=false`).
4. **AI (Ollama 사용 가능)** — 톡 AI 요약(`summaryRequest`), 번역 말풍선, AI 쇼핑 도우미(`assistantRequest`/`assistantPicks`)의 요청 모양이 부품에 있다. 톡 서버 PC의 Ollama(`http://127.0.0.1:11434/api/chat`)를 **talk-api 안에서만** 부르고 밖에 열지 말 것(인증·횟수 제한·비밀 대화방 제외). 기존 `KG_AI_KEY`(AiDraft)와는 설정으로 고를 수 있게. **공급자 선택 `ai.provider = ollama | gemini | claude`** (사용자 12-18: Gemini도 연결 예정). 셋 다 같은 요청·응답 모양으로 감싸고, 실패하면 다음 공급자로 넘기지 말고 오류로 돌려줄 것(비밀 내용이 뜻밖의 외부로 가지 않게).
5. **공동구매·라이브 경매 확정** — 방 안 기록은 Matrix 이벤트, 최종 인원·낙찰은 서버가 서명한 결과로 매장 쿠폰 발급(돈 받지 않음).
6. **단골 도장 QR 서명** — `kkbstamp:v1:<storeId>:<5분창>:<sig>` (HMAC-SHA256 base64url 43자), 하루 1개, 10개면 매장 쿠폰.
7. **기능 스위치 추가** — `talk, calendar, local, market, groupbuy, liveAuction, meetup, challenge, assistant, mall, translate, aiSummary` (Claude가 관리자 화면 스위치와 함께 이 PR에서 넣는 중, 충돌 나면 Codex 쪽을 기준으로 맞춤).

## 4-1. 관리자 화면이 부르는 경로 (화면은 준비됨: `apps/game-web/src/admin/community.ts`)
서버가 없으면 화면이 "서버 준비 중"을 보여 준다. 모두 기존 관리자 세션·`X-KG-Admin`·감사 기록(`logged`)을 쓴다.
| 화면 | 경로 | 응답·본문 |
|---|---|---|
| 신고 처리 | `GET reports?status=open\|hidden\|actioned\|dismissed` | `{rows:[{id,kind,targetId,reason,count,detail,status,createdAt}]}` |
| | `POST reports/{id}/{hide\|action\|dismiss}` | `{memo}` |
| 회원 제재 | `GET sanctions?active=1` | `{rows:[{id,userId,kind,reason,createdAt,until}]}` |
| | `POST users/{id}/sanction` (id = kg 회원 ID 또는 `@톡아이디:서버`) | `{kind:warn\|mute\|suspend\|ban, days:0\|1\|3\|7\|30, reason}` |
| | `POST sanctions/{id}/lift` | `{}` |
| 톡 관리 | `GET talk` | `{server:{users,activeToday,rooms,mediaMb,version}, reports:[{at,roomId,eventId,reporter,reason}]}` (talk-api → Synapse 관리자 API) |
| | `POST talk/redact`, `POST talk/block-room` | `{roomId,eventId}` / `{roomId}` |
| 쇼핑몰 주문 | `GET orders?status=` | `{rows:[{id,storeId,storeName,summary,total,pickupAt,status}]}` |
| | `POST orders/{id}/{accept\|ready\|picked\|cancel\|noshow}` | `{}` |
| 기능 스위치 | 기존 `GET/POST policy` | `Admin::FEATURES`에 4-7의 키와 `profile`, `gift`를 더하면 화면에 이름이 붙어 나온다 |

## 4-2. 해외 앱 기능 묶음 (12-19, PR #17) — 서버가 필요한 것
화면 부품과 규칙은 준비됨. 서버는 **같은 규칙을 다시 계산**하고, 화면 값은 믿지 않습니다. SQL은 0028(신고·제재) 다음 번호부터.

| 부품 | 서버가 할 일 |
|---|---|
| `kit/world2.ts` 포인트 봉투 | `POST /v1/envelopes`(보낼 때 포인트 선물 한도 그대로: 한 번 100~1,000P·하루 3,000P·한 달 10,000P, 받는 사람 하루 5,000P), `POST /v1/envelopes/{id}/open`(똑같이 나눔, 먼저 연 순서, 보낸 사람 X), 24시간 뒤 남은 몫 돌려주기, 연 사람을 방에 `com.kkakkabatalk.envelope_open` 이벤트로 알림(서버 계정이 보냄). **무작위 금액 금지** |
| 흔들어 친구 찾기 | `POST /v1/shake` {lat,lon(소수 둘째 자리),at} → 3초 안·1km 안 짝. 위치 저장 X, 1분에 5번 |
| 친구 지도 | 위치는 비밀 대화방으로 친구에게만(서버 저장 X). 서버 일 없음 |
| 불꽃 복구 | 방 상태 `com.kkakkabatalk.streak_repair` 30일 1번 확인(서버 검증) |
| 음성 방송·대기방 | coturn(SERVER-TODO 6번) 뒤. LiveKit 등 SFU가 필요하면 사용자 확인 |
| 캡처 알림 | 안드로이드 앱 포크 FLAG_SECURE (Claude, 앱 포크 때) |
| `kit/contacts2.ts` 연락처 | `GET /_kkb/contacts/hash_details`(pepper, 주기적으로 바꿈), `POST /_kkb/contacts/lookup`(sha256 해시만 받음, **원본·해시 저장 금지**, 1인 하루 5,000개·10회), `POST /_kkb/contacts/delete`, "나를 찾게 허용" 끈 사람은 결과에서 제외, 동의 기록 표 |
| 친구 신청·추천 | 신청 하루 30번·같은 사람 7일 1번, 추천 후보(함께 아는 친구·같은 커뮤니티·같은 동네) 계산 |
| `kit/profile2.ts` | 인증 배지 목록(email·sso·store·staff)을 서버가 붙여 줌, 업적 진열장 후보 목록, 프로필 본 사람 기록(**둘 다 켠 경우만**, 30일 뒤 삭제) |
| `app/community2.ts` | 자동 관리 결과로 검토 대기 큐(0028 신고 표와 같이), 익명 글의 실제 글쓴이 보관(신고 처리용, 운영진만) |
| `app/blog.ts` | 자동 등업 활동량 집계, 구독 메일 발송(동의·구독 끊기 링크), 링크 공개 글 `/talk/p/{id}` 읽기 전용 페이지, 예약 발행 |
| `app/rewards2.ts` | 함께 모으기 보너스(고정 500P), 오늘의 목표 보너스(300P), 걸음 수 적립(1,000걸음 10P, 하루 100P, 분당 250걸음 넘으면 버림), 게임 레벨 배수(최대 1.5배), 생일 쿠폰, 먼저 사기 시각, 상품 미리 담기→매장 QR 자동 적용. **모두 하루 50,000P 상한 안**. AI 맞춤 미션은 talk-api(Ollama)에서, 보상은 서버 표 값 |
| `app/auction2.ts` | 새 경매 방식 판정: 역경매(매장 최저가 비밀), 최저 유일가, 봉인 입찰(해시 약속→공개), 두 번째 가격, 캔디(끝 시각 해시 미리 공개), 갑작스러운 마감, 막판 연장, 즉시가, 입찰자 평가 제한. **입찰은 무료**(페니 경매 X). 호가 맞추기(할인권 되팔기)는 `ORDER_BOOK_ENABLED=false` — 법률 확인 전 끔 |

빼거나 끈 것: 영수증 적립, 현금 캐시백, 유료 회원·유료 글·후원, 무작위 금액 봉투, 입찰마다 돈 내는 경매, 할인권 되팔기(끔).

## 4-3. 대화 속 추천 카드 (12-19, PR #17) — 서버가 필요한 것

화면 부품: `apps/game-web/src/talk/app/context-ads.ts`. **대화 글은 서버로 오지 않습니다.** 각 기기가 카드 목록을 내려받아 회원이 직접 고른 관심사와 맞춥니다. 대화 글은 기기에서도 보지 않습니다(2026-12-26 사용자 결정).

| 경로 | 하는 일 | 주의 |
|---|---|---|
| `GET /v1/ctx/catalog` | 카드 목록 `[{id, kind:'ad'|'info', topic, words[], title, sub?, emoji?, route, adultOnly?, until?, weight?}]` (최대 2,000개, `ETag`·하루 캐시) | `route`는 `#/stores?q=…`, `#/events?q=…`, `#/live` 같은 우리 화면만. 금지 품목(`safety.ts` BANNED_CATEGORIES) 광고 X, 술·성인은 `adultOnly` |
| `POST /v1/ctx/impressions` | `[{id, day, shown, clicked}]` 하루 묶음 (글·방·상대 없음) | 회원별 하루 1번, 숫자 상한 검사, `Idempotency-Key` |
| 관리자·매장 | 카드 등록·기간·단어 관리, 광고비는 기존 매장 월정액 광고에 포함 | 광고 심사(표시광고법), 단어에 민감 주제 금지 |

## 5. 지켜야 할 것 (사용자 결정)
- `kova_*` 표 건드리지 않기, 자체 `kg_*`만. 비밀값은 `config.php`/`.env` 예시만 저장소에.
- 현금화·확률형·돈 거는 내기 금지. 리뷰에 포인트 주지 않기. 공동구매·회비·중고 거래 돈은 앱이 받지 않음.
- 청소년(만 19세 미만) 중고 글쓰기·라이브 입찰·공동구매 불가, 만 14세 미만은 법정대리인 동의.
- 카카오톡 이름·디자인 따라 하지 않기(우리 디자인).
