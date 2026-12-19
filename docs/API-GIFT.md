# 대화방 선물 서버 약속 (Codex가 만들 것)

화면: `apps/game-web/src/talk/gift.ts`, `gift-data.ts`, `src/pages/gifts.ts`. 자료 모양은 `gift-data.ts`의 `Gift`. 미리보기 동작은 `src/api/gift-mock.ts`.

- 여럿이 나누기는 이미 있는 `/v1/envelopes`를 그대로 쓴다. 기능 이름 `envelope`.
- 한 사람에게 보내기는 아래 주소를 새로 만든다. 기능 이름 `talkgift`. `GET /v1/features`가 `true`를 주기 전에는 화면이 준비 중으로 보인다.

| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| POST `/v1/talk-gifts` `{kind:"points", to, amount, memo}` | 포인트 선물. `to`는 톡 아이디 | `Gift` |
| POST `/v1/talk-gifts` `{kind:"coupon", to, code, memo}` | 내 할인권 선물. `code`는 `/v1/wallet`의 쿠폰 번호 | `Gift` |
| GET `/v1/talk-gifts` | 내가 주고받은 선물, 최근 100개 | `{rows: Gift[]}` |
| GET `/v1/talk-gifts/:id` | 선물 하나 | `Gift` |
| POST `/v1/talk-gifts/:id/accept` | 받는 사람이 받기 | `Gift` |
| POST `/v1/talk-gifts/:id/decline` | 받는 사람이 거절 | `Gift` |
| POST `/v1/talk-gifts/:id/cancel` | 보낸 사람이 취소 | `Gift` |

`Gift`: `{id, kind, title, amount, memo, status, sent, who, at, until}`. `id`는 무작위 16바이트를 소문자 16진수 32자로. `status`는 `waiting accepted declined canceled expired`. `sent`는 내가 보냈는지, `who`는 상대 이름, 시각은 밀리초.

## 서버가 꼭 지킬 것
1. 로그인과 회원 연결 필수. `to`는 `kg_matrix_accounts`로 찾고, 나 자신이면 422, 없는 사람이면 404.
2. 보낸 사람과 받는 사람만 볼 수 있다. 다른 사람에게는 404.
3. 포인트는 100~1,000P, 100P 단위. 한도는 지금 선물·봉투와 **합쳐서** 하루 3,000P, 한 달 10,000P, 받는 쪽 하루 5,000P. `Social::checkSendLimits`, `checkReceiveLimit`, `requireSender`를 그대로 쓴다.
4. 보낼 때 포인트를 먼저 뺀다. 거절, 취소, 24시간 지남은 정확히 한 번만 돌려준다. 취소해도 보낸 한도는 되살리지 않는다.
5. 할인권은 보내는 동안 잠가 다른 곳에서 쓰지 못하게 한다. 받으면 새 번호로 다시 만들고 예전 번호는 못 쓰게 한다. 유효 기간은 그대로.
6. 받기, 거절, 취소는 행을 잠그고 `waiting`일 때만. 아니면 409 `GIFT_DONE`.
7. 모든 POST는 `Idempotency-Key`를 지킨다. 같은 키로 다시 오면 처음 답을 준다.
8. 포인트와 할인권을 돈으로 바꾸거나 파는 기능은 만들지 않는다.
