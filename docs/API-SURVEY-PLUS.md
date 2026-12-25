# 설문 더하기: 조건 질문과 앱 안 설문 카드 (서버에 부탁)

화면은 만들어 두었고 스위치 `surveyplus`(기본 꺼짐) 뒤에 있습니다. 서버가 없으면 화면은 지금과 똑같습니다.
먼저 `0085_surveys.sql`과 `Surveys.php`(`claude/referral-adline-server`)가 설치되어 있어야 합니다. 1~3은 서버 가지에 만들었습니다(SQL 0089, `Surveys.php`, `tests/SurveysTest.php`). 틀린 값은 422입니다.

모임 게시판의 조건 질문, 신청서, 표로 저장은 톡의 글과 답글만 쓰므로 서버 변경이 **없습니다**.

## 1. 조건 질문 (`Surveys.php`)
질문에 `when`이 붙을 수 있습니다. 없으면 모두에게 묻습니다.

```json
{ "q": "아쉬운 점은?", "options": ["맛", "가격"], "kind": "multi", "when": { "q": 0, "is": ["아니요"] } }
```

- `when.q`는 0부터 세는 **앞에 있는** 질문의 차례이고, 보기가 있는 질문만 됩니다. `when.is`는 그 질문의 보기 가운데 1개 이상입니다. 맞지 않으면 만들 때 400 `SURVEY_WHEN`.
- 묻는 때: 기준 질문도 물은 질문이고, 그 답(`multi`는 ` / `로 나눈 것) 가운데 하나라도 `is`에 있을 때. 앞에서부터 차례로 셉니다.
- `questions()`: 확인한 `when`을 저장하고 `view`의 `questions`에 그대로 줍니다.
- `said()`: 묻지 않은 질문의 답은 빈 글로 바꿉니다. 꼭 답해야 하는 질문이어도 `SURVEY_MUST`를 내지 않습니다.
- `tally()`: 묻지 않은 답은 세지 않고, 줄에 `when`을 함께 줍니다.
- 앱의 같은 규칙: `apps/game-web/src/talk/app/club3.ts`의 `asked`, `onlyAsked`. 시험: `test/club3.test.ts`.

## 2. 앱 안 설문 카드
`GET /v1/surveys/now?at=home|mall|game` (로그인)

```json
{ "survey": { "id": "0123456789ab", "title": "우리 앱 쇼핑은 어떠세요?", "asks": 3 } }
```

- 보여 줄 것이 없으면 `{ "survey": null }`. `at`이 다른 값이면 400.
- 관리자가 고른 설문 가운데 기간 안이고, 끝나지 않았고, 이 회원이 아직 답하지 않은 가장 새것 하나. 답했는지는 지금의 `voter()`로 확인하고 회원 번호는 따로 적지 않습니다.
- `App.php`에서 `/v1/surveys/{12자리}`보다 **먼저** 맞춰야 합니다.
- 앱은 하루 한 번만 묻고, 한 번 보인 설문은 그 기기에서 다시 보이지 않습니다.

## 3. 관리자가 고르기
SQL `0089_survey_spots.sql`:

```sql
CREATE TABLE kg_survey_spots (
  spot ENUM('home','mall','game') NOT NULL,
  survey_id CHAR(12) NOT NULL,
  starts_at DATETIME(3) NOT NULL,
  ends_at DATETIME(3) NOT NULL,
  PRIMARY KEY (spot, survey_id)
);
```

- `GET /v1/admin/survey-spots`, `POST /v1/admin/survey-spots {spot, surveyId, startsAt, endsAt}`, `POST /v1/admin/survey-spots/remove {spot, surveyId}`. 총관리자만, 바꾼 기록을 남깁니다.
- `Surveys::drop()`에서 이 표의 줄도 함께 지웁니다.
- 관리자 화면: 매장·광고 → 앱 안 설문.

## 4. 켜는 순서
0085와 `Surveys.php` 확인 → 1~3 시험 DB에서 시험 → `docs/openapi.yaml` → 사용자 승인 뒤 운영 적용 → 마지막에 `surveyplus` 켜기.
1이 없는 서버에서 켜면 조건이 저장되지 않아 모두에게 묻게 되므로 먼저 켜지 않습니다.

## 하지 않는 것
설문과 신청서에 현금이나 할인권 보상을 더하지 않습니다. 앱 전체 설문은 이름 없이 받으므로 이름이 필요한 신청서는 모임 게시판에서만 받습니다.
