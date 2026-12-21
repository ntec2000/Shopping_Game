#!/usr/bin/env bash
# 까까바톡 앱 묶음: kkakkabatalk.com 폴더에 풀 파일만 담는다 (채팅 서버 설정·비밀값 없음). 서버에 올리지는 않는다.
# 사용: deploy/build-talk.sh   → out/kkakkabatalk-app-<날짜>.zip
set -euo pipefail
export MSYS2_ENV_CONV_EXCL=VITE_API_BASE # 윈도 Git Bash가 /api를 C:/Program Files/Git/api로 바꾸지 않게
cd "$(dirname "$0")/.."
STAMP=$(date +%Y%m%d-%H%M)
OUT=out/pkg-talk; rm -rf "$OUT"; mkdir -p "$OUT/web/.well-known/matrix"
(cd apps/game-web && VITE_TALK=1 VITE_API_MODE=http VITE_API_BASE=/api npx vite build --outDir "../../$OUT/web" --emptyOutDir >/dev/null)
if grep -rqE '[A-Z]:/[^"`]*/api' "$OUT/web/assets"; then echo "API 주소가 잘못 들어갔습니다 (윈도 경로)" >&2; exit 1; fi
rm -rf "$OUT/web/admin" "$OUT"/web/assets/admin-* # 쇼핑 관리자는 kkakkaba.com에서만
sed -i 's/까까바 흥정 게임쇼핑/까까바톡/g; s/"short_name": "까까바"/"short_name": "까까바톡"/; s/게임하고 포인트 모아 동네 매장 할인권으로 바꾸는 까까바톡/친구와 톡하고 동네에서 장보는 까까바톡/' "$OUT/web/manifest.webmanifest"
cp deploy/talk/talk-web.htaccess "$OUT/web/.htaccess"
mkdir -p "$OUT/web/.well-known/matrix" && cp deploy/talk/well-known-client.json "$OUT/web/.well-known/matrix/client"
mkdir -p "$OUT/web/talk-api" && cp deploy/talk/talk-api/*.php "$OUT/web/talk-api/" # 설정 파일이 없으면 모두 거절한다
cp -r deploy/talk/synapse-templates deploy/talk/synapse-modules "$OUT/" # 톡 서버(Synapse)가 쓰는 로그인 화면과 모듈. 웹 폴더에는 넣지 않는다
cp deploy/talk/talk-api-config.example.php deploy/talk/apache-kkakkabatalk-matrix.example.conf deploy/talk/homeserver-public.example.yaml deploy/talk/SERVER-TODO.md deploy/RELEASE.md "$OUT/"
# 쇼핑몰 서버: C:\xampp\kg-api 로 복사한다 (웹 폴더 밖). config.php는 setup.php가 서버에서 만든다
mkdir -p "$OUT/kg-api"/{public,data,sql} && cp apps/api-php/public/index.php "$OUT/kg-api/public/" && cp -r apps/api-php/src apps/api-php/bin "$OUT/kg-api/"
cp data/catalog.json data/auctions.json data/ads.json data/quiz-sample.json data/events-sample.json "$OUT/kg-api/data/"
cp db/mariadb/[0-9]*.sql "$OUT/kg-api/sql/" && rm "$OUT/kg-api/sql/0002_seed_dev.sql" # 개발용 예시 자료
cp deploy/talk/mall/setup.php deploy/talk/mall/apache-mall.conf "$OUT/kg-api/"
(cd "$OUT" && zip -qr "../kkakkabatalk-app-$STAMP.zip" .)
echo "out/kkakkabatalk-app-$STAMP.zip"
