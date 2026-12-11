# kkakkaba.com 배포 체크리스트 (리워드·게임)

이 묶음은 FTP 폴더 구조 그대로입니다. **아직 서버에 올리지 않았습니다.** 순서대로 진행하고 칸에 표시하세요.
기존 `/www/game-shopping`, `/www/wallet`(코바지갑), `kova_*` 표는 건드리지 않습니다.

## 0. 준비
- [ ] 서버 파일·DB 백업 (phpMyAdmin → path2027 → 내보내기, 구조+데이터)
- [ ] 가능하면 FTPS/SFTP로 접속 (일반 FTP는 비밀번호가 암호화되지 않음)

## 1. DB (phpMyAdmin → path2027 → SQL 탭)
- [ ] **v3까지 이미 올린 서버(지금 kkakkaba.com)**: `sql/0008` → `0009` → `0010` → `0011` → `0012` 다섯 개만 순서대로 실행
- [ ] 처음 설치하는 서버: `sql/0001` → `0003` → `0004` → … → `0012` 순서로 모두 실행 (0002는 건너뜀)
- [ ] 모두 `kg_`로 시작하는 표만 만들거나 고칩니다. 0010은 퀴즈 771문제를 새로 넣습니다(관리자 화면에서 추가한 문제가 있으면 지워지니, 다시 실행하지 마세요)
- [ ] 스테이징에서만 `sql/staging-only/0002_seed_dev.sql` (예시 경매 상품·영상)
- [ ] API 전용 계정 `kg_api` 생성, `path2027.kg_%` 표에만 SELECT/INSERT/UPDATE/DELETE 권한

## 2. 파일 올리기
- [ ] `kg-api/` → 서버 `/kg-api/` (웹 루트 밖). 웹 루트 밖에 못 두면 `/www/api/_kg/`에 두고 `.htaccess`(Require all denied) 유지, `KG_ROOT` 지정
- [ ] `/kg-api/config.example.php`를 `/kg-api/config.php`로 복사해 값 채우기 (DB 비밀번호, `KG_SECRET` 64자 무작위). **이미 config.php가 있으면 덮어쓰지 말고** 아래 v4 줄만 추가
- [ ] v4 새 줄: `KG_LINK_SECRET` (까까바 서버와만 나눠 갖는 64자 무작위 값, 까까바 앱 연결 코드용)
- [ ] 관리자 값: `kg-admin-setup.php`를 `/www/`에 올리고 `https://kkakkaba.com/kg-admin-setup.php`에서 아이디·비밀번호를 정하면 `KG_ADMIN_USER`, `KG_ADMIN_PASS_HASH`, `KG_ADMIN_TOTP` 줄이 나옵니다 → config.php에 붙여 넣고, OTP 키는 휴대폰 인증 앱에 등록 → **파일 바로 삭제** (1시간 뒤 스스로 멈춤)
- [ ] (권장) `KG_ADMIN_IPS`에 사무실 IP를 적으면 그 IP에서만 관리자 화면이 열립니다
- [ ] `www/api/` → `/www/api/`
- [ ] `www/reward/` → `/www/reward/` (상품 사진 `stores/`, 관리자 화면 `admin/` 포함). `uploads/` 폴더는 이미 있으면 그대로 둡니다

## 3. 확인
- [ ] `https://kkakkaba.com/api/v1/stores` → 매장 20곳 JSON (500이면 FIX-500.md의 진단 파일 사용)
- [ ] `https://kkakkaba.com/api/v1/rewards/summary` (쿠키 없이) → 401, 화면에서는 자동으로 게스트 계정 발급
- [ ] `https://kkakkaba.com/reward/` → 리워드 홈, 게임 탭에서 카드 뒤집기·상품 격파·가격 맞히기·경매
- [ ] `https://kkakkaba.com/kg-api/config.php`가 열리지 않는지 (404/403)
- [ ] `https://kkakkaba.com/kg-check.php` → 0008~0012 표와 퀴즈 700문제 이상이 모두 초록색인지 (확인 후 파일 삭제)
- [ ] `https://kkakkaba.com/api/v1/live` → 실시간 경매 JSON, 화면 아래 탭 가운데 경매 시계가 도는지
- [ ] `https://kkakkaba.com/reward/admin/` → 로그인(아이디·비밀번호·OTP) 후 대시보드가 보이는지. 정책 탭에서 값 하나 바꿔 저장 → 변경 기록 탭에 남는지
- [ ] 자동 요청 작업자 cron 1분: `php /kg-api/bin/auto-worker.php`

## 4. 운영 전 (승인 필요)
- [ ] 포인트 값·하루 한도는 관리자 화면 **정책** 탭에서 바꿉니다 (기본: 하루 10,000P 상한, 출석 7일 10,000P). `payoutEnabled`는 승인 전 false
- [ ] 까까바 앱 연결(연결 코드 → 까까바 서버 HMAC 확인)은 까까바 쪽 작업이 끝나야 실제로 동작합니다
- [ ] phpMyAdmin(`/dbeditor`) 외부 공개 차단 또는 IP 제한
- [ ] 영상 등록: `php /kg-api/bin/register-videos.php /www/video_clips videos.json` → 권리 확인 후 `--publish`

## 되돌리기
- 화면·API: `/www/reward/`, `/www/api/`, `/kg-api/` 폴더 삭제
- DB: `kg_`로 시작하는 표만 삭제 (`kova_*`는 그대로)
- v4만 되돌리기: v3 묶음(`reward-v3.zip`)의 `www/reward/`, `www/api/`, `kg-api/src`를 다시 올리면 됩니다 (v4 표는 남아 있어도 v3가 쓰지 않음)
