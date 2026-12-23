<?php
declare(strict_types=1);
// 추천인 1:2: 1번은 가입 초대(redeem)와 같은 자리, 2번은 코드로. 서로·늦게 가입한 추천인 막기, 두 번 받기 막기, 한도, 풀기, 탈퇴. kg_test_ DB에서만
require __DIR__ . '/../src/autoload.php';
use Kkb\{Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\{Extras, Mall, Referrals, Stores, Withdraw};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$mk = function (array $over = []) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, $over)); return $c; };
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$cfg = $mk(['features' => ['talkinvite' => 1, 'referral2' => 1]]); $ledger = new Ledger($db, $cfg); $ex = new Extras($db, $ledger, $cfg);
$ref = new Referrals($db, $ledger, $cfg);
$auth = new GuestCookieAuth($db, str_repeat('p', 40), 'https://talk.test', '/api', true);
$users = []; $n = 0;
// 가입 순서를 분명히 하려고 created_at을 1초씩 늘린다
$user = function () use ($auth, $db, &$users, &$n) { [$uid] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => 'https://talk.test'], '')); $users[] = $uid;
    $db->run('UPDATE kg_accounts SET created_at = UTC_TIMESTAMP(3) - INTERVAL ? SECOND WHERE user_id = ?', [100 - ++$n, $uid]);
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@rf-' . $uid . ':test.invalid', $uid]); return $uid; };
$codeOf = fn (string $u) => $ex->invite($u)['code'];
$bal = fn (string $u) => (int) ($db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$u])['balance'] ?? 0);
$rows = fn (string $u) => $db->all('SELECT slot, referrer_id, credited_ms, released_ms FROM kg_referrals WHERE member_id = ? ORDER BY slot', [$u]);
try {
    [$a, $e2, $d, $b, $c, $f] = [$user(), $user(), $user(), $user(), $user(), $user()]; // 가입 순서: a < e2 < d < b < c < f
    // 1번 자리: 가입 초대(redeem)는 스위치와 상관없이 적힌다
    $off = new Extras($db, $ledger, $mk(['features' => ['talkinvite' => 1, 'referral2' => 0]]));
    $off->redeem($b, $codeOf($a));
    $r = $rows($b); $check(count($r) === 1 && (int) $r[0]['slot'] === 1 && $r[0]['referrer_id'] === $a && $r[0]['credited_ms'] !== null, 'redeem은 1번 자리로 적힘');
    // 2번 자리: 미리 보기는 별명만, 확인하면 양쪽 포인트 한 번
    $pv = $ref->link($b, $codeOf($d), false); $check(isset($pv['name']) && count($pv) === 1 && count($rows($b)) === 1, '확인 전에는 별명만, 붙지 않음');
    [$bb, $bd] = [$bal($b), $bal($d)];
    $res = $ref->link($b, $codeOf($d), true);
    $check($res['slot'] === 2 && $bal($b) === $bb + 500 && $bal($d) === $bd + 500 && $rows($b)[1]['credited_ms'] !== null, '2번 자리, 양쪽 500P');
    $check($code(fn () => $ref->link($b, $codeOf($e2), true)) === 'TWO_MAX', '셋째는 두 명까지');
    $check($code(fn () => $ref->link($b, $codeOf($d), true)) === 'ALREADY_LINKED', '같은 사람 두 번 안 됨');
    $check($code(fn () => $ref->link($b, $codeOf($b), true)) === 'SELF_INVITE', '내 코드 안 됨');
    $check($code(fn () => $ref->link($d, $codeOf($c), true)) === 'REFERRER_NEWER', '나보다 늦게 가입한 사람은 추천인이 될 수 없음');
    $check($code(fn () => $off->redeem($e2, $codeOf($b))) === 'REFERRER_NEWER', 'redeem도 늦게 가입한 추천인을 막음(돌려 묶기 방지)');
    // 코드로 1번을 먼저 채우면 redeem으로 다시 받지 못한다
    $ref->link($c, $codeOf($a), true); $cb = $bal($c);
    $check($rows($c)[0]['slot'] == 1 && $code(fn () => $ex->redeem($c, $codeOf($e2))) === 'ALREADY_REDEEMED' && $bal($c) === $cb, 'link로 1번을 채운 뒤 redeem은 거절, 포인트 그대로');
    $check($ex->invite($c)['redeemed'] === true, '초대 화면에도 받은 것으로 보임');
    // 서로 추천: d가 e2를 추천인으로(2번 자리 없이 1번), 그다음 e2가 d를 추천인으로 하려 하면 막힘
    $ref->link($d, $codeOf($e2), true);
    $check($code(fn () => $ref->link($e2, $codeOf($d), true)) !== 'OK', '서로 추천 안 됨');
    // 한도: 추천인 a는 지금 2명(b, c). 최대 2로 두면 셋째 회원은 막힘
    $tight = new Referrals($db, $ledger, $mk(['features' => ['referral2' => 1], 'invite' => ['max' => 2]]));
    $check($code(fn () => $tight->link($f, $codeOf($a), true)) === 'INVITE_FULL' && $ex->invite($a)['invited'] === 2, '추천인 한도(두 표를 합쳐 한 사람은 한 번)');
    $check($code(fn () => (new Extras($db, $ledger, $mk(['features' => ['talkinvite' => 1], 'invite' => ['max' => 2]])))->redeem($f, $codeOf($a))) === 'INVITE_FULL', 'redeem도 같은 한도');
    // 1번 자리가 kg_invites에만 있어도(0065를 되돌린 동안의 초대) 찬 것으로 본다
    $g = $user(); $db->run('INSERT INTO kg_invites (invitee_id, inviter_id) VALUES (?, ?)', [$g, $a]);
    $check($ref->link($g, $codeOf($d), true)['slot'] === 2, 'kg_invites에만 있는 가입 초대도 1번 자리로 봄');
    // 하루 적립 한도와 상관없이 추천인은 모두 받는다(invite처럼): 열 명이 붙으면 5,000P, 열 줄 모두 받은 것으로
    $hub = $user(); $hb = $bal($hub); $ms = []; for ($i = 0; $i < 10; $i++) $ms[] = $user();
    foreach ($ms as $m) $ref->link($m, $codeOf($hub), true);
    $check($bal($hub) === $hb + 5000 && (int) $db->one('SELECT COUNT(*) n FROM kg_referrals WHERE referrer_id = ? AND credited_ms IS NOT NULL', [$hub])['n'] === 10, '하루 한도에 잘리지 않음(10명 = 5,000P)');
    $daily = new Referrals($db, $ledger, $mk(['features' => ['referral2' => 1], 'referral' => ['perDay' => 2]]));
    $check($code(fn () => $daily->link($f, $codeOf($a), true)) === 'INVITE_FULL', '추천인 하루 한도');
    $slot1 = new Referrals($db, $ledger, $mk(['features' => ['referral2' => 1], 'referral' => ['slots' => 1]]));
    $check($code(fn () => $slot1->link($d, $codeOf($a), true)) === 'TWO_MAX', '관리자가 자리를 하나로 줄이면 2번은 안 됨');
    // 관리자 풀기: 줄은 남고 풀림, 자리는 다시 채우지 않음
    $boss = $users[0]; $admins = sys_get_temp_dir() . '/kg-ref-' . getmypid() . '.json';
    file_put_contents($admins, json_encode(['owner' => '@rf-' . $boss . ':test.invalid', 'admins' => (object) []]));
    $mall = new Mall($db, $cfg, new Stores($db, $cfg)); $mall->adminsFile = $admins;
    $check($code(fn () => $ref->adminRelease($b, $mall, ['user' => '@rf-' . $b . ':test.invalid', 'slot' => 2, 'reason' => 'x'])) !== 'OK', '관리자만 풀기');
    $ref->adminRelease($boss, $mall, ['user' => '@rf-' . $b . ':test.invalid', 'slot' => 2, 'reason' => '잘못 붙음']);
    $check($rows($b)[1]['released_ms'] !== null && $code(fn () => $ref->link($b, $codeOf($e2), true)) === 'TWO_MAX', '풀어도 줄은 남고 자리는 다시 안 참');
    $list = $ref->adminList($boss, $mall, '@rf-' . $b . ':test.invalid');
    $check(count($list['referrers']) === 2 && $list['referrers'][1]['released'] === true && $db->one("SELECT 1 FROM kg_admin_audit WHERE action = 'referral.release'") !== null, '관리자 목록과 기록');
    // 탈퇴: 추천인 둘을 가진 b가 탈퇴해도 실패하지 않고, 두 줄 모두 서로 다른 새 번호·풀림. a의 추천 수는 그대로
    $before = (int) $db->one('SELECT COUNT(*) n FROM kg_referrals WHERE referrer_id = ?', [$a])['n'];
    (new Withdraw($db))->run($b, ['confirm' => '탈퇴']);
    $gone = $db->all('SELECT member_id, released_ms FROM kg_referrals WHERE referrer_id IN (?, ?) AND member_id NOT IN (?, ?)', [$a, $d, $c, $g]);
    $check(!$rows($b) && count(array_unique(array_column($gone, 'member_id'))) === count($gone) && !array_filter(array_column($gone, 'member_id'), fn ($x) => $x[14] === '1') && !in_array(null, array_column($gone, 'released_ms'), true)
        && (int) $db->one('SELECT COUNT(*) n FROM kg_referrals WHERE referrer_id = ?', [$a])['n'] === $before, '탈퇴: 줄 유지, 줄마다 새 번호, 한도 그대로');
    // 초대로 붙은 회원(1번 자리, kg_invites에도 있음)이 탈퇴해도 초대한 사람의 수는 그대로, 두 표의 번호가 같다
    $h2 = $user(); $ex->redeem($h2, $codeOf($hub)); $ref->link($h2, $codeOf($a), true); $cnt = $ex->invite($hub)['invited'];
    (new Withdraw($db))->run($h2, ['confirm' => '탈퇴']);
    $check($ex->invite($hub)['invited'] === $cnt && !$db->one('SELECT 1 FROM kg_invites WHERE invitee_id = ?', [$h2])
        && $db->one('SELECT 1 FROM kg_invites i JOIN kg_referrals r ON r.member_id = i.invitee_id AND r.slot = 1 WHERE i.inviter_id = ? AND r.referrer_id = ?', [$hub, $hub]) !== null, '초대받은 사람이 탈퇴해도 한 명으로 셈(2번 자리도 있어도 실패 없음)');
    // 추천인이 탈퇴하면 그 쪽 번호도 바뀐다
    (new Withdraw($db))->run($e2, ['confirm' => '탈퇴']);
    $check(!$db->one('SELECT 1 FROM kg_referrals WHERE referrer_id = ? OR member_id = ?', [$e2, $e2]), '추천인 쪽 번호도 바뀜');
} finally {
    foreach ($users as $u) { $db->run('DELETE FROM kg_referrals WHERE member_id = ? OR referrer_id = ?', [$u, $u]); $db->run('DELETE FROM kg_invites WHERE invitee_id = ? OR inviter_id = ?', [$u, $u]); $db->run('DELETE FROM kg_matrix_accounts WHERE user_id = ?', [$u]); }
    $db->run("DELETE FROM kg_admin_audit WHERE action = 'referral.release'"); @unlink($admins ?? '');
}
echo "referrals: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
