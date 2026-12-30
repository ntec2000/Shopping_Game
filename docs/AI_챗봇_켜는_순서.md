# 까까바 AI 챗봇 켜는 순서 (지금 톡 서버 PC)

사용자 결정(2026-12-30): 시험 기간에는 AI를 **켜 둔다**. 설치는 사용자가 서버 PC 앞에서 "왔어"라고 한 뒤에 한다. 카페24로 옮긴 뒤는 [카페24_이전_안내.md](카페24_이전_안내.md).

## 되는 것
- **AI 비서**(채팅 목록의 '까까바 AI'): 물으면 글자가 이어서 나온다. 멈추기, 새 대화, 관련 화면 열기 단추. 앱 쓰는 법은 `AppGuide.php`에 적힌 것만 답하고, 없으면 모른다고 한다.
- 글 다듬기, 답장 초안, 번역, 요약, 상품 설명
- **대화방 안**: 입력창의 + → AI → 묻기, 내 글 다듬기, 답장 초안, 번역. 결과는 입력창에만 들어가고 보내기는 회원이 누른다. 비밀 대화에는 나오지 않는다.

답은 틀릴 수 있다. 시험에서 답장 초안은 가끔 어색했고, 여행 일정은 순서가 맞지 않는 곳이 있었다.

## 1. 백업
`C:\xampp\htdocs`의 앱 폴더(`talk-api` 포함)와 `C:\xampp\talk-api-config.php`를 날짜를 붙인 폴더에 복사한다. 작업분담 문서의 '서버 변경 기록'에 시작 시각을 적는다.

## 2. 모델
SKT A.X 4.0 Light(Apache-2.0)를 4.4GB로 줄인 파일을 쓴다. 앱은 `kkakkaba-ai`라는 이름만 부르므로 나중에 모델을 바꿔도 앱 설정은 그대로다.
```
ollama pull hf.co/Ghiwook/A.X-4.0-Light-Q4_K_M-GGUF
ollama cp hf.co/Ghiwook/A.X-4.0-Light-Q4_K_M-GGUF kkakkaba-ai
ollama run kkakkaba-ai "안녕"
```
이미 받아 둔 A.X가 있으면(`ollama list`) `ollama cp 그이름 kkakkaba-ai`만 한다. Ollama는 `127.0.0.1`에만 열어 둔다. 윈도우 환경 변수 `OLLAMA_KEEP_ALIVE=24h`를 넣으면 첫 답이 늦지 않다(메모리를 계속 쓴다).

## 3. 서버 파일
`deploy/talk/talk-api`에서 다섯 파일을 넣는다: `AiHandler.php`, `CloudAi.php`, `OllamaStream.php`, `AppGuide.php`를 먼저, `ai.php`를 마지막에. 운영의 `LocalHttp.php`에 `aiUrl`이 있는지 먼저 확인하고(`findstr aiUrl LocalHttp.php`), 있으면 그 파일은 바꾸지 않는다. SQL은 없다.

## 4. 설정
`C:\xampp\talk-api-config.php`에 `talk-api-config.example.php`의 `ai` 칸을 옮긴다(`setup-config.php`는 이 칸을 넣지 않는다).
```php
'ai' => [
    'provider' => 'ollama', 'url' => 'http://127.0.0.1:11434/api/chat', 'key' => '', 'model' => 'kkakkaba-ai',
    'timeout' => 120, 'dir' => 'C:/xampp/tmp/talk-ai', 'perMinute' => 6, 'perDay' => 100,
],
```
`dir`은 웹 폴더 밖이어야 한다. Apache의 `Timeout`이 120보다 작으면 130으로 올리고 `httpd -t` 뒤에 다시 읽는다. 앱의 총괄 관리자 화면에서 AI 스위치가 켜져 있는지 본다.

## 5. 앱 화면
이 가지의 화면을 최종판과 합친 묶음으로 설치한다. 화면이 옛것이어도 3번과 4번만으로 예전 AI 비서는 움직인다.

## 6. 확인
1. 로그인 없이 `https://주소/talk-api/ai.php` POST → 401
2. 휴대폰에서 '친구는 어떻게 추가해요?' → 글자가 이어서 나오고 [친구 열기]가 보인다
3. 대화방 + → AI → 답장 초안 → 입력창에 넣기
4. 글자가 이어지지 않고 한꺼번에 나오면 Apache의 압축(mod_deflate)에서 `application/x-ndjson`을 뺀다

## 되돌리기
끄기만 하려면 총괄 관리자 화면의 AI 스위치를 끈다(바로 멈춘다). 완전히 되돌리려면 1번의 파일과 설정을 다시 넣는다.
