# 까까바 앱으로 포인트 보내기 서버 약속 (Codex가 만들 것)

> 이 설계는 `docs/까까바_포인트_연동.md`로 바뀌었습니다(서명 v1, 장수 단위, 기한·취소, 회원 확인). 아래는 처음 계획입니다.


까까바톡은 포인트를 모으는 앱이고, 포인트를 쓰거나 바꾸는 것은 까까바 앱에서 한다. 이 서버는 포인트를 **전달하는 것까지만** 맡는다.
화면: `apps/game-web/src/pages/point-send.ts`. 규칙: `src/market/point-send.ts`. 미리보기 동작: `src/api/point-send-mock.ts`. 기능 이름: `apppoints`(준비되면 켠다).

## 화면이 부르는 것
| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| GET `/v1/points/app` | 연결 여부, 잔액, 오늘 남은 한도, 최근 50건 | `{linked, points, dayLeft, items: [{id, points, at, status}]}` |
| POST `/v1/points/app` `{points}` | 보내기. 100P부터 100P 단위 | 위와 같은 모양 |

`status`: `pending`(까까바 앱이 아직 받지 않음), `done`(받음), `returned`(받지 못해 돌려줌).

## 까까바 서버가 부르는 것
`/v1/link/claim`과 같은 서명(HMAC-SHA256, 시각 ±5분, `KG_LINK_SECRET`)을 쓴다. 화면이나 휴대폰에서는 부를 수 없다.

| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| POST `/v1/link/points/pull` `{limit}` | 받을 것 목록. 100개까지, 오래된 것부터 | `{items: [{id, memberId, points, at}]}` |
| POST `/v1/link/points/ack` `{id, ok}` | `ok: true`면 `done`, `false`면 포인트를 돌려주고 `returned` | `{id, status}` |

## 지킬 것
1. 포인트 빼기, 원장 기록(`app:<id>`), 보내기 기록을 한 거래로 묶고 `Idempotency-Key`를 지킨다. 같은 요청이 두 번 와도 한 번만 나간다.
2. 연결하지 않은 계정은 409 `LINK_FIRST`. 잔액이나 한도를 넘거나 100P 단위가 아니면 422 `BAD_AMOUNT`.
3. `ack`는 여러 번 와도 결과가 같다. 이미 `done`인 것은 `returned`로 바꾸지 않는다. 반대도 같다.
4. 까까바 서버는 `id`로 중복을 막는다. 같은 `id`를 두 번 받아도 포인트는 한 번만 더한다.
5. 하루 한도는 총관리자가 정한다. 처음 값은 50,000P.
6. 받는 회원은 연결된 회원으로만 정한다. 화면이 보낸 회원 번호는 받지 않는다.
7. `kova_*` 표는 읽거나 쓰지 않는다. 까까바 앱 안에서 어떻게 바꾸는지는 이 서버가 정하지 않는다.
8. 톡 계정은 연결만으로 포인트가 옮겨지지 않아야 한다. 포인트는 사람이 '보내기'를 누른 만큼만 나간다. 지금의 `/v1/link/claim`이 포인트를 합친다면 톡 계정(`matrix_user_id`가 있는 계정)에서는 합치지 않게 나눈다.
