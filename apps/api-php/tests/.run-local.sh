#!/usr/bin/env bash
# 로컬 MariaDB에 테스트 DB를 새로 만들고 PHP 내장 서버(워커 16개)로 통합 테스트를 실행한다.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${KG_TEST_DB:-kg_test}
mariadb -uroot -e "DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mariadb -uroot "$DB" < ../../db/mariadb/0001_game_rewards.sql
mariadb -uroot "$DB" < ../../db/mariadb/0002_seed_dev.sql
mariadb -uroot "$DB" < ../../db/mariadb/0003_minigames.sql
mariadb -uroot "$DB" < ../../db/mariadb/0004_items_v2.sql
mariadb -uroot "$DB" < ../../db/mariadb/0005_quiz.sql
mariadb -uroot "$DB" < ../../db/mariadb/0006_auctions_v2.sql
mariadb -uroot "$DB" < ../../db/mariadb/0007_stores.sql
mariadb -uroot "$DB" < ../../db/mariadb/0008_v4_points_link.sql
mariadb -uroot "$DB" < ../../db/mariadb/0009_live_auction.sql
mariadb -uroot "$DB" < ../../db/mariadb/0010_quiz_bank.sql
mariadb -uroot "$DB" < ../../db/mariadb/0011_fun.sql
mariadb -uroot "$DB" < ../../db/mariadb/0012_admin.sql
mariadb -uroot "$DB" < ../../db/mariadb/0013_quiz_bank_v5.sql
for f in ../../db/mariadb/0013_quiz_part*.sql; do mariadb -uroot "$DB" < "$f"; done
mariadb -uroot "$DB" < ../../db/mariadb/0014_store_promo.sql
mariadb -uroot "$DB" < ../../db/mariadb/0015_ad_points.sql
mariadb -uroot "$DB" < ../../db/mariadb/0016_quiz_reports.sql
mariadb -uroot "$DB" < ../../db/mariadb/0017_quiz_extra.sql
mariadb -uroot "$DB" < ../../db/mariadb/0018_v9.sql
mariadb -uroot "$DB" < ../../db/mariadb/0019_quiz_ai.sql
mariadb -uroot "$DB" < ../../db/mariadb/0020_lotto_draws.sql
mariadb -uroot "$DB" < ../../db/mariadb/0021_v10.sql
mariadb -uroot "$DB" < ../../db/mariadb/0022_v11.sql
mariadb -uroot "$DB" < ../../db/mariadb/0023_nickname.sql
mariadb -uroot "$DB" < ../../db/mariadb/0024_bid.sql
mariadb -uroot "$DB" < ../../db/mariadb/0025_v14.sql
mariadb -uroot "$DB" < ../../db/mariadb/0026_matrix_accounts.sql
mariadb -uroot "$DB" < ../../db/mariadb/0027_profile_social.sql
mariadb -uroot "$DB" < ../../db/mariadb/0028_ctx_envelopes.sql
mariadb -uroot "$DB" < ../../db/mariadb/0029_reports_sanctions.sql
mariadb -uroot "$DB" < ../../db/mariadb/0030_store_orders.sql
mariadb -uroot "$DB" < ../../db/mariadb/0031_auction2.sql
mariadb -uroot "$DB" < ../../db/mariadb/0032_goals.sql
export KG_DB_DSN="mysql:host=127.0.0.1;port=3399;dbname=$DB;charset=utf8mb4" KG_DB_USER=kg KG_DB_PASS=kgdev KG_ENV=dev KG_AUTH=dev KG_COUPONS=mock KG_UPLOAD_DIR=/tmp/kg-uploads-8097 KG_LINK_SECRET=test-link-secret-0123456789abcdef0123 KG_SECRET=test-secret-0123456789abcdef0123456789abcdef KG_ADMIN_USER=admin KG_ADMIN_TOTP=JBSWY3DPEHPK3PXPJBSWY3DP
export KG_ADMIN_PASS_HASH="$(php -r "echo password_hash('admin-pass-1234', PASSWORD_DEFAULT);")"
PHP_CLI_SERVER_WORKERS=16 php -S 127.0.0.1:8097 -t public public/index.php >/tmp/kg-php-server-8097.log 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1
php tests/PolicyTest.php || echo "TESTFAIL PolicyTest.php"
php tests/ClientIpTest.php || echo "TESTFAIL ClientIpTest.php"
php tests/EngineTest.php || echo "TESTFAIL EngineTest.php"
php tests/RequestPathTest.php || echo "TESTFAIL RequestPathTest.php"
php tests/RequestBodyTest.php || echo "TESTFAIL RequestBodyTest.php"
php tests/RequestJsonObjectTest.php || echo "TESTFAIL RequestJsonObjectTest.php"
php tests/OwnerDateTest.php || echo "TESTFAIL OwnerDateTest.php"
php tests/AdminAdDateTest.php || echo "TESTFAIL AdminAdDateTest.php"
php tests/AdminAdPeriodTest.php || echo "TESTFAIL AdminAdPeriodTest.php"
php tests/EventDateTest.php || echo "TESTFAIL EventDateTest.php"
php tests/PollOptionsTest.php || echo "TESTFAIL PollOptionsTest.php"
php tests/ApiTest.php || echo "TESTFAIL ApiTest.php"
php tests/AuthTest.php || echo "TESTFAIL AuthTest.php"
php tests/MatrixAuthTest.php || echo "TESTFAIL MatrixAuthTest.php"
php tests/WithdrawTest.php || echo "TESTFAIL WithdrawTest.php"
php tests/OrderTest.php || echo "TESTFAIL OrderTest.php"
php tests/VideoAdTest.php || echo "TESTFAIL VideoAdTest.php"
php tests/StampQrTest.php || echo "TESTFAIL StampQrTest.php"
php tests/GoalsTest.php || echo "TESTFAIL GoalsTest.php"
php tests/Auction2Test.php || echo "TESTFAIL Auction2Test.php"
php tests/SecurityTest.php || echo "TESTFAIL SecurityTest.php"
php tests/StatsTest.php || echo "TESTFAIL StatsTest.php"
php tests/SocialTest.php || echo "TESTFAIL SocialTest.php"
php tests/CtxEnvelopeTest.php || echo "TESTFAIL CtxEnvelopeTest.php"
php tests/ReportSanctionTest.php || echo "TESTFAIL ReportSanctionTest.php"
php tests/NewsTest.php || echo "TESTFAIL NewsTest.php"
php tests/EventsTest.php || echo "TESTFAIL EventsTest.php"
php tests/LottoTest.php || echo "TESTFAIL LottoTest.php"
php tests/V13Test.php || echo "TESTFAIL V13Test.php"
php tests/HaggleTest.php || echo "TESTFAIL HaggleTest.php"
