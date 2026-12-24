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
echo "badge marks: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
