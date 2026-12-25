<?php
declare(strict_types=1);
// 관리자 회원 관리. kg_test_ 일회용 DB에서만.
require __DIR__ . '/../src/autoload.php';

use Kkb\{Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\{Mall, Members, Stores};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, Config::DEFAULTS);
$mall = new Mall($db, $cfg, new Stores($db, $cfg));
$m = new Members($db, $mall, new Ledger($db, $cfg));
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$auth = new GuestCookieAuth($db, str_repeat('m', 40), 'https://talk.test', '/api', true);
$users = [];
$user = function (string $nick) use ($auth, $db, &$users) { [$uid] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => 'https://talk.test'], '')); $users[] = $uid;
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ["@mb-" . bin2hex($nick) . "-" . substr($uid, 0, 8) . ':test.invalid', $uid]);
    $db->run('INSERT INTO kg_reward_wallets (user_id, balance, nickname) VALUES (?, 0, ?) ON DUPLICATE KEY UPDATE nickname = VALUES(nickname)', [$uid, $nick]); return $uid; };
$mx = fn ($u) => $db->one('SELECT matrix_user_id m FROM kg_matrix_accounts WHERE user_id = ?', [$u])['m'];
$file = sys_get_temp_dir() . '/kg-members-' . getmypid() . '.json'; $mall->adminsFile = $file;
try {
    $boss = $user('총괄'); $sub = $user('부관리'); $a = $user('김하나'); $b = $user('박둘'); $plain = $user('손님');
    file_put_contents($file, json_encode(['owner' => $mx($boss), 'admins' => [$mx($sub) => ['at' => 1]]]));
    $check($code(fn () => $m->list($plain, [])) === 'NOT_ADMIN', '관리자가 아니면 못 봄');
    $l = $m->list($sub, ['q' => '김하']);
    $check($l['total'] === 1 && $l['rows'][0]['name'] === '김하나' && $l['rows'][0]['status'] === 'ok' && !isset($l['rows'][0]['phone']), '이름으로 찾기, 전화번호 없음');
    $check($m->list($sub, ['filter' => 'admin'])['total'] === 2 && $code(fn () => $m->list($sub, ['filter' => 'x'])) === 'BAD_QUERY' && $code(fn () => $m->list($sub, ['sort' => 'x; DROP'])) === 'BAD_QUERY', '관리자 거르기, 틀린 거르기·정렬 막기');
    $check($m->list($sub, ['q' => '%'])['total'] === 0, '% 글자는 그대로 찾기');
    $s = $m->stats($sub); $check($s['week'] >= 5 && count($s['recent']) >= 5, '가입 현황');
    $check($code(fn () => $m->points($sub, [$a], 100, '이벤트 상')) === 'NOT_ADMIN', '부관리자는 포인트 못 고침');
    $check($m->points($boss, [$a, $b], 100, '이벤트 상')['done'] === 2 && $m->detail($sub, $a)['member']['points'] === 100, '총괄은 여러 명에게 포인트');
    $check($code(fn () => $m->points($boss, [$a], 100, '')) === 'BAD_REASON' && $code(fn () => $m->points($boss, [$a], 0, '이벤트')) === 'BAD_AMOUNT', '까닭과 금액 확인');
    $check($code(fn () => $m->suspend($sub, [$boss], true, '시험 정지', 1)) === 'NOT_OWNER', '부관리자는 총괄을 정지 못 함');
    $check($code(fn () => $m->suspend($sub, [$a, $boss], true, '시험 정지', 1)) === 'NOT_OWNER' && $m->list($sub, ['filter' => 'suspended'])['total'] === 0, '여러 명 중 하나라도 안 되면 아무도 바뀌지 않음');
    $check($m->suspend($sub, [$a], true, '도배 신고', 3)['done'] === 1 && $m->list($sub, ['filter' => 'suspended'])['total'] === 1, '정지하면 정지 목록에');
    $check($m->suspend($sub, [$a], false, '오해 풀림', 0)['done'] === 1 && $m->list($sub, ['filter' => 'suspended'])['total'] === 0, '정지 풀기');
    $check($m->memo($sub, $a, ['memo' => '첫 주문 도움'])['ok'] && $m->detail($boss, $a)['memo'] === '첫 주문 도움', '관리자 메모');
    $check($m->detail($sub, $mx($a))['member']['id'] === $a && $code(fn () => $m->detail($sub, '@nobody:test.invalid')) === 'NOT_FOUND', '톡 아이디로 한 명 보기');
    $check($code(fn () => $m->csv($sub, [])) === 'NOT_ADMIN' && str_contains($m->csv($boss, []), '김하나') && !str_contains($m->csv($boss, []), 'phone'), '표로 받기는 총괄만');
    $db->run('UPDATE kg_reward_wallets SET nickname = ? WHERE user_id = ?', ['=HYPERLINK("x")', $b]);
    $check(str_contains($m->csv($boss, []), "\"'=HYPERLINK"), '표 수식 막기');
    $check($code(fn () => Members::ids(array_fill(0, 101, $a))) === 'BAD_USERS' && $code(fn () => Members::ids(['x'])) === 'BAD_USERS', '여러 명은 100명까지, 번호 확인');
    $logs = array_column($db->all("SELECT action FROM kg_admin_audit WHERE ip_hash = 'members'"), 'action');
    $check(in_array('members.view', $logs, true) && in_array('members.points', $logs, true) && in_array('members.suspend', $logs, true) && in_array('members.csv', $logs, true), '보기와 바꾸기 기록');
} finally {
    @unlink($file);
    $db->run("DELETE FROM kg_admin_audit WHERE ip_hash = 'members'");
    foreach ($users as $uid) foreach (['kg_member_notes', 'kg_sanctions', 'kg_idempotency', 'kg_daily_reward_counters', 'kg_reward_ledger', 'kg_reward_wallets', 'kg_matrix_accounts', 'kg_accounts'] as $t) $db->run("DELETE FROM $t WHERE user_id = ?", [$uid]);
}
echo "members: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
