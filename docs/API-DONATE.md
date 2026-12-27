# 기부와 한 줄 소식 서버 약속 (Codex가 만들 것)

## 기부와 응원: 기능 이름 `donate`
화면: `apps/game-web/src/pages/donate.ts`. 자료 모양: `src/market/donate.ts`의 `Project`, `Donations`.

| 요청 | 하는 일 | 돌려줄 것 |
|---|---|---|
| GET `/v1/donations` | 모으는 기부와 내가 보탠 합계 | `{projects: Project[], total}` |
| POST `/v1/donations/:id` `{points}` | 포인트 보태기. 100~3,000P, 100P 단위 | `Project` |
| POST `/v1/donations/:id/cheer` `{}` | 응원. 한 사람 한 번, 여러 번 와도 한 번 | `Project` |

1. 회원의 돈을 받지 않는다. 보탠 포인트는 없애고, **회사가** 정한 금액을 등록된 기관에 기부한다. 회원에게 영수증은 없다.
2. 기부 글은 총관리자만 만든다. 기관 이름은 기관의 허락을 받은 것만 적는다. 기부한 뒤 확인서 주소(`proof`, https)를 올린다.
3. 포인트 빼기와 기록을 한 거래로 묶고 `Idempotency-Key`를 지킨다. 마감한 뒤에는 409 `CLOSED`.
4. 한 사람 하루 한도는 총관리자가 정한다. 처음 값은 3,000P.
5. 회원이나 회사가 남에게서 돈을 모으는 기능은 기부금품법 등록이 필요해서 만들지 않는다.

## 흐르는 한 줄 소식: `GET /v1/feed/live`에 더할 것
- `stocks`: `{date: "12월 18일", items: [{name, price, rate}]}` 또는 `null`. 공공데이터포털 금융위원회 지수 시세의 가장 최근 종가. `rate`는 등락률(%). 하루 한두 번만 받아 저장해 둔다. 열쇠(`KG_DATA_GO_KEY`)가 없으면 `null`.
- `ads`: `[{title, url}]`. 총관리자가 승인한 광고만, 3개까지. `url`은 `https://`나 `#/`로 시작. 화면이 "광고"라고 표시한다.
