# PHP API 배포 가이드 (kkakkaba.com)

배포 묶음: `deploy/build.sh` 실행 → `out/kkakkaba-reward-*.zip` (FTP 구조 그대로), 순서는 `deploy/CHECKLIST.md`.

상태: 2026-12-10 · 로컬 MariaDB 10.11 + PHP 8.3에서 테스트 통과. **kkakkaba.com에는 아직 배포하지 않았습니다.**

## 1. 파일 배치 (FTP, 웹 루트 /www 확인됨)
```
/kg-api/              ← 웹 루트 밖 (FTP의 / 아래). apps/api-php/src, bin, config.php
/www/api/             ← apps/api-php/public/ (index.php, .htaccess)
/www/reward/          ← apps/game-web/dist/ (VITE_API_MODE=http, VITE_API_BASE=https://kkakkaba.com/api 로 빌드)
```
- `/www/game-shopping/`에 이미 파일이 있어 덮어쓰지 않도록 새 경로 `/www/reward/`를 제안합니다. 기존 폴더 용도 확인 후 바꿀 수 있습니다.
- `/` 바로 아래에 폴더를 만들 수 없는 호스팅이면 `/www/api/_kg/`에 두고 `.htaccess`로 `Require all denied` 처리 후 `KG_ROOT`로 지정합니다.
- FTP는 암호화되지 않으니 가능하면 SFTP(FTPS)로 접속하세요.

## 2. DB
1. phpMyAdmin → path2027 → SQL 탭에서 `db/mariadb/0001_game_rewards.sql`, `0003_minigames.sql`, `0004_items_v2.sql`, `0005_quiz.sql` 순서로 실행 (테이블 이름은 모두 `kg_`로 시작해 기존 표와 겹치지 않음).
2. 스테이징에서만 `0002_seed_dev.sql` (예시 상품·영상) 실행.
3. API 전용 DB 계정을 만들고 `kg_` 테이블에만 SELECT/INSERT/UPDATE/DELETE 권한을 줍니다.

## 3. 설정 (환경변수 또는 `/kg-api/config.php`, `config.example.php` 참고. 저장소에 비밀번호 금지)
| 이름 | 값 |
|---|---|
| `KG_DB_DSN` | `mysql:unix_socket=/run/mysqld/mysqld.sock;dbname=path2027;charset=utf8mb4` (소켓 경로는 서버 확인) |
| `KG_DB_USER`, `KG_DB_PASS` | API 전용 계정 |
| `KG_ENV` | `staging` 또는 `production` (`dev`는 개발 토큰을 허용하므로 서버에 쓰지 말 것) |
| `KG_AUTH` | `guest` (자체 게스트 계정, 결정 D-2) |
| `KG_SECRET` | 쿠키 서명 키: 32자 이상 무작위 (`php -r "echo bin2hex(random_bytes(32));"`) |
| `KG_ALLOWED_ORIGIN` | `https://kkakkaba.com` |
| `KG_COUPONS` | `kg` (게임 할인권 자체 원장, 결정 D-3) |
| `KG_BASE_PATH` | `/api` |

## 4. 자동 아이템 작업자
```
* * * * * KG_DB_DSN=... KG_DB_USER=... KG_DB_PASS=... php /var/www/kg-api/bin/auto-worker.php
```

## 5. 영상 (/video_clips/)
- 원본은 `/www/video_clips/`에 둡니다 (파일명 영문·숫자·-·_). 폴더 목록 보기를 끄세요 (`Options -Indexes`).
- 등록: `php /kg-api/bin/register-videos.php /www/video_clips videos.json` → 권리 확인 후 `--publish`.
- 다음 단계: 짧게 만료되는 서명 링크로만 재생 허용, ffmpeg가 있으면 HLS 변환.

## 6. 운영 전 남은 일
- 까까바 DB 구조 확인 결과와 질문: [kakkaba-db-notes.md](kakkaba-db-notes.md)
- (코바지갑 연동 결정 시) 까까바 로그인·할인권 어댑터 — 지금은 결정 D-1에 따라 하지 않음
- 초대 코드 소유자 확인과 기존 통합 코드 중복 지급 방지
- 운영 정책 값 승인 후 `kg_app_config`의 `policy` 행에 기록, `payoutEnabled`는 승인 전 false 유지
