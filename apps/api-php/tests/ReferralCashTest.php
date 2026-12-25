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
    // 회원 화면은 끝난 달만: 이번 달 줄은 다음 달에 보인다
    $db->run('INSERT INTO kg_ref_cash (event_key, pay_id, buyer_id, referrer_id, slot, pct, base, amount, due_ms, created_ms) VALUES (?, ?, ?, ?, 2, 10, 5000, 500, 1, ?)', [hash('sha256', 'old' . $d), str_repeat('e', 32), $c, $d, $now - 40 * 86_400_000]);
    $md = (new ReferralCash($db, $cfg, new Mall($db, $cfg, new Stores($db, $cfg))))->mine($d);
    $check($md['due'] === 500 && $md['hold'] === 0 && count($md['months']) === 1 && $md['months'][0]['amount'] === 500, '회원 화면은 끝난 달의 합만(이번 달 줄은 빠짐)');
    // 원장 오류가 결제를 멈추지 않는다: 표가 없어도 결제 효과는 그대로, 탈퇴도 넘어간다
    (new ReflectionProperty(Payments::class, 'cfg'))->setValue($pay, $cfg);
    $db->run('RENAME TABLE kg_ref_cash TO kg_ref_cash_off'); $paidOk = $wOk = false;
    try {
        $db->run("UPDATE kg_mall_orders SET pay_state = 'ready' WHERE id = ?", [$order]);
        $db->tx(fn () => $effect->invoke($pay, ['id' => bin2hex(random_bytes(16)), 'uid' => $c, 'kind' => 'mall', 'ref' => $order, 'amount' => 33000, 'refunded' => 0, 'state' => 'paid'], 33000));
        $paidOk = $db->one('SELECT pay_state FROM kg_mall_orders WHERE id = ?', [$order])['pay_state'] === 'paid';
        $gone = $id(); $db->run("INSERT INTO kg_accounts (user_id, kind) VALUES (?, 'GUEST')", [$gone]); (new Kkb\Services\Withdraw($db))->run($gone, ['confirm' => '탈퇴']); $wOk = true;
    } catch (Throwable $e) { echo get_class($e) . ' ' . $e->getMessage() . "\n"; } finally { $db->run('RENAME TABLE kg_ref_cash_off TO kg_ref_cash'); }
    $check($paidOk, '원장 표가 없어도 결제는 paid로 끝남(저장점까지만 되돌림)');
    $check($wOk, '원장 표가 없을 때만 탈퇴가 넘어감');
    // 빠진 줄 다시 채우기: 총관리자만, 여러 번 해도 같다
    $admins = sys_get_temp_dir() . '/kg-rc-' . getmypid() . '.json'; $boss = $id(); $sub = $id();
    file_put_contents($admins, json_encode(['owner' => '@rcboss:test.invalid', 'admins' => ['@rcsub:test.invalid' => true]]));
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?), (?, ?)', ['@rcboss:test.invalid', $boss, '@rcsub:test.invalid', $sub]);
    $mall = new Mall($db, $cfg, new Stores($db, $cfg)); $mall->adminsFile = $admins; $rc = new ReferralCash($db, $cfg, $mall);
    $db->run('UPDATE kg_referrals SET released_ms = NULL WHERE member_id = ? AND slot = 2', [$c]); // D는 다시 살아 있는 둘째 추천인
    $p4 = bin2hex(random_bytes(16));
    $db->run("INSERT INTO kg_pay_orders (id, uid, kind, ref, amount, refunded, state, provider, created_ms, expires_ms) VALUES (?, ?, 'mall', ?, 33000, 11000, 'part', 'test', ?, ?)", [$p4, $c, $order, $now, $now]);
    foreach ([['ready', 33000, 0], ['paid', 33000, 1000], ['part', 11000, 2000]] as [$w, $n, $t]) $db->run('INSERT INTO kg_pay_events (order_id, what, amount, at_ms) VALUES (?, ?, ?, ?)', [$p4, $w, $n, $now + $t]);
    $p5 = bin2hex(random_bytes(16)); // 추천 관계가 생기기 전의 결제
    $db->run("INSERT INTO kg_pay_orders (id, uid, kind, ref, amount, refunded, state, provider, created_ms, expires_ms) VALUES (?, ?, 'mall', ?, 33000, 0, 'paid', 'test', ?, ?)", [$p5, $c, $order, $now - 864_000_000, $now]);
    $db->run('INSERT INTO kg_pay_events (order_id, what, amount, at_ms) VALUES (?, ?, ?, ?)', [$p5, 'paid', 33000, $now - 864_000_000]);
    try { $rc->rebuild($sub, []); $subOk = false; } catch (Kkb\Http\ApiError $e) { $subOk = $e->status === 403; }
    $check($subOk, '다시 채우기는 총관리자만');
    $list = ['pays' => [['id' => $p4, 'pct1' => 10, 'pct2' => 10], ['id' => $p5, 'pct1' => 10, 'pct2' => 10]]];
    $r1 = $rc->rebuild($boss, $list); $got = (int) $db->one('SELECT COALESCE(SUM(amount), 0) n FROM kg_ref_cash WHERE pay_id = ? AND referrer_id = ?', [$p4, $d])['n'];
    $r2 = $rc->rebuild($boss, $list);
    $times = array_map('intval', array_column($db->all('SELECT created_ms FROM kg_ref_cash WHERE pay_id = ? ORDER BY id', [$p4]), 'created_ms'));
    $check($times === [$now + 1000, $now + 2000], '다시 채운 줄의 적은 때는 결제·환불 시각');
    $check(!$db->one('SELECT 1 FROM kg_ref_cash WHERE pay_id = ?', [$p5]), '결제 뒤에 이어진 추천인에게는 다시 채우지 않음');
    try { $rc->rebuild($boss, ['pays' => [['id' => $p4, 'pct1' => 20, 'pct2' => 20]]]); $bad = false; } catch (Kkb\Http\ApiError $e) { $bad = $e->codeName === 'BAD_PAYS'; }
    $check($bad, '그때 비율의 합이 30%를 넘으면 받지 않음');
    $check($r1['added'] === 2 && $got === 1900 && $r2['added'] === 0, '결제 기록으로 결제 3,000·환불 -1,100을 채우고, 다시 해도 그대로(풀린 자리는 빠짐)');
    // 탈퇴와 겹칠 때: 결제가 추천 관계 줄을 잠그는 동안 다른 연결은 기다린다(옛 번호가 다시 들어가지 않게)
    $db2 = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS')); $db2->run('SET SESSION innodb_lock_wait_timeout = 1'); $waited = false;
    $db->tx(function () use ($db, $db2, $cfg, $c, $d, $order, &$waited) {
        ReferralCash::record($db, $cfg, ['id' => bin2hex(random_bytes(16)), 'uid' => $c, 'kind' => 'mall', 'ref' => $order, 'amount' => 33000, 'refunded' => 0], 33000);
        try { $db2->all('SELECT slot FROM kg_referrals WHERE referrer_id = ? FOR UPDATE', [$d]); } /* 탈퇴가 추천인 줄을 잠그는 것과 같은 읽기 */ catch (PDOException $e) { $waited = (int) ($e->errorInfo[1] ?? 0) === 1205; }
    });
    $check($waited, '결제 중에는 추천 관계 줄이 잠겨 탈퇴가 기다림');
    $db->run('DELETE FROM kg_pay_events WHERE order_id IN (?, ?)', [$p4, $p5]); $db->run('DELETE FROM kg_pay_orders WHERE id IN (?, ?)', [$p4, $p5]);
    $db->run("DELETE FROM kg_matrix_accounts WHERE matrix_user_id IN ('@rcboss:test.invalid', '@rcsub:test.invalid')"); @unlink($admins);
} finally {
    $check(!$db->one('SELECT 1 FROM kg_ref_cash WHERE referrer_id = ? OR buyer_id = ?', [$b, $b]), '탈퇴하면 원장의 번호를 바꿈');
    $db->run('DELETE FROM kg_ref_cash WHERE pay_id IN (SELECT id FROM (SELECT DISTINCT pay_id id FROM kg_ref_cash WHERE buyer_id = ?) t)', [$c]);
    $db->run('DELETE FROM kg_referrals WHERE member_id IN (?, ?)', [$b, $c]); $db->run('DELETE FROM kg_mall_orders WHERE id = ?', [$order]);
}
$check(!preg_match('/payout|withdraw|송금|지급하기/i', (string) file_get_contents(__DIR__ . '/../src/Services/ReferralCash.php')) || str_contains((string) file_get_contents(__DIR__ . '/../src/Services/ReferralCash.php'), "'payout' => false"), '지급 길 없음');
echo "refcash: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
