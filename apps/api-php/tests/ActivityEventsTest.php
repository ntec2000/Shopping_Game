<?php
declare(strict_types=1);
// 활동 하나마다 포인트(좋아요 1 … 초대 100), 날마다 두 배, 1분 빠르기 제한. kg_test_ 일회용 DB에서만.
// KG_DB_DSN=mysql:...dbname=kg_test_x php tests/ActivityEventsTest.php
require __DIR__ . '/../src/autoload.php';

use Kkb\{Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\Activity;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['activity' => 1, 'actevents' => 1, 'talkpoints' => 1, 'adpoints' => 1, 'todaygames' => 1], 'events' => ['hot' => 0]]));
$act = new Activity($db, $cfg, new Ledger($db, $cfg));
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$auth = new GuestCookieAuth($db, str_repeat('m', 40), 'https://talk.test', '/api', true);
$users = [];
$user = function () use ($auth, $db, &$users) { [$uid] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => 'https://talk.test'], '')); $users[] = $uid; $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@ads-' . $uid . ':test.invalid', $uid]); return $uid; };
$ref = fn () => bin2hex(random_bytes(10));
$a = $user(); $b = $user();
$check($act->event($a, ['kind' => 'like', 'ref' => $ref()])['credited'] === 1, '좋아요 1P');
$r = $ref(); $check($act->event($a, ['kind' => 'comment', 'ref' => $r])['credited'] === 3 && $act->event($a, ['kind' => 'comment', 'ref' => $r])['credited'] === 0, '같은 댓글은 한 번');
$check($act->event($a, ['kind' => 'post', 'ref' => $ref(), 'short' => true])['credited'] === 1 && $act->event($a, ['kind' => 'post', 'ref' => $ref()])['credited'] === 10, '짧은 글 1P, 보통 글 10P');
$check($act->event($a, ['kind' => 'profile'])['credited'] === 0, '서버에 프로필이 없으면 0P');
$db->run("INSERT INTO kg_profiles (user_id, bio) VALUES (?, '안녕') ON DUPLICATE KEY UPDATE bio = '안녕'", [$a]);
$check($act->event($a, ['kind' => 'invite', 'ref' => $ref()])['credited'] === 0 && $act->event($a, ['kind' => 'likes100', 'ref' => $ref()])['credited'] === 0, '초대·받은 좋아요 묶음은 서버가 확인 못 해 0P');
$db->run("DELETE FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'evt:%:profile:%'", [$a]);
$check($act->event($a, ['kind' => 'profile'])['credited'] === 50 && $act->event($a, ['kind' => 'profile', 'ref' => $ref()])['credited'] === 0, '프로필 완성은 한 번만');
$got = 0; for ($i = 0; $i < 12; $i++) $got += $act->event($b, ['kind' => 'like', 'ref' => $ref()])['credited'];
$check($got === 10, '작은 활동은 1분에 10번까지');
$check($act->event($b, ['kind' => 'blog', 'ref' => $ref()])['credited'] === 30 && $act->event($b, ['kind' => 'blog', 'ref' => $ref()])['credited'] === 0, '긴 블로그 글은 1분에 한 번');
foreach ([['kind' => 'hot', 'ref' => $ref()], ['kind' => 'nope', 'ref' => $ref()], ['kind' => 'like'], ['kind' => 'like', 'ref' => 'SHORT'], ['kind' => 'like', 'ref' => $ref(), 'short' => true], ['kind' => 'like', 'ref' => $ref(), 'points' => 999]] as $bad)
    $check($code(fn () => $act->event($a, $bad)) !== 'OK', '틀린 요청 거절 ' . json_encode($bad));
$rows = array_column($act->events($a)['rows'], null, 'id');
$check(count($rows) === 30 && $rows['invite']['points'] === 100 && !$rows['like']['hot'], '활동 표 30개, 두 배 없음');
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['activity' => 1, 'actevents' => 1, 'talkpoints' => 1, 'adpoints' => 1, 'todaygames' => 1], 'events' => ['hot' => 3]]));
$act = new Activity($db, $cfg, new Ledger($db, $cfg));
$hot = array_values(array_filter($act->events($a)['rows'], fn ($x) => $x['hot']));
$check(count($hot) === 3 && $hot[0]['points'] === 2 * Config::DEFAULTS['events'][$hot[0]['id']], '날마다 3가지는 두 배');
$check($act->events($b)['rows'] === $act->events($a)['rows'], '두 배 활동은 누구에게나 같다');
$check(($act->event($a, ['kind' => $hot[0]['id'] === 'profile' ? $hot[1]['id'] : $hot[0]['id'], 'ref' => $ref()])['credited'] ?? 0) > 0, '두 배 활동 받기');
$g = $user(); $won = [];
for ($i = 0; $i < 4; $i++) { $won[] = $act->claim($g, ['act' => 'game', 'game' => 'snake'])['credited']; $db->run('UPDATE kg_reward_ledger SET created_at = DATE_SUB(created_at, INTERVAL 2 MINUTE) WHERE user_id = ?', [$g]); }
$check($won[0] > 1 && $won[0] === $won[2] && $won[3] === 1, '같은 게임은 하루 3판까지 그날 값, 그다음 1P ' . json_encode($won));
$check($act->claim($g, ['act' => 'game', 'game' => 'holdem'])['credited'] === 0, '홀덤은 카지노 모양이라 0P');
$p = $user(); $sang = [];
for ($i = 0; $i < 4; $i++) { $sang[] = $act->event($p, ['kind' => 'sing', 'ref' => $ref()])['credited']; $db->run('UPDATE kg_reward_ledger SET created_at = DATE_SUB(created_at, INTERVAL 2 MINUTE) WHERE user_id = ?', [$p]); }
$check($sang === [3, 3, 3, 0], '노래 참여는 하루 3번까지 ' . json_encode($sang));
$check($act->event($p, ['kind' => 'sleep', 'ref' => $ref()])['credited'] === 5 && $act->event($p, ['kind' => 'sleep', 'ref' => $ref()])['credited'] === 0, '잠 기록은 하루 한 번');
$check(!array_filter($act->events($a)['rows'], fn ($x) => $x['hot'] && in_array($x['id'], ['play', 'sing', 'walk', 'sleep', 'call', 'photo', 'greet', 'plan', 'join', 'test', 'air'], true)), '참여 포인트는 두 배 대상이 아님');
$n = $user(); $check($act->event($n, ['kind' => 'call', 'ref' => $ref()])['credited'] === 5 && $act->event($n, ['kind' => 'test', 'ref' => $ref()])['credited'] === 3 && $act->event($n, ['kind' => 'test', 'ref' => $ref()])['credited'] === 0, '통화 5P, 성격 테스트는 하루 한 번');
echo "activity events: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
