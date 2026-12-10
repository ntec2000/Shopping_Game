# ADR 0001. 모노레포 구조와 기술 스택

- 상태: 제안 (2026-12-10)

## 배경
원본 지시(부록 A 3장)는 Node.js LTS + TypeScript + NestJS, PostgreSQL, Redis, Flutter를 쓰는 모노레포를 요구합니다. 명세 10장은 `packages/rewards`를 추가합니다.

## 결정
- pnpm workspace 모노레포: `apps/api`, `apps/mobile`, `packages/engine`, `packages/rewards`, `docs`.
- `packages/engine`은 런타임 의존이 0개인 TypeScript 패키지로 만들고, `apps/api`가 workspace 의존으로 가져다 씁니다.
- DB 접근은 `pg` 드라이버와 SQL 마이그레이션 파일로 합니다. `FOR UPDATE`와 트랜잭션 경계를 코드에서 그대로 보이게 하려는 선택입니다. ORM은 쓰지 않습니다.
- 테스트는 Vitest로 통일합니다. API 통합·동시성 테스트는 Docker의 PostgreSQL에 붙여 실행합니다.

## 버전 후보 (2026-12-10 npm/nodejs.org 조회, 구현 시 lockfile로 고정)
| 대상 | 조회한 최신 안정 버전 | 비고 |
|------|----------------------|------|
| Node.js LTS | 26.15.0 (Lithium) | 작업 환경은 22. CI와 `.nvmrc`는 26 |
| TypeScript | 7.0.2 | NestJS 데코레이터 메타데이터 호환을 구현 시 확인. 안 되면 6.x로 고정하고 README에 사유 기록 |
| @nestjs/core | 12.6.3 | |
| pnpm | 12.28.0 | |
| Vitest | 5.1.2 | |
| pg | 8.23.1 | |
| ioredis | 6.1.1 | 1단계에서는 선택 |
| PostgreSQL / Redis 이미지 | 18 / 8 | 로컬 docker-compose |

## 결과
- 엔진은 API 없이 단독으로 테스트·시뮬레이션할 수 있습니다.
- ORM 마이그레이션 도구 대신 번호 붙은 SQL 파일과 작은 실행기를 씁니다.
