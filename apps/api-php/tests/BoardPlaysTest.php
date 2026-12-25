<?php
declare(strict_types=1);
// 전략 보드 한 판: 서버 씨앗으로 둔 판만, 한 번만, 이기고 짐과 상관없이 적립한다
require __DIR__ . '/../src/autoload.php';

use Kkb\{App, BoardRules, Config, Db};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Coupons\KgCouponClient;
use Kkb\Http\Request;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$origin = 'https://board-test.invalid'; $auth = new GuestCookieAuth($db, str_repeat('x', 32), $origin);
$mk = function (array $features) use ($db, $auth): App {
    $cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => $features]));
    return new App($db, $auth, new KgCouponClient($db, 3), false, $cfg);
};
$on = $mk(['boardplay' => 1, 'activity' => 1]);
$people = array_map(function () use ($auth, $db, $origin) {
    [$u, $c] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], ''));
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@board-' . str_replace('-', '', $u) . ':test.invalid', $u]);
    return [$u, explode(';', $c)[0]];
}, range(1, 4));
$post = fn (App $app, int $who, string $path, array $body, ?string $key = null) => $app->handle(new Request('POST', $path,
    ['origin' => $origin, 'cookie' => $people[$who][1], 'idempotency-key' => $key ?? bin2hex(random_bytes(12))], json_encode((object) $body, JSON_THROW_ON_ERROR)));
$start = fn (int $who, string $game) => $post($on, $who, '/v1/board/start', ['game' => $game])[1];
$finish = fn (int $who, string $id, mixed $moves, ?string $key = null) => $post($on, $who, '/v1/board/finish', ['id' => $id, 'moves' => $moves], $key);
$calm = fn () => $db->run("DELETE FROM kg_rate_limits WHERE user_id LIKE 'bg:%'");
$age = fn (int $sec) => $db->run('UPDATE kg_board_plays SET started_at = UTC_TIMESTAMP(3) - INTERVAL ? SECOND', [$sec]);
/** 규칙 클래스의 숨은 함수로 아무렇게나 끝까지 둔다 */
$rule = fn (string $f, mixed ...$a) => (new ReflectionMethod(BoardRules::class, $f))->invoke(null, ...$a);
$playout = function (string $game, int $seed) use ($rule): array {
    $n = substr($game, 2); $s = $rule($n . 'Setup', $seed); $log = [];
    while ($s['win'] === -1) { $l = $rule($n . 'Moves', $s); $log[] = $m = $l[array_rand($l)]; $s = $rule($n . 'Apply', $s, $m); }
    return $log;
};

$check($post($mk([]), 0, '/v1/board/start', ['game' => 'bgland'])[1]['code'] === 'FEATURE_OFF', '처음에는 꺼져 있다');
$check($on->handle(new Request('POST', '/v1/board/start', ['origin' => $origin], '{"game":"bgland"}'))[0] === 401, '로그인 필수');
foreach (['chess', '', null, ['bgland']] as $bad) $check($post($on, 0, '/v1/board/start', ['game' => $bad])[0] === 422, '없는 게임');
$check($post($on, 0, '/v1/activity', ['act' => 'game', 'game' => 'bgland'])[1]['code'] === 'BOARD_ONLY', '기보 없이 바로 적립하지 않는다');

$a = $start(0, 'bgland'); $log = $playout('bgland', $a['seed']); $age(60);
$check(preg_match('/^[a-f0-9]{32}$/D', $a['id']) === 1 && $a['seed'] > 0, '서버가 판 번호와 씨앗을 준다');
$check($finish(1, $a['id'], $log)[0] === 404, '남의 판은 끝낼 수 없다');
$check($finish(0, $a['id'], array_slice($log, 0, -1))[1]['code'] === 'BOARD_INVALID', '끝나지 않은 판');
$check($finish(0, $a['id'], $playout('bgland', $a['seed'] ^ 1))[1]['code'] === 'BOARD_INVALID', '다른 씨앗으로 둔 판');
foreach ([null, 'x', [], array_fill(0, 801, [0, 1])] as $bad) $check($finish(0, $a['id'], $bad)[0] === 422, '이상한 기보');
$calm(); $key = bin2hex(random_bytes(12)); [$st, $r] = $finish(0, $a['id'], $log, $key);
$check($st === 200 && $r === ['credited' => 30, 'balance' => 30], '끝까지 둔 판은 활동 포인트');
$check($finish(0, $a['id'], $log, $key) === [200, $r] && $finish(0, $a['id'], $log)[0] === 404, '한 판은 한 번만');
$check((int) $db->one('SELECT balance b FROM kg_reward_wallets WHERE user_id = ?', [$people[0][0]])['b'] === 30, '지갑도 한 번만');

$old = $start(2, 'bgisle'); $new = $start(2, 'bgisle'); $age(60);
$check($finish(2, $old['id'], $playout('bgisle', $old['seed']))[0] === 404 && (int) $db->one('SELECT COUNT(*) n FROM kg_board_plays WHERE user_id = ?', [$people[2][0]])['n'] === 1, '새로 시작하면 앞의 판은 없어진다');
$b = $start(2, 'bgwar'); [$st, $r] = $finish(2, $b['id'], $playout('bgwar', $b['seed'])); $check($st === 200 && $r['credited'] === 0, '10초도 안 걸린 판은 0P');
foreach (['bgmarket', 'bgshadow'] as $i => $g) { $c = $start(3, $g); $age(60); [$st, $r] = $finish(3, $c['id'], $playout($g, $c['seed'])); $check($st === 200 && $r['credited'] === ($i ? 0 : 30), "$g: 1분 안의 두 번째 판은 0P"); }
$calm(); for ($i = 0; $i < 12; $i++) $start(3, 'bgland');
$check($post($on, 3, '/v1/board/start', ['game' => 'bgland'])[0] === 429, '1분에 12번까지');
$noact = $mk(['boardplay' => 1, 'activity' => 0]); $c = $start(1, 'bgland'); $age(60);
$check($post($noact, 1, '/v1/board/finish', ['id' => $c['id'], 'moves' => $playout('bgland', $c['seed'])])[1]['credited'] === 0, '활동 포인트가 꺼져 있으면 0P');
echo "BoardPlays: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
