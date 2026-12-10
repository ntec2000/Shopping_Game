# 게임 쇼핑 라이트 (Shopping Game)

까까바 정식 오픈(2027) 전 소비자 유입을 위한 경매 할인 게임 앱과 까까바 리워드 기능의 모노레포입니다.

> **현재 상태: 1단계 준비 (2026-12-10).** 구조와 설계 문서만 있고 엔진·API 코드는 아직 없습니다.
> 까까바 API는 **mock**으로만 다루며, 운영 연동은 되어 있지 않습니다.

## 구조

```
apps/
  api/        NestJS API (라운드, 할인, 아이템, 경매 목록)       ← 1단계
  mobile/     Flutter 앱                                         ← 이후 단계
packages/
  engine/     게임 규칙 순수 함수 + 시뮬레이터                    ← 1단계
  rewards/    리워드 도메인 (출석, 타이머, 영상, 포인트, 교환)    ← 이후 단계
docs/
  assumptions.md   가정 목록
  approvals.md     승인 필요 항목
  plan.md          1단계 질문과 구현 계획
  adr/             설계 결정 기록
  skill-report.md  스킬 적용 보고
```

## 게임 규칙 요약

- 시작가 P, 입찰가 B (0 < B < P), 현재가 C, 허용 오차 T.
- 할인 요청마다 서버가 0.1%~10.0%(0.1% 단위, 균등)에서 r을 CSPRNG로 뽑고, C에서 P × r을 뺍니다.
- |C − B| ≤ T 이면 낙찰(WON), C < B − T 이면 아웃(BUSTED), 아니면 진행(ACTIVE).
- 쿨다운 15초. 아이템: 시간 단축(5초), 범위 확장(T = P × 0.2%), 자동 요청. 아이템은 까까바 할인권으로 사용하며 현금 결제는 없습니다.

## 로컬 개발 (예정)

```bash
cp .env.example .env
docker compose up -d     # PostgreSQL, Redis
pnpm install
pnpm test
```

선택한 패키지 버전은 구현 시 lockfile과 이 README에 기록합니다 (후보는 [ADR 0001](docs/adr/0001-monorepo-and-stack.md)).

## 원칙

서버 권위, 정수 금액, 순수 함수 엔진, 멱등키, 까까바 원장 hold/settle/release, 밸런스 값은 `app_config`, 테스트 먼저.
자세한 내용은 [docs/assumptions.md](docs/assumptions.md)를 보세요.
