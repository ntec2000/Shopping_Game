# 까까바톡: 앱을 닫아도 오는 알림 · 첨부 원본 삭제 설계

2026-12-18, Claude. 병렬협업계획 4-3·4-4의 초안을 공식 문서로 확인해 확정안으로 정리했습니다. 코드는 아직 없습니다.
근거: [Sygnal WebPush 문서](https://github.com/matrix-org/sygnal/blob/main/docs/applications.md), [Synapse 미디어 관리자 API](https://element-hq.github.io/synapse/latest/admin_api/media_admin_api.html), [Fetch Event API](https://github.com/element-hq/synapse/blob/develop/docs/admin_api/fetch_event.md).

## 1. 앱을 닫아도 오는 알림 (웹 푸시)

### 흐름
```
화면(PWA) ─ pushManager.subscribe(VAPID 공개키) → {endpoint, keys.p256dh, keys.auth}
화면 → Synapse  POST /_matrix/client/v3/pushers/set   (아래 본문)
새 메시지 → Synapse → Sygnal(127.0.0.1) /_matrix/push/v1/notify → 브라우저 푸시 서버 → 서비스 워커 push 이벤트
```

### 화면이 보내는 pusher
```json
{
  "kind": "http", "app_id": "com.kkakkabatalk.web", "pushkey": "<keys.p256dh>",
  "app_display_name": "까까바톡", "device_display_name": "<기기 이름>", "lang": "ko",
  "append": true,
  "data": {
    "url": "http://127.0.0.1:5000/_matrix/push/v1/notify",
    "format": "event_id_only",
    "endpoint": "<subscription.endpoint>", "auth": "<keys.auth>",
    "events_only": true
  }
}
```
- `format: event_id_only`: Synapse가 대화 내용 없이 방·이벤트 id만 보냅니다. 알림 글은 서비스 워커가 "새 메시지가 있어요"로 고정합니다 (계획서 4-4).
- `events_only: true`: 안 읽은 수만 바뀐 푸시는 보내지 않아 "백그라운드에서 업데이트됨" 알림이 뜨지 않습니다.
- `append: true`: 한 기기에서 계정을 바꿔도 다른 계정의 pusher를 지우지 않습니다.
- `data.url`은 Synapse가 부르는 주소라 Sygnal이 같은 PC면 `127.0.0.1`로 둡니다 (밖에 열지 않음).

### Sygnal 설정 (서버 PC, 비밀값은 저장소에 넣지 않음)
```yaml
http: { bind_addresses: ['127.0.0.1'], port: 5000 }
apps:
  com.kkakkabatalk.web:
    type: webpush
    vapid_private_key: C:/sygnal/private_key.pem   # vapid --gen --applicationServerKey 로 생성
    vapid_contact_email: <운영 연락 이메일>
    allowed_endpoints: ["fcm.googleapis.com", "updates.push.services.mozilla.com", "*.notify.windows.com", "web.push.apple.com"]
    ttl: 900
```
`allowed_endpoints`가 없으면 Sygnal이 브라우저가 준 아무 주소로나 연결할 수 있어 꼭 둡니다.

### 화면 쪽 할 일
| 담당 | 파일 | 내용 |
|---|---|---|
| W | `public/sw.js` | `push`: 고정 문구 알림 + `data.room_id`로 `#/talk/r/<id>` 열기, `notificationclick` |
| T | `talk/push.ts` (새) | 알림 켜기 버튼을 누를 때만 권한 요청 → subscribe → pushers/set. 로그아웃 때 `kind: null`로 지우기 |
| 설정 | `VITE_VAPID_PUBLIC_KEY` | 공개키만 화면에 넣음 |

### 제한
- HTTPS 필요 (kkakkabatalk.com은 12-17 완료).
- iPhone은 iOS 16.4 이상에서 **홈 화면에 추가한 앱**만 받습니다. 안드로이드 크롬은 바로 됩니다.
- 서버 PC가 꺼지면 알림도 안 옵니다.

## 2. 첨부 원본 삭제

메시지를 지워도(redact) Synapse는 올린 파일을 지우지 않습니다. 관리자 API로 지워야 하는데 관리자 토큰을 화면에 줄 수 없어 작은 서버가 대신합니다.

### 어디서 돌릴지 (추천)
**서버 PC의 XAMPP PHP** (`https://kkakkabatalk.com/talk-api/media-delete`). 관리자 토큰과 관리자 API(`127.0.0.1:18008/_synapse/admin`)가 그 PC를 떠나지 않습니다. 쇼핑 PHP(kkakkaba.com)에 두면 관리자 API를 인터넷에 열어야 해서 피합니다.

### 요청
`POST /talk-api/media-delete`, `Authorization: Bearer <사용자의 Matrix access token>`, 본문 `{ "roomId": "!…", "eventId": "$…" }`
파일 주소는 받지 않습니다.

### 서버 순서 (메시지를 지우기 **전에** 부름: 지운 뒤에는 이벤트에서 파일 주소가 사라짐)
1. `GET /_matrix/client/v3/account/whoami` (사용자 토큰) → 부른 사람 `user_id`
2. `GET /_synapse/admin/v1/fetch_event/<eventId>` (관리자 토큰) → `room_id`가 요청과 같고 `sender`가 부른 사람인지 확인. 아니면 403
3. `content.url`, `content.info.thumbnail_url`(암호화 방이면 `content.file.url`)에서 `mxc://<우리 서버 이름>/<media_id>`만 고름. 다른 서버 주소는 무시
4. 각각 `DELETE /_synapse/admin/v1/media/<서버 이름>/<media_id>` 본문 `{}`
5. `{ "deleted": n }` 응답 → 화면이 그다음 redact

### 지킬 것
- 관리자 토큰은 `C:\xampp\talk-api-config.php`(웹 루트 밖)에만. 로그에 토큰·파일 주소를 남기지 않음
- 사용자당 분당 10회 제한, Origin은 `https://kkakkabatalk.com`만
- 실패해도 메시지 지우기는 계속 (원본은 나중에 관리자가 정리)
- 같은 파일을 다른 메시지에 다시 보낸 경우(전달)도 지워지므로, 화면 문구는 "이 사진을 모두에게서 지워요"

### 정할 것 (사용자)
1. 첨부 삭제 서버를 서버 PC에 둘지 (추천) 
2. 알림 문구를 고정("새 메시지가 있어요")으로 둘지, 보낸 사람 이름까지 보일지. 이름을 보이려면 서비스 워커가 Matrix에 다시 물어야 해서 토큰을 서비스 워커에 둬야 합니다 (추천: 고정 문구)

## 3. 파일·사진·영상 P2P 전송 + 서버로 대신 보내기 (12-18 사용자: "둘 다 가능하게")

코드: `apps/game-web/src/talk/p2p/` (시험 `test/talk-p2p.test.ts`). 메시지 글은 지금처럼 서버로 보냅니다.

### 길 고르기 (`chooseRoute`)
| 경우 | 길 |
|---|---|
| 1:1 방, 상대 접속 중, P2P 설정 켬 | P2P → 실패하면 서버 |
| 단체방, 상대 접속 안 함, P2P 설정 끔 | 서버 |
| 서버 상한(20MB)보다 큰 파일 | 1:1·접속 중일 때만 P2P (최대 2GB), 아니면 못 보냄 |

### 순서
1. 보내는 쪽: `GET /_matrix/client/v3/voip/turnServer` → TURN 계정, RTCPeerConnection(기본 **중계로만**: 서로 IP가 안 보임) + 데이터 채널
2. 연결 신호(offer·answer·candidate)는 Matrix to-device 메시지 `com.kkakkabatalk.p2p.*`로 주고받음. 방 기록에 남지 않고, **1:1 방 상대에게서 온 것만** 씀
3. `meta`(이름·크기·SHA-256) → 받는 쪽 `go`(받기) 또는 `cancel` → 64KB 조각 → `done` → 받는 쪽이 SHA-256을 맞춰 `ok`/`bad`
4. 20초 안에 연결이 안 되거나 `bad`·시간 초과면 서버 업로드로 다시 보냄 (서버 상한 안일 때)
5. 받은 파일은 기기에만 저장. 방에는 "사진을 P2P로 보냈어요" 같은 알림 메시지만 남김 (파일 주소 없음)

### 지킬 것
- 받기 전에 이름·크기·종류를 보여 주고 사용자가 받기를 누름 (모르는 큰 파일 자동 수신 금지)
- 이름에서 경로 글자 제거, MIME 형식 검사, meta보다 큰 조각은 버림
- 보낼 대기량 1MB 넘으면 쉬어서 폰 메모리 보호
- TURN은 사설 주소로 중계하지 않음 (`deploy/talk/turnserver.example.conf`)

### 서버에서 할 일 (나중에)
coturn 설치·포트 열기(3478 UDP/TCP, 5349, 49160-49200 UDP), homeserver.yaml의 `turn_*` 설정 (`homeserver-public.example.yaml` 10번).

### 제한
- 받는 사람이 앱을 열어 둔 동안만 P2P가 됩니다 (폰이 잠기면 서버로 넘어감)
- iPhone 사파리는 백그라운드에서 연결이 끊길 수 있습니다
