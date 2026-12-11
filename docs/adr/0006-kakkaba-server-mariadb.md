# ADR 0006. 까까바 서버(kkakkaba.com)와 MariaDB 기준으로 조정

- 상태: **승인** (2026-12-10, 사용자가 "PHP 8.4 API로 기존 서버에 추가" 선택) · ADR 0001의 PostgreSQL·NestJS 가정을 일부 대체

## 배경
사용자가 서버·DB·영상을 kkakkaba.com에 연결하라고 했고, 확인된 환경은 Apache + PHP 8.4, MariaDB 10.6.17(localhost 소켓 전용)입니다.

## 결정
- 운영 DB는 MariaDB 10.6(InnoDB). 스키마는 `db/mariadb/`에 둡니다. 원장·멱등·잠금 규칙은 그대로입니다 (`SELECT … FOR UPDATE`, unique 제약, BIGINT 정수).
- Redis는 필수가 아닙니다. 쿨다운·lease는 DB 행 잠금과 서버 시간으로 처리합니다.
- 화면(`apps/game-web`)은 서버 구현과 독립: `docs/openapi.yaml` 계약만 지키면 됩니다.
- API는 `apps/api-php`(PHP 8.4, 외부 의존성 없음)를 kkakkaba.com/api/ 에 둔다. DB는 localhost 소켓으로만 접속한다.
- `packages/engine`을 PHP로 옮겼고, TS 엔진이 만든 벡터 300개로 두 구현이 같은 결과를 내는지 확인한다 (`apps/api-php/tests/EngineTest.php`).
- 인증은 같은 도메인 PHP 세션 재사용을 권장 (회원 키 이름 확인 대기). 그 전까지 운영 인증은 모든 요청을 401로 거부한다.

## 결과
- `apps/api`(NestJS)는 만들지 않는다.
