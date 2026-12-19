<?php
declare(strict_types=1);
// 단골 도장 QR 서명. run-api.sh의 폐기용 DB만 사용한다.
require __DIR__ . '/../src/autoload.php';

use Kkb\{App, Config, Db};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Coupons\KgCouponClient;
use Kkb\Http\Request;
use Kkb\Services\Admin;

$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['stampQr' => 1], 'rateLimitPerMinute' => 10000]));
$origin = 'https://example.invalid'; $secret = bin2hex(random_bytes(24));
$auth = new GuestCookieAuth($db, $secret, $origin);
$on = new App($db, $auth, new KgCouponClient($db, 3), false, $cfg);
$off = new App($db, $auth, new KgCouponClient($db, 3), false, Config::defaults());
$on->owner->secret = $off->owner->secret = $secret;
$sid = 'stq' . bin2hex(random_bytes(4)); $sid2 = 'stq' . bin2hex(random_bytes(4));
foreach ([$sid, $sid2] as $s) {
    $db->run("INSERT INTO kg_stores (id, owner_id, name, type, status) VALUES (?, ?, '도장 시험 매장', 'cafe', 'APPROVED')", [$s, Admin::OWNER]);
    for ($i = 1; $i <= 6; $i++) $db->run('INSERT INTO kg_store_items (id, store_id, name, price) VALUES (?, ?, ?, 1000)', ["$s-$i", $s, "상품$i"]);
}
$guest = function () use ($auth, $origin): string { return explode(';', $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], ''))[1])[0]; };
$req = fn (App $app, string $cookie, string $method, string $path, array $body = []) => $app->handle(new Request($method, $path, ['origin' => $origin, 'cookie' => $cookie, 'idempotency-key' => bin2hex(random_bytes(12))], json_encode($body ?: new stdClass())));
$key = $on->owner->issueKey($sid)['storeCode'];
$own = fn (App $app, string $k) => $app->handle(new Request('GET', '/v1/owner/stamp', ['x-kg-store' => $k], ''));

$check(Config::defaults()->get('features.stampQr') === 0 && isset(Admin::FEATURES['features.stampQr']), '기본 꺼짐·관리자 스위치');
$check($own($off, $key)[1]['code'] === 'FEATURE_OFF', '꺼져 있으면 QR 없음');
$check($own($on, "$sid:AAAAAAAAAA")[0] === 401, '매장 코드가 틀리면 QR 없음');
[$c, $qr] = $own($on, $key); $code = (string) ($qr['code'] ?? '');
$check($c === 200 && preg_match("/^$sid:\\d+:[A-Za-z0-9_-]{43}$/", $code) === 1 && $qr['nextMs'] > 0 && $qr['nextMs'] <= 300_000, 'QR 모양과 남은 시간');

$me = $guest();
$no = fn (string $store, mixed $try, string $name) => $check(($r = $req($on, $me, 'POST', "/v1/stamps/$store", $try === null ? [] : ['code' => $try]))[0] === 403 && $r[1]['code'] === 'STAMP_QR', $name);
[, $w, $sig] = explode(':', $code); $w = (int) $w;
$sign = fn (string $s, int $win) => "$s:$win:" . (new ReflectionMethod($on->owner, 'stampSig'))->invoke($on->owner, $s, $win);
$no($sid, null, 'QR 없이 거절'); $no($sid, ['x'], '글자가 아니면 거절'); $no($sid2, $code, '다른 매장 QR 거절');
$no($sid, "$sid:" . ($w + 1) . ":$sig", '시간을 바꾸면 거절'); $no($sid, $sign($sid, $w - 3), '지난 QR 거절'); $no($sid, $sign($sid, $w + 3), '앞선 QR 거절');
$check($req($on, $me, 'GET', '/v1/stamps')[1]['qr'] === true && $req($on, $me, 'GET', '/v1/stamps')[1]['stores'] === [], '거절된 도장은 기록되지 않음');
[$c, $r] = $req($on, $me, 'POST', "/v1/stamps/$sid", ['code' => $sign($sid, intdiv($db->nowMs(), 300_000) - 1)]);
$check($c === 200 && $r['stamps'] === 1, '바로 앞 5분 QR은 허용');
$check($req($on, $me, 'POST', "/v1/stamps/$sid", ['code' => $own($on, $key)[1]['code']])[1]['code'] === 'ALREADY_STAMPED', '하루 1개');
$check($req($on, $guest(), 'POST', "/v1/stamps/$sid", ['code' => $own($on, $key)[1]['code']])[0] === 200, '지금 QR 허용');
$you = $guest();
$check($req($off, $you, 'GET', '/v1/stamps')[1]['qr'] === false && $req($off, $you, 'POST', "/v1/stamps/$sid")[0] === 200, '꺼져 있으면 지금처럼 동작');
$on->owner->secret = '';
$check($req($on, $guest(), 'POST', "/v1/stamps/$sid", ['code' => $code])[0] === 403 && $own($on, $key)[0] !== 200, '비밀값이 없으면 모두 거절');

foreach ([$sid, $sid2] as $s) { $db->run('DELETE FROM kg_stamps WHERE store_id = ?', [$s]); $db->run('DELETE FROM kg_store_items WHERE store_id = ?', [$s]); $db->run('DELETE FROM kg_stores WHERE id = ?', [$s]); }
echo "stamp qr: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
