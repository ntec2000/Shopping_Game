<?php
declare(strict_types=1);
// 이름 옆 표시: 계급 번호와 직책만 주고 포인트 숫자는 주지 않는다. 숨긴 회원은 빠진다
require __DIR__ . '/../src/autoload.php';
use Kkb\{Config, Db};
use Kkb\Http\ApiError;
use Kkb\Ledger;
use Kkb\Services\{Badges, Ranks};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['mallstaff' => 1]]));
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$u = fn (int $n) => sprintf('bad9e000-0000-4000-8000-%012d', $n); $mx = fn (int $n) => "@badge$n:test";
foreach ([1, 2, 3, 4] as $n) { $db->run('INSERT IGNORE INTO kg_accounts (user_id, kind) VALUES (?, ?)', [$u($n), 'GUEST']); $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mx($n), $u($n)]); }
$led = fn (int $n, int $amount, string $key) => $db->run("INSERT INTO kg_reward_ledger (user_id, amount, reason, source_key, policy_version, balance_after) VALUES (?, ?, 't', ?, 'v', 0)", [$u($n), $amount, $key]);
$led(1, 1000, 'a:1'); $led(1, -900, 'b:1'); $led(1, 99999, 'merge:x'); $led(1, 99999, 'pgift:x'); $led(2, 80000, 'a:1');
$db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES ('badgeshop0000001', ?, 'APPROVED', ?)", [$u(2), json_encode(['name' => 'x', 'staff' => [$mx(3)]])]);
$db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES ('badgeshop0000002', ?, 'PENDING', '{}')", [$u(4)]);
$f = tempnam(sys_get_temp_dir(), 'adm'); file_put_contents($f, json_encode(['owner' => $mx(1), 'admins' => [$mx(4) => ['at' => 1]]]));
$b = new Badges($db, $cfg, $f); $get = fn (int $me) => (array) $b->marks($u($me), ['ids' => array_map($mx, [1, 2, 3, 4, 9])])['rows'];

$r = $get(3);
$check($r[$mx(1)] === ['rank' => 5, 'admin' => true], '쓴 것·합치기·선물은 빼고 센 계급, 총관리자');
$check($r[$mx(2)] === ['rank' => 18, 'shop' => 'owner'], '가장 높은 계급, 승인된 가게 주인');
$check($r[$mx(3)] === ['rank' => 0, 'shop' => 'staff'], '가게 직원');
$check($r[$mx(4)] === ['rank' => 0, 'admin' => true], '승인 전 가게는 표시하지 않고 부관리자는 표시');
$check(!isset($r[$mx(9)]), '모르는 아이디는 빠진다');
$b->show($u(2), ['on' => false]); $b->show($u(2), ['on' => false]);
$check(!isset($get(3)[$mx(2)]) && isset($get(2)[$mx(2)]) && $b->marks($u(2), ['ids' => []])['hidden'] === true, '숨기면 나만 본다');
$b->show($u(2), ['on' => true]); $check(isset($get(3)[$mx(2)]), '다시 보이기');
foreach ([['ids' => 'x'], ['ids' => ['nope']], ['ids' => array_fill(0, 61, $mx(1))], []] as $bad) { try { $b->marks($u(1), $bad); $check(false, '잘못된 목록'); } catch (ApiError) { $check(true, ''); } }
$rk = new Ranks($db, $cfg, new Ledger($db, $cfg)); [$at, $bonus] = $rk->table();
foreach ($at as $i => $p) $check($rk->of($p) === $i && ($i === 0 || $rk->of($p - 1) === $i - 1 && $p > $at[$i - 1]), "계급 경계 $i");
$check($at[8] - $at[7] < $at[9] - $at[8], '장교부터 간격이 커진다');
// 진급 축하 포인트: 계급마다 한 번, 축하 포인트는 계급 계산에 들어가지 않는다
$v = $rk->view($u(1)); $check($v['rank'] === 5 && $v['due'] === [1, 2, 3, 4, 5] && $v['earned'] === 1000, '중사까지 받을 축하 포인트');
$c = $rk->claim($u(1)); $check($c['got'] === array_sum(array_slice($bonus, 1, 5)) && $c['ranks'] === [1, 2, 3, 4, 5], '한 번에 받기');
$check($rk->claim($u(1))['got'] === 0 && $rk->view($u(1))['earned'] === 1000 && $rk->view($u(1))['due'] === [], '같은 계급은 한 번만');
// 할인권으로 바꿔 지갑이 비어도 계급은 그대로
(new Ledger($db, $cfg))->credit($u(1), -$c['got'], '할인권 교환', 'exchange:t1'); $check($rk->view($u(1))['rank'] === 5 && $get(3)[$mx(1)]['rank'] === 5, '교환한 뒤에도 계급 그대로');
$led(1, 300, 'a:2'); $check($rk->view($u(1))['due'] === [6], '다음 계급에 닿으면 그 계급 것만');
// 관리자가 기준을 올려도 이미 축하받은 계급 아래로 내려가지 않는다
$hard = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Config::class, 'values'))->setValue($hard, array_replace_recursive(Config::DEFAULTS, ['rank' => ['at' => [1 => 900_000]]]));
$check((new Ranks($db, $hard))->view($u(1))['rank'] === 5, '기준이 올라도 계급 유지');
unlink($f);
// 기기 계정과 회원 계정을 합칠 때: 두 곳에서 모두 받은 계급은 한 번만 옮긴다
foreach ([7, 8, 9] as $n) $db->run('INSERT IGNORE INTO kg_accounts (user_id, kind) VALUES (?, ?)', [$u($n), 'GUEST']);
$lg = new Ledger($db, $cfg); $lg->credit($u(7), 160, 't', 'attendance:m7'); $lg->credit($u(8), 60, 't', 'attendance:m8');
$check($rk->claim($u(7))['got'] === $bonus[1] + $bonus[2] && $rk->claim($u(8))['got'] === $bonus[1], '합치기 전 각각 받기');
$bal = fn (int $n) => (int) ($db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$u($n)])['balance'] ?? 0); $a7 = $bal(7); $a8 = $bal(8);
$lk = (new ReflectionClass(\Kkb\Services\Link::class))->newInstanceWithoutConstructor(); foreach (['db' => $db, 'ledger' => $lg] as $k => $v) (new ReflectionProperty($lk, $k))->setValue($lk, $v);
$db->tx(fn () => $lk->mergeInto($u(7), $u(8), 'out'));
$check($bal(7) === 0 && $bal(8) === $a7 + $a8 - $bonus[1], '두 번 받은 계급은 한 번만 옮긴다');
$check($rk->claim($u(8))['got'] === 0 && $rk->view($u(8))['rank'] === 2, '옛 기기에서 받은 계급은 다시 주지 않고 계급은 지킨다');

// 노래방 찾기: 열쇠가 없으면 꺼짐, 같은 말은 다시 묻지 않고, 한도와 이상한 답을 막는다
$k = new \Kkb\Services\Karaoke($db); $check($k->search($u(9), '봄 노래') === ['on' => false, 'items' => []], '열쇠 없음');
$k->key = 'test-only'; $asked = []; $k->fetcher = function (string $url) use (&$asked) { $asked[] = $url; return ['items' => [['id' => ['videoId' => 'abcdefghijk'], 'snippet' => ['title' => 'A &amp; B <b>x</b>', 'channelTitle' => 'ch']], ['id' => ['videoId' => 'bad'], 'snippet' => ['title' => 'x']], ['id' => ['playlistId' => 'q'], 'snippet' => ['title' => 'x']]]]; };
$r = $k->search($u(9), '봄  노래'); $check($r === ['on' => true, 'items' => [['id' => 'abcdefghijk', 'title' => 'A & B <b>x</b>', 'by' => 'ch']]], '영상만, 글자 그대로');
parse_str((string) parse_url($asked[0], PHP_URL_QUERY), $qs); $check($qs['q'] === '봄 노래 노래방' && $qs['videoEmbeddable'] === 'true' && !str_contains($asked[0], 'test-only'), '넣을 수 있는 영상만, 주소에 열쇠 없음');
$k->search($u(8), '봄 노래 노래방'); $check(count($asked) === 1, '같은 말은 다시 묻지 않는다');
for ($i = 0; $i < 20; $i++) $r = $k->search($u(9), "노래 $i"); $check(count($asked) === \Kkb\Services\Karaoke::MINE && ($r['full'] ?? false), '한 사람 하루 한도');
$k->fetcher = fn () => null; $check(($k->search($u(8), '안 되는 날')['full'] ?? false) === true, '유튜브가 답하지 않음');
$n = 0; $k->fetcher = function () use (&$n) { $n++; return [200, ['title' => 'T &amp; t', 'author_name' => 'ch']]; }; $v = $k->video('abcdefghijk'); $k->video('abcdefghijk'); $check($v === ['ok' => true, 'title' => 'T & t', 'by' => 'ch'] && $n === 1, '주소로 넣은 영상 제목');
// 곡 목록: 공식 채널의 앱 재생 가능한 영상만, 다 모이면 7일 동안 다시 묻지 않는다
$L = array_key_first(\Kkb\Services\Karaoke::LISTS); $check($k->book() === ['lists' => [], 'need' => array_keys(\Kkb\Services\Karaoke::LISTS)], '처음에는 빈 곡 목록');
$vid = fn (int $i) => sprintf('v%010d', $i); $n = 0;
$k->fetcher = function (string $url) use (&$n) { $n++; parse_str((string) parse_url($url, PHP_URL_QUERY), $q); $i = (int) substr($q['url'], -10); return $i === 3 ? [401, null] : [200, ['title' => "노래 $i - 가수 (KY.$i)", 'author_name' => 'x', 'author_url' => 'https://www.youtube.com/' . ($i === 4 ? '@other' : '@KARAOKEKY')]]; };
$k->grow($L, array_map($vid, range(1, 20)), false); $check(count($k->book()['need']) === 7 && $k->book()['lists'] === [], '다 모이기 전에는 보이지 않는다');
$k->grow($L, array_map($vid, range(1, 20)), false); $check($n === 20, '같은 영상은 다시 묻지 않는다');
$k->grow($L, [...array_map($vid, range(21, 30)), '<script>'], true); $b = $k->book(); $check(count($b['lists'][0]['items']) === 28 && $b['lists'][0]['kind'] === 0 && !in_array($L, $b['need'], true), '공식 채널이 아니거나 앱에서 못 트는 영상은 뺀다');
$k->grow($L, [$vid(99)], true); $check($n === 30 && count($k->book()['lists'][0]['items']) === 28, '다 모인 목록은 남이 바꾸지 못한다');
$bad = 0; foreach ([['PLother', [$vid(1)]], [$L, array_map($vid, range(1, 21))], [$L, 'x']] as [$l, $i]) try { $k->grow($l, $i, true); } catch (\Kkb\Http\ApiError) { $bad++; } $check($bad === 3, '모르는 재생목록과 너무 많은 번호');
$k->fetcher = fn () => [401, null]; $check($k->video('abcdefghijz')['ok'] === false, '앱 안에서 못 트는 영상'); $k->fetcher = fn () => [0, null]; $check($k->video('abcdefghijy')['ok'] === true, '유튜브가 답하지 않으면 막지 않는다');
try { $k->video('../x'); $check(false, '이상한 번호'); } catch (ApiError) { $check(true, ''); }
try { $k->search($u(8), 'ㄱ'); $check(false, '짧은 말'); } catch (ApiError) { $check(true, ''); }
echo "badge marks: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
