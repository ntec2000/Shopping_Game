#!/usr/bin/env bash
# 까까바톡 앱 묶음: kkakkabatalk.com 폴더에 풀 파일만 담는다 (채팅 서버 설정·비밀값 없음). 서버에 올리지는 않는다.
# 사용: SHOP_REPO=<쇼핑 저장소> SHOP_COMMIT=<쇼핑 커밋> deploy/build-talk.sh   → out/kkakkabatalk-app-<날짜>.zip (kg-api는 그 커밋에서 넣고 묶은 뒤 견준다)
set -euo pipefail
export MSYS2_ENV_CONV_EXCL=VITE_API_BASE # 윈도 Git Bash가 /api를 C:/Program Files/Git/api로 바꾸지 않게
cd "$(dirname "$0")/.."
STAMP=$(date +%Y%m%d-%H%M)
OUT=out/pkg-talk; rm -rf "$OUT"; mkdir -p "$OUT/web/.well-known/matrix"
(cd apps/game-web && VITE_TALK=1 VITE_API_MODE=http VITE_API_BASE=/api npx vite build --outDir "../../$OUT/web" --emptyOutDir >/dev/null)
if grep -rqE '[A-Z]:/[^"`]*/api' "$OUT/web/assets"; then echo "API 주소가 잘못 들어갔습니다 (윈도 경로)" >&2; exit 1; fi
rm -rf "$OUT/web/admin" "$OUT"/web/assets/admin-* # 쇼핑 관리자는 kkakkaba.com에서만
# 화면이 부르는 파일이 모두 있는지: 관리자 파일을 지우다 이름이 비슷한 화면까지 지우면 그 화면이 열리지 않는다
miss=$(cd "$OUT/web/assets" && grep -ohE '[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.(js|css|wasm)' ./*.js ../index.html | sort -u | while read -r f; do [ -e "$f" ] || echo "$f"; done)
if [ -n "$miss" ]; then echo "묶음에 없는 화면 파일: $miss" >&2; exit 1; fi
cp deploy/talk/talk-web.htaccess "$OUT/web/.htaccess"
mkdir -p "$OUT/web/.well-known/matrix" && cp deploy/talk/well-known-client.json "$OUT/web/.well-known/matrix/client"
mkdir -p "$OUT/web/talk-api" && cp deploy/talk/talk-api/*.php "$OUT/web/talk-api/" # 설정 파일이 없으면 모두 거절한다
cp -r deploy/talk/talk-api/vendor "$OUT/web/talk-api/" # 패스키 서명 확인(passkeys-php, MIT). 웹에서는 .htaccess가 막는다
cp -r deploy/talk/synapse-templates deploy/talk/synapse-modules "$OUT/" # 톡 서버(Synapse)가 쓰는 로그인 화면과 모듈. 웹 폴더에는 넣지 않는다
cp deploy/talk/talk-api-config.example.php deploy/talk/apache-kkakkabatalk-matrix.example.conf deploy/talk/homeserver-public.example.yaml deploy/talk/SERVER-TODO.md deploy/RELEASE.md "$OUT/"
# 쇼핑몰 서버: C:\xampp\kg-api 로 복사한다 (웹 폴더 밖). config.php는 setup.php가 서버에서 만든다
# 쇼핑 서버는 쇼핑 저장소의 정해진 커밋에서만 넣는다(이 저장소의 apps/api-php는 옛 사본일 수 있다).
#   SHOP_REPO=<쇼핑 저장소 경로> SHOP_COMMIT=<커밋> deploy/build-talk.sh   둘 중 하나라도 없으면 kg-api를 넣지 않는다
SHOP_TMP=""
if [ -n "${SHOP_REPO:-}" ] && [ -n "${SHOP_COMMIT:-}" ]; then
  SHOP_TMP=$(mktemp -d); git -C "$SHOP_REPO" archive "$SHOP_COMMIT" apps/api-php/public/index.php apps/api-php/src apps/api-php/bin db/mariadb data | tar -x -C "$SHOP_TMP"
  mkdir -p "$OUT/kg-api"/{public,data,sql} && cp "$SHOP_TMP/apps/api-php/public/index.php" "$OUT/kg-api/public/" && cp -r "$SHOP_TMP/apps/api-php/src" "$SHOP_TMP/apps/api-php/bin" "$OUT/kg-api/"
  for f in catalog.json auctions.json ads.json quiz-sample.json events-sample.json lotto.json; do cp "$SHOP_TMP/data/$f" "$OUT/kg-api/data/"; done
  cp "$SHOP_TMP"/db/mariadb/[0-9]*.sql "$OUT/kg-api/sql/" && rm "$OUT/kg-api/sql/0002_seed_dev.sql" # 개발용 예시 자료
  git -C "$SHOP_REPO" rev-parse "$SHOP_COMMIT" > "$OUT/kg-api/SHOP_COMMIT.txt"
else
  echo "SHOP_REPO·SHOP_COMMIT이 없어 kg-api(쇼핑 서버)를 넣지 않습니다" >&2
fi
cp deploy/talk/mall/setup.php deploy/talk/mall/apache-mall.conf "$OUT/kg-api/"
(cd "$OUT" && zip -qr "../kkakkabatalk-app-$STAMP.zip" .)
# 묶은 뒤 검사: zip 속 kg-api의 소스·SQL이 그 쇼핑 커밋과 한 글자도 다르지 않은지
if [ -n "$SHOP_TMP" ]; then
  CHK=$(mktemp -d); unzip -q "out/kkakkabatalk-app-$STAMP.zip" -d "$CHK" # 이 unzip은 kg-api/* 무늬로 하위 폴더를 받지 않아 통째로 푼다
  bad=0; diff -r "$SHOP_TMP/apps/api-php/src" "$CHK/kg-api/src" >/dev/null || bad=1; diff -r "$SHOP_TMP/apps/api-php/bin" "$CHK/kg-api/bin" >/dev/null || bad=1
  cmp -s "$SHOP_TMP/apps/api-php/public/index.php" "$CHK/kg-api/public/index.php" || bad=1
  for f in "$SHOP_TMP"/db/mariadb/[0-9]*.sql; do [ "$(basename "$f")" = 0002_seed_dev.sql ] || cmp -s "$f" "$CHK/kg-api/sql/$(basename "$f")" || bad=1; done
  if [ $bad = 1 ]; then echo "zip 속 kg-api가 쇼핑 커밋 $SHOP_COMMIT 과 다릅니다" >&2; rm -f "out/kkakkabatalk-app-$STAMP.zip"; exit 1; fi
  echo "kg-api = 쇼핑 $(cat "$OUT/kg-api/SHOP_COMMIT.txt" | cut -c1-8), SQL $(ls "$CHK/kg-api/sql" | wc -l)개 확인"; rm -rf "$CHK" "$SHOP_TMP"
fi
echo "out/kkakkabatalk-app-$STAMP.zip"
