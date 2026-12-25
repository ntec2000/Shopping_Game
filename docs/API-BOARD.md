# 전략 보드게임 서버 약속 (12-25)

화면: `apps/game-web/src/games/strat/`. 서버: `deploy/server-patches/boardplay-fedac421.patch`(쇼핑 서버 `fedac421` 위에 붙임). **아직 서버에 넣지 않았습니다.**

기능 이름은 `boardplay`, 기본 꺼짐. 꺼져 있으면 다른 게임처럼 `POST /v1/activity {act:'game', game}`으로 적립합니다.

| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| POST `/v1/board/start` `{game}` | 서버가 씨앗을 정함. 회원마다 게임 하나에 한 판 | `{id, seed}` |
| POST `/v1/board/finish` `{id, moves}` | 기보를 처음부터 다시 두어 끝까지 둔 판인지 확인 | `{credited, balance}` |

`game`은 `bgland bgmarket bgwar bgshadow bgisle`.

## 지킬 것
1. 포인트는 한 판을 끝낸 것에만, 게임 활동 규칙(하루 횟수와 한도) 그대로 줍니다. 이기고 진 것, 점수, 난이도로 바뀌지 않습니다.
2. 컴퓨터의 수도 휴대폰이 정해 보냅니다. 서버는 규칙에 맞는지만 압니다. 그래서 **이긴 기록을 순위나 보상에 쓰지 않습니다.**
3. 10초 안에 끝난 판은 0P, 요청은 1분에 12번, 기보는 800수까지. 기보는 저장하지 않습니다.
4. 켜져 있으면 이 다섯 게임은 `/v1/activity`로 바로 받을 수 없습니다.
5. 규칙은 화면(TS)과 서버(PHP) 두 곳에 있습니다. 한쪽을 고치면 `board-plays.json`(기보 60판)으로 양쪽 시험을 함께 돌립니다. 난수와 섞기도 같아야 합니다.

## 설치
- 순서: 백업 → 패치 → SQL `0088_board_plays.sql` → `php apps/api-php/tests/BoardRulesTest.php` → 스위치 켜기. 되돌리기는 스위치 끄기, `DROP TABLE kg_board_plays`.
- 오늘의 포인트 목록에 id 5개가 늘어 64개가 됩니다. 카드 대결(`cardduel`)이 함께 들어가면 65개이니 `TodayPointsTest`의 수를 맞춥니다.
- 시험(MariaDB 10.11): 규칙 191개, 한 판 24개 통과.
