<?php
declare(strict_types=1);
// 결제 승인은 요청마다 한 번: App이 거래 전에 부르고(prepare), 거래 안의 settle은 그 답을 쓴다. 같은 요청에서 다시 해도 결제사를 다시 부르지 않는다
require __DIR__ . '/../src/autoload.php';
use Kkb\{App, Config, Db};
use Kkb\Auth\DevHeaderAuth;
use Kkb\Http\Request;
use Kkb\Pay\{Gateway, TestGateway};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['pay' => 1, 'membership' => 1]]));
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };

$inner = TestGateway::select('dev', 'test', true, '', ['HTTP_HOST' => 'localhost', 'REMOTE_ADDR' => '127.0.0.1']);
$count = new class ($inner) implements Gateway {
    public int $approves = 0;
    public function __construct(private Gateway $g) {}
    public function name(): string { return $this->g->name(); }
    public function client(array $order): array { return $this->g->client($order); }
    public function approve(string $token, array $order): array { $this->approves++; return $this->g->approve($token, $order); }
    public function lookup(array $order): array { return $this->g->lookup($order); }
    public function cancel(array $order, int $amount, string $key): bool { return $this->g->cancel($order, $amount, $key); }
    public function webhook(array $headers, string $body): string { return $this->g->webhook($headers, $body); }
};
$n = random_int(100000000, 999999999); $uid = DevHeaderAuth::uuidFor($n); $id = bin2hex(random_bytes(16)); $now = $db->nowMs();
$db->run("INSERT INTO kg_pay_orders (id, uid, kind, ref, amount, provider, created_ms, expires_ms) VALUES (?, ?, 'membership', '', 9900, 'test', ?, ?)", [$id, $uid, $now, $now + 1_800_000]);
$app = new App($db, new DevHeaderAuth(), new Kkb\Coupons\KgCouponClient($db, 3), false, $cfg); $app->gateway = $count;
$res = $app->handle(new Request('POST', "/v1/pay/orders/$id/confirm", ['authorization' => "Bearer dev-$n", 'idempotency-key' => bin2hex(random_bytes(12))], json_encode(['token' => 'test-ok'])));
$check($res[0] === 200 && $db->one('SELECT state FROM kg_pay_orders WHERE id = ?', [$id])['state'] === 'paid', 'App을 거친 승인으로 결제 끝남');
$check($count->approves === 1, '승인은 한 번만(거래 전 prepare, 거래 안에서는 그 답을 씀)');
$p = $app->payments(); $p->prepare($uid, $id, ['token' => 'test-ok']);
$check($count->approves === 1, '이미 끝난 결제는 다시 승인하지 않음');
$id2 = bin2hex(random_bytes(16));
$db->run("INSERT INTO kg_pay_orders (id, uid, kind, ref, amount, provider, created_ms, expires_ms) VALUES (?, ?, 'membership', '', 9900, 'test', ?, ?)", [$id2, $uid, $now, $now + 1_800_000]);
$p->prepare($uid, $id2, ['token' => 'test-ok']); $p->prepare($uid, $id2, ['token' => 'test-ok']);
$check($count->approves === 2, '같은 요청에서 거래를 다시 해도 같은 승인 답을 다시 씀');
$p->prepare(DevHeaderAuth::uuidFor($n + 1), $id2, ['token' => 'other']);
$check($count->approves === 2, '남의 결제는 승인하지 않음');
echo "pay-once: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
