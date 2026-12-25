<?php
declare(strict_types=1);
// 커뮤니티 순위와 배지 숫자: 원장에 남은 글·댓글만, 같은 일은 한 번, 숨긴 회원은 빼고, 순위로 포인트를 주지 않는다. kg_test_ 일회용 DB에서만.
require __DIR__ . '/../src/autoload.php';

use Kkb\{Config, Db, Ledger};
use Kkb\Services\{Activity, Badges, BoardRank};

$open = fn () => new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$db = $open();
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$conf = function (int $on) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, ['features' => ['activity' => 1, 'actevents' => 1, 'boardrank' => $on], 'events' => ['hot' => 0]])); return $c; };
$cfg = $conf(1); $act = new Activity($db, $cfg, new Ledger($db, $cfg)); $rank = new BoardRank($db, $cfg);
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$u = fn (int $n) => sprintf('b0a4d000-0000-4000-8000-%012d', $n); $ref = fn () => bin2hex(random_bytes(16));
$db->run("DELETE FROM kg_reward_ledger WHERE source_key LIKE 'evt:%'");
foreach (range(1, 14) as $n) { $db->run('INSERT IGNORE INTO kg_accounts (user_id, kind) VALUES (?, ?)', [$u($n), 'GUEST']); $db->run('INSERT IGNORE INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ["@board$n:test", $u($n)]); }
$put = fn (int $n, string $kind, string $ago = '0 SECOND', int $amount = 1) => $db->run("INSERT INTO kg_reward_ledger (user_id, amount, reason, source_key, policy_version, balance_after, created_at) VALUES (?, ?, 't', ?, 'v', 0, CURRENT_TIMESTAMP(3) - INTERVAL $ago)", [$u($n), $amount, "evt:{$u($n)}:$kind:" . $ref()]);

// 활동 → 배지 숫자
$r1 = $ref(); $r = $act->event($u(1), ['kind' => 'post', 'ref' => $r1]);
$check($r['credited'] === 10 && $r['counts'] === ['posts' => 1, 'photoPosts' => 0, 'longPosts' => 0, 'comments' => 0, 'boardDays' => 1], '글 하나: ' . json_encode($r));
$r = $act->event($u(1), ['kind' => 'post', 'ref' => $r1]); $check($r['credited'] === 0 && !isset($r['counts']) && $rank->counts($u(1))['posts'] === 1, '같은 글은 두 번 세지 않는다');
$act->event($u(1), ['kind' => 'blog', 'ref' => $ref()]); $act->event($u(1), ['kind' => 'media', 'ref' => $ref()]); $act->event($u(1), ['kind' => 'comment', 'ref' => $ref()]);
$check(!isset($act->event($u(1), ['kind' => 'like', 'ref' => $ref()])['counts']), '좋아요는 세지 않는다');
$check($rank->counts($u(1)) === ['posts' => 3, 'photoPosts' => 1, 'longPosts' => 1, 'comments' => 1, 'boardDays' => 1], '종류별 숫자');
$check($act->event($u(1), ['kind' => 'blog', 'ref' => $ref()])['credited'] === 0 && $rank->counts($u(1))['longPosts'] === 1, '하루 횟수를 넘긴 글은 세지 않는다');
$put(2, 'post', '3 DAY'); $put(2, 'comment', '3 DAY'); $put(2, 'comment', '1 DAY'); $check($rank->counts($u(2))['boardDays'] === 2, '활동한 날 수');
$check($rank->counts($u(3)) === ['posts' => 0, 'photoPosts' => 0, 'longPosts' => 0, 'comments' => 0, 'boardDays' => 0], '기록 없음');
$check((new Badges($db, $cfg))->stats($u(1))['stats']['posts'] === 3, '배지 화면에 함께'); $off = $conf(0);
$check(!isset((new Badges($db, $off))->stats($u(1))['stats']['posts']) && !isset((new Activity($db, $off, new Ledger($db, $off)))->event($u(4), ['kind' => 'post', 'ref' => $ref()])['counts']), '꺼져 있으면 예전 응답 그대로');

// 순위 (순위표는 1~5분 동안 다시 세지 않으므로 시험에서는 비우고 본다)
$db->run("DELETE FROM kg_app_config WHERE config_key LIKE 'boardrank.%'"); $fresh = fn () => $db->run("DELETE FROM kg_app_config WHERE config_key LIKE 'boardrank.%'");
$before = (int) $db->one('SELECT COUNT(*) n FROM kg_reward_ledger')['n'];
$v = $rank->ranking($u(1), 'day'); $check($v['me'] === ['score' => 11, 'rank' => 1, 'level' => 1] && $v['top'][0]['me'] && $v['top'][0]['score'] === 11, '점수 2+5+3+1: ' . json_encode($v['me']));
$check(!in_array($u(1), array_column($v['top'], 'name'), true) && str_starts_with($v['top'][0]['name'], '까까 회원 '), '닉네임이 없으면 가린 이름');
$check(!str_contains(json_encode($rank->ranking($u(3), 'day')), $u(1)), '회원 번호는 나가지 않는다'); $check($rank->ranking($u(3), 'day')['me'] === ['score' => 0, 'rank' => null, 'level' => 0], '활동이 없으면 순위 없음');
$db->run("INSERT IGNORE INTO kg_profile_items (user_id, item_id, points) VALUES (?, 'hide-marks', 0)", [$u(1)]);
$check(!array_filter($rank->ranking($u(3), 'day')['top'], fn ($x) => $x['score'] === 11) && $rank->ranking($u(1), 'day')['me']['rank'] === 1, '숨기면 1분을 기다리지 않고 바로 빠진다'); $fresh(); $check($rank->ranking($u(3), 'day')['top'][0]['score'] === 2 && $rank->ranking($u(1), 'day')['me']['rank'] === 1, '숨긴 회원 빼고 다시 세기'); $db->run("DELETE FROM kg_profile_items WHERE user_id = ?", [$u(1)]);
foreach (range(3, 14) as $n) for ($i = 0; $i < $n; $i++) $put($n, 'blog');
$check(count($rank->ranking($u(3), 'day')['top']) === 1, '1분 안에는 다시 세지 않는다'); $fresh();
$v = $rank->ranking($u(1), 'month'); $check(count($v['top']) === 10 && array_column($v['top'], 'rank') === range(1, 10) && $v['top'][0]['score'] === 70 && $v['me']['rank'] === 13 && $v['me']['score'] === 11, '10위까지, 밖에 있어도 내 순위: ' . json_encode($v['me']));
$check($rank->ranking($u(1), "x' OR 1") ['period'] === 'week', '모르는 기간은 이번 주'); $put(5, 'blog', '0 SECOND', -1); $check($rank->ranking($u(5), 'day')['me']['score'] === 25, '빼는 줄은 세지 않는다');
$put(13, 'blog'); $fresh(); $t = $rank->ranking($u(1), 'day')['top']; $check($t[0]['rank'] === 1 && $t[1]['rank'] === 1 && $t[2]['rank'] === 3, '같은 점수는 같은 순위');
$old = $u(2); $check($rank->ranking($old, 'day')['me']['score'] === 0, '지난 활동은 오늘 순위에 없다');
$check((int) $db->one('SELECT COUNT(*) n FROM kg_reward_ledger')['n'] === $before + array_sum(range(3, 14)) + 2, '순위를 봐도 포인트를 주지 않는다');

// 같은 글을 동시에 8번 알려도 한 번만, 다른 글 8개를 동시에 알려도 1분 횟수(10P는 3번)까지만
if (function_exists('pcntl_fork')) {
    $race = function (int $n, callable $refOf) use ($open, $cfg, $u) { $kids = []; for ($i = 0; $i < 8; $i++) { $pid = pcntl_fork(); if ($pid === 0) { try { $d = $open(); $a = new Activity($d, $cfg, new Ledger($d, $cfg)); $d->tx(fn () => $a->event($u($n), ['kind' => 'post', 'ref' => $refOf($i)])); } catch (Throwable) {} posix_kill(getmypid(), SIGKILL); } $kids[] = $pid; } foreach ($kids as $k) pcntl_waitpid($k, $s); };
    foreach ([15, 16] as $n) { $db->run('INSERT IGNORE INTO kg_accounts (user_id, kind) VALUES (?, ?)', [$u($n), 'GUEST']); $db->run('INSERT IGNORE INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ["@board$n:test", $u($n)]); }
    $same = $ref(); $race(15, fn () => $same); $race(16, fn (int $i) => str_repeat((string) $i, 32)); $db = $open(); $rank = new BoardRank($db, $cfg);
    $check($rank->counts($u(15))['posts'] === 1, '동시에 알린 같은 글: ' . $rank->counts($u(15))['posts']); $check($rank->counts($u(16))['posts'] === 3, '동시에 알린 다른 글: ' . $rank->counts($u(16))['posts']);
}
echo "board rank: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
