# 무료 AI와 맞춤 소식

## 톡 서버 AI (`POST /talk-api/ai.php`)

로그인 토큰이 있어야 하고, 한 번에 한 사람씩, 사람마다 분당·하루 횟수를 센다. 글은 저장하지 않는다. Ollama는 `127.0.0.1`에만 연다. 켜는 순서는 [AI_챗봇_켜는_순서.md](AI_챗봇_켜는_순서.md), 사무실 AI와 바깥 회사 연결은 [카페24_이전_안내.md](카페24_이전_안내.md).

| kind | 보내는 값 | 답 |
|---|---|---|
| `chat` | `messages` 1~12개 `{role: user\|assistant, text}`, 모두 합쳐 6,000자, 마지막은 user | `text`, 앱 안내를 찾았으면 `links: [{name, go}]` |
| `reply` | `text` 받은 글 2,000자, `tone` | `text` 답장 초안 최대 세 줄 |
| `info` | 없음 | `name`, `chat`, `stt`, 바깥 회사만 쓰는 서버면 `only: true` |
| `polish` | `text` 2,000자, `tone` polite, soft, short, fix | `text` |
| `translate` | `text`, `to` ko, en, ja, zh, vi, fil | `text` |
| `note` | `lines` 3~80줄 (짧은 글과 회의록) | `text` 최대 세 줄 |
| `draft` | `name`, `facts` | `text` |
| `summary`, `assistant` | 그대로 | 그대로 |

이어서 받기: `chat`에 `Accept: application/x-ndjson`을 붙이면 `{"delta":"글"}` 줄이 오고 마지막 줄은 `{"done":true,"text","links"}`이다. `done:true`가 없이 끝나면 버린다. 받는 쪽이 끊으면 AI도 멈춘다. 붙이지 않으면 예전처럼 JSON 한 번.

`OUT_ONLY`(503): 이 서버에는 우리 AI가 없고 회원이 바깥 회사 AI를 켜지 않았다.

앱 쓰는 법은 `AppGuide.php`에서 찾아 넣는다. 화면이나 규칙이 바뀌면 그 파일의 글도 고친다.

2026-12-20 이 PC의 `qwen2.5-coder:3b`, `qwen2.5:1.5b`로 실제 실행: 요약은 쓸 만하고, **번역은 시각을 틀리고 말투 다듬기는 뜻을 바꾼다.** 공개 전에 더 큰 모델이 필요하다. `talk-api-config.php`의 `model`만 바꾸면 된다.

코덱스 몫: 운영 서버 모델 고르기와 내려받기, 웹 서버 제한 시간을 AI보다 길게. `AiHandler.php`의 종류 추가와 시험은 끝났다.

## 답을 보여 주는 모양 (화면)

`AI 비서`의 물어보기와 요약 답은 `talk/kit/answer.ts`가 나누고 `talk/answer-ui.ts`가 그린다. 서버 응답(`text`)과 저장하지 않는 규칙은 그대로다.

- 쓰는 모양: 결론 상자, 제목, 표(✓ ✗ 아이콘), 이어지는 순서, 목록, 체크 목록(눌러도 저장하지 않음), 소스 코드(글자로만)
- 막는 것: AI가 쓴 HTML은 실행하지도 그리지도 않는다. 태그, 스크립트, 링크, 그림 주소는 빼고 뺀 개수를 알린다. 요소는 정해 둔 것만 만들고 글은 글자(textContent)로만 넣는다
- 계약·세금·의료·법률·돈 이야기에는 '원문 확인' 문구가 붙는다(다듬기·번역·상품 설명 포함). 낱말로 찾으므로 빠질 수 있어 화면 아래의 늘 있는 안내는 지우지 않는다
- 다듬기·번역·상품 설명은 회원이 가져다 쓸 글이라 모양을 바꾸지 않는다
- 생각은 [Answer me with HTML](https://github.com/QingYunA/answer-me-with-html)(MIT, 0.6.6을 읽음)에서 얻었다. 코드는 가져오지 않았고 설치하지 않았다

코덱스에게 부탁(아직 안 함): `AiHandler.php`의 `chat` 안내 끝에 다음 한 문장을 더하면 표와 순서가 더 자주 나온다. `Use a Markdown table for comparisons, a numbered list for steps and "- [ ]" for checklists; never output HTML, links or image addresses.` 더하지 않아도 화면은 잘 돌고, 보통 글은 지금처럼 보인다.

## 관심사와 광고

- **광고와 소식은 회원이 '좋아하는 것'에서 직접 고른 관심사로만 고른다(2026-12-26 사용자 결정).** 대화 글은 서버에서도 기기에서도 광고를 고르는 데 쓰지 않는다. 대화에서 키워드를 찾는 기능은 다시 만들지 않는다.
- 고른 관심사는 **기기에만** 둔다. 앱은 `GET /v1/ctx/catalog` 목록을 통째로 받아 기기에서 고른다. 카드의 `topic`이 고른 관심사이거나, `words`에 그 관심사의 낱말(`talk/app/likes.ts`)이 들어 있으면 맞는 것. 서버에 관심사를 보내는 주소는 만들지 않는다.
- 기본은 꺼짐. 만 14세 이상 확인과 동의 뒤에만 켜지고, 광고는 따로 고른 사람에게만 "광고" 표시와 함께 보인다.
- 받은 사람 화면에만, 방금 받은 메시지 아래에 붙는다. 비밀 방, 숨긴 방, 사라지는 메시지에는 붙이지 않는다.
- 남은 서버 몫 (총관리자만, 변경 기록에 남김):
  - `GET /v1/admin/ctx` → `{items}`
  - `POST /v1/admin/ctx` `{entry}`: `ContextCards::entry`로 검사해 같은 `id`면 바꾼다
  - `POST /v1/admin/ctx/{id}/delete`
- 관리자 기능 스위치에 더할 이름: `shopmall`, `talkgift`, `envelope`, `emoticon`, `donate`, `deals`(기본 0), `aichat`, `work`, `community`, `story`, `cards`(기본 1)
