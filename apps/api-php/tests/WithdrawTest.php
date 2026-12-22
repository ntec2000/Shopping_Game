<?php
declare(strict_types=1);
// 탈퇴: 모든 회원 칸을 다루는지, 내 기록만 지우는지 (in-process). tests/run-api.sh가 DB를 준비한 뒤 실행.
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\Request;
use Kkb\Ledger;
use Kkb\Services\Withdraw;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$origin = 'https://kkakkaba.com';
$app = new App($db, new GuestCookieAuth($db, str_repeat('m', 40), $origin, '/api', true), new KgCouponClient($db, 3), false, Config::load($db));
$fail = 0; $pass = 0; $n = 0;
$check = function (bool $ok, string $name) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$r = function (string $m, string $p, array $h = [], array $b = []) use ($app, $origin, &$n) {
    return $app->handle(new Request($m, $p, $h + ['origin' => $origin, 'x-test-ip' => 'wd-' . getmypid() . '-' . (++$n), 'idempotency-key' => 'wd-key-' . getmypid() . "-$n"], $b ? json_encode($b) : ''));
};
$guest = function () use ($r) { $g = $r('POST', '/v1/auth/guest'); preg_match('/kg_sid=([^;]+)/', $g[2]['Set-Cookie'], $m); return [$g[1]['userId'], ['cookie' => 'kg_sid=' . $m[1]]]; };
$count = fn (string $t, string $c, string $u) => (int) $db->one("SELECT COUNT(*) n FROM $t WHERE $c = ?", [$u])['n'];

// 1) 회원 번호 칸이 있는 표는 모두 지우거나, 남기는 이유가 있어야 한다
$cols = $db->all("SELECT table_name t, column_name c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name LIKE 'kg\\_%' AND column_type = 'char(36)' AND column_name <> 'id'");
$missing = array_filter(array_map(fn ($x) => "{$x['t']}.{$x['c']}", $cols), fn ($k) => !isset(Withdraw::KEEP[$k]) && (Withdraw::WIPE[explode('.', $k)[0]] ?? '') !== explode('.', $k)[1] && !in_array($k, ['kg_coupon_exchange_orders.member_id', 'kg_link_codes.member_id'], true));
$check(count($cols) > 40 && !$missing, '다루지 않는 회원 칸: ' . implode(', ', $missing));

// 2) 내 기록만 지운다
[$me, $c] = $guest(); [$you, $yc] = $guest(); [$old] = $guest();
$led = new Ledger($db, Config::load($db));
$db->tx(fn () => $led->credit($old, 300, '옛 기기', "wd:old:$old"));
$db->tx(fn () => $app->link->mergeInto($old, $me, '합침'));
$db->tx(fn () => $led->credit($you, 500, '시험', "wd:you:$you"));
$check($r('POST', '/v1/rewards/attendance/claim', $c)[0] === 200, '출석');
[$zero, $zc] = $guest(); $r('POST', '/v1/link/code', $zc); // 포인트 0인 옛 기기 계정
$db->tx(fn () => $app->link->mergeInto($zero, $me, '합침'));
$check($count('kg_link_codes', 'user_id', $zero) === 0, '합친 계정의 연결 코드는 버림');
$balOf = fn (string $u): int => (int) $db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$u])['balance'];
$b0 = $balOf($me);
foreach ([100, 50] as $p) { $db->tx(fn () => $led->credit($zero, $p, 't', "admin:again:$p")); $db->tx(fn () => $app->link->mergeInto($zero, $me, '합침')); }
$check($balOf($me) === $b0 + 150 && $balOf($zero) === 0, '같은 계정을 여러 번 합쳐도 포인트가 사라지지 않음');
$db->run('INSERT INTO kg_haggle (id, prices, entries, tick, winner) VALUES (?, ?, ?, 0, ?)', [$hid = -random_int(1, 1 << 40), '[1]', json_encode([$me => ['nick' => '비밀별명', 'at' => 1], $you => ['nick' => '너', 'at' => 1]]), $me]);
$db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ["@wd$me:talk.test", $me]);
$db->run("INSERT INTO kg_gifts (id, from_user, to_user, amount, memo) VALUES (?, ?, ?, 10, '비밀 메모')", [$gid = bin2hex(random_bytes(16)), $me, $you]);
$check($r('POST', '/v1/me/withdraw', $c)[1]['code'] === 'CONFIRM_REQUIRED' && $count('kg_accounts', 'user_id', $me) === 1, '확인 문구가 없으면 지우지 않음');
$check($r('POST', '/v1/me/withdraw', ['origin' => 'https://evil.test'] + $c, ['confirm' => '탈퇴'])[0] === 403, '다른 사이트에서 보낸 요청 거절');
$check($r('POST', '/v1/me/withdraw', [], ['confirm' => '탈퇴'])[0] === 401, '로그인 안 하면 401');
$check($r('POST', '/v1/me/withdraw', $c + ['x-matrix-user' => '@other:talk.test'], ['confirm' => '탈퇴'])[0] === 401, '다른 톡 계정이면 거절');
$ck = $r('POST', '/v1/me/withdraw', $c, ['confirm' => '탈퇴', 'check' => true]);
$check($ck[0] === 200 && !isset($ck[2]['Set-Cookie']) && $count('kg_reward_wallets', 'user_id', $me) === 1, '확인만 하면 아무것도 지우지 않음');
$db->run("INSERT INTO kg_mall_queue (shop_id, user_id, day, no, party, created_at) VALUES ('swd0000000000001', ?, CURDATE(), 1, 2, NOW(3))", [$me]);
$db->run("INSERT INTO kg_mall_jobs (id, shop_id, user_id, type, rows_json, total, done, ok_count, failed_json, state, created_at, updated_at) VALUES (?, 'swd0000000000001', ?, 'items', '[]', 0, 0, 0, '[]', 'done', NOW(3), NOW(3))", [bin2hex(random_bytes(16)), $me]);
$db->run("INSERT INTO kg_mall_staff_log (shop_id, user_id, order_id, action, created_at) VALUES ('swd0000000000001', ?, ?, 'accept', NOW(3))", [$me, bin2hex(random_bytes(16))]);
$db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES ('swd0000000000002', ?, 'APPROVED', ?)", [bin2hex(random_bytes(18)), json_encode(['name' => '남의 가게', 'staff' => ["@wd$me:talk.test", '@keep:talk.test']])]);
$out = $r('POST', '/v1/me/withdraw', $c, ['confirm' => '탈퇴']);
$check(json_decode($db->one("SELECT data FROM kg_mall_shops WHERE id = 'swd0000000000002'")['data'], true)['staff'] === ['@keep:talk.test'], '직원이었던 가게에서 내 톡 아이디가 빠짐');
$check($count('kg_mall_staff_log', 'user_id', $me) === 0 && (int) $db->one("SELECT COUNT(*) n FROM kg_mall_staff_log WHERE shop_id = 'swd0000000000001'")['n'] === 1, '직원 기록은 무작위 번호로 남김');
$check($out[0] === 200 && str_contains($out[2]['Set-Cookie'] ?? '', 'Max-Age=0'), '탈퇴하고 쿠키 지움');
$left = [];
foreach (Withdraw::WIPE as $t => $col) foreach ([$me, $old, $zero] as $u) if ($count($t, $col, $u)) $left[] = $t;
$check(!$left, '남은 기록: ' . implode(', ', $left));
$check($r('GET', '/v1/rewards/summary', $c)[0] === 401, '옛 쿠키는 무효');
$check($r('GET', '/v1/rewards/summary', $yc)[1]['points'] === 500, '다른 회원의 포인트는 그대로');
$check($db->one('SELECT memo FROM kg_gifts WHERE id = ?', [$gid])['memo'] === null, '선물 메모 지움, 받은 기록은 남김');

$hg = $db->one('SELECT entries, winner FROM kg_haggle WHERE id = ?', [$hid]); $he = json_decode($hg['entries'], true);
$check(!str_contains($hg['entries'], $me) && !str_contains(json_encode($he, JSON_UNESCAPED_UNICODE), '비밀별명') && $he[$hg['winner']]['nick'] === '탈퇴한 회원' && $he[$you]['nick'] === '너', '흥정 기록의 번호와 별명만 바꿈');
$db->run('DELETE FROM kg_haggle WHERE id = ?', [$hid]);
// 탈퇴 뒤에 오는 봉투 환불·낙찰 보상이 지갑을 되살리지 않고, 쓰기는 거절
$check($db->tx(fn () => $led->credit($me, 100, '봉투 환불', "pgift:envelope-refund:$me")) === 0 && $count('kg_reward_wallets', 'user_id', $me) === 0, '뒤늦은 적립은 버림');
try { $db->tx(fn () => $led->lockWallet($me)); $late = 200; } catch (\Kkb\Http\ApiError $e) { $late = $e->status; }
$check($late === 401 && $count('kg_reward_wallets', 'user_id', $me) === 0, '뒤늦은 교환은 거절');
// 같은 톡 계정으로 다시 연결해 보상을 또 받지 못함
$app->matrix->url = 'http://synapse.internal'; $app->matrix->serverName = 'talk.test';
$app->matrix->fetch = fn () => [200, ['sub' => "@wd$me:talk.test"]];
$check($r('POST', '/v1/auth/matrix', [], ['accessToken' => 'tok'])[1]['code'] === 'LEFT_ACCOUNT', '탈퇴한 톡 계정은 다시 연결 안 됨');
$check($count('kg_matrix_accounts', 'matrix_user_id', "@wd$me:talk.test") === 0, '톡 아이디 원문은 남지 않음');

// 3) 매장 주인은 먼저 매장을 정리
[$own, $oc] = $guest();
$db->run("INSERT INTO kg_stores (id, owner_id, name, type) VALUES (?, ?, '탈퇴 시험', 'cafe')", [$sid = 'wd' . bin2hex(random_bytes(4)), $own]);
$check($r('POST', '/v1/me/withdraw', $oc, ['confirm' => '탈퇴'])[1]['code'] === 'STORE_OWNER' && $count('kg_accounts', 'user_id', $own) === 1, '매장이 있으면 막음');
$db->run('DELETE FROM kg_stores WHERE id = ?', [$sid]);

echo "withdraw: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
