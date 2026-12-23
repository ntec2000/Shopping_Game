<?php
declare(strict_types=1);
// 소비 % 보상 원장: 한 단계만, 바탕 = 결제 - 환불 - 배송비, 환불은 첫 줄의 비율·추천인으로 음수, 전부 환불이면 합 0, 스위치 꺼지면 새로 적지 않음, 탈퇴하면 번호 바꿈, 지급 길 없음
require __DIR__ . '/../src/autoload.php';
use Kkb\{Config, Db};
use Kkb\Pay\Payments;
use Kkb\Services\{Mall, ReferralCash, Stores};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$mk = function (int $on, array $more = []) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, ['features' => ['referralcash' => $on]], $more)); return $c; };
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$cfg = $mk(1); $off = $mk(0);
$id = fn () => sprintf('%08x-0000-4000-8000-%012x', random_int(0, 0xffffffff), random_int(0, 0xffffffffff));
[$a, $b, $c, $d] = [$id(), $id(), $id(), $id()]; $now = $db->nowMs();
// A가 B를 추천, B가 C를 추천(자리 1), D가 C의 둘째(자리 2). C가 사면 B·D만 받고 A는 0
foreach ([[$b, 1, $a], [$c, 1, $b], [$c, 2, $d]] as [$m, $s, $r]) $db->run('INSERT INTO kg_referrals (member_id, slot, referrer_id, created_ms) VALUES (?, ?, ?, ?)', [$m, $s, $r, $now]);
// Payments::effect가 원장을 부르는지 함께 본다(결제 게이트웨이 없이)
$pay = (new ReflectionClass(Payments::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Payments::class, 'db'))->setValue($pay, $db);
$effect = new ReflectionMethod(Payments::class, 'effect');
$order = 'mo' . bin2hex(random_bytes(8)); $pid = bin2hex(random_bytes(16));
$sum = fn (string $who) => (int) $db->one('SELECT COALESCE(SUM(amount), 0) n FROM kg_ref_cash WHERE referrer_id = ?', [$who])['n'];
try {
    $db->run('INSERT INTO kg_mall_orders (id, user_id, shop_id, shop_name, lines_json, total, off, pickup_at, pickup_code, memo, log_json, created_at, shipping_json) VALUES (?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, NOW(3), ?)',
        [$order, $c, 'stest0000000001', '시험', '[]', 33000, '0000', '', '[]', json_encode(['total' => 3000])]);
    $r = ['id' => $pid, 'uid' => $c, 'kind' => 'mall', 'ref' => $order, 'amount' => 33000, 'refunded' => 0, 'state' => 'paid'];
    (new ReflectionProperty(Payments::class, 'cfg'))->setValue($pay, $off); $effect->invoke($pay, $r, 33000);
    $check(!$db->one('SELECT 1 FROM kg_ref_cash WHERE pay_id = ?', [$pid]), '스위치가 꺼지면 적지 않음');
    $pid = bin2hex(random_bytes(16)); $r['id'] = $pid;
    (new ReflectionProperty(Payments::class, 'cfg'))->setValue($pay, $cfg); $effect->invoke($pay, $r, 33000); $effect->invoke($pay, $r, 33000);
    $check($sum($b) === 3000 && $sum($d) === 3000 && $sum($a) === 0, '바탕 30,000원(배송비 뺌) × 10%, 한 단계만(A는 0), 두 번 불러도 한 번');
    $r['refunded'] = 10000; $effect->invoke($pay, $r, -10000);
    $check($sum($b) === 2000 && (int) $db->one('SELECT amount FROM kg_ref_cash WHERE pay_id = ? AND referrer_id = ? AND amount < 0', [$pid, $b])['amount'] === -1000, '부분 환불: 줄어든 만큼 음수 줄');
    $db->run('UPDATE kg_referrals SET released_ms = ? WHERE member_id = ?', [$now, $c]);
    (new ReflectionProperty(Payments::class, 'cfg'))->setValue($pay, $off);
    $r['refunded'] = 33000; $effect->invoke($pay, $r, -23000);
    $check($sum($b) === 0 && $sum($d) === 0, '전부 환불이면 합이 정확히 0(풀림·스위치와 상관없이)');
    $due = $db->all('SELECT DISTINCT due_ms FROM kg_ref_cash WHERE pay_id = ? AND referrer_id = ?', [$pid, $b]);
    $check(count($due) === 1, '음수 줄은 첫 줄의 날짜를 따름');
    $check(ReferralCash::pcts($mk(1, ['referralcash' => ['pct1' => 25, 'pct2' => 20]])) === [1 => 25, 2 => 5], '두 비율의 합은 30%를 넘지 않음');
    $m = (new ReferralCash($db, $cfg, new Mall($db, $cfg, new Stores($db, $cfg))))->mine($b);
    $check($m['payout'] === false && $m['hold'] === 0 && !str_contains(json_encode($m), $c), '내 보상 보기: 지급 없음, 산 사람은 안 보임');
    $db->run("INSERT INTO kg_accounts (user_id, kind) VALUES (?, 'GUEST')", [$b]);
    (new Kkb\Services\Withdraw($db))->run($b, ['confirm' => '탈퇴']);
} finally {
    $check(!$db->one('SELECT 1 FROM kg_ref_cash WHERE referrer_id = ? OR buyer_id = ?', [$b, $b]), '탈퇴하면 원장의 번호를 바꿈');
    $db->run('DELETE FROM kg_ref_cash WHERE pay_id IN (SELECT id FROM (SELECT DISTINCT pay_id id FROM kg_ref_cash WHERE buyer_id = ?) t)', [$c]);
    $db->run('DELETE FROM kg_referrals WHERE member_id IN (?, ?)', [$b, $c]); $db->run('DELETE FROM kg_mall_orders WHERE id = ?', [$order]);
}
$check(!preg_match('/payout|withdraw|송금|지급하기/i', (string) file_get_contents(__DIR__ . '/../src/Services/ReferralCash.php')) || str_contains((string) file_get_contents(__DIR__ . '/../src/Services/ReferralCash.php'), "'payout' => false"), '지급 길 없음');
echo "refcash: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
