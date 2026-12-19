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
$cols = $db->all("SELECT table_name t, column_name c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name LIKE 'kg\\_%' AND column_type = 'char(36)'
    AND (column_name IN ('user_id','member_id','owner_id','from_user','to_user','winner_user_id'))");
$missing = array_filter(array_map(fn ($x) => "{$x['t']}.{$x['c']}", $cols), fn ($k) => !isset(Withdraw::KEEP[$k]) && (Withdraw::WIPE[explode('.', $k)[0]] ?? '') !== explode('.', $k)[1] && !in_array($k, ['kg_coupon_exchange_orders.member_id', 'kg_link_codes.member_id'], true));
$check(count($cols) > 40 && !$missing, '다루지 않는 회원 칸: ' . implode(', ', $missing));

// 2) 내 기록만 지운다
[$me, $c] = $guest(); [$you, $yc] = $guest(); [$old] = $guest();
$led = new Ledger($db, Config::load($db));
$db->tx(fn () => $led->credit($old, 300, '옛 기기', "wd:old:$old"));
$db->tx(fn () => $app->link->mergeInto($old, $me, '합침'));
$db->tx(fn () => $led->credit($you, 500, '시험', "wd:you:$you"));
$check($r('POST', '/v1/rewards/attendance/claim', $c)[0] === 200, '출석');
$db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ["@wd$me:talk.test", $me]);
$db->run("INSERT INTO kg_gifts (id, from_user, to_user, amount, memo) VALUES (?, ?, ?, 10, '비밀 메모')", [$gid = bin2hex(random_bytes(16)), $me, $you]);
$check($r('POST', '/v1/me/withdraw', $c)[1]['code'] === 'CONFIRM_REQUIRED' && $count('kg_accounts', 'user_id', $me) === 1, '확인 문구가 없으면 지우지 않음');
$check($r('POST', '/v1/me/withdraw', ['origin' => 'https://evil.test'] + $c, ['confirm' => '탈퇴'])[0] === 403, '다른 사이트에서 보낸 요청 거절');
$check($r('POST', '/v1/me/withdraw', [], ['confirm' => '탈퇴'])[0] === 401, '로그인 안 하면 401');
$check($r('POST', '/v1/me/withdraw', $c + ['x-matrix-user' => '@other:talk.test'], ['confirm' => '탈퇴'])[0] === 401, '다른 톡 계정이면 거절');
$out = $r('POST', '/v1/me/withdraw', $c, ['confirm' => '탈퇴']);
$check($out[0] === 200 && str_contains($out[2]['Set-Cookie'] ?? '', 'Max-Age=0'), '탈퇴하고 쿠키 지움');
$left = [];
foreach (Withdraw::WIPE as $t => $col) foreach ([$me, $old] as $u) if ($count($t, $col, $u)) $left[] = $t;
$check(!$left, '남은 기록: ' . implode(', ', $left));
$check($r('GET', '/v1/rewards/summary', $c)[0] === 401, '옛 쿠키는 무효');
$check($r('GET', '/v1/rewards/summary', $yc)[1]['points'] === 500, '다른 회원의 포인트는 그대로');
$check($db->one('SELECT memo FROM kg_gifts WHERE id = ?', [$gid])['memo'] === null, '선물 메모 지움, 받은 기록은 남김');

// 3) 매장 주인은 먼저 매장을 정리
[$own, $oc] = $guest();
$db->run("INSERT INTO kg_stores (id, owner_id, name, type) SELECT ?, ?, '탈퇴 시험', type FROM kg_stores LIMIT 1", [$sid = 'wd' . bin2hex(random_bytes(4)), $own]);
$check($r('POST', '/v1/me/withdraw', $oc, ['confirm' => '탈퇴'])[1]['code'] === 'STORE_OWNER' && $count('kg_accounts', 'user_id', $own) === 1, '매장이 있으면 막음');
$db->run('DELETE FROM kg_stores WHERE id = ?', [$sid]);

echo "withdraw: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
