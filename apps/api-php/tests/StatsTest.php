<?php
declare(strict_types=1);
// 포인트 누적 현황 GET /v1/rewards/stats (in-process). tests/run-api.sh가 DB를 준비한 뒤 실행.
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\Request;
use Kkb\Ledger;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$cfg = Config::load($db);
$origin = 'https://kkakkaba.com';
$app = new App($db, new GuestCookieAuth($db, str_repeat('t', 40), $origin, '/api', true), new KgCouponClient($db, 3), false, $cfg);
$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };

[, $g, $h] = $app->handle(new Request('POST', '/v1/auth/guest', ['origin' => $origin, 'x-test-ip' => 'stats-' . getmypid()], ''));
preg_match('/kg_sid=([^;]+)/', $h['Set-Cookie'], $m);
$ck = ['cookie' => 'kg_sid=' . $m[1]];
$uid = $g['userId'];
$led = new Ledger($db, $cfg);
$now = $db->nowMs();
$put = function (int $daysAgo, int $amt, string $key) use ($db, $led, $uid, $now) { // 그날 KST 정오로 옮긴다
    $db->tx(fn () => $led->credit($uid, $amt, '시험', $key));
    $kstNoon = strtotime(gmdate('Y-m-d', intdiv($now, 1000) + 9 * 3600) . ' 12:00:00 UTC') - 9 * 3600 - $daysAgo * 86400;
    $db->run('UPDATE kg_reward_ledger SET created_at = ? WHERE user_id = ? AND source_key = ?', [Db::msToDt($kstNoon * 1000), $uid, $key]);
};
$put(2, 300, 'test:s1');
$put(2, 200, 'test:s2');
$put(1, -100, 'test:s3');
$put(0, 50, 'test:s4');
$put(0, 400, 'merge:x');
$put(40, 70, 'test:old');

[$c, $s] = $app->handle(new Request('GET', '/v1/rewards/stats', $ck, '', ['days' => '7']));
$check($c === 200 && count($s['days']) === 7 && $s['range']['days'] === 7, '7일');
$d = array_column($s['days'], null, 'date');
$day = fn (int $ago) => gmdate('Y-m-d', intdiv($now, 1000) + 9 * 3600 - $ago * 86400);
$check($d[$day(2)]['earned'] === 500 && $d[$day(1)]['spent'] === 100 && $d[$day(0)]['earned'] === 50, '날짜별 적립·사용 (KST)');
$check($s['balance'] === 920 && $d[$day(0)]['balance'] === 920 && $d[$day(1)]['balance'] === 470 && $d[$day(2)]['balance'] === 570 && $d[$day(3)]['balance'] === 70, '그날 끝 잔액 (합치기 포함)');
$check($s['periodEarned'] === 550 && $s['todayEarned'] === 50 && $s['best'] === ['date' => $day(2), 'earned' => 500], '합계·오늘·최고 (합치기 제외)');
$check($s['lifetimeEarned'] === 620, '전체 적립');
$check($s['days'][0]['date'] === $day(6) && $s['days'][6]['date'] === $day(0), '오래된 날부터');
$check(count($app->handle(new Request('GET', '/v1/rewards/stats', $ck, '', ['days' => '30']))[1]['days']) === 30, '30일');
$check(count($app->handle(new Request('GET', '/v1/rewards/stats', $ck, '', ['days' => '9999']))[1]['days']) === 7, '이상한 값은 7일');
$check($app->handle(new Request('GET', '/v1/rewards/stats', [], ''))[0] === 401, '로그인 필요');
[$c, $e] = $app->handle(new Request('GET', '/v1/rewards/earned', $ck, ''));
$check($c === 200 && $e['today'] === $day(0) && array_sum(array_column($e['rows'], 'points')) === 620 && !array_diff(array_column($e['rows'], 'group'), ['etc']), '활동 포인트: 합치기는 빼고 날짜별로');
$put(0, 7, "evt:$uid:like:abcdefabcdefabcd"); $put(0, 30, 'video:done:t1'); $put(0, 9, 'pgift:in:t1');
[, $e] = $app->handle(new Request('GET', '/v1/rewards/earned', $ck, '')); $g = array_column(array_filter($e['rows'], fn ($r) => $r['date'] === $day(0)), 'points', 'group');
$check(($g['post'] ?? 0) === 7 && ($g['video'] ?? 0) === 30 && $g['etc'] === 50 && array_sum(array_column($e['months'], 'plus')) === 1066, '활동 포인트: 종류를 묶고 선물은 뺌, 달 합계는 모두');
$check($app->handle(new Request('GET', '/v1/rewards/earned', [], ''))[0] === 401, '활동 포인트: 로그인 필요');
$db->run("DELETE FROM kg_reward_ledger WHERE user_id = ? AND source_key IN ('video:done:t1', 'pgift:in:t1', ?)", [$uid, "evt:$uid:like:abcdefabcdefabcd"]); $db->run('UPDATE kg_reward_wallets SET balance = balance - 46 WHERE user_id = ?', [$uid]);
$check($s['periodSpent'] === 100 && $s['spentBy'] === ['coupon' => 0, 'item' => 0, 'other' => 100], '사용 합계 (그 밖)');

// 할인권 교환·아이템 구매로 쓰면 차감되고, 종류별로 나뉜다
$put(0, 5000, 'admin:s5'); // 하루 상한 밖
$ex = function (string $item, string $k) use ($app, $ck, $origin) { $r = $app->handle(new Request('POST', '/v1/rewards/exchanges', $ck + ['origin' => $origin, 'idempotency-key' => $k], json_encode(['itemId' => $item]))); if ($r[0] !== 200) echo json_encode($r[1], JSON_UNESCAPED_UNICODE), "\n"; return $r[0]; };
$put(0, -1000, 'exchange:old', '교환: 까까바 1,000원 할인권'); // 전에 바꾼 할인권
$check($ex('item-coupon', 'stats-ex-0002') === 200, '교환 성공');
[, $s] = $app->handle(new Request('GET', '/v1/rewards/stats', $ck, '', ['days' => '7']));
$check($s['spentBy'] === ['coupon' => 1000, 'item' => 2000, 'other' => 100] && $s['periodSpent'] === 3100, '할인권·아이템 차감 나눔');
$check($s['balance'] === 920 + 5000 - 3000 && end($s['days'])['spent'] === 3000, '잔액·오늘 사용');

echo "stats: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
