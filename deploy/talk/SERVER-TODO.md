# 서버가 켜진 뒤 할 일 (까까바톡)

2026-12-18 클라우드에서 정리. 채팅 서버(Synapse)·서버 PC가 꺼져 있어 아래는 **아무것도 실행하지 않았습니다.**
순서대로, 각 단계의 확인 결과를 보고 다음으로 넘어갑니다.

> 12-19: 톡 앱을 인터넷에 여는 순서는 `deploy/RELEASE.md` 2단계에 정리했습니다. 이 문서의 3·4장과 겹치면 그쪽을 따릅니다.

## 1. 12-17 보안 점검에서 남은 명령 (먼저)
12-17 안내한 4개 명령을 서버의 **관리자 PowerShell**에서 한 번씩 실행합니다 (명령 원문은 그날 채팅 기록에 있음).
1. 기존 채팅 서버(`talk.kkakkaba.com`, 8008)를 집·Tailscale에서만 열기 → `CHANGED`
2. Apache 버전 숨기기(`ServerTokens Prod`, `ServerSignature Off`, `TraceEnable Off`) → `CHANGED`
3. `httpd.exe -t` → `Syntax OK`일 때만 재시작
4. `kkakkabatalk.com`에 보안 헤더 `.htaccess` 넣고 `/admin/` 닫기 → `OK 200`

## 2. 시험 채팅 서버(18008) 점검
- 켜져 있는지: `curl.exe -s http://127.0.0.1:18008/_matrix/client/versions`
- 가입 막힘: `curl.exe -s -X POST http://127.0.0.1:18008/_matrix/client/v3/register -d "{}"` → `M_FORBIDDEN`
- 관리자 주소가 밖에서 안 열리는지 (공개 뒤): `https://kkakkabatalk.com/_synapse/admin/v1/server_version` → 403

## 3. 공개용 설정 적용 (사용자 확인 뒤)
1. `homeserver.yaml` 백업 → [homeserver-public.example.yaml](homeserver-public.example.yaml)의 값 합치기 → Synapse 재시작
2. `httpd-vhosts.conf` 백업 → `kkakkabatalk.com`의 `<VirtualHost *:443>` 안에 [apache-kkakkabatalk-matrix.example.conf](apache-kkakkabatalk-matrix.example.conf) 넣기 → `httpd.exe -t` → 재시작
3. [well-known-client.json](well-known-client.json)을 `C:\xampp\htdocs\kkakkabatalk.com\.well-known\matrix\client`(확장자 없음)로 복사
4. 확인: 휴대폰 LTE에서 `https://kkakkabatalk.com/_matrix/client/versions`가 열리고, `/_matrix/federation/v1/version`은 403

`C:\apache-certs`와 HTTPS 부분(인증서 줄)은 바꾸지 않습니다.

### 3-1. 12-19 보안 보완 (3번을 할 때 함께)
- `httpd.conf`에 `ServerTokens Prod` 한 줄(버전 숨기기). 나머지(`TraceEnable Off`, 가짜 접속 주소 지우기, 보안 헤더, 주소 뒤 `?값`을 남기지 않는 접속 기록)는 예시 conf에 들어 있습니다.
- 접속 기록: 이 사이트에 이미 `CustomLog` 줄이 있으면 지우고 예시의 줄만 남깁니다. 두 줄이 같이 있으면 간편 로그인 1회용 토큰이 예전 기록에 계속 남습니다.
- 모임 찾기는 `room_list_publication_rules`(예시의 `action: allow`)가 있어야 열립니다. 모임장이 직접 켠 모임만 로그인한 회원에게 보입니다. 확인: 앱의 커뮤니티 → [모임 찾기]
- `homeserver.yaml`의 `media_upload_limits`(한 사람 1시간 200MB, 1주 2GB)는 Synapse 1.139 이상에서만 넣습니다. `docker exec <컨테이너> python -c "import synapse;print(synapse.__version__)"`로 먼저 확인합니다.
- 확인: `curl.exe -sI https://kkakkabatalk.com/`의 `Server:`에 버전이 없고, `curl.exe -s -o NUL -w "%{http_code}" -X TRACE https://kkakkabatalk.com/`가 405.

## 4. 채팅 계정으로 쇼핑 로그인 켜기 (이번 PR)
1. DB에 `db/mariadb/0026_matrix_accounts.sql` 실행
2. 쇼핑 API `config.php`에 추가
   - `KG_MATRIX_URL` = 쇼핑 API 서버에서 닿는 Synapse 주소 (같은 PC면 `http://127.0.0.1:18008`)
   - `KG_MATRIX_SERVER_NAME` = Matrix ID의 `:` 뒤 이름
3. 먼저 확인: 쇼핑 API 서버에서 `curl -s "http://127.0.0.1:18008/_matrix/federation/v1/openid/userinfo?access_token=x"` → `M_UNKNOWN_TOKEN` 같은 JSON이 오면 연결됨
   - 12-20부터 쇼핑 API도 이 PC에 설치합니다([INSTALL-20261220.md](INSTALL-20261220.md) 3단계). 1~3번은 설치 프로그램이 대신 합니다.
   - 쇼핑 API가 kkakkaba.com(다른 서버)에 있으면 18008이 그 서버에서 안 보입니다. 이때는 openid만 따로 여는 방법을 정해야 합니다(사용자 결정).

## 5. 첨부 원본 삭제 켜기 (사용자 결정 12-18: 서버 PC에 둠)
> 12-19에 고쳤습니다: 이제 **올린 사람이 본인인 파일만** 지웁니다. 전달한 남의 사진은 남습니다. 꼭 이 판(12-19 이후)의 `MediaDelete.php`를 쓰세요. 실제 Synapse로는 아직 시험하지 않았으니, 켠 뒤 시험 계정 두 개로 "친구 사진을 전달하고 내 글을 지워도 친구 사진이 남는지" 먼저 확인합니다.

1. 첨부 삭제 전용 Synapse 관리자 계정을 만들고 그 계정의 access token을 받음 (사용자가 직접)
2. [talk-api-config.example.php](talk-api-config.example.php)를 `C:\xampp\talk-api-config.php`로 복사해 값 채우기 (웹 루트 밖)
3. `talk-api/`의 `media-delete.php`, `MediaDelete.php`, `LocalHttp.php` **세 파일을** `C:\xampp\htdocs\kkakkabatalk.com\talk-api\`에 복사
4. 확인: 토큰 없이 부르면 `401`, 설정 파일이 없으면 `503`
   `curl.exe -s -X POST -H "Origin: https://kkakkabatalk.com" https://kkakkabatalk.com/talk-api/media-delete.php`

## 5-1. 간편 로그인·QR 로그인도 기기 하나만 (12-20 추가)

5번의 설정 파일(`adminToken`)이 있으면 됩니다. `talk-api/`의 `one-device.php`, `OneDevice.php`, `LocalHttp.php`가 있어야 하고 앱 묶음에 들어 있습니다.
- 설정 전에는 503이라 앱이 그냥 넘어갑니다. 간편 로그인으로 두 기기에 로그인할 수 있는 상태입니다.
- 확인: 토큰 없이 부르면 401. `curl.exe -s -X POST -H "Origin: https://kkakkabatalk.com" https://kkakkabatalk.com/talk-api/one-device.php`
- 확인: 간편 로그인 계정으로 휴대폰에 로그인한 뒤 다른 브라우저에서 로그인하면 휴대폰이 로그아웃됩니다.

## 5-2. 앱을 닫아도 오는 알림 (12-20 추가)

따로 설치할 프로그램은 없습니다. 앱 묶음에 든 `talk-api/push.php`, `PushGate.php`, `LocalHttp.php`가 알림을 내보냅니다. 알림에는 "새 메시지가 도착했어요."와 방 번호만 들어가고, 대화 내용과 보낸 사람은 넣지 않습니다.
1. 5번의 `C:\xampp\talk-api-config.php`에 `push` 줄을 넣습니다([예시](talk-api-config.example.php)). `C:\xampp\talk-push` 폴더는 저절로 생기고 안에 서명 열쇠(`vapid.pem`)가 들어갑니다. 웹 폴더 밖에 두고 백업에 넣습니다. 지우면 모두 알림을 다시 켜야 합니다.
2. Apache 설정에 `Alias /_matrix/push/v1/notify` 줄을 넣고([예시](apache-kkakkabatalk-matrix.example.conf)) `httpd.exe -t`가 `Syntax OK`일 때만 다시 시작합니다.
3. 확인
   - `curl.exe -s https://kkakkabatalk.com/talk-api/push.php` → `key`와 `url`이 나옴. 503이면 1번 설정이 없는 것
   - **Synapse가 도는 곳 안에서**(WSL이나 Docker면 그 안에서) `curl -s -X POST -d '{}' https://kkakkabatalk.com/_matrix/push/v1/notify` → `INVALID_REQUEST`. 응답이 없으면 공유기가 안에서 밖 주소로 돌아오는 길을 막은 것입니다. 그때는 4번을 합니다
   - 서버 PC에서 밖으로 나가는 HTTPS(443)가 열려 있어야 합니다
4. Synapse가 공개 주소에 닿지 못할 때만 합니다(**사용자가 12-20 16:47에 허락했습니다**). `push.url`은 공개 주소 그대로 두어야 인증서 이름이 맞습니다.
   - 먼저 `homeserver.yaml`을 복사하고 `docker inspect`로 지금 실행 값을 적어 둡니다. 데이터 볼륨은 지우지 않습니다.
   - 컨테이너 안에서 닿는 서버 PC의 안쪽 주소 하나를 정합니다. 같은 실행 값에 `--add-host kkakkabatalk.com:<안쪽 주소>`만 더해 컨테이너를 다시 만듭니다.
   - `homeserver.yaml`의 `ip_range_whitelist`에 그 주소 하나만 넣습니다(예: `['<안쪽 주소>/32']`). 주소 묶음(`/24` 등)은 넣지 않습니다.
   - 컨테이너 안에서 3번의 확인을 다시 하고 `INVALID_REQUEST`가 나오는지 봅니다. 안 되면 복사해 둔 설정과 전 실행 값으로 되돌립니다.
- 설정 전에는 앱이 "앱이 열려 있을 때 알려 드려요"라고만 안내합니다.

## 5-3. 모임 신고 (12-20 추가)

5번의 `adminToken`과 설정 예시의 `talkAdmin.dir`이 있으면 됩니다. `talk-api/`의 `room-report.php`, `RoomReport.php`, `LocalHttp.php`가 있어야 하고 앱 묶음에 들어 있습니다.
- 서로 다른 세 사람이 신고하면 모임 찾기에서 내려갑니다. 신고 기록은 `talkAdmin.dir`의 `room-reports.json`에 90일 동안 있고, 관리자 화면 "톡 관리"에 보입니다.
- 확인: 토큰 없이 부르면 401. `curl.exe -s -X POST -H "Origin: https://kkakkabatalk.com" https://kkakkabatalk.com/talk-api/room-report.php`

## 5-4. 한 줄 소식 (12-20 추가)

설정할 것이 없습니다. 앱 묶음을 덮어쓰면 `talk-api/news.php`가 문체부, 복지부, 식약처, 행안부, 서울시의 새 소식 제목과 기상청 날씨를 10분마다 받아 옵니다.
- 확인: `curl.exe -s https://kkakkabatalk.com/talk-api/news.php`에 `news`와 `weather`가 나옴
- 링크 카드는 기본으로 꺼져 있다. `talk-api-config.php`에 `'linkCard' => true`가 있어야만 켜지고, 켜기 전에 운영자 승인을 받는다.
- 링크 카드(link-card.php, LinkCard.php): 서버가 회원이 보낸 주소를 대신 연다. 안쪽 주소(127.*, 192.168.* 등)와 우리 서버 자신은 코드가 막는다. PHP의 gd 확장이 켜져 있으면 그림을 줄여 보내고, 꺼져 있으면 600KB 이하 그림만 보인다
- 도시 날씨 확인: `curl.exe -s "https://kkakkabatalk.com/talk-api/city-weather.php?city=busan"`에 `hours`와 `days`가 나옴. 같은 기상청 주소만 쓰므로 새로 열 것은 없음
- `news`가 비어 있으면 PHP의 `curl`, `simplexml`이 켜져 있는지, 서버 PC에서 밖으로 나가는 443이 열려 있는지 보고 `logs\error.log`의 `[talk-api] news` 줄을 기록에 적습니다.

## 5-5. 로그인할 때 나오는 matrix 화면 없애기 (12-20 추가)

1. 묶음의 `synapse-templates` 폴더를 Synapse가 읽을 수 있는 곳에 복사합니다. 웹 폴더에는 두지 않습니다. Docker면 `/data`로 이어진 폴더 안에 두고 주소를 `/data/synapse-templates`로 적습니다.
2. `homeserver.yaml`을 복사해 두고 두 가지를 넣습니다. **이미 있는 `sso:`, `templates:` 묶음이 있으면 그 안에 합치고 같은 이름을 두 번 쓰지 않습니다.**
   ```yaml
   sso:
     client_whitelist: ["https://kkakkabatalk.com/"]
   templates:
     custom_template_directory: "/data/synapse-templates"
   ```
   주소 끝의 `/`를 빼면 안 됩니다. 빼면 이름이 비슷한 다른 사이트로 로그인 정보가 갈 수 있습니다.
3. Synapse만 다시 시작합니다. 켜지지 않으면 복사해 둔 `homeserver.yaml`로 되돌립니다.
4. 확인: 휴대폰에서 간편 로그인하면 확인 화면 없이 채팅 화면으로 바로 들어갑니다. 처음 가입할 때는 "아이디를 정해 주세요" 화면이 나옵니다.

## 6. P2P 파일 전송 중계 서버(TURN)
1. coturn 설치 (Docker `coturn/coturn` 또는 WSL), [turnserver.example.conf](turnserver.example.conf) 적용, 무작위 비밀값 하나 만들기
2. 공유기에서 3478(UDP·TCP), 5349(TCP), 49160-49200(UDP)을 서버 PC로 연결 (공유기 관리자 접속이 필요)
3. homeserver.yaml에 `turn_uris`, `turn_shared_secret`(같은 비밀값) 넣고 Synapse 재시작
4. 확인: 로그인한 상태로 `/_matrix/client/v3/voip/turnServer`가 `uris`를 돌려줌
- TURN 없이도 같은 와이파이 등 직접 연결되는 경우는 P2P가 되지만, 기본 설정(중계로만)에서는 TURN이 있어야 P2P가 켜집니다. 없으면 자동으로 서버로 보냅니다.

## 6-1. 예약 메시지

- 공개용 설정의 `max_event_delay_duration: 366d`가 들어가 있어야 1년 안의 아무 날짜나 서버가 맡아 보냅니다. 지금 서버가 `24h`이면 이 한 줄만 바꾸고 Synapse를 다시 시작합니다. 바꾸기 전에는 하루보다 먼 예약을 앱이 맡아 두었다가 보내기 전날 앱을 열었을 때 서버로 넘깁니다. 이 줄이 있어야 예약 메시지가 됩니다(3번에서 함께 적용). 오래된 Synapse에는 이 기능이 없으니 최신으로 올려 두세요.

## 6-2. 방 자동 삭제(텔레그램식)

- 공개용 설정의 `retention:` 묶음이 들어가 있어야 방 자동 삭제(1일·1주·1달)가 됩니다(3번에서 함께 적용).
- 비밀 대화방(종단간 암호화)은 서버 설정 없이 됩니다. 한 번 켠 암호화는 끌 수 없습니다.

## 6-3. 간편 로그인 (12-18 추가)
- `homeserver.yaml`에 예시 11번(`login_via_existing_session`, `oidc_providers`, `sso.client_whitelist`)을 넣고 Synapse 다시 시작.
- 카카오: developers.kakao.com → 내 애플리케이션 → 카카오 로그인 켜기 + **OpenID Connect 켜기**, Redirect URI 등록. 구글: Google Cloud 콘솔 OAuth 클라이언트.
- 네이버: developers.naver.com → 애플리케이션 등록(네이버 로그인), Callback URL 등록. OpenID Connect가 아니라 예시처럼 주소를 직접 적는 방식이며 Synapse의 `subject_template`이 필요(최신 Synapse). 켠 뒤 실제 로그인 한 번 시험 필수.
- 이메일 가입·로그인: 예시 12번 `email:` SMTP 설정. 비밀번호 찾기 메일도 이걸로 보냄.
- QR로 PC 로그인: `talk-api/Rendezvous.php`, `talk-api/qr-login.php`, `talk-api/LocalHttp.php`를 첨부 삭제 파일과 같은 폴더에 두고, `talk-api-config.php`에 `rendezvous` 칸 추가.
- 확인: `php tests/RendezvousTest.php` → 13 passed.
- 가입할 때 아이디를 고를 수 있다는 안내: `deploy/prepare-synapse-signup-template.py`(Codex)가 Synapse 기본 화면 사본에 안내 문장을 넣어 줍니다. 원본은 바꾸지 않습니다.
- PIN·지문 로그인은 서버 설정이 필요 없음(기기 안에서만 동작).

## 7. 알게 된 문제
- `0025_v14.sql`의 MariaDB 10.11 오류(`ERROR 1901`)는 12-19에 `VARCHAR(7)`로 고쳤습니다. 예전 파일을 이미 실행했다면 `SHOW TABLES LIKE 'kg_month_plans';`로 표가 있는지 확인하세요. 서버 업데이트 순서는 [CHECKLIST-v16.md](../CHECKLIST-v16.md).

## 8. 로컬 AI·쇼핑 관리자 통로 설치

1. 기존 `C:\xampp\talk-api-config.php`를 백업하고 예시의 `ai`, `talkAdmin`을 추가합니다. 기존 설정을 덮어쓰지 않습니다. `secret`은 따로 만든 32자 이상 무작위 값으로 채우고 쇼핑 서버에도 같은 값을 둡니다. 비밀값은 저장소에 넣지 않습니다.
2. `AiHandler.php`, `ai.php`, `TalkAdmin.php`, `talk-admin.php`, `LocalHttp.php`를 기존 `talk-api/`에 복사합니다. Windows는 `Ai.php`와 `ai.php`를 구별하지 않아 클래스 파일 이름을 `AiHandler.php`로 정했습니다(클래스 이름은 Ai). PHP cURL을 켜고, 세 저장 폴더(`rateDir`, `ai.dir`, `talkAdmin.dir`)는 웹 루트 밖에 두며 PHP 계정만 접근하도록 Windows ACL을 설정합니다. 폴더·파일 쓰기가 실패하면 새 통로는 요청을 거절합니다.
3. 같은 PC의 Ollama에 `qwen2.5:3b`를 준비하고 127.0.0.1:11434에만 바인딩합니다. Synapse도 127.0.0.1:18008로 접근합니다. PHP `max_execution_time`과 Apache/프록시 시간 제한은 AI 제한 60초보다 충분히 길게(예: 90초 이상) 설정합니다. AI 원문·응답·Authorization을 Apache/프록시/Ollama 디버그 로그에 남기지 않습니다.
4. 앱 요청은 같은 Origin에서 `ai.php`로 POST합니다(다른 Origin CORS는 열지 않음). `kind`는 `summary`, `translate`, `assistant`입니다. 기존 화면의 body에 kind를 붙이는 연결은 별도 작업입니다. 비밀 대화방·개인정보 차단은 기존 화면 규칙을 유지합니다. AI는 최근 60초 6회, UTC 하루 100회, PC 전체 한 번에 1건입니다. 처리 시작한 실패 요청도 횟수에 포함합니다. 사용자 해시·횟수·시각만 저장하며 원문·답·토큰은 저장하지 않습니다.
5. 쇼핑 PHP는 JSON **보낸 그대로의 바이트**에 `hash_hmac('sha256', $time . "\n" . $nonce . "\n" . $body, $secret)`을 계산해 `X-KKB-Time`, `X-KKB-Nonce`, `X-KKB-Sign`으로 보냅니다. nonce는 `bin2hex(random_bytes(16))`처럼 매번 새로 만듭니다. 시계 오차는 60초 이내로 유지합니다. 브라우저에서 이 통로를 부르거나 secret을 노출하지 않습니다. HTTPS를 사용하며 재시도 시에도 새 nonce를 씁니다. nonce는 요청 중 파일 잠금으로 기록하고 유효 기간이 지난 항목은 다음 인증 요청에서 정리합니다.
6. 설치 전 `C:\xampp\php\php.exe deploy/talk/tests/AiTest.php`와 `TalkAdminTest.php`, 기존 `MediaDeleteTest.php`를 실행합니다. 가짜 HTTP 시험이며 실제 통신 성공을 뜻하지 않습니다.
7. **실서버 확인 필요(Synapse 1.167):** `mute`의 v2 사용자 `locked` 필드가 전송을 제한하는지, `suspend`의 `PUT /_synapse/admin/v1/suspend/{userId}` 및 `suspend:false`가 정지·해제를 수행하는지 시험 계정으로 확인합니다. `lift`는 locked를 먼저 풀고 suspend도 풉니다. 두 호출 중 하나가 실패하면 일부만 적용될 수 있으므로 상태 확인 후 재시도합니다. deactivate는 호출하지 않습니다. 메시지 redaction은 관리자 계정이 대상 방에 참가하고 삭제 권한을 가져야 하며, 부족하면 502로 실패합니다. 방 차단은 동기 v1 DELETE에 `block:true,purge:false`를 보내고 퇴장 실패가 있으면 502로 알립니다. 기록 삭제는 요청하지 않습니다.
8. 상태의 `activeToday`는 확실한 통계 API가 없어 null입니다. `mediaMb`는 미디어 통계 한 페이지(100명)에 전체가 있을 때만 합산하며, 전체를 얻지 못하면 null입니다. 신고는 최근 최대 100건이고 조회 실패는 null입니다. 실제 Ollama 출력 품질·Synapse 권한·Apache 헤더 전달은 설치 후 별도로 확인합니다.
