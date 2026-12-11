# 1단계 질문과 구현 계획

작성일: 2026-12-10 · 상태: 질문 Q1~Q5 모두 "제안대로" 답변 받음 (2026-12-10). 범위가 넓어져 진행 현황은 README를 보세요.

> 변경: 서버가 kkakkaba.com(PHP 8.4, MariaDB)으로 정해져 2~4장 NestJS·PostgreSQL 계획은 보류합니다 (ADR 0006). 엔진(1장)과 문서(5장)는 완료, 화면은 `apps/game-web`로 추가.

## 질문 (최대 5개)

**Q1. 감소액이 정수로 떨어지지 않을 때 어떻게 처리할까요?**
감소액 = P × r 입니다. 예를 들어 P = 12,345원, r = 0.7%면 86.415원이 됩니다.
- 제안: 시작가 P를 1,000원 단위로 제한해 항상 정수로 떨어지게 하고, 그래도 생기는 경우는 내림.
- 다른 선택지: 반올림, 올림, 또는 원 단위 미만 누적.

**Q2. 아이템 세 가지(시간 단축, 범위 확장, 자동)의 비용과 사용 규칙은요?**
- 아이템마다 할인권 몇 장(또는 몇 원)을 쓰는지
- 라운드당 몇 번 쓸 수 있는지, 효과가 라운드 끝까지 가는지
- 제안(개발용): 각 1장, 라운드당 1회, 라운드 끝까지 유지. 값은 `app_config`에 둡니다.

**Q3. 라운드 시작과 진행 제한은 어떻게 할까요?**
- 라운드를 만든 직후 첫 할인 요청을 바로 할 수 있는지, 15초를 기다려야 하는지
- 한 사용자가 동시에 진행할 수 있는 라운드 수, 같은 상품 재도전 제한
- 제안: 첫 요청 즉시, 사용자당 진행 중 라운드 1개, 재도전 제한 없음.

**Q4. 졌을 때(BUSTED) 쓴 아이템 할인권은 소모되나요?**
- 제안: 아이템을 쓸 때 hold, 라운드가 끝나면 승패와 관계없이 settle. 부스트 처리 자체가 실패하면 release.
- 낙찰 후 10% 구매는 1단계에서 "구매 가능 금액 표시"까지만 하고 실제 구매 흐름은 범위 밖으로 두려 합니다.

**Q5. 저장소와 외부 자료는 어떻게 할까요?**
- 저장소가 현재 **public**입니다. 교환비율·예산 같은 사업 정보가 담긴 명세를 커밋해도 되는지, private로 바꿀지
- 기존 까까바 저장소나 API 계약 문서를 받을 수 있는지. 없으면 mock 계약을 이쪽에서 정의하고 나중에 맞춥니다.

## 구현 계획 (파일 목록과 순서)

작은 단위로 커밋하고, 각 단계가 끝나면 테스트 결과를 공유합니다.

### 1. 엔진 (테스트 먼저)
| 순서 | 파일 | 내용 |
|------|------|------|
| 1-1 | `packages/engine/package.json`, `tsconfig.json`, `vitest.config.ts` | 의존 없는 패키지 설정 |
| 1-2 | `packages/engine/test/applyDiscount.test.ts` | 정확 일치 낙찰, 입찰가 아래 아웃, ±0.2% 경계, 끝난 라운드 재요청 오류, 예시(1,000,000 / 900,000 / 7% / 5% → BUSTED), 반올림, 입력 검증 |
| 1-3 | `packages/engine/src/types.ts` | `Round`, `Status`, `DiscountResult`, `EngineError` |
| 1-4 | `packages/engine/src/applyDiscount.ts` | 순수 함수, bigint 계산, 반올림 정책 한 곳 |
| 1-5 | `packages/engine/src/index.ts` | 공개 API |
| 1-6 | `packages/engine/scripts/simulate.ts` | 10조합 × 200,000회, 승률·평균 요청 횟수 표 출력 |
| 1-7 | `docs/simulation-results.md` | 결과표와 해석 (예상과 다르면 별도 표시) |

### 2. API 기반
| 순서 | 파일 | 내용 |
|------|------|------|
| 2-1 | `apps/api/package.json`, `tsconfig.json`, `nest-cli.json` | NestJS 설정, engine workspace 의존 |
| 2-2 | `apps/api/migrations/0001_init.sql` | `auction_items`, `rounds`, `round_events`, `coupon_ledger`, `app_config` + 인덱스·unique 제약 |
| 2-3 | `apps/api/migrations/0002_seed_dev_config.sql` | 개발용 `app_config` 값 (쿨다운, 아이템 비용, 구매가 비율) |
| 2-4 | `apps/api/src/db/*` | pg 풀, 트랜잭션 헬퍼, 마이그레이션 실행기 |
| 2-5 | `apps/api/src/config/app-config.service.ts` | `app_config` 읽기, 정책 버전 |
| 2-6 | `apps/api/src/auth/dev-auth.guard.ts` | 개발용 mock 인증 (운영 비활성) |
| 2-7 | `apps/api/src/common/idempotency.*` | `Idempotency-Key` 검증, payload 해시, 409 |

### 3. 까까바 mock
| 순서 | 파일 | 내용 |
|------|------|------|
| 3-1 | `apps/api/src/kakkaba/kakkaba-client.ts` | 인터페이스 |
| 3-2 | `apps/api/src/kakkaba/mock-kakkaba-client.ts` | mock 구현 (지연·타임아웃·잔액 부족 주입) |
| 3-3 | `apps/api/test/kakkaba-mock.test.ts` | 멱등성, 미확정 상태 처리 |

### 4. 라운드 API (테스트 먼저)
| 순서 | 파일 | 내용 |
|------|------|------|
| 4-1 | `apps/api/test/rounds.e2e.test.ts` | 생성, 할인, 쿨다운 429, 끝난 라운드 409, 타인 라운드 404, 같은 키 다른 payload 409 |
| 4-2 | `apps/api/test/rounds.concurrency.test.ts` | 동시 요청 100개 (다른 키 / 같은 키) |
| 4-3 | `apps/api/src/auctions/*` | `GET /v1/auctions` |
| 4-4 | `apps/api/src/rounds/*` | `POST /v1/rounds`, `POST /v1/rounds/:id/discount`, `POST /v1/rounds/:id/boost` |
| 4-5 | `apps/api/src/rounds/auto-runner.ts` | '자동' 아이템 작업자 |

### 5. 문서
| 순서 | 파일 | 내용 |
|------|------|------|
| 5-1 | `docs/openapi.yaml` | request/response/error |
| 5-2 | `README.md` | 실행 방법, 선택한 버전, 가정 요약 |
| 5-3 | `docs/skill-report.md` | 사용한 스킬과 미적용 사유 갱신 |

## 완료 기준 (1단계)
- 엔진 단위 테스트, API e2e 테스트, 동시성 테스트 전부 통과 (실행 로그 첨부)
- 시뮬레이터 결과표 공유
- 까까바 연동은 mock이라고 명시
