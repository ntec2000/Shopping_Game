# 활동 포인트 서버 약속 (Codex가 만들 것)

화면: `apps/game-web/src/talk/earn-data.ts`(활동 이름과 나누는 규칙), `src/ui/earn.ts`(알리기), `src/pages/extras.ts`(오늘의 미션 아래 목록). 미리보기 동작은 `src/api/activity-mock.ts`.

기능 이름은 `activity`. `GET /v1/features`가 `true`를 주기 전에는 화면이 아무것도 보내지 않는다.

| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| GET `/v1/activity` | 오늘 받을 수 있는 활동 | `{rows: [{id, points, done}]}` |
| POST `/v1/activity` `{act}` | 활동 하나를 마쳤다고 알림 | `{credited, balance}` |

`act`는 `talk post comment answer market work news ai card money pet` 가운데 하나. 다른 값은 422.

## 서버가 꼭 지킬 것
1. 로그인과 회원 연결이 있어야 한다.
2. 얼마를 줄지는 서버 설정으로 정한다. 화면이 보낸 금액은 받지 않는다. 연습용 값은 활동마다 30P.
3. 한 활동은 한국 날짜로 하루 한 번. 원장 `source_key`를 `activity:날짜:act`로 두어 두 번 들어가지 않게 한다. 이미 받았으면 오류 대신 `credited: 0`.
4. 하루 한도는 `daily.caps.activity`(연습용 값 300P)와 전체 한도를 함께 지킨다.
5. 쇼핑 서버는 톡에서 정말 그 일을 했는지 확인할 수 없다. 그래서 금액을 작게 두고, 횟수 제한(한 사람 1분에 20번)과 이상한 계정 찾기에 넣는다.
6. 글 내용, 방 아이디, 상대 이름은 받지도 적지도 않는다.
7. 후기, 게임 결과, 돈을 쓴 일에는 이 포인트를 주지 않는다.
