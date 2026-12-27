<?php
declare(strict_types=1);
// 화투 판과 전적. 규칙은 화면과 같은 시험 자료로, 저장은 시험 DB로 본다. tests/run-api.sh가 DB를 준비한 뒤 실행.
require __DIR__ . '/../src/autoload.php';

use Kkb\{App, Config, Db};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Coupons\KgCouponClient;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\{Hwatu, HwatuGostop, TodayPoints};

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$all = json_decode((string) file_get_contents(__DIR__ . '/hwatu-vectors.json'), true, 32, JSON_THROW_ON_ERROR);
$sorted = function (array $x) { sort($x); return $x; }; // 이긴 모양은 차례가 달라도 같다
foreach ($all as $i => $v) { [$w, $p, $m] = Hwatu::judge($v['game'], $v['deck'], $v['first'], $v['mult'], $v['level'], $v['steps']); $check([$w, $p, $sorted($m)] === [$v['winner'], $v['points'], $sorted($v['marks'])], "화면과 같은 결과 $i {$v['game']}"); }

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$cfg = Config::load($db); $origin = 'https://kkakkaba.com';
$app = new App($db, new GuestCookieAuth($db, str_repeat('t', 40), $origin, '/api', true), new KgCouponClient($db, 3), false, $cfg);
$user = function (string $tag) use ($app, $origin) { [, $g, $h] = $app->handle(new Request('POST', '/v1/auth/guest', ['origin' => $origin, 'x-test-ip' => "hw-$tag-" . getmypid()], '')); preg_match('/kg_sid=([^;]+)/', $h['Set-Cookie'], $m); return ['id' => $g['userId'], 'h' => ['cookie' => 'kg_sid=' . $m[1], 'origin' => $origin]]; };
$req = fn (?array $u, string $m, string $p, ?array $b = null, ?string $key = null) => $app->handle(new Request($m, $p, ($u['h'] ?? ['origin' => $origin]) + ['idempotency-key' => $key ?? bin2hex(random_bytes(8))], $b === null ? '' : json_encode($b)));
$a = $user('a'); $b = $user('b');
$points = fn (string $id) => (int) ($db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$id])['balance'] ?? 0); $before = $points($a['id']);

$check($req(null, 'GET', '/v1/hwatu')[0] === 401 && $req(null, 'POST', '/v1/hwatu/matgo', ['level' => 2])[0] === 401, '로그인하지 않으면 401');
[$c, $r] = $req($a, 'GET', '/v1/hwatu'); $check($c === 200 && array_keys($r['stats']) === Hwatu::GAMES && $r['stats']['matgo']['plays'] === 0 && json_encode($r['stats']['matgo']['marks']) === '{}', '처음 전적은 비어 있음');
foreach ([null, 0, 3, '2', 1.5] as $bad) $check($req($a, 'POST', '/v1/hwatu/matgo', ['level' => $bad])[0] === 422, '없는 난이도');
$check($req($a, 'POST', '/v1/hwatu/poker', ['level' => 2])[0] === 404, '없는 게임');
foreach (Hwatu::GAMES as $g) { [$c, $m] = $req($a, 'POST', "/v1/hwatu/$g", ['level' => 1]); $d = $m['deck']; sort($d); $check($c === 200 && $d === range(0, 47) && preg_match('/^[0-9a-f]{32}$/', $m['id']) === 1 && $m['first'] === 0 && $m['mult'] === 1, "$g 새 판"); }

// 정해 둔 판을 넣고 끝까지: 무승부, 이김, 짐
$put = function (array $u, array $v) use ($db, $req) { [, $m] = $req($u, 'POST', "/v1/hwatu/{$v['game']}", ['level' => $v['level']]); $db->run('UPDATE kg_hwatu SET deck = ?, first = ?, mult = ? WHERE user_id = ? AND game = ?', [json_encode($v['deck']), $v['first'], $v['mult'], $u['id'], $v['game']]); return $m['id']; };
$pick = fn (string $g, int $w) => array_values(array_filter($all, fn ($v) => $v['game'] === $g && $v['winner'] === $w && count($v['steps']) > 2))[0];
$win = $pick('matgo', 0); $id = $put($a, $win); $url = "/v1/hwatu/matgo/$id/finish";
$check($req($a, 'POST', $url, ['steps' => array_slice($win['steps'], 0, -1)])[0] === 422, '덜 끝난 판');
$check($req($a, 'POST', $url, ['steps' => [...$win['steps'], 1]])[0] === 422, '남는 기록');
$check($req($a, 'POST', $url, ['steps' => [[$win['deck'][10], -1, -1, 0]]])[0] === 422, '상대 손패를 내는 기록');
foreach ([null, 'x', ['a' => 1], [2], [[1, 2, 3]], [[48, -1, -1, 0]], [[1, 4, -1, 0]], [[1, -1, -1, '0']], array_fill(0, 81, 1)] as $bad) $check($req($a, 'POST', $url, ['steps' => $bad])[0] === 422, '모양이 틀린 기록');
$check($req($b, 'POST', $url, ['steps' => $win['steps']])[0] === 409, '남의 판');
[$c, $r] = $req($a, 'POST', $url, ['steps' => $win['steps']]); $s = $r['stats'] ?? [];
$check($c === 200 && $s['plays'] === 1 && $s['wins'] === 1 && $s['streak'] === 1 && $s['best'] === $win['points'] && $s['recent'] === [$win['points']] && array_keys((array) $s['marks']) === $win['marks'], '이긴 판 기록');
$check($req($a, 'POST', $url, ['steps' => []])[1]['stats']['plays'] === 1, '두 번 보내도 한 번만');
$lose = $pick('matgo', 1); $id = $put($a, $lose); $s = $req($a, 'POST', "/v1/hwatu/matgo/$id/finish", ['steps' => $lose['steps']])[1]['stats'];
$check($s['plays'] === 2 && $s['wins'] === 1 && $s['streak'] === 0 && $s['bestStreak'] === 1 && $s['recent'] === [$lose['points'], $win['points']], '진 판 기록');
$check($req($a, 'POST', '/v1/hwatu/matgo', ['level' => 2])[1]['first'] === 1, '이긴 쪽이 먼저');
$draw = ['mult' => 4] + $pick('gostop', -1); $id = $put($a, $draw); $req($a, 'POST', "/v1/hwatu/gostop/$id/finish", ['steps' => $draw['steps']]); $m = $req($a, 'POST', '/v1/hwatu/gostop', ['level' => 2])[1]; $check($m['mult'] === 8, '나가리 뒤 두 배');
$db->run('UPDATE kg_hwatu SET mult = 8 WHERE user_id = ? AND game = ?', [$a['id'], 'gostop']); $draw['mult'] = 8; $id = $put($a, $draw); $req($a, 'POST', "/v1/hwatu/gostop/$id/finish", ['steps' => $draw['steps']]); $check($req($a, 'POST', '/v1/hwatu/gostop', ['level' => 2])[1]['mult'] === 8, '배수는 여덟 배까지');
foreach (['gostop', 'koikoi'] as $g) { $v = $pick($g, 0); $id = $put($a, $v); $s = $req($a, 'POST', "/v1/hwatu/$g/$id/finish", ['steps' => $v['steps']])[1]['stats']; $check($s['best'] === $v['points'] && $s['wins'] === 1, "$g 이긴 판"); }
$check($req($b, 'GET', '/v1/hwatu')[1]['stats']['matgo']['plays'] === 0, '남의 전적은 보이지 않음');

// 포인트와 이어지지 않는다
$check($points($a['id']) === $before && !$db->one("SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE '%hwatu%'", [$a['id']]), '포인트가 바뀌지 않음');
$check(in_array('matgo', TodayPoints::CASINO, true) && in_array('koikoi', TodayPoints::CASINO, true), '활동 포인트도 0P');
echo "HwatuTest: $pass ok, $fail fail\n"; exit($fail ? 1 : 0);
