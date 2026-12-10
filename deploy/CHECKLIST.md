# kkakkaba.com 배포 체크리스트 (리워드·게임)

이 묶음은 FTP 폴더 구조 그대로입니다. **아직 서버에 올리지 않았습니다.** 순서대로 진행하고 칸에 표시하세요.
기존 `/www/game-shopping`, `/www/wallet`(코바지갑), `kova_*` 표는 건드리지 않습니다.

## 0. 준비
- [ ] 서버 파일·DB 백업 (phpMyAdmin → path2027 → 내보내기, 구조+데이터)
- [ ] 가능하면 FTPS/SFTP로 접속 (일반 FTP는 비밀번호가 암호화되지 않음)

## 1. DB (phpMyAdmin → path2027 → SQL 탭)
- [ ] `sql/0001_game_rewards.sql` → `sql/0003_minigames.sql` → `sql/0004_items_v2.sql` → `sql/0005_quiz.sql` 순서로 실행 (모두 `kg_`로 시작하는 새 표)
- [ ] 스테이징에서만 `sql/staging-only/0002_seed_dev.sql` (예시 경매 상품·영상)
- [ ] API 전용 계정 `kg_api` 생성, `path2027.kg_%` 표에만 SELECT/INSERT/UPDATE/DELETE 권한

## 2. 파일 올리기
- [ ] `kg-api/` → 서버 `/kg-api/` (웹 루트 밖). 웹 루트 밖에 못 두면 `/www/api/_kg/`에 두고 `.htaccess`(Require all denied) 유지, `KG_ROOT` 지정
- [ ] `/kg-api/config.example.php`를 `/kg-api/config.php`로 복사해 값 채우기 (DB 비밀번호, `KG_SECRET` 64자 무작위)
- [ ] `www/api/` → `/www/api/`
- [ ] `www/reward/` → `/www/reward/` (상품 사진 `stores/` 포함)

## 3. 확인
- [ ] `https://kkakkaba.com/api/v1/stores` → 매장 20곳 JSON (500이면 FIX-500.md의 진단 파일 사용)
- [ ] `https://kkakkaba.com/api/v1/rewards/summary` (쿠키 없이) → 401, 화면에서는 자동으로 게스트 계정 발급
- [ ] `https://kkakkaba.com/reward/` → 리워드 홈, 게임 탭에서 카드 뒤집기·상품 격파·가격 맞히기·경매
- [ ] `https://kkakkaba.com/kg-api/config.php`가 열리지 않는지 (404/403)
- [ ] 자동 요청 작업자 cron 1분: `php /kg-api/bin/auto-worker.php`

## 4. 운영 전 (승인 필요)
- [ ] 포인트 값·하루 한도 승인 후 `kg_app_config`의 `policy` 행에 기록. `payoutEnabled`는 승인 전 false
- [ ] phpMyAdmin(`/dbeditor`) 외부 공개 차단 또는 IP 제한
- [ ] 영상 등록: `php /kg-api/bin/register-videos.php /www/video_clips videos.json` → 권리 확인 후 `--publish`

## 되돌리기
- 화면·API: `/www/reward/`, `/www/api/`, `/kg-api/` 폴더 삭제
- DB: `kg_`로 시작하는 표만 삭제 (`kova_*`는 그대로)
