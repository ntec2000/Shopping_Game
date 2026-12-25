<?php
declare(strict_types=1);
// 까까바로 포인트 보내기: 가짜 까까바 서버가 v1 서명(메서드·경로·시각·번호·본문 해시)으로 연결·가져가기·알리기를 한다
require __DIR__ . '/../src/autoload.php';
use Kkb\{App, Config, Db, Ledger};
use Kkb\Auth\DevHeaderAuth;
use Kkb\Http\Request;
use Kkb\Services\{Admin, AppSend};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$mk = function (array $more = []) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, $more)); return $c; };
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$secret = bin2hex(random_bytes(24)); $old = bin2hex(random_bytes(24));
$app = function (array $more = ['features' => ['apppoints' => 1]]) use ($db, $mk, $secret) { $a = new App($db, new DevHeaderAuth(), new Kkb\Coupons\KgCouponClient($db, 3), false, $mk($more)); $a->link->secret = $secret; return $a; };
// 가짜 까까바 서버
$kkb = function (App $a, string $path, array $body, ?string $nonce = null, ?int $ts = null, ?string $key = null) use ($secret) {
    $raw = json_encode($body); $ts ??= time(); $nonce ??= bin2hex(random_bytes(12));
    $sig = hash_hmac('sha256', implode("\n", ['v1', 'POST', $path, (string) $ts, $nonce, hash('sha256', $raw)]), $key ?? $secret);
    return $a->handle(new Request('POST', $path, ['x-kg-timestamp' => (string) $ts, 'x-kg-nonce' => $nonce, 'x-kg-signature' => $sig, 'content-type' => 'application/json'], $raw));
};
$talk = function () use ($db) { $n = random_int(100000000, 999999999); $u = DevHeaderAuth::uuidFor($n);
    $db->run('INSERT IGNORE INTO kg_accounts (user_id) VALUES (?)', [$u]); $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ["@as$n:test.invalid", $u]); return [$n, $u]; };
$me = fn (App $a, int $n, string $m = 'GET', string $p = '/v1/points/app', ?array $b = null, ?string $key = null) => $a->handle(new Request($m, $p, ['authorization' => "Bearer dev-$n"] + ($m === 'POST' ? ['idempotency-key' => $key ?? bin2hex(random_bytes(12))] : []), $b === null ? '' : json_encode($b)));
$member = fn () => sprintf('%08x-1111-4111-8111-%012x', random_int(0, 0xffffffff), random_int(0, 0xffffffffff));
$link = function (App $a, int $n, string $mid) use ($me, $kkb) { $c = $me($a, $n, 'POST', '/v1/link/code', []); return $kkb($a, '/v1/link/claim', ['code' => $c[1]['code'], 'memberId' => $mid, 'nameHint' => '김*수']); };
$bal = fn ($x) => (int) $db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$x])['balance'];
$credit = fn (string $u, int $p, string $src) => (new Ledger($db, $mk()))->credit($u, $p, '시험', $src);

// 여러 계정 막기(couponguard): 본인 확인 안 한 까까바 회원은 잇지 못하고, 가입 30일 안 된 톡 계정과 다시 가입 여부를 모르는 계정은 보내지 못함
$g = $app(['features' => ['apppoints' => 1, 'couponguard' => 1]]); $g->link->secret = $secret;
[$gn, $gu] = $talk(); $gm = $member(); $gc = $me($g, $gn, 'POST', '/v1/link/code', []);
$r = $kkb($g, '/v1/link/claim', ['code' => $gc[1]['code'], 'memberId' => $gm]); $check($r[0] === 403 && ($r[1]['code'] ?? '') === 'NOT_VERIFIED', '본인 확인 없는 회원은 잇지 못함 ' . json_encode($r));
$r = $kkb($g, '/v1/link/claim', ['code' => $gc[1]['code'], 'memberId' => $gm, 'phoneVerified' => true]); $check($r[0] === 200, '본인 확인한 회원은 이음 ' . json_encode($r));
$db->run('UPDATE kg_app_links SET confirmed_ms = ? WHERE user_id = ?', [$db->nowMs(), $gu]); $credit($gu, 5000, 'test:guard'); $gb = $bal($gu);
$r = $me($g, $gn, 'POST', '/v1/points/app', ['vouchers' => 1]); $check($r[0] === 403 && ($r[1]['code'] ?? '') === 'TOO_NEW', '가입 30일 안 된 톡 계정은 못 보냄 ' . json_encode($r));
$db->run('UPDATE kg_matrix_accounts SET created_at = NOW(3) - INTERVAL 31 DAY WHERE user_id = ?', [$gu]);
$r = $me($g, $gn, 'POST', '/v1/points/app', ['vouchers' => 1]); $check($r[0] === 503, '다시 가입 여부를 묻지 못하면 보내지 않음 ' . json_encode($r));
$check($bal($gu) === $gb, '막힌 동안 포인트는 그대로');
$o = $app(); $o->link->secret = $secret; [$on, $ou] = $talk(); $oc = $me($o, $on, 'POST', '/v1/link/code', []);
$check($kkb($o, '/v1/link/claim', ['code' => $oc[1]['code'], 'memberId' => $member()])[0] === 200, '스위치가 꺼져 있으면 확인 없이 이어짐');
$db->run('UPDATE kg_app_links SET confirmed_ms = ? WHERE user_id = ?', [$db->nowMs(), $ou]); $db->run('UPDATE kg_matrix_accounts SET created_at = NOW(3) - INTERVAL 31 DAY WHERE user_id = ?', [$ou]); $credit($ou, 5000, 'test:guard2');
$r = $me($g, $on, 'POST', '/v1/points/app', ['vouchers' => 1]); $check($r[0] === 403 && ($r[1]['code'] ?? '') === 'NOT_VERIFIED', '켜기 전에 확인 없이 이은 연결은 켠 뒤 보내지 못함 ' . json_encode($r));

[$n, $u] = $talk(); $mid = $member(); $a = $app();
$check($me($app(['features' => ['apppoints' => 0]]), $n, 'POST', '/v1/points/app', ['vouchers' => 1])[0] === 403, '스위치가 꺼지면 새 보내기는 403');
$check($me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 1])[0] === 409, '연결 전에는 보낼 수 없음(LINK_FIRST)');
// 서명
$c = $me($a, $n, 'POST', '/v1/link/code', [])[1]['code'];
$check($kkb($a, '/v1/link/claim', ['code' => $c, 'memberId' => $mid], null, null, str_repeat('x', 48))[0] === 401, '열쇠가 다르면 401');
$check($kkb($a, '/v1/link/claim', ['code' => $c, 'memberId' => $mid], null, time() - 600)[0] === 401, '시각이 10분 지나면 401');
$check($kkb($a, '/v1/link/claim', ['code' => $c, 'memberId' => $mid], 'short')[0] === 401, '번호가 짧으면 401');
$raw = json_encode(['code' => $c, 'memberId' => $mid]); $ts = time(); $old1 = hash_hmac('sha256', "$ts.$raw", $secret);
$check($a->handle(new Request('POST', '/v1/link/claim', ['x-kg-timestamp' => (string) $ts, 'x-kg-nonce' => bin2hex(random_bytes(12)), 'x-kg-signature' => $old1], $raw))[0] === 401, '옛 서명 방식(시각.본문)은 받지 않음');
$check($kkb($a, '/v1/link/claim', ['code' => $c, 'memberId' => $mid, 'nameHint' => '김철수'])[0] === 422, '가리지 않은 이름은 받지 않음');
$a->link->secretOld = $old;
$nonce = bin2hex(random_bytes(12)); $r = $kkb($a, '/v1/link/claim', ['code' => $c, 'memberId' => $mid, 'nameHint' => '김*수'], $nonce, null, $old);
$check($r[0] === 200 && $r[1]['confirmed'] === false, '열쇠를 바꾸는 동안 옛 열쇠도 받음, 연결은 확인 전');
$a->link->secretOld = '';
$r = $kkb($a, '/v1/link/claim', ['code' => $c, 'memberId' => $mid], $nonce);
$check($r[0] === 401 && ($r[1]['code'] ?? '') === 'REPLAYED', '같은 번호로 다시 보내면 401 REPLAYED');
$check($a->handle(new Request('POST', '/v1/link/points/pull', [], str_repeat('a', 9000)))[0] === 413, '본문이 크면 413');
// 확인 전에는 보낼 수 없고, 화면에 가린 이름이 보인다
$m = $me($a, $n)[1];
$check($m['linked'] && !$m['confirmed'] && $m['nameHint'] === '김*수' && $me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 1])[0] === 409, '확인 전에는 보내기 잠김');
$check($me($a, $n, 'POST', '/v1/points/app/confirm', ['yes' => true])[1]['confirmed'] === true, '맞아요를 누르면 열림');
// 틀린 코드는 회원마다 1시간에 10번
$mx = $member(); for ($i = 0; $i < 10; $i++) $kkb($a, '/v1/link/claim', ['code' => 'ABCDEFGH', 'memberId' => $mx]);
$check($kkb($a, '/v1/link/claim', ['code' => 'ABCDEFGH', 'memberId' => $mx])[0] === 429, '틀린 코드 10번 뒤 429');
// 다른 톡 계정이 같은 회원을 이으면 409, 포인트는 합치지 않음
[$n2, $u2] = $talk(); $credit($u2, 7000, "admin:as$n2");
$r = $link($a, $n2, $mid);
$check($r[0] === 409 && $bal($u2) === 7000, '이미 이어진 회원은 409, 합치지 않음');
// 바꿀 수 있는 포인트: 게임·봉투·합치기로 받은 것은 뺀다
$credit($u, 30000, "attendance:as$n"); $credit($u, 20000, "raffle:as$n"); $credit($u, 5000, "merge:as$n");
$db->run("INSERT INTO kg_reward_ledger (user_id, amount, reason, source_key, policy_version, balance_after) VALUES (?, 700, '시험', ?, 'v', 0)", [$u, "activity:$u:game:x"]);
$db->run('UPDATE kg_reward_wallets SET balance = balance + 700 WHERE user_id = ?', [$u]);
$m = $me($a, $n)[1];
$check($m['points'] === 55700 && $m['exchangeable'] === 30000, '잔액 55,700 중 바꿀 수 있는 것 30,000(추첨·합치기·앱이 알린 활동 뺌)');
$check(($me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 31])[1]['code'] ?? '') === 'NOT_EXCHANGEABLE', '게임 포인트로는 못 바꿈');
// 보내기
$key = bin2hex(random_bytes(12));
$r1 = $me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 3], $key); $r2 = $me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 3], $key);
$check($r1[0] === 200 && $r1[1]['items'][0]['points'] === 3000 && $r1[1]['items'][0]['expiresAt'] - $r1[1]['items'][0]['at'] === 7 * 86400000 && $bal($u) === 52700 && count($r1[1]['items']) === 1 && $r2[1] === $r1[1], '3장=3,000P, 기한 7일, 같은 키 두 번에도 한 번만');
$check($me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 0])[0] === 422 && $me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 1, 'memberId' => $member()])[0] !== 200, '장수·남의 회원 번호는 받지 않음');
$small = $app(['features' => ['apppoints' => 1], 'kkbcoupon' => ['dayPoints' => 10000]]); $small->link->secret = $secret;
$check($me($small, $n, 'POST', '/v1/points/app', ['vouchers' => 8])[0] === 422 && $me($small, $n, 'POST', '/v1/points/app', ['vouchers' => 7])[0] === 200 && $me($small, $n)[1]['dayLeft'] === 0, '하루 한도(10,000P 중 3,000P 씀): 8장 거절, 7장 됨');
$all = $app(['features' => ['apppoints' => 1], 'kkbcoupon' => ['allDayPoints' => 1000]]);
$check($me($all, $n, 'POST', '/v1/points/app', ['vouchers' => 1])[0] === 422, '전체 하루 한도');
// 가져가기 전 취소는 바로 돌려줌
$x = $me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 1])[1]['items'][0]['id']; $before = $bal($u);
$check($me($a, $n, 'POST', "/v1/points/app/$x/cancel", [])[1]['items'][0]['status'] === 'returned' && $bal($u) === $before + 1000, '가져가기 전 취소는 바로 돌려줌');
// 교환 코드: 까까바 앱에 넣은 코드로도 받는다. 같은 회원만, 한 번만
$ci = $me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 2])[1]['items'][0]; $cd = $ci['code'];
$check(preg_match('/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/D', (string) $cd) === 1, '보내면 12자 교환 코드가 나옴');
$other = $member();
$check($kkb($a, '/v1/link/points/code', ['code' => $cd, 'memberId' => $other])[0] === 404, '다른 회원은 그 코드를 쓸 수 없음');
$check($kkb($a, '/v1/link/points/code', ['code' => $cd, 'memberId' => $mid], null, null, str_repeat('x', 48))[0] === 401, '교환 코드도 서명이 있어야 함');
$c1 = $kkb($a, '/v1/link/points/code', ['code' => strtolower($cd), 'memberId' => $mid]); $c2 = $kkb($a, '/v1/link/points/code', ['code' => $cd, 'memberId' => $mid]);
$check($c1[0] === 200 && $c1[1]['id'] === $ci['id'] && $c1[1]['vouchers'] === 2 && $c2[1] === $c1[1], '맞는 회원은 장수를 받고, 알리기 전에는 같은 id로 다시 답함 ' . json_encode($c1));
$check($kkb($a, '/v1/link/points/ack', ['id' => $ci['id'], 'ok' => true, 'memberId' => $mid, 'vouchers' => 2])[1]['status'] === 'done', '코드로 받은 것도 ack로 끝냄');
$c3 = $kkb($a, '/v1/link/points/code', ['code' => $cd, 'memberId' => $mid]);
$check($c3[0] === 409 && $c3[1]['code'] === 'CODE_USED' && $me($a, $n)[1]['items'][0]['code'] === null, '한 번 쓴 코드는 409, 화면에서도 사라짐');
$cx = $me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 1])[1]['items'][0]; $me($a, $n, 'POST', "/v1/points/app/{$cx['id']}/cancel", []);
$check($kkb($a, '/v1/link/points/code', ['code' => $cx['code'], 'memberId' => $mid])[0] === 409, '취소한 코드는 쓸 수 없음');
for ($i = 0; $i < 10; $i++) $kkb($a, '/v1/link/points/code', ['code' => 'AAAA-BBBB-CCCC', 'memberId' => $other]);
$check($kkb($a, '/v1/link/points/code', ['code' => 'AAAA-BBBB-CCCC', 'memberId' => $other])[0] === 429, '틀린 교환 코드 10번 뒤 429');
$ov = $me($a, $n, 'GET', '/v1/perks/overview')[1];
$check($ov['vouchers'] === intdiv($bal($u), 1000) && $ov['vouchersNow'] <= $ov['vouchers'] && $ov['appName'] === '김*수', '리워드 카드: 1,000P에 1장, 이어진 회원의 가린 이름');
// 가져가기·알리기 (스위치를 꺼도 받는다)
$offA = $app(['features' => ['apppoints' => 0]]);
$p = $kkb($offA, '/v1/link/points/pull', ['limit' => 100]);
$mine = array_values(array_filter($p[1]['items'] ?? [], fn ($i) => $i['memberId'] === $mid));
$check($p[0] === 200 && count($mine) === 2 && $mine[0]['vouchers'] === 3 && $mine[0]['faceValueWon'] === 1000 && isset($mine[0]['expiresAt']), '스위치가 꺼져도 가져감(회원 번호·장수·1,000원권·기한)');
$check($kkb($offA, '/v1/link/points/ack', ['id' => $mine[0]['id'], 'ok' => true, 'memberId' => $mid, 'vouchers' => 2])[0] === 409, '장수가 다르면 409');
$check($kkb($offA, '/v1/link/points/ack', ['id' => $mine[0]['id'], 'ok' => true, 'memberId' => $mid, 'vouchers' => 3, 'coupons' => ['K-1']])[0] !== 200, '할인권 코드는 받지 않음');
$check($kkb($offA, '/v1/link/points/ack', ['id' => $mine[0]['id'], 'ok' => true, 'memberId' => $mid, 'vouchers' => 3])[1]['status'] === 'done'
    && $kkb($offA, '/v1/link/points/ack', ['id' => $mine[0]['id'], 'ok' => false, 'memberId' => $mid, 'vouchers' => 3])[1]['status'] === 'done', '발급(done)은 다시 와도 그대로');
// 가져간 뒤 취소: 취소 요청만, 까까바가 발급 안 함으로 답하면 돌려줌(한 번만)
$y = $mine[1]['id']; $before = $bal($u);
$c1 = $me($a, $n, 'POST', "/v1/points/app/$y/cancel", []);
$cn = $kkb($a, '/v1/link/points/pull', ['limit' => 100])[1]['cancels'];
$check($bal($u) === $before && in_array($y, array_column($cn, 'id'), true), '가져간 뒤 취소는 요청만 남기고 pull에 실음');
$check($kkb($a, '/v1/link/points/ack', ['id' => $y, 'ok' => false, 'memberId' => $mid, 'vouchers' => 7])[1]['status'] === 'returned' && $bal($u) === $before + 7000
    && $kkb($a, '/v1/link/points/ack', ['id' => $y, 'ok' => false, 'memberId' => $mid, 'vouchers' => 7])[1]['status'] === 'returned' && $bal($u) === $before + 7000, '발급 안 함은 한 번만 돌려줌');
// 연결 끊기와 관리자 돌려주기(2단계 인증 콘솔)
$z = $me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 1])[1]['items'][0]['id'];
$check($me($a, $n, 'POST', '/v1/link/unlink', [])[0] === 409, '보내는 중이면 끊지 않음');
$a->admin->user = 'as-' . bin2hex(random_bytes(4)); $pw = bin2hex(random_bytes(16)); $a->admin->passHash = password_hash($pw, PASSWORD_DEFAULT);
$a->admin->totpSecret = str_repeat('A', 32); $a->admin->secret = bin2hex(random_bytes(24));
$check($a->handle(new Request('GET', '/v1/admin/app-sends', ['x-kg-admin' => '1'], ''))[0] === 401, '관리자 로그인 없이는 못 봄');
$login = $a->handle(new Request('POST', '/v1/admin/login', ['x-kg-admin' => '1'], json_encode(['user' => $a->admin->user, 'password' => $pw, 'otp' => Admin::totp($a->admin->totpSecret, intdiv(time(), 30))])));
$adm = explode(';', $login[2]['Set-Cookie'])[0];
$ret = fn () => $a->handle(new Request('POST', "/v1/admin/app-sends/$z/return", ['cookie' => $adm, 'x-kg-admin' => '1', 'idempotency-key' => bin2hex(random_bytes(10))], json_encode(['reason' => '까까바 담당과 확인'])));
$check($ret()[0] === 409, '기한+1일 전에는 관리자도 돌려줄 수 없음');
$db->run('UPDATE kg_app_sends SET created_ms = created_ms - 9 * 86400000, expires_ms = expires_ms - 9 * 86400000 WHERE id = ?', [$z]);
$ad = $a->handle(new Request('GET', '/v1/admin/app-sends', ['cookie' => $adm, 'x-kg-admin' => '1'], ''));
$check($ad[0] === 200 && $ad[1]['stale'] >= 1 && !isset($ad[1]['items'][0]['memberId']), '관리자 목록(회원 번호는 해시 앞자리만)');
$db->run('UPDATE kg_app_sends SET pulled_ms = created_ms WHERE id = ?', [$z]);
$check($ret()[1]['status'] === 'returned' && (bool) $db->one("SELECT 1 x FROM kg_admin_audit WHERE action = 'appsend.return' AND detail LIKE ?", ['%' . $z . '%']), '기한이 지난 것은 이유와 함께 돌려주고 기록');
$late = $kkb($a, '/v1/link/points/ack', ['id' => $z, 'ok' => true, 'memberId' => $mid, 'vouchers' => 1]);
$check($late[0] === 409 && $late[1]['code'] === 'ALREADY_RETURNED' && $db->one('SELECT both_ms FROM kg_app_sends WHERE id = ?', [$z])['both_ms'] !== null, '돌려준 뒤 발급했다고 하면 409, 둘 다 나감으로 남김');
// 기한이 지나도록 가져가지 않은 것은 저절로 돌려줌
$q = $me($a, $n, 'POST', '/v1/points/app', ['vouchers' => 1])[1]['items'][0]['id']; $before = $bal($u);
$db->run('UPDATE kg_app_sends SET expires_ms = 1 WHERE id = ?', [$q]); $kkb($a, '/v1/link/points/pull', ['limit' => 1]);
$check($db->one('SELECT status FROM kg_app_sends WHERE id = ?', [$q])['status'] === 'returned' && $bal($u) === $before + 1000, '기한 지난 안 가져간 것은 저절로 돌려줌');
$check($me($a, $n, 'POST', '/v1/link/unlink', [])[1]['linked'] === false, '끝난 뒤 연결 끊기');
$check(($link($a, $n, $mid)[1]['code'] ?? '') === 'RELINK_WAIT', '끊은 뒤 7일 안에는 다시 잇지 않음');
// 탈퇴: 가져가지 않은 것은 취소, 끝난 줄은 회원 번호를 비우고 한 달 한도는 해시로 남김
[$n3, $u3] = $talk(); $m3 = $member(); $link($a, $n3, $m3); $me($a, $n3, 'POST', '/v1/points/app/confirm', ['yes' => true]); $credit($u3, 5000, "attendance:as$n3");
$me($a, $n3, 'POST', '/v1/points/app', ['vouchers' => 2]);
$db->tx(fn () => AppSend::forget($db, $u3, DevHeaderAuth::uuidFor(random_int(1, 99999)))); $db->run('DELETE FROM kg_app_links WHERE user_id = ?', [$u3]); // 연결 줄은 Withdraw가 지운다
$row = $db->one('SELECT * FROM kg_app_sends WHERE member_key = ?', [AppSend::key($m3)]);
$check($row['status'] === 'returned' && $row['member_id'] === null && $row['user_id'] !== $u3, '탈퇴: 취소·회원 번호 비움·새 번호');
[$n4] = $talk();
$check(($link($a, $n4, $m3)[1]['code'] ?? '') === 'RELINK_WAIT', '탈퇴 뒤 새 계정도 7일 기다림');
// 틀린 서명은 IP마다 30번, 맞은 요청 몫은 그대로
for ($i = 0; $i < 30; $i++) $kkb($a, '/v1/link/points/pull', ['limit' => 1], null, null, str_repeat('y', 48));
$last = $kkb($a, '/v1/link/points/pull', ['limit' => 1], null, null, str_repeat('y', 48)); $check($last[0] === 429, '틀린 서명 30번 뒤 그 IP는 429 ' . json_encode($last));

echo "appsend: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
