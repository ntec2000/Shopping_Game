# 가상 매장 미니게임 (카드 뒤집기 · 상품 격파)

모든 매장·상품·가격은 게임용 **가상 데이터**다 (`data/catalog.json`, 매장 20곳 × 메뉴 4개). 실제 매장과 관계없다.

## 사진
- 매장 4곳(한상차림 식당, 모퉁이 커피, 아침빵 공방, 린넨앤코)의 메뉴 16개는 Canva AI로 만든 사진이다 (`apps/game-web/public/stores/*.webp`, 192px).
- Canva 생성 한도가 다 차서 나머지 16곳은 매장 색 바탕에 상품 이모지를 얹은 일러스트로 표시된다 (catalog의 `emoji`). 사진을 같은 이름(`sNN-K.webp`)으로 넣고 catalog의 `img`를 채우면 바로 바뀐다.
- 로고·상표가 없는 일반 상품 사진만 쓴다.

## 판정 (서버, `apps/api-php/src/Services/MiniGames.php`)
| 게임 | 서버가 하는 일 | 보상 (개발값) |
|---|---|---|
| 카드 뒤집기 | CSPRNG로 배치 생성·DB 보관, 카드 한 장씩 공개, 짝 판정, 3분 제한, 쌍당 1.5초보다 빨리 끝나면 보상 없음 | 12장 10P · 16장 15P · 20장 20P |
| 가격 맞히기 | 문제 5개·보기 4개 생성, 정답 위치는 DB에만, 순서대로만 답 받음, 2분 제한 | 4개 이상 맞히면 10P (하루 1회) |
| 상품 격파 | 출현표(40개) 생성·보관, 결과는 서버 시계로 30초가 지난 뒤에만 받음. 없는 표적·중복·화면에 없던 시각·미래 시각·90ms 미만 연속 명중 제외 | 10개 5P · 20개 10P · 30개 15P |

- 게임 종류별 **하루 3회** 보상 (KST, `kg_daily_reward_counters`의 `mini_memory`·`mini_shoot`). 한도는 `kg_app_config` policy의 `mini`로 바꾼다.
- 지급은 원장 `source_key = mini:{세션ID}`로 한 번만. 같은 세션 결과를 동시에 8번 보내도 한 번만 정산된다 (테스트).
- 확률형 보상이 아니다: 보상은 실력(짝 맞히기, 명중 수)으로만 정해진다.

## API
`GET /v1/stores`, `GET /v1/minigames/status`, `POST /v1/minigames/memory {storeId|null, pairs}`, `POST /v1/minigames/memory/{id}/flip {index}`, `POST /v1/minigames/quiz`, `POST /v1/minigames/quiz/{id}/answer {q, choice}`, `POST /v1/minigames/shoot {storeId}`, `POST /v1/minigames/shoot/{id}/finish {hits:[{t, at}]}` (POST는 Idempotency-Key 필수).

## 배포 추가분 (전체 순서는 deploy/CHECKLIST.md, 묶음은 deploy/build.sh)
1. `db/mariadb/0003_minigames.sql` 적용 (kg_ 표 1개 추가, kova_* 무관).
2. `data/catalog.json` → 서버 `/kg-api/data/catalog.json` (또는 `KG_CATALOG` 경로).
3. 웹 빌드(`dist/`)를 `/www/reward/`에 올리면 `stores/` 사진도 함께 올라간다.

## 남은 것
- 슈팅의 명중 기록은 클라이언트가 보낸다. 서버 검증으로 대부분의 조작을 걸러내지만, 사람 같은 자동 입력까지 막으려면 보상 한도를 낮게 유지하고 이상 패턴(매판 만점 등)을 감사 로그로 본다.
- 운영 포인트 값·한도는 승인 전 개발값이다 (docs/approvals.md).
