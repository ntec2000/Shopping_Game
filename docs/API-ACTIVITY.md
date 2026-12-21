# 활동 포인트 서버 약속 (12-22 07:50)

화면: `apps/game-web/src/talk/earn-data.ts`(활동 이름과 나누는 규칙), `src/ui/earn.ts`(알리기), `src/pages/extras.ts`(오늘의 미션 아래 목록). 미리보기 동작은 `src/api/activity-mock.ts`.

기능 이름은 `activity`. `GET /v1/features`가 `true`를 주기 전에는 화면이 아무것도 보내지 않는다.

| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| GET `/v1/activity` | 오늘 받을 수 있는 활동 | `{rows: [{id, points, done}]}` |
| POST `/v1/activity` `{act, ref?}` | 활동 하나를 마쳤다고 알림 | `{credited, balance}` |

총관리자는 `GET /v1/admin/activity-policy`로 조회하고 `POST /v1/admin/activity-policy`로 변경한다. 두 값 모두 정수로 보낸다. 요청과 응답은 `{points, dayCap}`이며 기본값은 각각 30과 0이다. 기존 관리자 세션과 쓰기 헤더를 사용한다. 변경과 감사 기록은 한 거래에서 저장한다.

`act`는 `talk post comment answer market work news ai card money pet friend game` 가운데 하나. 다른 값은 422.

## 서버가 꼭 지킬 것
1. 로그인과 회원 연결이 있어야 한다.
2. 얼마를 줄지는 서버 설정으로 정한다. 화면이 보낸 금액은 받지 않는다. 연습용 값은 활동마다 30P.
3. `ref`가 없으면 같은 사람이 같은 활동으로 받은 시점부터 60초가 지나야 다시 받는다. `ref`는 소문자 영문과 숫자 16~64자다. 있으면 `activity:{user}:{act}:{ref}`로 한 번만 준다. 중복은 `credited: 0`이다. 오늘 받았으면 `done`이 참이며 재지급 가능 여부와 별개다.
4. 한 번에 0~1,000P이고 한국 날짜 기준 하루 한도는 0~1,000,000P다. 0이면 제한이 없다. 활동은 다른 보상과 한도를 분리한다. 남은 한도보다 큰 요청은 전액 미지급하고 `ref`를 소진하지 않는다. 기존에 저장된 `daily.caps.activity` 값은 기본값에 우선한다.
5. 쇼핑 서버는 톡에서 정말 그 일을 했는지 확인할 수 없다. 그래서 금액을 작게 두고, 횟수 제한(한 사람 1분에 20번)과 이상한 계정 찾기에 넣는다.
6. 글 내용, 방 아이디, 상대 이름은 받지도 적지도 않는다.
7. 후기는 제외한다. 게임은 승패와 관계없이 앱이 한 판을 끝낸 시점에 알린다. 서버는 게임 완료나 친구 추가 사실을 독립 검증하지 않는다.
