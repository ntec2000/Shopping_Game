#!/usr/bin/env bash
# 배포 묶음 만들기: kkakkaba.com에 FTP로 올릴 폴더 구조 그대로 zip을 만든다. 서버에 올리지는 않는다.
# 사용: deploy/build.sh   → out/kkakkaba-reward-<날짜>.zip
set -euo pipefail
export MSYS2_ENV_CONV_EXCL=VITE_API_BASE # 윈도 Git Bash가 /api를 C:/Program Files/Git/api로 바꾸지 않게
cd "$(dirname "$0")/.."
STAMP=$(date +%Y%m%d-%H%M)
OUT=out/pkg; rm -rf "$OUT"; mkdir -p "$OUT"/{kg-api/data,www/api,www/reward,sql/staging-only}
# 1) 화면: 실제 API 모드로 빌드
(cd apps/game-web && VITE_API_MODE=http VITE_API_BASE=/api npx vite build --outDir "../../$OUT/www/reward" --emptyOutDir >/dev/null)
if grep -rqE '[A-Z]:/[^"`]*/api' "$OUT/www/reward/assets"; then echo "API 주소가 잘못 들어갔습니다 (윈도 경로)" >&2; exit 1; fi
cp deploy/reward.htaccess "$OUT/www/reward/.htaccess"
mkdir -p "$OUT/www/reward/uploads" && cp deploy/uploads.htaccess "$OUT/www/reward/uploads/.htaccess" # 매장 상품 사진 (스크립트 실행 차단)
# 2) API 입구 (웹 루트 안)
cp apps/api-php/public/index.php apps/api-php/public/.htaccess "$OUT/www/api/"
# 3) API 코드 (웹 루트 밖 /kg-api). config.php는 넣지 않는다 (비밀번호는 서버에서만 작성)
cp -r apps/api-php/src apps/api-php/bin apps/api-php/config.example.php "$OUT/kg-api/"
cp data/catalog.json data/auctions.json data/ads.json data/quiz-sample.json data/events-sample.json "$OUT/kg-api/data/"
cp deploy/kg-api.htaccess "$OUT/kg-api/.htaccess"
# 4) DB: 운영에 실행할 것과 스테이징 전용 분리
for f in db/mariadb/[0-9]*.sql; do case "$f" in *0002_seed_dev.sql) ;; *) cp "$f" "$OUT/sql/" ;; esac; done # 새 번호를 빠뜨리지 않게 전부 담는다
cp db/mariadb/0002_seed_dev.sql "$OUT/sql/staging-only/"
# 퀴즈 7만 문제는 kg-quiz-import.php가 /kg-api/sql/ 에서 읽어 넣는다
mkdir -p "$OUT/kg-api/sql" && cp db/mariadb/0013_quiz_bank_v5.sql db/mariadb/0013_quiz_part*.sql db/mariadb/0017_quiz_extra.sql db/mariadb/0019_quiz_ai.sql "$OUT/kg-api/sql/"
cp deploy/CHECKLIST.md deploy/CHECKLIST-v5.md deploy/CHECKLIST-v7.md deploy/CHECKLIST-v8.md deploy/CHECKLIST-v9.md deploy/CHECKLIST-v10.md deploy/CHECKLIST-FINAL.md deploy/CHECKLIST-v12.md deploy/CHECKLIST-v13.md deploy/CHECKLIST-v14.md deploy/CHECKLIST-v15.md deploy/CHECKLIST-v16.md deploy/RELEASE.md deploy/dbeditor.htaccess deploy/db-least-privilege.sql deploy/FIX-500.md deploy/kg-check.php deploy/kg-videos.php deploy/kg-admin-setup.php deploy/kg-quiz-import.php "$OUT/"
# 비밀값이 섞이지 않았는지 확인
if grep -rIl --exclude=config.example.php -E "KG_DB_PASS'? *=>? *'[^']+'|password *= *['\"][^'\"]+" "$OUT" ; then echo "비밀값 의심 파일이 있습니다" >&2; exit 1; fi
rm -f "out/kkakkaba-reward-$STAMP.zip"
(cd "$OUT" && zip -qr "../kkakkaba-reward-$STAMP.zip" .)
echo "out/kkakkaba-reward-$STAMP.zip"
