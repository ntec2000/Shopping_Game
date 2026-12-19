# 무료 AI와 맞춤 소식

## 톡 서버 AI (`POST /talk-api/ai.php`)

로그인 토큰이 있어야 하고, 한 번에 한 사람씩, 사람마다 분당·하루 횟수를 센다. 글은 저장하지 않는다. Ollama는 `127.0.0.1`에만 연다.

| kind | 보내는 값 | 답 |
|---|---|---|
| `chat` | `messages` 1~12개 `{role: user\|assistant, text}`, 모두 합쳐 6,000자, 마지막은 user | `text` |
| `polish` | `text` 2,000자, `tone` polite, soft, short, fix | `text` |
| `translate` | `text`, `to` ko, en, ja, zh, vi, fil | `text` |
| `note` | `lines` 3~80줄 (짧은 글과 회의록) | `text` 최대 세 줄 |
| `draft` | `name`, `facts` | `text` |
| `summary`, `assistant` | 그대로 | 그대로 |

2026-12-20 이 PC의 `qwen2.5-coder:3b`, `qwen2.5:1.5b`로 실제 실행: 요약은 쓸 만하고, **번역은 시각을 틀리고 말투 다듬기는 뜻을 바꾼다.** 공개 전에 더 큰 모델이 필요하다. `talk-api-config.php`의 `model`만 바꾸면 된다.

코덱스 몫: 운영 서버 모델 고르기와 내려받기, 웹 서버 제한 시간을 AI보다 길게. `AiHandler.php`의 종류 추가와 시험은 끝났다.

## 관심사와 광고

- 고른 관심사와 대화에서 찾은 관심사는 **기기에만** 둔다. 앱은 `GET /v1/ctx/catalog` 목록을 통째로 받아 기기에서 고른다. 서버에 관심사를 보내는 주소는 만들지 않는다.
- 기본은 꺼짐. 만 14세 이상 확인과 동의 뒤에만 켜지고, 광고는 따로 고른 사람에게만 "광고" 표시와 함께 보인다.
- 비밀 방, 숨긴 방, 사라지는 메시지, 민감한 말, 개인 정보가 든 말은 보지 않는다.
- 남은 서버 몫 (총관리자만, 변경 기록에 남김):
  - `GET /v1/admin/ctx` → `{items}`
  - `POST /v1/admin/ctx` `{entry}`: `ContextCards::entry`로 검사해 같은 `id`면 바꾼다
  - `POST /v1/admin/ctx/{id}/delete`
- 관리자 기능 스위치에 더할 이름: `shopmall`, `talkgift`, `envelope`, `emoticon`, `donate`, `deals`(기본 0), `aichat`, `work`, `community`, `story`, `cards`(기본 1)
