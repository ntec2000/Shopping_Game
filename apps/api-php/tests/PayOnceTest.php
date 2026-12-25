<?php
declare(strict_types=1);
// 결제 승인: 로그인·멱등 키 확인 뒤, 주문을 checking으로 바꾼 요청만 거래 밖에서 한 번 승인한다. checking은 취소·만료되지 않고 조회로 맞춘다
require __DIR__ . '/../src/autoload.php';
use Kkb\{App, Config, Db};
use Kkb\Auth\DevHeaderAuth;
use Kkb\Http\Request;
use Kkb\Pay\Gateway;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['pay' => 1, 'membership' => 1, 'mall' => 1, 'shopmall' => 1]]));
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };

// 흉내 결제사: 승인·조회의 답을 시험이 정한다. 승인한 번호를 센다
$pg = new class implements Gateway {
    public array $approved = []; public string $approve = 'paid'; public string $lookup = 'checking'; public int $wrong = 0; public array $paidIds = []; public bool $cancelOk = true; public array $cancels = [];
    private function paid(array $o): array { return ['id' => $o['id'], 'amount' => $o['amount'] + $this->wrong, 'state' => 'paid', 'txn' => 'sim-' . $o['id'], 'method' => 'sim']; }
    public function name(): string { return 'test'; }
    public function client(array $order): array { return ['id' => $order['id']]; }
    public function approve(string $token, array $order): array { $this->approved[] = $order['id']; return $this->approve === 'paid' ? $this->paid($order) : ['state' => $this->approve]; }
    public array $canceledIds = [];
    public function lookup(array $order): array { if (in_array($order['id'], $this->canceledIds, true)) return ['state' => 'canceled']; return $this->lookup === 'paid' || in_array($order['id'], $this->paidIds, true) ? $this->paid($order) : ['state' => $this->lookup]; }
    public bool $cancelThrow = false; public bool $outThenThrow = false; public bool $stateUnknown = false; public array $amounts = []; public array $done = []; public int $out = 0;
    // 흉내 결제사: 같은 번호는 한 번만 돌려준다(멱등). outThenThrow는 돌려준 뒤 답을 잃는 경우
    public function cancel(array $order, int $amount, string $key): bool { $this->cancels[] = $key; $this->amounts[] = $amount;
        if (isset($this->done[$key])) return true;
        if ($this->cancelThrow) throw new RuntimeException('timeout');
        if (!$this->cancelOk) return false;
        $this->done[$key] = $amount; $this->out += $amount; if ($this->outThenThrow) throw new RuntimeException('lost'); return true; }
    public function refundState(array $order, string $key): ?string { return $this->stateUnknown ? null : (isset($this->done[$key]) ? 'done' : 'none'); }
    public function webhook(array $headers, string $body): string { return (string) (json_decode($body, true)['id'] ?? ''); }
};
$n = random_int(100000000, 999999999); $uid = DevHeaderAuth::uuidFor($n);
$order = function (int $expires = 1_800_000) use ($db, $uid) {
    $id = bin2hex(random_bytes(16)); $now = $db->nowMs();
    $db->run("INSERT INTO kg_pay_orders (id, uid, kind, ref, amount, provider, created_ms, expires_ms) VALUES (?, ?, 'membership', '', 9900, 'test', ?, ?)", [$id, $uid, $now, $now + $expires]);
    return $id;
};
$app = function () use ($db, $cfg, $pg) { $a = new App($db, new DevHeaderAuth(), new Kkb\Coupons\KgCouponClient($db, 3), false, $cfg); $a->gateway = $pg; return $a; };
$send = fn (App $a, string $id, ?string $key = 'k', ?int $who = null, string $act = 'confirm', array $body = ['token' => 'tok']) => $a->handle(new Request('POST', "/v1/pay/orders/$id/$act",
    array_filter(['authorization' => $who === 0 ? null : 'Bearer dev-' . ($who ?? $n), 'idempotency-key' => $key === null ? null : $key . bin2hex(random_bytes(8))]), json_encode($body)));
$state = fn (string $id) => $db->one('SELECT state FROM kg_pay_orders WHERE id = ?', [$id])['state'];
$count = fn (string $id) => count(array_keys($pg->approved, $id, true));
$age = fn (string $id) => $db->run('UPDATE kg_pay_orders SET checked_ms = COALESCE(checked_ms, 0) - 600000 WHERE id = ?', [$id]); // 5분 넘게 조회하지 않은 것으로

// 1. 보통 승인
$id = $order(); $r = $send($app(), $id);
$check($r[0] === 200 && $state($id) === 'paid' && $count($id) === 1, '승인 한 번으로 paid');

$id = $order(); $cfg2 = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Config::class, 'values'))->setValue($cfg2, array_replace_recursive($cfg->values, ['member' => ['price' => 5000]])); // 결제창을 연 사이에 관리자가 값을 바꿈
$dear = new App($db, new DevHeaderAuth(), new Kkb\Coupons\KgCouponClient($db, 3), false, $cfg2); $dear->gateway = $pg; $send($dear, $id);
$new = $dear->handle(new Request('POST', '/v1/pay/orders', ['authorization' => 'Bearer dev-' . $n, 'idempotency-key' => 'price' . bin2hex(random_bytes(8))], json_encode(['kind' => 'membership', 'ref' => '', 'amount' => 1])));
$check($state($id) === 'paid' && !$pg->cancels && ($new[1]['amount'] ?? 0) === 5000, '값을 바꾸기 전에 만든 결제는 그때 값으로 끝나고, 새 결제는 보낸 값과 상관없이 새 값');

// 2. 같은 결제를 3번(다른 키): 승인은 처음 한 번. 결제사가 늦어 처음엔 확인 중, 뒤 요청은 조회로 맞춘다
$id = $order(); $pg->approve = 'checking'; $pg->lookup = 'checking';
$send($app(), $id); $check($state($id) === 'checking', '느린 승인은 checking');
$pg->approve = 'failed'; $pg->lookup = 'paid'; // 승인이 다시 나가면 실패로 답할 결제사
$send($app(), $id); $send($app(), $id);
$check($count($id) === 1 && $state($id) === 'paid', '세 번 보내도 승인은 한 번, 돈을 받은 결제는 paid');

// 3. 승인 뒤 서버가 꺼짐: checking으로 남고, 기한이 지나도 만료되지 않고, sweep이 조회로 paid로 맞춘다
$id = $order(1000); $pg->approve = 'paid'; $pg->lookup = 'checking';
$db->run("UPDATE kg_pay_orders SET state = 'checking', checked_ms = ? WHERE id = ?", [$db->nowMs(), $id]); // checking으로 바꾸고 승인한 뒤, 답을 반영하기 전에 꺼진 것
$db->run('UPDATE kg_pay_orders SET expires_ms = 1 WHERE id = ?', [$id]);
$app()->handle(new Request('GET', "/v1/pay/orders/$id", ['authorization' => "Bearer dev-$n"], ''));
$check($state($id) === 'checking' && $count($id) === 0, '꺼진 뒤 기한이 지나도 checking(만료 아님), 다시 승인하지 않음');
$app()->payments()->sweep(); $check($state($id) === 'checking', '5분 안에는 sweep이 건드리지 않음');
$age($id); $pg->lookup = 'paid'; $app()->payments()->sweep();
$check($state($id) === 'paid', 'sweep이 조회해 paid로 맞춤');

// 4. 승인하는 사이 취소·기한: checking은 손님이 취소할 수 없고 만료되지 않는다. 금액이 다르면 돌려준다
$id = $order(); $pg->approve = 'checking'; $pg->lookup = 'checking';
$send($app(), $id);
$r = $send($app(), $id, 'k', null, 'cancel', ['reason' => '그만']);
$db->run('UPDATE kg_pay_orders SET expires_ms = 1 WHERE id = ?', [$id]);
$check($r[0] === 409 && $state($id) === 'checking', '확인 중에는 취소·만료되지 않음');
$age($id); $pg->lookup = 'paid'; $pg->wrong = 1; $app()->payments()->sweep(); $pg->wrong = 0;
$ev = array_column($db->all('SELECT what FROM kg_pay_events WHERE order_id = ? ORDER BY id', [$id]), 'what');
$check($state($id) === 'failed' && in_array('reversed', $ev, true), '금액이 다르면 failed로 두고 받은 돈을 돌려줌');

// 5. 멱등 키가 없거나 로그인하지 않으면 승인하지 않는다
$id = $order(); $pg->approve = 'paid';
$r1 = $send($app(), $id, null); $r2 = $send($app(), $id, 'k', 0);
$check($r1[0] === 422 && $r2[0] === 401 && $count($id) === 0 && $state($id) === 'ready', '키 없음(422)·로그인 없음(401): 승인 안 함');
$r = $send($app(), $id, 'k', $n + 1);
$check($count($id) === 0 && $state($id) === 'ready', '남의 결제는 승인 안 함');

// 6. '이미 처리됨'은 실패가 아니라 조회로 확인한다. 승인 실패는 failed, 조회만의 '실패'는 checking으로 둔다
$id = $order(); $pg->approve = 'already'; $pg->lookup = 'paid';
$send($app(), $id); $check($state($id) === 'paid', '이미 처리됨 → 조회해 paid');
$id = $order(); $pg->approve = 'failed'; $send($app(), $id); $check($state($id) === 'failed', '승인 실패 → failed');
$id = $order(); $pg->approve = 'checking'; $pg->lookup = 'failed'; $send($app(), $id);
$check($state($id) === 'checking', '조회만 실패라 하면 승인이 도는 중일 수 있어 checking');
$age($id); $app()->payments()->sweep(); $check($state($id) === 'failed', '오래 지나 sweep 조회도 실패면 failed');

// 7. 결제사 알림: 결제사 쪽에서 승인된 ready는 paid로, 기한이 지난 주문에 들어온 돈은 돌려준다
$hook = fn (string $id) => $app()->handle(new Request('POST', '/v1/pay/webhook/test', [], json_encode(['id' => $id])));
$id = $order(); $pg->lookup = 'paid'; $hook($id); $check($state($id) === 'paid' && $count($id) === 0, '알림으로 ready → paid');
$id = $order(1000); $db->run('UPDATE kg_pay_orders SET expires_ms = 1 WHERE id = ?', [$id]); $hook($id);
$ev = array_column($db->all('SELECT what FROM kg_pay_events WHERE order_id = ? ORDER BY id', [$id]), 'what');
$check($state($id) === 'failed' && in_array('reversed', $ev, true), '만료된 주문에 들어온 돈은 돌려줌');

// 8. 쓸기 순서: 계속 '확인 중'인 옛 결제가 뒤의 결제를 막지 않는다
$pg->lookup = 'checking'; $stuck = [];
for ($i = 0; $i < 6; $i++) { $stuck[] = $x = $order(); $db->run("UPDATE kg_pay_orders SET state = 'checking', checked_ms = ? WHERE id = ?", [1000 + $i, $x]); }
$late = $order(); $db->run("UPDATE kg_pay_orders SET state = 'checking', checked_ms = 5000 WHERE id = ?", [$late]); $pg->paidIds[] = $late;
$sw = $app()->payments()->sweep(5);
$check($sw['checked'] === 5 && $state($late) === 'checking', '처음 쓸기는 가장 오래 안 본 5건');
$app()->payments()->sweep(5);
$check($state($late) === 'paid', '다음 쓸기에서 뒤의 결제도 풀림');
foreach ($stuck as $x) $db->run("UPDATE kg_pay_orders SET state = 'failed' WHERE id = ?", [$x]);

// 9. failed로 끝난 뒤 알림으로 돈이 확인되면 돌려준다. 이미 돌려준 것은 다시 돌려주지 않는다
$id = $order(); $pg->approve = 'failed'; $send($app(), $id); $pg->cancels = [];
$pg->lookup = 'paid'; $hook($id); $hook($id);
$check($state($id) === 'failed' && $pg->cancels === ['mismatch-' . $id], 'failed 뒤 들어온 돈은 한 번만 돌려줌');

// 10. 돌려주기가 실패하면 같은 키로 다시 부탁하고, 관리자 목록에 보인다
$id = $order(); $pg->approve = 'checking'; $pg->lookup = 'checking'; $send($app(), $id);
$pg->cancelOk = false; $pg->cancels = []; $age($id); $pg->lookup = 'paid'; $pg->wrong = 1; $app()->payments()->sweep(); $pg->wrong = 0;
$check($state($id) === 'failed' && $pg->cancels === ['mismatch-' . $id], '돌려주기 실패는 reversal_pending');
$boss = random_int(100000000, 999999999); $admins = sys_get_temp_dir() . '/kg-pay-' . getmypid() . '.json';
file_put_contents($admins, json_encode(['owner' => "@payboss$boss:test.invalid", 'admins' => []]));
$db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ["@payboss$boss:test.invalid", DevHeaderAuth::uuidFor($boss)]);
$ad = $app(); $ad->mall->adminsFile = $admins; $pr = $ad->payments()->problems(DevHeaderAuth::uuidFor($boss));
$check(in_array($id, array_column($pr['refunding'], 'id'), true), '관리자 목록에 돌려주기 중');
$pg->cancelOk = true; $age($id); $app()->payments()->sweep();
$ev = array_column($db->all('SELECT what FROM kg_pay_events WHERE order_id = ? ORDER BY id', [$id]), 'what');
$check($pg->cancels === ['mismatch-' . $id, 'mismatch-' . $id] && end($ev) === 'reversed', '같은 키로 다시 부탁해 돌려줌');
$check(!in_array($id, array_column($ad->payments()->problems(DevHeaderAuth::uuidFor($boss))['refunding'], 'id'), true), '돌려준 뒤 목록에서 빠짐');
$old = $order(); $db->run("UPDATE kg_pay_orders SET state = 'checking', created_ms = created_ms - 90000000 WHERE id = ?", [$old]);
$check(in_array($old, array_column($ad->payments()->problems(DevHeaderAuth::uuidFor($boss))['stuck'], 'id'), true), '하루 넘게 확인 중이면 관리자 목록');
$db->run("UPDATE kg_pay_orders SET state = 'failed' WHERE id = ?", [$old]); @unlink($admins);

// 11. 같은 요청 키로 겹쳐 보내도: '확인 중' 답은 멱등 기록에 남지 않고, 돈을 받은 결제는 paid가 된다
$id = $order(); $pg->approve = 'checking'; $pg->lookup = 'checking'; $key = 'same' . bin2hex(random_bytes(8));
$one = fn () => $app()->handle(new Request('POST', "/v1/pay/orders/$id/confirm", ['authorization' => "Bearer dev-$n", 'idempotency-key' => $key], json_encode(['token' => 'tok'])));
$r1 = $one(); $kept = $db->one('SELECT 1 x FROM kg_idempotency WHERE idem_key = ?', [$key]);
$pg->lookup = 'paid'; $r2 = $one(); $r3 = $one();
$check(($r1[1]['state'] ?? '') === 'checking' && !$kept && ($r2[1]['state'] ?? '') === 'paid' && ($r3[1]['state'] ?? '') === 'paid' && $count($id) === 1, '같은 키 세 번: 승인 한 번, 확인 중 답은 남기지 않고 paid');

// 12. 돌려주기 답을 못 받았어도 결제사가 '취소됨'이라 하면 reversed로 적고 목록에서 빠진다. 알림으로 돌려준 뒤 쓸기는 다시 부탁하지 않는다
$id = $order(); $pg->approve = 'checking'; $pg->lookup = 'checking'; $send($app(), $id);
$pg->cancelOk = false; $age($id); $pg->lookup = 'paid'; $pg->wrong = 1; $app()->payments()->sweep(); $pg->wrong = 0; $pg->cancelOk = true;
$pg->canceledIds[] = $id; $pg->cancels = []; $age($id); $app()->payments()->sweep();
$ev = array_column($db->all('SELECT what FROM kg_pay_events WHERE order_id = ? ORDER BY id', [$id]), 'what');
$check($pg->cancels === [] && end($ev) === 'reversed' && count(array_keys($ev, 'reversed', true)) === 1, "'취소됨' 조회는 다시 부탁하지 않고 reversed 한 번");
$id = $order(); $pg->approve = 'checking'; $pg->lookup = 'checking'; $send($app(), $id);
$pg->cancelOk = false; $age($id); $pg->lookup = 'paid'; $pg->wrong = 1; $app()->payments()->sweep(); $pg->cancelOk = true;
$pg->cancels = []; $hook($id); $age($id); $app()->payments()->sweep(); $pg->wrong = 0;
$ev = array_column($db->all('SELECT what FROM kg_pay_events WHERE order_id = ? ORDER BY id', [$id]), 'what');
$check(count($pg->cancels) === 1 && count(array_keys($ev, 'reversed', true)) === 1, '알림으로 돌려준 뒤 쓸기는 다시 부탁하지 않음');

// 13. 확인 중인 결제가 결제사에서 취소되면 failed로 끝나 같은 주문을 다시 결제할 수 있다
$id = $order(); $pg->approve = 'checking'; $pg->lookup = 'checking'; $send($app(), $id);
$pg->canceledIds[] = $id; $age($id); $app()->payments()->sweep();
$check($state($id) === 'failed', "결제사에서 취소된 '확인 중'은 failed로 끝남");

// 돌려주기: 흉내 결제사로 두 번 환불·겹친 요청·이미 쓴 이용권·서버 정지 뒤 잇기
file_put_contents($admins, json_encode(['owner' => "@payboss$boss:test.invalid", 'admins' => []]));
$bossU = DevHeaderAuth::uuidFor($boss);
// App이 하는 순서 그대로: 거래 밖에서 refundFirst, 그다음 거래 안에서 change. $idem은 요청 키
$refund = function (string $id, array $b, string $idem) use ($admins, $app, $bossU, $db) { $a = $app(); $a->mall->adminsFile = $admins;
    try { $a->payments()->refundFirst($bossU, $id, 'refund', $b, $idem); $v = $db->tx(fn () => $a->payments()->change($bossU, $id, 'refund', $b)); return [200, $v]; }
    catch (Kkb\Http\ApiError $e) { return [$e->status, ['code' => $e->codeName, 'msg' => $e->getMessage()]]; } };
$refunded = fn (string $id) => (int) $db->one('SELECT refunded FROM kg_pay_orders WHERE id = ?', [$id])['refunded'];
$paid = function () use ($order, $send, $app, $pg) { $id = $order(); $pg->approve = 'paid'; $send($app(), $id); return $id; };

// 1. 결제사가 돌려준 직후 답을 잃고(서버가 꺼진 것처럼) 같은 요청이 같은 키로 다시 옴 → 돈은 한 번만
$id = $paid(); $pg->out = 0; $pg->outThenThrow = true; $pg->stateUnknown = true;
$r = $refund($id, ['amount' => 3000, 'reason' => '시험'], 'idem-a'); $pg->outThenThrow = false; $pg->stateUnknown = false;
$check($r[0] === 409 && $refunded($id) === 3000, '답을 잃으면 확인 중, 장부는 먼저 3,000원 ' . json_encode($r));
$r = $refund($id, ['amount' => 3000, 'reason' => '시험'], 'idem-a');
$check($r[0] === 200 && $pg->out === 3000 && $refunded($id) === 3000, '같은 키로 다시 와도 결제사는 3,000원 한 번 ' . json_encode([$r[0], $pg->out]));
// 2. 끝나지 않은 돌려주기가 있는데 관리자가 다른 금액(5,000원)으로 다시 누름 → 앞의 3,000원을 마치고 실제 금액을 알림
$id = $paid(); $pg->out = 0; $pg->cancelThrow = true; $pg->stateUnknown = true; $refund($id, ['amount' => 3000, 'reason' => '시험'], 'idem-b'); $pg->cancelThrow = false; $pg->stateUnknown = false;
$r = $refund($id, ['amount' => 5000, 'reason' => '다시'], 'idem-c');
$check($r[0] === 200 && ($r[1]['refundedNow'] ?? 0) === 3000 && $pg->out === 3000 && $refunded($id) === 3000, '다시 누르면 같은 번호로 앞의 3,000원만, 화면에 실제 금액 ' . json_encode([$r[0], $r[1]['refundedNow'] ?? null, $pg->out]));
// 3. 결제사가 '처리 중'이라 거절(조회로는 이미 돌려줌) → 닫지 않고 돌려줌으로 마침
$id = $paid(); $pg->out = 0; $pg->outThenThrow = true; $pg->stateUnknown = true; $refund($id, ['amount' => 2000, 'reason' => '시험'], 'idem-d'); $pg->outThenThrow = false; $pg->stateUnknown = false;
$pg->cancelOk = false; $r = $refund($id, ['amount' => 2000, 'reason' => '시험'], 'idem-e'); $pg->cancelOk = true;
$check($r[0] === 200 && $pg->out === 2000 && $refunded($id) === 2000, "거절도 조회로 확인: 이미 돌려줬으면 돌려줌으로 닫음 " . json_encode([$r[0], $pg->out, $refunded($id)]));
// 4. 결제사가 정말 받지 않음(조회도 없음) → 장부를 되돌리고 502, 그 뒤 새 돌려주기는 됨
$pg->cancelOk = false; $r = $refund($id, ['amount' => 1000, 'reason' => '거절'], 'idem-f'); $pg->cancelOk = true;
$check($r[0] === 502 && $refunded($id) === 2000, '결제사가 받지 않으면 장부를 되돌림 ' . json_encode([$r[0], $refunded($id)]));
$r = $refund($id, ['amount' => 7900, 'reason' => '나머지'], 'idem-g'); $check($r[0] === 200 && $state($id) === 'refunded', '그 뒤 나머지 전액은 refunded');
// 5. 이미 쓴 이용권: 결제사를 부르지 않고 409, 장부도 그대로
$id = $paid(); $pg->out = 0; $db->run('UPDATE kg_charged SET used_discount = 1 WHERE order_id = ?', [$id]);
$r = $refund($id, ['amount' => 9900, 'reason' => '시험'], 'idem-h');
$check($r[0] === 409 && $pg->out === 0 && $refunded($id) === 0, '이미 쓴 이용권은 결제사를 부르기 전에 막음 ' . json_encode($r));
// 6. 서버가 꺼져 번호만 남음 → 관리자 목록에 보이고, sweep이 조회한 뒤 이어서 돌려줌
$id = $paid(); $pg->out = 0; $pg->cancelThrow = true; $pg->stateUnknown = true; $refund($id, ['amount' => 1500, 'reason' => '시험'], 'idem-i'); $pg->cancelThrow = false; $pg->stateUnknown = false;
$ad2 = $app(); $ad2->mall->adminsFile = $admins;
$check(in_array($id, array_column($ad2->payments()->problems($bossU)['refundAsking'], 'id'), true), '끝나지 않은 돌려주기는 관리자 목록에');
$db->run("UPDATE kg_pay_events SET at_ms = at_ms - 120000 WHERE order_id = ? AND what = 'refund_ask'", [$id]);
$app()->payments()->sweep();
$check($pg->out === 1500 && $refunded($id) === 1500 && $db->one("SELECT 1 x FROM kg_pay_events WHERE order_id = ? AND what = 'refund_done'", [$id]), 'sweep이 조회 뒤 이어서 1,500원 돌려줌');
// 7. 시간 초과 직후 조회가 '없음'이어도 닫지 않음(결제사가 아직 처리 중일 수 있음). 같은 번호로 이어서 한 번만
$id = $paid(); $pg->out = 0; $pg->cancelThrow = true; $r = $refund($id, ['amount' => 2000, 'reason' => '늦은 답'], 'idem-j'); $pg->cancelThrow = false;
$check($r[0] === 409 && $refunded($id) === 2000 && !$db->one("SELECT 1 x FROM kg_pay_events WHERE order_id = ? AND what = 'refund_fail'", [$id]), "시간 초과 뒤 '없음'은 열어 둠 " . json_encode([$r[0], $refunded($id)]));
$db->run("UPDATE kg_pay_events SET at_ms = at_ms - 120000 WHERE order_id = ? AND what = 'refund_ask'", [$id]); $app()->payments()->sweep();
$check($pg->out === 2000 && $refunded($id) === 2000, 'sweep이 같은 번호로 2,000원 한 번');
// 8. 이용권 환불 확인 중에는 새 이용권 결제를 막음
$id = $paid(); $pg->cancelThrow = true; $pg->stateUnknown = true; $refund($id, ['amount' => 1000, 'reason' => '확인 중'], 'idem-k'); $pg->cancelThrow = false; $pg->stateUnknown = false;
try { $app()->payments()->create($uid, ['kind' => 'membership', 'ref' => '']); $check(false, '확인 중에는 새 이용권 결제 막음'); }
catch (Kkb\Http\ApiError $e) { $check($e->codeName === 'REFUND_PENDING', '확인 중에는 새 이용권 결제 막음 ' . $e->codeName); }
$pre = $order(); $c = $send($app(), $pre, 'pre'); $check($c[0] === 409 && str_contains(json_encode($c[1]), 'REFUND_PENDING') && $state($pre) === 'ready', '확인 중에는 미리 만든 이용권도 승인 안 함 ' . json_encode($c[1]));
// 9. 총관리자가 결제사 화면을 확인하고 닫기: 실제 주소로(App 거래 밖), 이유와 누가 했는지 남김
$resolve = function (string $id, array $b) use ($app, $admins, $boss) { $a = $app(); $a->mall->adminsFile = $admins;
    return $a->handle(new Request('POST', "/v1/mall/review/payments/$id/refund-resolve", ['authorization' => "Bearer dev-$boss", 'idempotency-key' => 'rs' . bin2hex(random_bytes(8))], json_encode($b))); };
$r = $resolve($id, ['result' => 'none']); $check($r[0] === 409, '이유 없이 닫기는 막음 ' . $r[0]);
$r = $resolve($id, ['result' => 'none', 'reason' => '결제사 화면에 환불 없음']); $check($r[0] === 409 && str_contains(json_encode($r[1]), 'TOO_SOON'), "하루 전에는 '안 돌려줌'으로 못 닫음 " . $r[0]);
$db->run("UPDATE kg_pay_events SET at_ms = at_ms - 2 * 86400000 WHERE order_id = ? AND what = 'refund_ask'", [$id]);
$pg->done[$db->one("SELECT SUBSTRING_INDEX(reason, '|', 1) k FROM kg_pay_events WHERE order_id = ? AND what = 'refund_ask' ORDER BY id DESC LIMIT 1", [$id])['k']] = 1;
$r = $resolve($id, ['result' => 'none', 'reason' => '결제사 화면에 환불 없음']); $check($r[0] === 409 && str_contains(json_encode($r[1]), 'PG_DONE'), "결제사가 돌려줬다면 '안 돌려줌' 막음 " . $r[0]);
$pg->done = [];
$r = $resolve($id, ['result' => 'none', 'reason' => '결제사 화면에 환불 없음']);
$check($r[0] === 200 && $refunded($id) === 0 && $db->one("SELECT 1 x FROM kg_pay_events WHERE order_id = ? AND what = 'refund_manual' AND reason LIKE '%결제사 화면%'", [$id]), '주소로 닫으면 장부 되돌림·기록 남음 ' . $r[0] . json_encode($r[1]));
// 9-1. '돌려줌'으로 닫기: 결제사 기록이 없으면 한 번 더 묻고, 확인하면 닫는다
$id = $paid(); $pg->cancelThrow = true; $pg->stateUnknown = true; $refund($id, ['amount' => 1000, 'reason' => '확인 중'], 'idem-m');
$r = $resolve($id, ['result' => 'done', 'reason' => '화면 확인']); $check($r[0] === 409 && str_contains(json_encode($r[1]), 'PG_UNKNOWN'), '결제사가 모르면 한 번 더 물음 ' . $r[0]);
$pg->cancelThrow = false; $pg->stateUnknown = false;
$r = $resolve($id, ['result' => 'done', 'reason' => '화면 확인']); $check($r[0] === 409 && str_contains(json_encode($r[1]), 'PG_NONE') && $refunded($id) === 1000, '기록이 없으면 한 번 더 물음 ' . $r[0]);
$r = $resolve($id, ['result' => 'done', 'reason' => '화면 확인', 'sure' => true]); $check($r[0] === 200 && $refunded($id) === 1000 && $db->one("SELECT 1 x FROM kg_pay_events WHERE order_id = ? AND what = 'refund_manual' AND reason LIKE '%|done|pg=none,sure|%화면 확인'", [$id]), '확인하면 돌려줌으로 닫고 결제사 답을 남김 ' . $r[0]);
// 9-2. 같은 회원의 다른 이용권 결제를 확인하는 동안은 환불을 미룬다
$id = $paid(); $pre = $order(); $db->run("UPDATE kg_pay_orders SET state = 'checking' WHERE id = ?", [$pre]);
$out0 = $pg->out; $r = $refund($id, ['amount' => 1000, 'reason' => '겹침'], 'idem-n');
$check($r[0] === 409 && str_contains(json_encode($r[1]), 'PAY_CHECKING') && $refunded($id) === 0 && $pg->out === $out0, '이용권 결제 확인 중에는 환불 미룸 ' . $r[0]);
$db->run("UPDATE kg_pay_orders SET state = 'ready' WHERE id = ?", [$pre]);
$r = $refund($id, ['amount' => 1000, 'reason' => '겹침'], 'idem-o'); $check($r[0] === 200 && $refunded($id) === 1000, '확인이 끝나면 환불됨 ' . $r[0]);
// 9-3. 이어서 산 이용권은 나중에 산 것부터 환불한다
$id = $paid(); $later = $paid(); $r = $refund($id, ['amount' => 1000, 'reason' => '순서'], 'idem-p');
$check($r[0] === 409 && str_contains(json_encode($r[1], JSON_UNESCAPED_UNICODE), '나중에 산 것부터') && $refunded($id) === 0, '먼저 산 이용권 환불은 순서를 안내 ' . $r[0]);
// 10. 광고 충전 환불이 거절되어도 되돌림이 처음 충전과 겹치지 않음(ref UNIQUE)
$shop = substr(bin2hex(random_bytes(8)), 0, 16);
$db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES (?, ?, 'APPROVED', '{}')", [$shop, $uid]);
$aid = $app()->payments()->create($uid, ['kind' => 'adcharge', 'ref' => $shop, 'amount' => 5000])['id'];
$pg->approve = 'paid'; $send($app(), $aid, 'ad-k');
$bal = fn () => (int) $db->one('SELECT COALESCE(SUM(delta),0) n FROM kg_ad_ledger WHERE store_id = ?', [$shop])['n'];
$b0 = $bal(); $pg->cancelOk = false; $r = $refund($aid, ['amount' => 5000, 'reason' => '거절'], 'idem-l'); $pg->cancelOk = true;
$check($r[0] === 502 && $bal() === $b0 && $b0 === 5000, '광고 충전 환불 거절 뒤 충전금 그대로 ' . json_encode([$r[0], $b0, $bal()]));
@unlink($admins);
echo "pay-once: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
