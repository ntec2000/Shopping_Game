# 오늘의 포인트 서버 약속 (12-22 09:40, 클로드 작성 · 코덱스 구현)

게임과 활동마다 주는 포인트가 한국 날짜마다 바뀐다. 그날은 모든 회원에게 같은 값이다. 몇 개는 '오늘의 높은 포인트'로 크게 준다. 활동 포인트(API-ACTIVITY.md)에 이어지는 일이다.

기능 이름은 `todaypoints`. `GET /v1/features`가 `true`를 주기 전에는 화면에 아무 값도 보이지 않는다. 보이는 값과 실제 적립이 달라지면 안 되므로, 서버를 켜는 순간부터 적립도 이 값으로 해야 한다.

## 화면이 부르는 주소

| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| GET `/v1/today-points` | 오늘 값. 로그인 없이도 된다 | `{day: "2026-12-22", resetAt: 밀리초, rows: [{id, points, hot}]}` |
| POST `/v1/activity` `{act, ref?, game?}` | 기존 활동 적립. `act`가 `game`이면 `game`에 게임 아이디(`race3d`)를 더한다 | `{credited, balance}` (기존과 같음) |
| GET `/v1/activity` | 기존. `points`는 오늘 값으로 준다 | 기존과 같음 |

- `id`는 활동 이름(`talk post comment answer market work news ai card money pet friend`) 또는 `game:게임아이디`. 받을 수 있는 아이디와 이름 전체는 `docs/today-points-ids.json`(화면의 `src/ui/today-list.ts`에서 뽑음, 카지노 모양 제외)(미니 게임 `#/arcade/<id>`, 게임 라운지 `#/g/<id>`, 카지노 모양 게임 제외).
- `resetAt`은 다음 한국 시각 0시. 오늘 값만 준다. 내일 값은 어떤 주소로도 미리 알 수 없게 한다.
- `game`이 없거나 목록에 없는 게임이면 기존 `game` 활동 값으로 준다. 카지노 모양 게임 아이디는 0P.

## 관리자 (기존 관리자 세션과 쓰기 헤더)

| 요청 | 돌려줄 것 |
|---|---|
| GET `/v1/admin/today-points` | `{on, hotCount, hotMin, hotMax, items: [{id, name, min, max}], fixed: [{day, id, points, hot}]}` (`items`는 서버가 아는 전체 목록과 이름, `fixed`는 오늘 이후만) |
| POST `/v1/admin/today-points` 같은 모양에서 `fixed`와 `name` 빼고 | 저장한 값. 내일 값부터 쓴다 |
| POST `/v1/admin/today-points/fix` `{day, rows: [{id, points, hot}]}` | 그날 값을 직접 정한다. 이미 지난 날은 422 |

## 서버가 꼭 지킬 것
1. 그날 값은 첫 요청 때 한 번 뽑아 표(`날짜, id, points, hot`)에 저장하고, 그날 내내 바꾸지 않는다. 동시에 두 번 뽑히지 않게 날짜 줄을 잠근다. 뽑기는 서버의 안전한 난수(`random_int`)로 한다.
2. 각 값은 관리자 `min`~`max` 안의 정수. 높은 포인트는 `hotCount`개를 전날 높았던 것을 빼고 고르고, 값에 `hotMin`~`hotMax` 배를 곱한다. 직접 정한 날 값이 있으면 그것을 쓴다.
3. 적립은 서버 표의 값으로만 한다. 화면이 보낸 금액은 받지 않는다. 기존 중복 막기(`ref`, 60초), 한 번에 0~1,000P, 하루 한도는 그대로 둔다.
4. 이기고 진 결과와 점수로 값을 바꾸지 않는다. 끝까지 한 판이면 같은 값이다. 회원이 돈이나 포인트를 내고 뽑는 것이 아니고, 모든 회원에게 같은 값이 미리 보인다(확률형 상품이 아님).
5. `on`이 거짓이면 `features.todaypoints`도 거짓으로 주고, 적립은 기존 활동 값으로 돌아간다.
