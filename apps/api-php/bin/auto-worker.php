<?php
declare(strict_types=1);
// '자동' 아이템 작업자. cron(매분)으로 실행하면 1분 동안 1초 간격으로 돈다.
//   * * * * * KG_DB_DSN=... KG_DB_USER=... KG_DB_PASS=... php /path/apps/api-php/bin/auto-worker.php
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\KakkabaSessionAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;

$lock = fopen(sys_get_temp_dir() . '/kg-auto-worker.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) exit(0); // 중복 실행 방지
$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$app = new App($db, new KakkabaSessionAuth(), new KgCouponClient($db), false, Config::load($db));
$app->envelopes->refundExpired();
$app->bidding->rooms();
$until = time() + 58;
while (time() < $until) {
    $app->game()->autoTick();
    sleep(1);
}
