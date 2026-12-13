# 까까바 톡: 0원으로 시작하는 구현 가이드 (초보자용)

작성 2026-12-13 · 설명서입니다. 실제 서버 설치나 가입은 아직 하지 않았습니다.
기준 문서: KKAKKABA_TALK_MASTER.md, [plan-kkakkaba-talk.md](plan-kkakkaba-talk.md)

---

## 0. 먼저 알아둘 것 (중요한 정정 1건)

- **오라클 무료 서버 사양이 줄었습니다.** 2026년 6월 15일부터 Always Free ARM 서버는 **2코어(OCPU), 메모리 12GB**입니다. 예전 안내의 4코어 24GB가 아닙니다. ([오라클 공식 문서](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm), [InfoQ 기사](https://infoq.com/news/2026/07/oracle-cloud-free-tier-limits/))
  - 그래도 문자 채팅만 하는 수백 명 규모라면 Synapse, PostgreSQL, 푸시 서버를 함께 돌리기에 충분합니다.
- 지금 kkakkaba.com은 FTP와 PHP 호스팅이라 Synapse(파이썬과 Docker 필요)를 올릴 수 없습니다. 그래서 **채팅 서버는 오라클 무료 서버에 따로 두고, 게임과 쇼핑은 지금 서버에 그대로 둡니다.**

### 0원으로 유지되는 범위

| 항목 | 무료 수단 | 무료 한도 |
|---|---|---|
| 서버 | 오라클 Always Free ARM | 2코어, 12GB, 디스크 합계 200GB, 외부 전송 월 10TB |
| 도메인 | 기존 kkakkaba.com의 하위 주소(예: `talk.kkakkaba.com`) | DNS 레코드 추가만 하면 됨 |
| HTTPS 인증서 | Let's Encrypt(Caddy가 자동 발급) | 무료 |
| 푸시 알림 | Firebase FCM + Sygnal(오픈소스) | FCM 전송 무료 |
| 앱 배포 | APK 파일 직접 배포 | 무료. 구글 플레이 등록은 25달러(1회)라 0원이 아님 |
| 소스 저장소 | GitHub 공개 저장소 | 무료(AGPL 공개 의무도 이것으로 해결) |
| 백업 | 오라클 볼륨 백업 5개 + Object Storage 20GB | 무료 |

### 0원 유지가 깨지는 경우 (주의점)

1. **무료 자리 부족:** 서울·춘천 리전은 "Out of host capacity" 오류가 자주 납니다. 다른 가용 영역(AD)을 고르거나, 시간을 두고 다시 시도해야 합니다. 리전(홈 리전)은 가입할 때 한 번 정하면 바꿀 수 없으니 신중히 고릅니다.
2. **유휴 회수:** 무료 전용 계정에서 7일 동안 아래 세 가지가 **모두** 20% 미만이면 오라클이 서버를 회수(정지)할 수 있습니다.
   - CPU 사용률(95번째 백분위)
   - 네트워크 사용률
   - 메모리 사용률
   - 대응: 회원이 적은 초기에는 이 조건에 걸리기 쉽습니다. 가장 확실한 방법은 계정을 **종량제(PAYG)로 업그레이드**하는 것입니다. 무료 한도 안에서 쓰면 요금은 0원이고, 유휴 회수 대상에서도 빠집니다. 대신 한도를 넘으면 과금되니 **예산 알림을 1,000원으로 설정**해 둡니다.
3. **한도 초과:** 서버를 2코어 12GB보다 크게 만들거나, 디스크를 200GB 넘게 쓰거나, 홈 리전이 아닌 곳에 만들면 과금됩니다.
4. **가입할 때 카드가 필요합니다.** 본인 확인용 소액 승인 후 취소되며, 무료 전용 계정은 업그레이드하지 않는 한 과금되지 않습니다.
5. **사진·동영상 전송(2차)을 열면** 디스크와 전송량이 빨리 늘어납니다. 1차처럼 문자 채팅만이면 넉넉합니다.

---

## 1단계. 오라클 무료 서버 만들기 (약 1시간)

1. oracle.com/cloud/free 에서 가입합니다. 홈 리전은 **South Korea Central (Seoul)** 또는 **South Korea North (Chuncheon)** 중에서 고릅니다.
2. 콘솔 → Compute → Instances → **Create instance**
   - Image: **Ubuntu 24.04** (Canonical Ubuntu)
   - Shape: **Ampere → VM.Standard.A1.Flex**, OCPU 2, Memory 12GB
   - "Always Free eligible" 표시가 있는지 꼭 확인합니다.
   - SSH 키: "Generate a key pair"를 누르고 **개인키 파일을 내려받아 안전한 곳에 보관**합니다. 잃어버리면 서버에 들어갈 수 없습니다.
   - Boot volume: 기본값 약 50GB(무료 200GB 안)
3. 만든 뒤 **Public IP**를 적어 둡니다. 필요하면 Reserved Public IP로 바꿔 고정합니다(1개 무료).
4. 방화벽 열기(두 군데)
   - 콘솔: VCN → Security List → Ingress에 TCP **80, 443** 추가(0.0.0.0/0). 연합(federation)을 쓸 경우에만 8448도 엽니다. 1차는 끈 상태를 추천합니다.
   - 서버 안: 오라클 우분투는 iptables가 막혀 있습니다.
     ```bash
     sudo iptables -I INPUT 6 -p tcp --dport 80 -j ACCEPT
     sudo iptables -I INPUT 6 -p tcp --dport 443 -j ACCEPT
     sudo netfilter-persistent save
     ```
5. 접속(내 PC에서):
   ```bash
   ssh -i 내려받은키.key ubuntu@공인IP
   ```

## 2단계. 도메인 연결 (10분)

- kkakkaba.com DNS 관리 화면(도메인 산 곳 또는 호스팅사)에 **A 레코드**를 추가합니다.
  - `talk.kkakkaba.com` → 오라클 공인 IP
  - 푸시 서버용으로 `push.kkakkaba.com` → 같은 IP (선택)
- 채팅 ID는 `@회원ID:talk.kkakkaba.com` 형태가 됩니다. 이 이름(server_name)은 **나중에 바꿀 수 없으니** 처음에 확정합니다.

## 3단계. Docker 설치 (10분)

```bash
sudo apt update && sudo apt -y upgrade
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu   # 다시 로그인하면 sudo 없이 docker 사용
mkdir -p ~/talk && cd ~/talk
```

## 4단계. Synapse + PostgreSQL + Caddy(HTTPS) 올리기 (약 1시간)

> 계획서는 Nginx를 적었지만 초보자에게는 **Caddy**를 추천합니다. 인증서를 자동으로 받고 갱신해서 설정이 몇 줄로 끝납니다. 꼭 Nginx를 써야 하면 Nginx와 certbot 조합으로 바꿔도 구조는 같습니다.

1. Synapse 설정 파일 만들기 (한 번만)
   ```bash
   docker run -it --rm -v ~/talk/synapse:/data \
     -e SYNAPSE_SERVER_NAME=talk.kkakkaba.com \
     -e SYNAPSE_REPORT_STATS=no \
     matrixdotorg/synapse:latest generate
   ```
   이렇게 하면 `~/talk/synapse/homeserver.yaml`이 생깁니다.
2. `homeserver.yaml`에서 고칠 곳
   - `database:`를 PostgreSQL로 바꿉니다(아래 예). 기본값 SQLite는 운영용으로 쓰면 안 됩니다.
     ```yaml
     database:
       name: psycopg2
       args:
         user: synapse
         password: "긴_무작위_비밀번호"
         database: synapse
         host: db
         cp_min: 5
         cp_max: 10
     ```
   - `enable_registration: false` (가입은 까까바 회원 연동으로만)
   - `federation_domain_whitelist: []` (다른 Matrix 서버와 연결 안 함 → 스팸·부하 감소)
   - `public_baseurl: https://talk.kkakkaba.com/`
3. `~/talk/docker-compose.yml`
   ```yaml
   services:
     db:
       image: postgres:16
       restart: unless-stopped
       environment:
         POSTGRES_USER: synapse
         POSTGRES_PASSWORD: 긴_무작위_비밀번호
         POSTGRES_DB: synapse
         POSTGRES_INITDB_ARGS: "--encoding=UTF8 --lc-collate=C --lc-ctype=C"
       volumes: [ "./pgdata:/var/lib/postgresql/data" ]
     synapse:
       image: matrixdotorg/synapse:latest
       restart: unless-stopped
       depends_on: [ db ]
       volumes: [ "./synapse:/data" ]
     caddy:
       image: caddy:2
       restart: unless-stopped
       ports: [ "80:80", "443:443" ]
       volumes: [ "./Caddyfile:/etc/caddy/Caddyfile", "./caddy:/data" ]
   ```
   (`POSTGRES_INITDB_ARGS`의 C 정렬은 Synapse가 요구하는 설정입니다.)
4. `~/talk/Caddyfile`
   ```
   talk.kkakkaba.com {
     header /.well-known/matrix/* Content-Type application/json
     header /.well-known/matrix/* Access-Control-Allow-Origin *
     respond /.well-known/matrix/server `{"m.server":"talk.kkakkaba.com:443"}`
     respond /.well-known/matrix/client `{"m.homeserver":{"base_url":"https://talk.kkakkaba.com"}}`
     reverse_proxy /_matrix/* synapse:8008
     reverse_proxy /_synapse/client/* synapse:8008
   }
   ```
   관리자 API(`/_synapse/admin`)는 외부에 열지 않습니다.
5. 실행과 확인
   ```bash
   docker compose up -d
   curl https://talk.kkakkaba.com/_matrix/client/versions   # JSON이 나오면 성공
   ```
6. 테스트 관리자 계정 만들기
   ```bash
   docker compose exec synapse register_new_matrix_user -c /data/homeserver.yaml http://localhost:8008
   ```
7. 확인: 폰에 **원래 Element X 앱**을 설치하고 서버 주소에 `talk.kkakkaba.com`을 넣어 로그인합니다. 1:1 채팅과 단체방이 되면 서버는 완성입니다. 최신 Synapse는 Element X가 쓰는 새 동기화 방식(simplified sliding sync)을 자체 지원하므로 별도 프록시가 필요 없습니다. 로그인 화면에서 막히면 Synapse 버전부터 확인합니다.

## 5단계. 백업 (30분, 꼭)

- 매일 새벽 DB 백업(cron):
  ```bash
  docker compose exec -T db pg_dump -U synapse synapse | gzip > ~/backup/synapse-$(date +%F).sql.gz
  ```
- 7일치만 남기고, 일주일에 한 번 오라클 Object Storage(무료 20GB)로 복사합니다.
- `homeserver.yaml`과 `signing.key`도 같이 백업합니다. 이 키를 잃으면 서버 신원이 바뀝니다.

## 6단계. 푸시 알림: Firebase + Sygnal (약 1~2시간)

앱이 꺼져 있을 때 알림이 오려면 필요합니다. Element X 포크는 **자기 Firebase 프로젝트와 자기 푸시 게이트웨이(Sygnal)**가 있어야 합니다. Element의 게이트웨이(matrix.org)는 우리 앱 키로 알림을 보낼 수 없기 때문입니다.

1. console.firebase.google.com → 프로젝트 만들기("kkakkaba-talk") → Android 앱 추가
   - 패키지 이름: 예) `com.kkakkaba.talk` (6단계에서 앱에 똑같이 넣음, 나중에 못 바꿈)
   - `google-services.json`을 내려받습니다. 이 파일은 **앱 빌드용이고 공개 저장소에는 올리지 않습니다.**
2. Firebase 프로젝트 설정 → 서비스 계정 → **새 비공개 키 생성** → JSON을 받습니다. 이 파일은 서버의 Sygnal 전용이며 절대 공유하지 않습니다.
3. 서버에 Sygnal을 추가합니다(docker-compose에 서비스 하나). `sygnal.yaml`에 앱 ID `com.kkakkaba.talk`, 종류 `gcm`, API 버전 v1, 서비스 계정 JSON 경로를 적습니다. ARM용 Docker 이미지가 없으면 pip로 설치해 실행합니다.
4. Caddy에 `push.kkakkaba.com { reverse_proxy sygnal:5000 }`을 추가합니다.
5. 앱 쪽(7단계)에서 푸시 게이트웨이 주소를 `https://push.kkakkaba.com/_matrix/push/v1/notify`로 바꿉니다.

## 7단계. Element X 포크 → 까까바 톡 APK 만들기 (1~3일)

내 PC(Windows/Mac)에서 합니다. 서버는 필요 없습니다.

1. GitHub에서 `element-hq/element-x-android`를 **Fork** → 이름 `kkakkaba-talk-android`(공개 저장소, AGPL 공개 의무 충족).
2. **Android Studio** 설치 → 저장소 Clone → `app` 실행 구성으로 빌드되는지 먼저 확인합니다(원본 그대로).
3. 바꿀 것(설정 모듈 `appconfig`와 `app/build.gradle.kts` 위주)
   - 앱 이름 "까까바 톡", 패키지 이름 `com.kkakkaba.talk`, 아이콘·색(보라 #7950EA, 민트 #30D1B4)
   - 기본 서버 `talk.kkakkaba.com` (로그인 화면에서 서버 선택 숨기기)
   - 푸시 게이트웨이 주소를 6단계의 Sygnal 주소로 변경, `google-services.json` 넣기
   - "Element" 이름과 로고를 제거하고, 앱 정보 화면에 "AGPL-3.0, 소스: GitHub 주소"를 표시
   - 1차에서 뺄 기능(사진, 파일, 통화)은 메뉴에서 숨기기
4. 서명 키(keystore)를 만들고 **Release APK**로 빌드합니다. keystore 파일과 비밀번호는 잃어버리면 업데이트를 낼 수 없으니 두 군데 이상 보관하고, 저장소에는 절대 올리지 않습니다.
5. 배포: kkakkaba.com에 APK 다운로드 페이지를 두거나 직접 전달합니다(0원). 나중에 플레이스토어(25달러 1회)로 옮깁니다.

> 원본 Element X는 개발이 빠릅니다. 포크는 한 달에 한 번 정도 원본 변경을 합쳐서(merge) 보안 수정을 따라가야 합니다.

## 8단계. 까까바 회원 로그인 연동 (2~3일)

목표는 까까바 아이디와 비밀번호로 톡에 로그인하고, 채팅 ID를 `@회원ID:talk.kkakkaba.com`으로 쓰는 것입니다.

1. **까까바 쪽(PHP, 현재 서버):** 로그인 확인 API를 하나 만듭니다.
   - `POST https://kkakkaba.com/api/v1/talk/verify` → 아이디·비밀번호 확인 → `{ memberId, nickname }`
   - Synapse만 호출할 수 있게 **HMAC 서명 헤더**를 요구합니다. 기존 link/claim과 같은 방식으로, 비밀키는 두 서버 설정 파일에만 둡니다.
   - 실패 횟수 제한(예: 5분에 5회)을 둡니다.
2. **Synapse 쪽:** "비밀번호 인증 모듈"(작은 파이썬 파일)이 로그인 요청을 받으면 1번 API에 물어봅니다.
   - 성공하면 계정이 없을 때 자동 생성(`@memberId:talk.kkakkaba.com`)하고 표시 이름을 닉네임으로 설정합니다.
   - `homeserver.yaml`의 `modules:`에 등록하고, Synapse 자체 비밀번호 로그인은 끕니다.
   - AGPL 영향 때문에 이 모듈 소스도 공개 저장소에 둡니다. 비밀키는 설정 파일로 분리합니다.
3. 회원 검색과 친구 추가는 Synapse 사용자 디렉터리 기능으로 처리합니다. `user_directory: search_all_users: true`를 켜되, 닉네임만 보이게 합니다.
4. 미리 받아야 할 것: **까까바 회원 ID 형식과 비밀번호 확인 방법**(코바지갑 `user_id` UUID 여부)입니다. 이게 없으면 이 단계를 시작할 수 없습니다.

> 장기적으로는 Matrix Authentication Service(MAS)와 OIDC 방식이 표준입니다. 처음에는 위 모듈 방식이 가장 빠르고 무료입니다.

## 9단계. 게임 탭 넣기 (1.5차, 2~3일)

1. **앱(포크):** 하단 또는 상단에 "게임" 버튼을 추가하고, 웹뷰로 `https://kkakkaba.com/reward/`를 엽니다.
   - 웹뷰는 kkakkaba.com만 허용하고, 다른 주소는 외부 브라우저로 엽니다. 파일 접근은 끕니다.
   - JS 브리지 3개: `getToken()`, `close()`, `share()`
2. **로그인 넘기기:** `getToken()`이 Synapse에 **OpenID 토큰**을 요청해 웹 화면에 줍니다(`/_matrix/client/v3/user/{userId}/openid/request_token`). URL에는 넣지 않습니다.
3. **게임 서버(PHP):** 새 API `POST /v1/auth/matrix`가 이 토큰으로 `https://talk.kkakkaba.com/_matrix/federation/v1/openid/userinfo?access_token=…`를 호출합니다. 그러면 `@회원ID:talk.kkakkaba.com`이 돌아오고, 이를 `kg_accounts`에 연결해 게임 쿠키를 발급합니다.
   - Caddy에서 이 `openid/userinfo` 경로는 열어 둡니다. 4단계 설정의 `/_matrix/*`에 포함되어 있습니다.
   - 연합(federation)을 꺼도 이 경로는 동작하는지 설치 후 테스트로 확인합니다. 안 되면 해당 경로만 허용합니다.
4. 게임 화면(`bridge.ts`)은 톡 안에서 열렸는지 감지하는 몇 줄만 추가합니다. 포인트와 할인권 규칙은 그대로입니다.
5. 2차: 채팅방 "같이 하기" 게임 카드와 방 순위입니다(현금성 보상 없음).

---

## 일정 요약 (혼자 AI와 함께 할 때 현실적인 기준)

| 순서 | 내용 | 예상 |
|---|---|---|
| 1~5 | 서버, 도메인, Synapse, 백업 → 원본 Element X로 채팅 확인 | 1~2일 |
| 6 | 푸시 알림 | 0.5~1일 |
| 7 | 포크 앱 브랜딩, APK | 1~3일 |
| 8 | 까까바 로그인 연동 | 2~3일 (회원 API 정보가 있어야 시작) |
| 테스트 | 실제 기기 2~3대, 동시 채팅, 재접속 | 2일 |
| 9 | 게임 탭(1.5차) | 2~3일 |

**비용: 0원.** 서버, 도메인 하위 주소, 인증서, FCM, GitHub, APK 직접 배포 모두 무료입니다. 플레이스토어 등록(25달러)과 회원이 수백 명을 넘어 유료 서버로 옮길 때부터 비용이 생깁니다.

## 유료로 넘어갈 신호

- 동시 접속이 늘어 메모리를 8GB 넘게 계속 쓸 때
- 2차(사진, 동영상)를 열어 디스크 100GB를 넘길 때
- 오라클 무료 자리 문제로 서버를 다시 만들 수 없을 때

이때는 같은 docker-compose 폴더와 DB 백업을 그대로 유료 서버로 옮기면 됩니다. 앱은 다시 만들 필요가 없습니다.

## 보안 체크리스트

- [ ] SSH는 키로만 로그인(비밀번호 로그인 끄기), 22번 포트는 내 IP만 허용
- [ ] `homeserver.yaml`의 `registration_shared_secret`, DB 비밀번호, Firebase 서비스 계정 JSON, keystore는 저장소에 올리지 않기
- [ ] `/_synapse/admin`은 외부에 열지 않기
- [ ] 우분투 자동 보안 업데이트(`unattended-upgrades`) 켜기, Synapse 이미지는 월 1회 업데이트
- [ ] 개인정보 처리방침과 이용약관에 "채팅 기록 보관 기간, 신고 처리"를 적기
