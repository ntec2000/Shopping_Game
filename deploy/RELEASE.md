# 배포 순서 (12-19)

두 번에 나눠 엽니다. **1단계가 잘 되는 것을 본 뒤 2단계로** 갑니다.

| 단계 | 서버 | 묶음 | 지금 상태 |
|---|---|---|---|
| 1. 쇼핑 업데이트 | kkakkaba.com | `kkakkaba-reward-….zip` | 올릴 수 있음 |
| 2. 까까바톡 열기 | kkakkabatalk.com (톡 서버 PC) | `kkakkabatalk-app-….zip` | 아래 준비가 끝나야 함 |

## 1단계. 쇼핑 업데이트 (kkakkaba.com)
`CHECKLIST-v16.md` 순서대로: 백업 → DB → API → 화면 → 확인. **DB는 여기서만 설치합니다.** 톡 앱 묶음에는 SQL이 없습니다.

### 광고 영상 올리기 (1단계가 끝난 뒤 아무 때나)
1. 사용 권리가 있는 mp4 파일 이름을 영문, 숫자, `-`, `_`로만 바꿉니다. 길이는 5초에서 10분까지입니다.
2. FTP로 `/www/video_clips/` 폴더에 올립니다. 폴더가 없으면 만듭니다.
3. 관리자 화면 [매장·광고 > 광고 영상]에서 파일을 고르고, 미리 보기가 나오면 제목과 광고주를 적고 [저장하고 공개]를 누릅니다.
4. 포인트와 하루 편수는 [보상·상한 정책]에서 바꿉니다. 지금은 광고 영상 1편 600P, 하루 10편입니다.

영상을 하나도 등록하지 않으면 손님에게는 "지금 볼 수 있는 영상이 없어요"가 보입니다.

## 2단계. 까까바톡 열기 (kkakkabatalk.com)

### 열기 전에 끝낼 것
- [ ] 1단계 완료 (톡 앱의 포인트·할인권은 kkakkaba.com API를 씁니다)
- [ ] 12-17에 안내한 보안 명령 2번·4번 (`SERVER-TODO.md` 1장)
- [ ] 시험 계정 두 개로 실제 채팅 서버에서 로그인·메시지·사진 확인 (지금까지는 모의 서버로만 시험)
- [ ] 이용약관·개인정보처리방침 주소 (`config.php`의 `KG_TERMS_URL`, `KG_PRIVACY_URL`)
- [ ] 채팅 서버를 인터넷에 열지 **사용자 결정**

### 순서
각 단계에서 바꾸기 전 파일을 백업합니다.

1. **채팅 서버 설정**: `homeserver.yaml`에 `homeserver-public.example.yaml`의 값을 합치고 Synapse 다시 시작. **이미 있는 `oidc_providers`(카카오·네이버·구글 키)는 예시로 덮어쓰지 말고 그대로 둡니다.** 메일(`email`)은 보내는 계정이 생기기 전에는 빼고 합칩니다.
2. **쇼핑 서버 설정**: kkakkaba.com의 `/kg-api/config.php`에서 네 값을 바꿉니다.
   - `KG_ALLOWED_ORIGIN` → `https://kkakkaba.com,https://kkakkabatalk.com`
   - `KG_MATRIX_URL` → `https://kkakkabatalk.com`
   - `KG_MATRIX_SERVER_NAME` → 톡 아이디에서 `:` 뒤의 이름
   - `KG_TRUSTED_PROXY` → 톡 서버 PC의 공인 IP (그 PC에서 "내 IP"를 검색하면 나오는 숫자). 로그인 횟수 제한을 사람마다 따로 셉니다. 인터넷 회선의 IP가 바뀌면 이 값도 바꿉니다. 틀려도 앱은 되고, 제한만 모두 함께 씁니다.
3. **앱 파일**: 묶음의 `web` 폴더 **안의 것**을 `C:\xampp\htdocs\kkakkabatalk.com\`에 덮어쓰기.
4. **Apache**: `httpd.conf`에 `ServerTokens Prod` 한 줄을 넣고, 이 사이트에 이미 있던 `CustomLog` 줄은 예시의 줄로 바꿉니다. `apache-kkakkabatalk-matrix.example.conf`의 내용을 `httpd-vhosts.conf`의 kkakkabatalk.com `<VirtualHost *:443>` 안에 넣기. `proxy`, `proxy_http`, `headers`, `ssl` 모듈이 켜져 있어야 합니다. 앱이 빨리 열리도록 `deflate`, `filter` 모듈도 켭니다(`httpd.conf`의 `LoadModule deflate_module`, `LoadModule filter_module` 줄 앞 `#` 지우기). 안 켜도 앱은 되지만 받는 양이 약 3배입니다.
5. `httpd.exe -t`가 `Syntax OK`일 때만 다시 시작. **문법이 맞아도 인증서 목록 파일(`curl-ca-bundle.crt`)을 못 읽으면 Apache가 켜지지 않습니다.** 안 켜지면 백업한 `httpd-vhosts.conf`로 되돌리고 `logs\error.log` 마지막 줄을 보내 주세요.

### 확인 (휴대폰 LTE에서)
| 주소 | 정상 |
|---|---|
| `https://kkakkabatalk.com/_matrix/client/versions` | 글자가 나옴 |
| `https://kkakkabatalk.com/api/v1/features` | 글자가 나옴 |
| `https://kkakkabatalk.com/admin/` | 404 |
| `https://kkakkabatalk.com/api/v1/admin/me` | 403 |
| `https://kkakkabatalk.com/_synapse/admin/v1/server_version` | 403 |

로그인하기 전에 [쇼핑]과 [게임]을 누르면 로그인 화면이 나와야 합니다. 그다음 앱에서 로그인 → 출석 → 로그아웃 → 다른 계정 로그인 때 포인트가 따로 보이는지 확인합니다.

### 되돌리기
백업한 `httpd-vhosts.conf`를 되돌리고 Apache를 다시 시작하면 채팅 서버는 밖에서 바로 닫힙니다.

## 결제(pay) 켜고 끄기
- 켤 때: 결제사 연결과 열쇠를 서버 설정에 넣고, 예약 작업 `bin/pay-sweep.php`(1분마다, 권한이 가장 낮은 계정, 설정 파일은 첫 인수나 KG_SWEEP_CONFIG)를 먼저 켠 뒤 features.pay를 켠다.
- 끌 때는 이 순서로. 확인 중인 결제가 남은 채 끄면 쓸기가 멈춰 돈을 받고도 주문이 끝나지 않을 수 있다.
  1. 새 결제 막기: 결제 단추를 숨기거나 결제 주문 만들기를 막는다(관리자 공지로 알림).
  2. 확인 중 0건 확인: 관리자 '결제와 환불'에서 '확인 중'과 '하루 넘게 확인 중', '돌려주는 중'이 모두 0이 될 때까지 기다린다(쓸기가 1분마다 결제사에 조회한다).
  3. features.pay를 끈다. 예약 작업은 pay가 꺼져 있으면 바로 끝나므로 그대로 두어도 된다.
- 결제사를 고를 때 확인할 것: 같은 멱등 키(`mismatch-<결제 번호>`)로 온 취소 부탁을 **한 번만** 처리하는지. 쓸기와 결제사 알림이 겹치면 같은 취소를 1~2번 더 부탁할 수 있다. 또 조회 답에 '취소됨(canceled)'을 주는지(그래야 결제사에서 취소된 '확인 중' 결제가 끝나 같은 주문을 다시 결제할 수 있다).

## 나중에
- 이 톡 서버는 시험용입니다. 임대 서버로 옮기는 순서는 `docs/오라클_서버_이전_안내.md`, 안드로이드 앱은 `docs/안드로이드_앱_계획.md`에 있습니다.

## 처음에는 적은 인원으로
- `KG_TRUSTED_PROXY`를 비워 두면 쇼핑 계정 연결이 **톡 사용자 전체 합쳐 1분에 10번**으로 제한됩니다.
- 탈퇴는 `내 정보` 맨 아래에 있습니다. 매장을 가진 계정은 매장을 먼저 정리해야 탈퇴됩니다.
- 마이크·위치는 휴대폰이 물어볼 때 허락해야 합니다(음성 메시지, 위치 한 번 보내기).
- 앱을 닫으면 로그아웃됩니다. `친구` 화면에서 PIN을 만들면 숫자 6자리로 바로 다시 열립니다. 닫힌 동안에는 새 메시지 알림이 오지 않습니다(푸시 서버 필요).
- 아이디와 비밀번호로 하는 가입은 막혀 있습니다. 하지만 **간편 로그인은 누구나 새 계정을 만들 수 있습니다.** 막으려면 각 제공자에 `enable_registration: false`를 넣습니다.

## 아직 안 된 것 (열어도 앱에서 쓰지 않음)
이메일 인증(메일 발송 설정 필요), 앱이 닫혔을 때 알림, 음성·영상 통화, 비밀 대화방 암호화, 포인트 봉투(법률 확인), 온라인 결제(PG 계약), 안드로이드·아이폰 스토어 앱(지금은 웹앱). 만들어졌지만 꺼 둔 것은 `CHECKLIST-v16.md` 6장에 있습니다.
