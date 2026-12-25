#!/usr/bin/env bash
# 로컬 MariaDB에 테스트 DB를 새로 만들고 PHP 내장 서버(워커 16개)로 통합 테스트를 실행한다.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${KG_TEST_DB:-kg_test_api}
[[ "$DB" =~ ^kg_test_[a-zA-Z0-9_]+$ ]] || { echo 'kg_test_ 일회용 DB만 허용합니다.' >&2; exit 2; }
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
mariadb -uroot "$DB" < ../../db/mariadb/0035_mall.sql
mariadb -uroot "$DB" < ../../db/mariadb/0036_shop_orders.sql
mariadb -uroot "$DB" < ../../db/mariadb/0037_mall_shipping.sql
mariadb -uroot "$DB" < ../../db/mariadb/0038_mall_review_photos.sql
mariadb -uroot "$DB" < ../../db/mariadb/0039_mall_showcase.sql
mariadb -uroot "$DB" < ../../db/mariadb/0040_mall_pricing.sql
mariadb -uroot "$DB" < ../../db/mariadb/0041_order_controls.sql
mariadb -uroot "$DB" < ../../db/mariadb/0042_review.sql
mariadb -uroot "$DB" < ../../db/mariadb/0043_pay.sql
mariadb -uroot "$DB" < ../../db/mariadb/0044_live.sql
mariadb -uroot "$DB" < ../../db/mariadb/0045_membership.sql
mariadb -uroot "$DB" < ../../db/mariadb/0046_campaigns.sql
mariadb -uroot "$DB" < ../../db/mariadb/0047_haggle.sql
mariadb -uroot "$DB" < ../../db/mariadb/0048_shop_deals.sql
mariadb -uroot "$DB" < ../../db/mariadb/0049_shop_codes.sql
mariadb -uroot "$DB" < ../../db/mariadb/0050_shop_slots.sql
mariadb -uroot "$DB" < ../../db/mariadb/0051_shop_reviews.sql
mariadb -uroot "$DB" < ../../db/mariadb/0052_reward_policy.sql
mariadb -uroot "$DB" < ../../db/mariadb/0053_rich_posts.sql
mariadb -uroot "$DB" < ../../db/mariadb/0054_mall_pages.sql
mariadb -uroot "$DB" < ../../db/mariadb/0055_mall_suggest.sql
mariadb -uroot "$DB" < ../../db/mariadb/0056_today_points.sql
mariadb -uroot "$DB" < ../../db/mariadb/0057_mall_queue.sql
mariadb -uroot "$DB" < ../../db/mariadb/0058_mall_staff.sql
mariadb -uroot "$DB" < ../../db/mariadb/0059_ad_slots.sql
mariadb -uroot "$DB" < ../../db/mariadb/0060_mall_jobs.sql
mariadb -uroot "$DB" < ../../db/mariadb/0061_ad_agency.sql
mariadb -uroot "$DB" < ../../db/mariadb/0062_mall_review_hidden.sql
mariadb -uroot "$DB" < ../../db/mariadb/0063_member_notes.sql
mariadb -uroot "$DB" < ../../db/mariadb/0064_shop_docs.sql
mariadb -uroot "$DB" < ../../db/mariadb/0065_referrals.sql
mariadb -uroot "$DB" < ../../db/mariadb/0066_ref_cash.sql
mariadb -uroot "$DB" < ../../db/mariadb/0067_ad_target.sql
mariadb -uroot "$DB" < ../../db/mariadb/0070_stats.sql
mariadb -uroot "$DB" < ../../db/mariadb/0071_membership_care.sql
mariadb -uroot "$DB" < ../../db/mariadb/0072_pay_checked.sql
mariadb -uroot "$DB" < ../../db/mariadb/0073_day_limit.sql
mariadb -uroot "$DB" < ../../db/mariadb/0074_app_sends.sql
mariadb -uroot "$DB" < ../../db/mariadb/0075_ad_interests.sql
mariadb -uroot "$DB" < ../../db/mariadb/0076_indexes.sql
mariadb -uroot "$DB" < ../../db/mariadb/0078_link_verified.sql
mariadb -uroot "$DB" < ../../db/mariadb/0079_emoticons.sql
mariadb -uroot "$DB" < ../../db/mariadb/0080_mall_gifts.sql
mariadb -uroot "$DB" < ../../db/mariadb/0081_auction_types.sql
mariadb -uroot "$DB" < ../../db/mariadb/0082_sing_songs.sql
mariadb -uroot "$DB" < ../../db/mariadb/0083_open_polls.sql
mariadb -uroot "$DB" < ../../db/mariadb/0084_leave_reasons.sql
mariadb -uroot "$DB" < ../../db/mariadb/0085_surveys.sql
mariadb -uroot "$DB" < ../../db/mariadb/0086_hwatu.sql
mariadb -uroot "$DB" < ../../db/mariadb/0087_ad_caps.sql
mariadb -uroot "$DB" < ../../db/mariadb/0088_board_plays.sql
mariadb -uroot "$DB" < ../../db/mariadb/0089_survey_spots.sql
php tests/TalkAccountGateTest.php
export KG_DB_DSN="mysql:host=localhost;dbname=$DB;charset=utf8mb4" KG_DB_USER=kg KG_DB_PASS=kgdev KG_ENV=dev KG_AUTH=dev KG_COUPONS=mock KG_UPLOAD_DIR=/tmp/kg-uploads KG_LINK_SECRET=test-link-secret-0123456789abcdef0123 KG_SECRET=test-secret-0123456789abcdef0123456789abcdef KG_ADMIN_USER=admin KG_ADMIN_TOTP=JBSWY3DPEHPK3PXPJBSWY3DP
export KG_ADMIN_PASS_HASH="$(php -r "echo password_hash('admin-pass-1234', PASSWORD_DEFAULT);")"
PHP_CLI_SERVER_WORKERS=16 php -S 127.0.0.1:8099 -t public public/index.php >/tmp/kg-php-server.log 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
sleep 1
php tests/PolicyTest.php
php tests/ClientIpTest.php
php tests/EngineTest.php
php tests/BoardRulesTest.php
php tests/CardDuelTest.php
php tests/RequestPathTest.php
php tests/RequestBodyTest.php
php tests/RequestJsonObjectTest.php
php tests/TalkLoginGateTest.php
php tests/OwnerDateTest.php
php tests/AdminAdDateTest.php
php tests/AdminAdPeriodTest.php
php tests/EventDateTest.php
php tests/PollOptionsTest.php
php tests/ApiTest.php
php tests/AuthTest.php
php tests/MatrixAuthTest.php
php tests/WithdrawTest.php
php tests/OrderTest.php
php tests/MallSellerTest.php
php tests/MallTest.php
php tests/MallGiftsTest.php
php tests/ShopCreatorTest.php
php tests/ShopOrderRulesTest.php
php tests/ShopOrdersDbTest.php
php tests/VideoAdTest.php
php tests/StampQrTest.php
php tests/ShopStampsTest.php
php tests/GoalsTest.php
KG_ACTIVITY_TEST_ALLOW_DB=1 KG_ACTIVITY_TEST_DSN="$KG_DB_DSN" KG_ACTIVITY_TEST_USER="$KG_DB_USER" KG_ACTIVITY_TEST_PASS="$KG_DB_PASS" php tests/ActivityTest.php
KG_ACTIVITY_TEST_ALLOW_DB=1 KG_ACTIVITY_TEST_DSN="$KG_DB_DSN" KG_ACTIVITY_TEST_USER="$KG_DB_USER" KG_ACTIVITY_TEST_PASS="$KG_DB_PASS" php tests/TodayPointsTest.php
KG_ACTIVITY_TEST_ALLOW_DB=1 KG_ACTIVITY_TEST_DSN="$KG_DB_DSN" KG_ACTIVITY_TEST_USER="$KG_DB_USER" KG_ACTIVITY_TEST_PASS="$KG_DB_PASS" php tests/MiniPlayTest.php
php tests/Auction2Test.php
php tests/SecurityTest.php
php tests/StatsTest.php
php tests/SocialTest.php
php tests/CtxEnvelopeTest.php
php tests/ReportSanctionTest.php
php tests/NewsTest.php
php tests/EventsTest.php
php tests/LottoTest.php
php tests/V13Test.php
php tests/HaggleTest.php
php tests/Core2220Test.php
php tests/DesignTest.php
php tests/RichTest.php
php tests/AccessTest.php
php tests/ChatAdsTest.php
php tests/MembersTest.php
php tests/ShopDocsTest.php
php tests/LineAdsTest.php
php tests/SettingsTest.php
php tests/ReferralsTest.php
php tests/PointsRulesTest.php
php tests/VideoManageTest.php
php tests/ActivityEventsTest.php
php tests/CardDuelDbTest.php
php tests/InsightTest.php
php tests/AdTargetTest.php
php tests/ReferralCashTest.php
php tests/BadgeMarksTest.php
php tests/BoardRankTest.php
php tests/SurveysTest.php
php tests/BoardPlaysTest.php
php tests/PayOnceTest.php
php tests/AppSendTest.php
php tests/HwatuTest.php
