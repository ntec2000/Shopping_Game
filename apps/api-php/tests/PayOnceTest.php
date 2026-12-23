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
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['pay' => 1, 'membership' => 1]]));
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };

// 흉내 결제사: 승인·조회의 답을 시험이 정한다. 승인한 번호를 센다
$pg = new class implements Gateway {
    public array $approved = []; public string $approve = 'paid'; public string $lookup = 'checking'; public int $wrong = 0;
    private function paid(array $o): array { return ['id' => $o['id'], 'amount' => $o['amount'] + $this->wrong, 'state' => 'paid', 'txn' => 'sim-' . $o['id'], 'method' => 'sim']; }
    public function name(): string { return 'test'; }
    public function client(array $order): array { return ['id' => $order['id']]; }
    public function approve(string $token, array $order): array { $this->approved[] = $order['id']; return $this->approve === 'paid' ? $this->paid($order) : ['state' => $this->approve]; }
    public function lookup(array $order): array { return $this->lookup === 'paid' ? $this->paid($order) : ['state' => $this->lookup]; }
    public function cancel(array $order, int $amount, string $key): bool { return true; }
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
$age = fn (string $id) => $db->run('UPDATE kg_pay_events SET at_ms = at_ms - 600000 WHERE order_id = ?', [$id]); // 5분 넘게 아무 일 없던 것으로

// 1. 보통 승인
$id = $order(); $r = $send($app(), $id);
$check($r[0] === 200 && $state($id) === 'paid' && $count($id) === 1, '승인 한 번으로 paid');

// 2. 같은 결제를 3번(다른 키): 승인은 처음 한 번. 결제사가 늦어 처음엔 확인 중, 뒤 요청은 조회로 맞춘다
$id = $order(); $pg->approve = 'checking'; $pg->lookup = 'checking';
$send($app(), $id); $check($state($id) === 'checking', '느린 승인은 checking');
$pg->approve = 'failed'; $pg->lookup = 'paid'; // 승인이 다시 나가면 실패로 답할 결제사
$send($app(), $id); $send($app(), $id);
$check($count($id) === 1 && $state($id) === 'paid', '세 번 보내도 승인은 한 번, 돈을 받은 결제는 paid');

// 3. 승인 뒤 서버가 꺼짐: checking으로 남고, 기한이 지나도 만료되지 않고, sweep이 조회로 paid로 맞춘다
$id = $order(1000); $pg->approve = 'paid'; $pg->lookup = 'checking';
$app()->payments()->claim($uid, $id, ['token' => 'tok']); // 승인까지만 하고 기록 전에 꺼진 것
$db->run('UPDATE kg_pay_orders SET expires_ms = 1 WHERE id = ?', [$id]);
$app()->handle(new Request('GET', "/v1/pay/orders/$id", ['authorization' => "Bearer dev-$n"], ''));
$check($state($id) === 'checking' && $count($id) === 1, '꺼진 뒤 기한이 지나도 checking(만료 아님), 다시 승인하지 않음');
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

echo "pay-once: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
