<?php
declare(strict_types=1);
// 포인트 미니게임: --unit은 DB 없이 화면과 같은 규칙인지만 본다. 나머지는 kg_test_ 일회용 DB에서만 돈다.
require __DIR__ . '/../src/autoload.php';

use Kkb\{App, Config, Db};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Coupons\KgCouponClient;
use Kkb\Http\Request;
use Kkb\Services\MiniRules;

$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$cases = json_decode(file_get_contents(__DIR__ . '/../../../data/mini-cases.json'), true, 512, JSON_THROW_ON_ERROR);
foreach ($cases as $c) {
    $g = MiniRules::replay($c['id'], $c['seed'], $c['log'], $c['end']);
    $check($g !== null && [$g->score, $g->cleared, $g->passed()] === [$c['score'], $c['cleared'], $c['passed']], "화면과 같은 결과 {$c['id']} {$c['seed']}");
}
$case = fn (string $id, bool $ok) => array_values(array_filter($cases, fn ($c) => $c['id'] === $id && $c['passed'] === $ok))[0];
$pop = $case('pmpop', true);
$check(MiniRules::replay('pmpop', $pop['seed'], [[10, 80]], 60) === null, '판 밖을 누른 기록 거부');
$check(MiniRules::replay('pmpop', $pop['seed'], [$pop['log'][0], [$pop['log'][0][0] + 1, $pop['log'][1][1]]], 200) === null, '사람보다 빠른 기록 거부');
$check(MiniRules::replay('pmpop', $pop['seed'], $pop['log'], $pop['log'][0][0]) === null, '끝난 뒤의 동작 거부');
$check(MiniRules::replay('pmpop', $pop['seed'] + 1, $pop['log'], $pop['end'])?->score !== $pop['score'], '다른 씨앗이면 다른 결과');
echo "mini unit: $pass passed, $fail failed\n";
if (($argv[1] ?? '') === '--unit') exit($fail ? 1 : 0);

$dsn = (string) getenv('KG_ACTIVITY_TEST_DSN');
if (getenv('KG_ACTIVITY_TEST_ALLOW_DB') !== '1' || !preg_match('/(?:^|;)dbname=kg_test_[a-z0-9_]+(?:;|$)/i', $dsn)) { echo "SKIP: 일회용 DB가 없습니다.\n"; exit(2); }
$db = new Db($dsn, (string) getenv('KG_ACTIVITY_TEST_USER'), (string) getenv('KG_ACTIVITY_TEST_PASS'));
$origin = 'https://activity-test.invalid';
$auth = new GuestCookieAuth($db, str_repeat('x', 32), $origin);
$mk = function (array $o) use ($db, $auth): App {
    $cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['activity' => 1, 'pointmini' => 1]], $o));
    return new App($db, $auth, new KgCouponClient($db, 3), false, $cfg);
};
$app = $mk([]); $users = [];
try {
    foreach ([0, 1] as $_) { [$u, $cookie] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], '')); $users[] = [$u, explode(';', $cookie)[0]]; }
    [$uid, $session] = $users[0]; $act = 'act:' . substr(hash('sha256', $uid), 0, 32);
    $post = function (string $path, array $body, ?App $a = null, ?string $s = null, ?string $key = null) use (&$app, $origin, $session, $db, $act): array {
        $db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', [$act]); // 1분 20번 제한은 다른 시험이 본다
        return ($a ?? $app)->handle(new Request('POST', "/v1/activity$path", ['origin' => $origin, 'cookie' => $s ?? $session, 'idempotency-key' => $key ?? bin2hex(random_bytes(12))], json_encode((object) $body)));
    };
    $check($post('/mini-start', ['game' => 'pmpop'])[0] === 401, '톡 계정 연결 필요');
    foreach ($users as [$u]) $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@mini-' . str_replace('-', '', $u) . ':test.invalid', $u]);
    $check($post('/mini-start', ['game' => 'pmpop'], $mk(['features' => ['activity' => 0]]))[0] === 403, '기능 꺼짐');
    $check($post('/mini-start', ['game' => 'pmpop'], $mk(['features' => ['pointmini' => 0]]))[0] === 403, '미니게임 스위치 꺼짐');
    $check($post('/mini-start', ['game' => 'blocks'])[0] === 422 && $post('/mini-start', ['game' => 'pmpop', 'seed' => 1])[0] === 422, '없는 게임·다른 값 거부');
    [$st, $r] = $post('/mini-start', ['game' => 'pmpop']);
    $check($st === 200 && $r['seed'] >= 1 && $r['points'] === 30 && $r['left'] === 3, '시작: 씨앗과 포인트');
    $k = 'pm:' . substr(hash('sha256', "$uid|pmpop"), 0, 33);
    // 아는 씨앗과 지난 시각을 넣어 정해진 판을 끝낸다
    $set = function (int $seed, int $ago) use ($db, $k): void { $db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', [$k]); $db->run('INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES (?, UTC_TIMESTAMP() - INTERVAL ? SECOND, ?)', [$k, $ago, $seed]); };
    $done = fn (array $c, ?string $key = null, ?string $s = null) => $post('/mini-finish', ['game' => 'pmpop', 'log' => $c['log'], 'end' => $c['end']], null, $s, $key);
    $set($pop['seed'], 1);
    $check($done($pop)[1]['code'] === 'GAME_TOO_FAST', '실제 시간보다 긴 기록 거부');
    $set($pop['seed'] + 1, 60);
    $x = $done($pop); $check($x[0] === 422 ? $x[1]['code'] === 'GAME_MISMATCH' : !$x[1]['passed'], '서버 씨앗과 다른 판');
    $set($pop['seed'], 4000); $check($done($pop)[1]['code'] === 'GAME_NOT_STARTED', '한 시간 지난 판');
    foreach ([['game' => 'pmpop', 'log' => [[1]], 'end' => 9], ['game' => 'pmpop', 'log' => [[5, 1], [5, 2]], 'end' => 9], ['game' => 'pmpop', 'log' => [[1, -1]], 'end' => 9], ['game' => 'pmpop', 'log' => [[1, '2']], 'end' => 9],
        ['game' => 'pmpop', 'log' => [], 'end' => 9999999], ['game' => 'pmpop', 'log' => [], 'end' => 9, 'score' => 999]] as $bad) $check($post('/mini-finish', $bad)[0] === 422, '잘못된 기록 거부');
    $low = $case('pmpop', false); $set($low['seed'], 60);
    $x = $done($low); $check($x[0] === 200 && $x[1]['score'] === $low['score'] && !$x[1]['passed'] && $x[1]['credited'] === 0 && $x[1]['left'] === 3, '기준에 못 미치면 0P');
    $set($pop['seed'], 60); $check($done($pop, null, $users[1][1])[1]['code'] === 'GAME_NOT_STARTED', '남의 판은 못 끝낸다');
    $key = bin2hex(random_bytes(12)); $x = $done($pop, $key);
    $check($x[0] === 200 && $x[1] === ['score' => $pop['score'], 'passed' => true, 'credited' => 30, 'left' => 2, 'balance' => 30], '기준을 넘기면 30P');
    $check($done($pop, $key) === $x && $done($pop)[1]['code'] === 'GAME_NOT_STARTED', '같은 판은 한 번만');
    $set($pop['seed'], 60); $check($done($pop)[1]['credited'] === 0, '1분 안에 다시 하면 0P');
    $old = fn () => $db->run("UPDATE kg_reward_ledger SET created_at = created_at - INTERVAL 61 SECOND WHERE user_id = ? AND source_key LIKE 'activity:repeat:game:%'", [$uid]);
    $got = []; foreach (range(1, 3) as $_) { $old(); usleep(2000); $set($pop['seed'], 60); $got[] = $done($pop)[1]['credited']; }
    // 한국 시간 자정 바로 뒤에는 앞 판이 어제가 될 수 있어 그때만 셈을 건너뛴다
    if ((time() + 32400) % 86400 > 300) $check($got === [30, 30, 1] && $post('/mini-start', ['game' => 'pmpop'])[1]['points'] === 1, '하루 3판 뒤로는 1P');
    $check($post('', ['act' => 'game', 'game' => 'pmpop'])[1]['credited'] === 0, '알리기만 해서는 받지 못한다');
    $app = $mk(['daily' => ['caps' => ['activity' => 100]]]); $old();
    $db->run('DELETE FROM kg_reward_ledger WHERE user_id = ?', [$uid]); $set($pop['seed'], 60);
    $check($done($pop)[1]['credited'] === 0, '활동 하루 한도를 넘으면 0P');
} finally {
    foreach ($users as [$u]) {
        foreach (['kg_idempotency', 'kg_rate_limits', 'kg_daily_reward_counters', 'kg_reward_ledger', 'kg_reward_wallets', 'kg_matrix_accounts', 'kg_accounts'] as $t) $db->run("DELETE FROM $t WHERE user_id = ?", [$u]);
        foreach (MiniRules::IDS as $g) $db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', ['pm:' . substr(hash('sha256', "$u|$g"), 0, 33)]);
        $db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', ['act:' . substr(hash('sha256', $u), 0, 32)]);
    }
}
echo "mini total: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
