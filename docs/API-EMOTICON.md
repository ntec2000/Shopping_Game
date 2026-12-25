# 이모티콘 샵 서버 약속 (Codex가 만들 것)

화면: `apps/game-web/src/pages/emoticons.ts`, `src/talk/emoticon.ts`. 세트 이름과 가격: `src/talk/emoticon-data.ts`의 `SETS`. 기능 이름 `emoticon`. `GET /v1/features`가 `true`를 주기 전에는 무료 세트만 쓸 수 있다.

| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| GET `/v1/emoticons` | 내가 가진 유료 세트와 인기 순서 | `{owned: string[], popular: string[]}` |
| POST `/v1/emoticons/:id/buy` `{}` | 포인트로 받기 | `{ok: true}` |
| POST `/v1/emoticons/:id/buy` `{to}` | 친구에게 선물. `to`는 톡 아이디 | `{ok: true}` |

## 서버가 꼭 지킬 것
1. 가격은 서버 표에서 읽는다. 화면이 보낸 값을 믿지 않는다. 없는 세트와 무료 세트는 404.
2. 포인트 빼기와 세트 주기를 한 거래로 묶는다. 이미 가진 세트는 409 `ALREADY_OWNED`, 받을 사람이 이미 가졌으면 409이고 포인트를 빼지 않는다.
3. 모든 POST는 `Idempotency-Key`를 지킨다.
4. 선물 포인트는 하루 선물 한도에 합친다. 나에게는 422, 없는 사람은 404.
5. `popular`는 최근 30일 동안 실제로 받은 수 순서. 받은 수가 적으면 빈 목록을 준다. 지어낸 순위는 보내지 않는다.
6. 돈으로 사는 기능, 되팔기, 포인트로 되돌리기는 없다.

## 다음에 할 것
작가 제안(그림 24개 올리기, 권리 확인, 총관리자 심사)은 그림 저장 서버가 생긴 뒤 붙인다.

## 서버 (0079_emoticons.sql, 2026-12-24)
- 스위치 `features.emoticon`은 기본 0. 총관리자 기능 스위치에서 켠다. SQL을 먼저 넣고 켠다.
- 세트 번호는 `캐릭터-주제`. 캐릭터와 주제별 가격은 `Services/Emoticons.php`의 `WHO`, `PRICE`에 있고, 앱 `emoticon-data.ts`와 같아야 한다.
- 원장에는 `decor:emo-…`로 남아 포인트 현황의 '아이템'으로 보인다.
- 선물한 포인트는 `Social::checkSendLimits`의 하루 3,000P·한 달 10,000P 한도에 합친다. 받는 사람 한도에는 넣지 않는다(포인트가 늘지 않는다).
