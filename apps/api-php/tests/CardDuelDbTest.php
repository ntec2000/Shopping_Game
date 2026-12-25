<?php
declare(strict_types=1);
// 카드 대전 포인트: 서버가 준 씨앗으로 둔 판만, 끝까지 둔 판만, 한 판에 한 번. kg_test_ 일회용 DB에서만.
// KG_DB_DSN=mysql:...dbname=kg_test_x php tests/CardDuelDbTest.php
require __DIR__ . '/../src/autoload.php';

use Kkb\{Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\{Activity, CardDuelRules as R};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$make = function (int $on) use ($db): Activity {
    $cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['activity' => 1, 'todaygames' => 1, 'cardduel' => $on]]));
    return new Activity($db, $cfg, new Ledger($db, $cfg));
};
$act = $make(1);
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "실패: $n\n"; } };
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$auth = new GuestCookieAuth($db, str_repeat('m', 40), 'https://talk.test', '/api', true);
$user = function (bool $talk = true) use ($auth, $db) { [$uid] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => 'https://talk.test'], '')); if ($talk) $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@duel-' . $uid . ':test.invalid', $uid]); return $uid; };
$ago = fn (string $uid, int $sec) => $db->run('UPDATE kg_rate_limits SET window_start = DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? SECOND) WHERE user_id = ?', [$sec, 'cd:' . substr(hash('sha256', $uid), 0, 33)]);
// 내 차례는 컴퓨터 두뇌로 대신 두어 끝까지 간다
$game = function (int $seed): array {
    $d = R::data()['decks']; $s = R::start($seed, [1, 2], [$d[1], $d[2]], 'basic'); $mv = [];
    while ($s['win'] === -1) { $m = R::think($s, 1); if (!$s['p']) $mv[] = $m; R::play($s, $m); }
    return ['kind' => 1, 'foe' => 2, 'level' => 1, 'rule' => 'basic', 'deck' => $d[1], 'moves' => $mv];
};
$a = $user();
$check($code(fn () => $make(0)->duelStart($a, [])) === 'NOT_FOUND' && $code(fn () => $make(0)->duelFinish($a, [])) === 'NOT_FOUND', '스위치가 꺼지면 막힘');
$check($make(0)->claim($a, ['act' => 'game', 'game' => 'cardduel'])['credited'] > 0, '스위치가 꺼지면 다른 게임처럼 받음');
$a = $user();
$check($act->claim($a, ['act' => 'game', 'game' => 'cardduel'])['credited'] === 0, '켜지면 판 확인 없이는 0P');
$check($code(fn () => $act->duelFinish($a, $game(7))) === 'DUEL_NOT_STARTED', '시작하지 않은 판');
$seed = $act->duelStart($a, [])['seed']; $body = $game($seed);
$check($code(fn () => $act->duelFinish($a, $body)) === 'DUEL_TOO_SOON', '너무 빨리 끝난 판');
$ago($a, 100);
$check($code(fn () => $act->duelFinish($a, $game($seed === 7 ? 8 : 7))) === 'DUEL_BAD_MOVES', '다른 씨앗의 판');
$check($code(fn () => $act->duelFinish($a, ['moves' => array_slice($body['moves'], 0, -1)] + $body)) === 'DUEL_BAD_MOVES', '끝까지 두지 않은 판');
$check($code(fn () => $act->duelFinish($a, ['moves' => [...$body['moves'], ['e']]] + $body)) === 'DUEL_BAD_MOVES', '끝난 뒤의 수가 붙은 판');
$check($code(fn () => $act->duelFinish($a, ['win' => 0] + $body)) !== 'OK', '화면이 결과를 보내면 거절');
foreach ([['kind' => 9], ['foe' => '2'], ['level' => 3], ['rule' => 'x'], ['deck' => array_fill(0, 20, 'a1')], ['deck' => 'a1'], ['moves' => null], ['moves' => array_fill(0, 901, ['e'])]] as $bad)
    $check($code(fn () => $act->duelFinish($a, $bad + $body)) === 'INVALID_REQUEST', '틀린 요청 ' . substr(json_encode($bad), 0, 40));
$r = $act->duelFinish($a, $body);
$check($r['credited'] > 0 && $r['balance'] === $r['credited'] && in_array($r['win'], [0, 1, 2], true), '맞는 판은 적립 ' . json_encode($r));
$check($code(fn () => $act->duelFinish($a, $body)) === 'DUEL_NOT_STARTED', '같은 판은 한 번만');
$b = $user(); $old = $act->duelStart($b, [])['seed']; $new = $act->duelStart($b, [])['seed']; $ago($b, 100);
$check($old === $new || $code(fn () => $act->duelFinish($b, $game($old))) === 'DUEL_BAD_MOVES', '새로 시작하면 앞 판은 버림');
$ago($b, 20000); $check($code(fn () => $act->duelFinish($b, $game($new))) === 'DUEL_NOT_STARTED', '3시간이 지난 판');
$today = new Kkb\Services\TodayPoints($db, (new ReflectionProperty(Activity::class, 'cfg'))->getValue($act)); $old = array_slice((new ReflectionMethod($today, 'defaults'))->invoke($today)['items'], 0, -1);
$db->run('INSERT INTO kg_today_points_rules (effective_day, rules_json) VALUES (?, ?) ON DUPLICATE KEY UPDATE rules_json = VALUES(rules_json)', ['2020-01-01', json_encode(['hotCount' => 0, 'hotMin' => 1, 'hotMax' => 1, 'items' => $old])]);
$ids = array_column((new ReflectionMethod($today, 'rules'))->invoke($today, '2020-01-02')['items'], 'id');
$check(count($ids) === count($old) + 1 && end($ids) === 'game:cardduel', '전에 저장한 포인트 표에 새 게임이 더해짐');
$db->run("DELETE FROM kg_today_points_rules WHERE effective_day = '2020-01-01'");
$check($code(fn () => $act->duelStart($user(false), [])) !== 'OK', '톡 계정이 없으면 막힘');
echo "card duel db: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
