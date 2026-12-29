# 이모티콘 샵 서버 약속 (Codex가 만들 것)

화면: `apps/game-web/src/pages/emoticons.ts`, `src/talk/emoticon.ts`. 세트 이름과 가격: `src/talk/emoticon-data.ts`의 `SETS`, 움직이는 묶음은 `src/talk/emo-live-data.ts`의 `PACKS`. 기능 이름 `emoticon`(처음에는 꺼짐).

**12-29 사용자 결정: 움직이는 이모티콘 40묶음(`live-이름`)은 포인트로 받는다.** 값은 `rules.emoSpecial`(처음 300P, 관리자 '모든 설정'에서 바꿈). 직접 그린 캐릭터 묶음 140개와 이모지는 무료다. 스위치가 꺼져 있으면 값을 받을 서버가 없으므로 모두 무료로 보인다. 켜져 있는데 서버가 답하지 않으면 움직이는 묶음은 잠겨 있다.

| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| GET `/v1/emoticons` | 포인트로 받는 묶음 종류, 내가 가진 유료 세트, 인기 순서 | `{paid: ['live'], owned: string[], popular: string[]}` |
| POST `/v1/emoticons/:id/buy` `{}` | 포인트로 받기 | `{ok: true}` |
| POST `/v1/emoticons/:id/buy` `{to}` | 친구에게 선물. `to`는 톡 아이디 | `{ok: true}` |

## 서버가 꼭 지킬 것
1. 가격은 서버 표에서 읽는다. 화면이 보낸 값을 믿지 않는다. 없는 세트와 무료 세트는 404.
2. 포인트 빼기와 세트 주기를 한 거래로 묶는다. 이미 가진 세트는 409 `ALREADY_OWNED`, 받을 사람이 이미 가졌으면 409이고 포인트를 빼지 않는다.
3. 모든 POST는 `Idempotency-Key`를 지킨다.
4. 선물 포인트는 하루 선물 한도에 합친다. 나에게는 422, 없는 사람은 404.
5. `popular`는 최근 30일 동안 실제로 받은 수 순서. 받은 수가 적으면 빈 목록을 준다. 지어낸 순위는 보내지 않는다.
6. 돈으로 사는 기능, 되팔기, 포인트로 되돌리기는 없다.

## 켜는 순서
1. `deploy/server-patches/emoticon-live-c63916ee.patch`를 서버 가지에 넣고 시험한다. 새 SQL은 없다(`0079_emoticons.sql`이 들어 있어야 함). `App.php`가 아니라 `Services/Emoticons.php`, `Services/Settings.php` 두 파일만 바뀐다.
2. 새 화면 묶음을 설치한다.
3. 마지막에 `features.emoticon`을 1로 한다. 되돌릴 때는 0으로만 바꾸면 모두 무료로 돌아가고, 받은 묶음 기록은 남는다.

이미 보낸 이모티콘은 그대로 보인다. 예전에 공짜로 쓰던 움직이는 묶음은 켠 뒤에 포인트로 받아야 다시 보낼 수 있고, 받으면 즐겨찾기와 최근 사용도 돌아온다.

## 다음에 할 것
작가 제안(그림 24개 올리기, 권리 확인, 총관리자 심사)은 그림 저장 서버가 생긴 뒤 붙인다.
