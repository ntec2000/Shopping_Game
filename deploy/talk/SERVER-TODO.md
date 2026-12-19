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

## 4. 채팅 계정으로 쇼핑 로그인 켜기 (이번 PR)
1. DB에 `db/mariadb/0026_matrix_accounts.sql` 실행
2. 쇼핑 API `config.php`에 추가
   - `KG_MATRIX_URL` = 쇼핑 API 서버에서 닿는 Synapse 주소 (같은 PC면 `http://127.0.0.1:18008`)
   - `KG_MATRIX_SERVER_NAME` = Matrix ID의 `:` 뒤 이름
3. 먼저 확인: 쇼핑 API 서버에서 `curl -s "http://127.0.0.1:18008/_matrix/federation/v1/openid/userinfo?access_token=x"` → `M_UNKNOWN_TOKEN` 같은 JSON이 오면 연결됨
   - 쇼핑 API가 kkakkaba.com(다른 서버)에 있으면 18008이 그 서버에서 안 보입니다. 이때는 openid만 따로 여는 방법을 정해야 합니다(사용자 결정).

## 5. 첨부 원본 삭제 켜기 (사용자 결정 12-18: 서버 PC에 둠)
> 12-19에 고쳤습니다: 이제 **올린 사람이 본인인 파일만** 지웁니다. 전달한 남의 사진은 남습니다. 꼭 이 판(12-19 이후)의 `MediaDelete.php`를 쓰세요. 실제 Synapse로는 아직 시험하지 않았으니, 켠 뒤 시험 계정 두 개로 "친구 사진을 전달하고 내 글을 지워도 친구 사진이 남는지" 먼저 확인합니다.

1. 첨부 삭제 전용 Synapse 관리자 계정을 만들고 그 계정의 access token을 받음 (사용자가 직접)
2. [talk-api-config.example.php](talk-api-config.example.php)를 `C:\xampp\talk-api-config.php`로 복사해 값 채우기 (웹 루트 밖)
3. `talk-api/`의 `media-delete.php`, `MediaDelete.php` **두 파일만** `C:\xampp\htdocs\kkakkabatalk.com\talk-api\`에 복사
4. 확인: 토큰 없이 부르면 `401`, 설정 파일이 없으면 `503`
   `curl.exe -s -X POST -H "Origin: https://kkakkabatalk.com" https://kkakkabatalk.com/talk-api/media-delete.php`

## 6. P2P 파일 전송 중계 서버(TURN)
1. coturn 설치 (Docker `coturn/coturn` 또는 WSL), [turnserver.example.conf](turnserver.example.conf) 적용, 무작위 비밀값 하나 만들기
2. 공유기에서 3478(UDP·TCP), 5349(TCP), 49160-49200(UDP)을 서버 PC로 연결 (공유기 관리자 접속이 필요)
3. homeserver.yaml에 `turn_uris`, `turn_shared_secret`(같은 비밀값) 넣고 Synapse 재시작
4. 확인: 로그인한 상태로 `/_matrix/client/v3/voip/turnServer`가 `uris`를 돌려줌
- TURN 없이도 같은 와이파이 등 직접 연결되는 경우는 P2P가 되지만, 기본 설정(중계로만)에서는 TURN이 있어야 P2P가 켜집니다. 없으면 자동으로 서버로 보냅니다.

## 6-1. 예약 메시지

- 공개용 설정의 `max_event_delay_duration: 24h`가 들어가 있어야 예약 메시지가 됩니다(3번에서 함께 적용). 오래된 Synapse에는 이 기능이 없으니 최신으로 올려 두세요.

## 6-2. 방 자동 삭제(텔레그램식)

- 공개용 설정의 `retention:` 묶음이 들어가 있어야 방 자동 삭제(1일·1주·1달)가 됩니다(3번에서 함께 적용).
- 비밀 대화방(종단간 암호화)은 서버 설정 없이 됩니다. 한 번 켠 암호화는 끌 수 없습니다.

## 6-3. 간편 로그인 (12-18 추가)
- `homeserver.yaml`에 예시 11번(`login_via_existing_session`, `oidc_providers`, `sso.client_whitelist`)을 넣고 Synapse 다시 시작.
- 카카오: developers.kakao.com → 내 애플리케이션 → 카카오 로그인 켜기 + **OpenID Connect 켜기**, Redirect URI 등록. 구글: Google Cloud 콘솔 OAuth 클라이언트.
- 네이버: developers.naver.com → 애플리케이션 등록(네이버 로그인), Callback URL 등록. OpenID Connect가 아니라 예시처럼 주소를 직접 적는 방식이며 Synapse의 `subject_template`이 필요(최신 Synapse). 켠 뒤 실제 로그인 한 번 시험 필수.
- 이메일 가입·로그인: 예시 12번 `email:` SMTP 설정. 비밀번호 찾기 메일도 이걸로 보냄.
- QR로 PC 로그인: `talk-api/Rendezvous.php`, `talk-api/qr-login.php`를 첨부 삭제 파일과 같은 폴더에 두고, `talk-api-config.php`에 `rendezvous` 칸 추가.
- 확인: `php tests/RendezvousTest.php` → 10 passed.
- PIN·지문 로그인은 서버 설정이 필요 없음(기기 안에서만 동작).

## 7. 알게 된 문제
- `0025_v14.sql`의 MariaDB 10.11 오류(`ERROR 1901`)는 12-19에 `VARCHAR(7)`로 고쳤습니다. 예전 파일을 이미 실행했다면 `SHOW TABLES LIKE 'kg_month_plans';`로 표가 있는지 확인하세요. 서버 업데이트 순서는 [CHECKLIST-v16.md](../CHECKLIST-v16.md).
