# ADR 0006. 까까바 서버(kkakkaba.com)와 MariaDB 기준으로 조정

- 상태: 제안 (2026-12-10) · ADR 0001의 PostgreSQL·NestJS 가정을 일부 대체

## 배경
사용자가 서버·DB·영상을 kkakkaba.com에 연결하라고 했고, 확인된 환경은 Apache + PHP 8.4, MariaDB 10.6.17(localhost 소켓 전용)입니다.

## 결정
- 운영 DB는 MariaDB 10.6(InnoDB). 스키마는 `db/mariadb/`에 둡니다. 원장·멱등·잠금 규칙은 그대로입니다 (`SELECT … FOR UPDATE`, unique 제약, BIGINT 정수).
- Redis는 필수가 아닙니다. 쿨다운·lease는 DB 행 잠금과 서버 시간으로 처리합니다.
- 화면(`apps/game-web`)은 서버 구현과 독립: `docs/openapi.yaml` 계약만 지키면 됩니다.
- API 실행 방식(PHP 모듈 / 같은 서버 Node / 별도 서버)은 **사용자 결정 대기**. 권장은 같은 서버 PHP API (DB를 외부에 열지 않음).
- PHP를 고르면 `packages/engine`을 PHP로 옮기고, TS 테스트와 같은 테스트 벡터(JSON)로 두 구현이 같은 결과를 내는지 확인합니다.

## 결과
- `apps/api`(NestJS) 착수는 보류합니다.
