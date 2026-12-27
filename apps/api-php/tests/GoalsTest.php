<?php
declare(strict_types=1);
// --unit: DB·네트워크 없이. 기본 실행: run-api.sh의 폐기용 DB만 사용한다.
require __DIR__ . '/../src/autoload.php';

use Kkb\{App, Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Coupons\KgCouponClient;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\{Admin, Game, Goals, Withdraw};

$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['goals' => 1], 'rateLimitPerMinute' => 10000]));
// 별도 PHP 프로세스 두 개로 실제 DB 잠금·유일 키를 검사한다.
if (($argv[1] ?? '') === '--race') {
    $db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
    $ledger = new Ledger($db, $cfg); $goals = new Goals($db, $cfg, $ledger);
    try {
        $db->tx(function () use ($argv, $ledger, $goals) {
            $ledger->lockWallet($argv[2]);
            match ($argv[3]) {
                'daily' => $goals->claimDaily($argv[2], []),
                'team' => $goals->claimTeam($argv[2], []),
                'join' => $goals->join($argv[2], ['code' => $argv[4]]),
                'clip' => $goals->clip($argv[2], ['itemId' => $argv[4]]),
            };
        }); echo 'OK';
    } catch (ApiError $e) { echo $e->codeName; }
    exit;
}

$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$error = function (callable $fn, string $code) use ($check): void {
    try { $fn(); $check(false, $code); } catch (ApiError $e) { $check($e->codeName === $code, $code); }
};
$ms = fn (string $iso) => (int) (new DateTimeImmutable($iso))->format('Uv');
$sun = $ms('2026-12-20T23:59:59.999+09:00'); $mon = $sun + 1;
$check(Goals::period($sun)['week'] === '2026-12-14' && Goals::period($mon)['week'] === '2026-12-21', 'KST 월요일 주간 경계');
$check(Goals::period($mon)['start'] === $mon && Goals::period($mon)['weekEnd'] === $mon + 7 * Goals::DAY, 'UTC 저장 구간');
$check(Goals::period($ms('2027-01-01T00:00:00+09:00'))['week'] === '2026-12-28', '연도 경계');
for ($i = 0; $i < 366; $i++) {
    $at = $mon + $i * Goals::DAY; $tasks = Goals::todayTasks($at);
    $check(count($tasks) === 4 && count(array_unique($tasks)) === 4 && !array_diff($tasks, array_keys(Goals::TASKS)), '서버 후보 6개에서 4개');
    $check($tasks === Goals::todayTasks($at + Goals::DAY - 1), '같은 KST 날짜는 같은 목표');
}
$check(Goals::todayTasks($sun) !== Goals::todayTasks($mon), '자정에 목표 변경');
foreach (['games', 'checkins'] as $metric) {
    $r = Goals::rule($metric); $cap = $r['perMemberCap'];
    $check(!Goals::progress([100000, 0], $r)['complete'], '한 명 독점 차단');
    $check(!Goals::progress([$cap, $cap - 1], $r)['complete'], '목표 직전');
    $check(Goals::progress([$cap, $cap], $r)['complete'], '두 명 목표 달성');
    $check(Goals::progress([-1, 0], $r)['sum'] === 0, '음수 기여 제외');
}
foreach (['steps', null, [], 3] as $metric) $error(fn () => Goals::rule($metric), 'BAD_METRIC');
$fake = (new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
$g = new Goals($fake, $cfg, new Ledger($fake, $cfg));
$off = new Goals($fake, Config::defaults(), new Ledger($fake, Config::defaults()));
$error(fn () => $off->daily('u'), 'FEATURE_OFF');
$error(fn () => $off->create('u', ['metric' => 'games']), 'FEATURE_OFF');
$check(Config::defaults()->get('features.goals') === 0 && isset(Admin::FEATURES['features.goals']), '기본 꺼짐과 관리 스위치');
foreach (['points', 'target', 'userId', 'contribution', 'nickname'] as $key) $error(fn () => $g->create('u', ['metric' => 'games', $key => 1]), 'UNKNOWN_FIELD');
foreach (['', '123', 'AAAAAAAAA', [], null, 'OOOOOOOO', 'ABCDEFG!'] as $code) $error(fn () => $g->join('u', ['code' => $code]), 'BAD_CODE');
foreach ([null, '', [], '../item', str_repeat('a', 25)] as $id) $error(fn () => $g->clip('u', ['itemId' => $id]), 'BAD_ITEM');
foreach (['kg_goal_members', 'kg_goal_claims', 'kg_goal_clips'] as $t) $check((Withdraw::WIPE[$t] ?? '') === 'user_id', '탈퇴 표 등록');
echo "goals unit: $pass passed, $fail failed\n";
if (($argv[1] ?? '') === '--unit') exit($fail ? 1 : 0);
if (!getenv('KG_DB_DSN')) { echo "SKIP: KG_DB_DSN 없음. DB 시험은 실행하지 않았습니다.\n"; exit(2); }

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
// MariaDB 10.6·10.11에서 각각 실행한다. 다시 실행해도 같은 구조여야 한다.
for ($i = 0; $i < 2; $i++) $db->pdo->exec(file_get_contents(__DIR__ . '/../../../db/mariadb/0032_goals.sql'));
$origin = 'https://example.invalid'; $auth = new GuestCookieAuth($db, bin2hex(random_bytes(24)), $origin);
$app = new App($db, $auth, new KgCouponClient($db, 3), false, $cfg);
$disabled = new App($db, $auth, new KgCouponClient($db, 3), false, Config::defaults());
$users = [];
$guest = function () use ($auth, $origin, &$users): array {
    [$id, $cookie] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], ''));
    return $users[] = ['id' => $id, 'cookie' => explode(';', $cookie)[0]];
};
$req = function (array $u, string $method, string $path, array $body = [], ?string $key = null, ?App $target = null) use ($app, $origin): array {
    return ($target ?? $app)->handle(new Request($method, '/v1/goals/' . $path, ['origin' => $origin, 'cookie' => $u['cookie'], 'x-test-ip' => $u['id'], 'idempotency-key' => $key ?? bin2hex(random_bytes(12))], json_encode($body ?: new stdClass())));
};
$race = function (array $jobs) use ($check): array {
    if (!function_exists('proc_open')) throw new RuntimeException('동시 DB 시험에는 proc_open이 필요합니다');
    $children = [];
    foreach ($jobs as $job) {
        $pipes = []; $proc = proc_open([PHP_BINARY, __FILE__, '--race', ...$job], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        if (!is_resource($proc)) throw new RuntimeException('동시 시험 프로세스 시작 실패');
        fclose($pipes[0]); $children[] = [$proc, $pipes];
    }
    $out = [];
    foreach ($children as [$proc, $pipes]) {
        $out[] = stream_get_contents($pipes[1]); $err = stream_get_contents($pipes[2]); fclose($pipes[1]); fclose($pipes[2]);
        $check(proc_close($proc) === 0 && $err === '', '동시 요청 프로세스 정상 종료');
    }
    sort($out); return $out;
};
$me = $guest(); $you = $guest(); $zero = $guest();
$now = $db->nowMs(); $p = Goals::period($now); $at = Db::msToDt($now);
$seedGames = function (string $uid, int $n, string $status = 'DONE', ?int $time = null, string $kind = 'memory') use ($db): void {
    $at = Db::msToDt($time ?? $db->nowMs());
    for ($i = 0; $i < $n; $i++) $db->run('INSERT INTO kg_minigame_sessions (id,user_id,kind,state_json,status,started_at,finished_at) VALUES (?,?,?,?,?,?,?)', [Game::uuid(), $uid, $kind, '{}', $status, $at, $at]);
};
$seedDay = function (string $uid) use ($db, $seedGames, $p, $at): void {
    $seedGames($uid, 3); $seedGames($uid, 1, 'DONE', null, 'quiz');
    foreach (["attendance:{$p['day']}", 'video:done:goals-test'] as $key) $db->run('INSERT INTO kg_reward_ledger (user_id,amount,reason,source_key,policy_version,balance_after,created_at) VALUES (?,1,?,?,?,0,?)', [$uid, '목표 시험 활동', $key, 'test', $at]);
    $db->run('INSERT INTO kg_mission_claims (user_id,mission_id,period_key) VALUES (?,\'stamp\',?)', [$uid, $p['day']]);
    $db->run('INSERT INTO kg_live_entries (round_id,user_id,created_at) VALUES (?,?,?)', [substr(bin2hex(random_bytes(8)), 0, 12), $uid, $at]);
};

$check($req($me, 'GET', 'daily', [], null, $disabled)[1]['code'] === 'FEATURE_OFF', '꺼진 GET 차단');
$check($req($me, 'POST', 'team/create', ['metric' => 'games'], null, $disabled)[1]['code'] === 'FEATURE_OFF', '꺼진 POST 차단');
$check($app->handle(new Request('GET', '/v1/goals/daily', [], ''))[0] === 401, '인증 필요');
$check($req($me, 'POST', 'daily/claim', [], '')[1]['code'] === 'IDEMPOTENCY_KEY_REQUIRED', '멱등 키 필수');
$check($req($me, 'POST', 'daily/claim')[1]['code'] === 'NOT_DONE', '활동 없는 보상 차단');
$seedGames($me['id'], 5, 'EXPIRED'); $seedGames($me['id'], 5, 'ACTIVE');
$seedGames($me['id'], 5, 'DONE', $p['start'] - 1);
$seedDay($me['id']);
$check($req($me, 'GET', 'daily')[1]['complete'] === true, '기존 활동 6종으로 목표 달성');
$check($req($you, 'GET', 'daily')[1]['complete'] === false, '다른 회원 활동 제외');
$key = bin2hex(random_bytes(12)); $paid = $req($me, 'POST', 'daily/claim', [], $key);
$check($paid[1]['credited'] === 300 && $req($me, 'POST', 'daily/claim', [], $key) === $paid, '300P와 같은 키 재시도');
$check($req($me, 'POST', 'daily/claim')[1]['code'] === 'ALREADY_CLAIMED', '다른 키 중복 방지');
$check($req($me, 'POST', 'daily/claim', ['points' => 999], $key)[1]['code'] === 'IDEMPOTENCY_CONFLICT', '같은 키 다른 본문 충돌');
$seedDay($you['id']);
$db->run("INSERT INTO kg_daily_reward_counters (user_id,kst_date,counter,value) VALUES (?,?,'earn_total',49900)", [$you['id'], $p['day']]);
$check($req($you, 'POST', 'daily/claim')[1]['code'] === 'DAILY_CAP', '부분 지급 대신 상한 차단');
$check(!$db->one('SELECT 1 FROM kg_goal_claims WHERE user_id = ?', [$you['id']]) && !$db->one("SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'goals:%'", [$you['id']]), '상한 오류 지급·원장 롤백');
$db->run("DELETE FROM kg_daily_reward_counters WHERE user_id = ? AND counter = 'earn_total'", [$you['id']]);
$check($race([[$you['id'], 'daily'], [$you['id'], 'daily']]) === ['ALREADY_CLAIMED', 'OK'], '동시 하루 보상 한 번');

$made = $req($me, 'POST', 'team/create', ['metric' => 'games']); $code = $made[1]['team']['code'];
$check((bool) preg_match('/^[A-Z2-9]{8}$/D', $code), '8자 코드');
$check($req($me, 'POST', 'team/create', ['metric' => 'checkins'])[1]['code'] === 'TEAM_ACTIVE', '진행 팀 하나');
$check($req($you, 'POST', 'team/join', ['code' => strtolower($code)])[0] === 200, '코드로 참여');
$check($req($zero, 'POST', 'team/join', ['code' => $code])[0] === 200, '기여 없는 회원 참여');
$tid = $db->one('SELECT id FROM kg_goal_teams WHERE code = ?', [$code])['id'];
$db->run('UPDATE kg_goal_members SET joined_at = ? WHERE team_id = ?', [Db::msToDt($now - 60000), $tid]);
$seedGames($me['id'], 100);
$check($req($me, 'POST', 'team/claim')[1]['code'] === 'NOT_DONE', '개인 상한으로 독점 달성 차단');
$seedGames($you['id'], 30);
$view = $req($you, 'GET', 'team')[1]['team'];
$check($view['complete'] && $view['sum'] === 60 && $view['contributors'] === 2, '팀 합산과 개인 30판 상한');
$check(array_keys($view['members'][0]) === ['nickname', 'contribution'] && !str_contains(json_encode($view), $me['id']), '닉네임·기여만 응답');
$check($req($zero, 'POST', 'team/claim')[1]['code'] === 'NOT_DONE', '무기여 보상 차단');
$check($race([[$me['id'], 'team'], [$me['id'], 'team']]) === ['ALREADY_CLAIMED', 'OK'], '동시 주간 보상 한 번');
$check($req($you, 'POST', 'team/leave')[0] === 200, '완성 뒤 나가기');
$check($req($you, 'POST', 'team/create', ['metric' => 'games'])[0] === 200 && $req($you, 'GET', 'team')[1]['canClaim'], '새 팀에서도 이전 완성 팀 보상 버튼');
$check($req($you, 'POST', 'team/claim')[1]['credited'] === 500, '완성 뒤 팀을 바꿔도 미수령 기여 보상');
$check($req($zero, 'POST', 'team/leave')[0] === 200, '나가기');
$check($req($you, 'POST', 'team/claim')[1]['code'] === 'ALREADY_CLAIMED', '팀 바꿔도 주간 한 번');
$check((int) $db->one("SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'goals:%'", [$me['id']])['n'] === 2, '하루·주간 서로 다른 유일 키');

$full = $guest(); $fullCode = $req($full, 'POST', 'team/create', ['metric' => 'checkins'])[1]['team']['code'];
for ($i = 0; $i < 8; $i++) { $u = $guest(); $check($req($u, 'POST', 'team/join', ['code' => $fullCode])[0] === 200, '팀원 추가'); }
$a = $guest(); $b = $guest();
$check($race([[$a['id'], 'join', $fullCode], [$b['id'], 'join', $fullCode]]) === ['OK', 'TEAM_FULL'], '동시 마지막 자리 10명 상한');
$one = $guest(); $two = $guest(); $both = $guest();
$code1 = $req($one, 'POST', 'team/create', ['metric' => 'checkins'])[1]['team']['code'];
$code2 = $req($two, 'POST', 'team/create', ['metric' => 'games'])[1]['team']['code'];
$check($race([[$both['id'], 'join', $code1], [$both['id'], 'join', $code2]]) === ['OK', 'TEAM_ACTIVE'], '한 회원 동시 두 팀 가입 차단');
$db->run('UPDATE kg_goal_members m JOIN kg_goal_teams t ON t.id = m.team_id SET m.joined_at = ? WHERE t.code = ?', [Db::msToDt($p['weekStart']), $code1]);
$db->run('INSERT INTO kg_reward_ledger (user_id,amount,reason,source_key,policy_version,balance_after,created_at) VALUES (?,1,?,?,?,0,?)', [$one['id'], '출석 시험', "attendance:{$p['day']}", 'test', Db::msToDt($db->nowMs())]);
$check($req($one, 'GET', 'team')[1]['team']['myContribution'] === 1, '주간 출석 원장 직접 집계');
$check($req($one, 'POST', 'team/claim')[1]['code'] === 'NOT_DONE', '출석 한 사람 보상 차단');
$helper = $guest();
$check($req($helper, 'POST', 'team/join', ['code' => $code2])[0] === 200, '두 번째 게임 팀 참여');
$db->run('UPDATE kg_goal_members m JOIN kg_goal_teams t ON t.id = m.team_id SET m.joined_at = ? WHERE t.code = ?', [Db::msToDt($now - 60000), $code2]);
$seedGames($two['id'], 30); $seedGames($helper['id'], 30);
$check($req($two, 'POST', 'team/leave')[0] === 200, '달성 뒤 첫 수령 전에 나가기');
$check($req($two, 'GET', 'team')[1]['canClaim'] && $req($helper, 'GET', 'team')[1]['canClaim'], '첫 수령 전 나가도 두 사람 자격 보존');
$check($race([[$two['id'], 'team'], [$helper['id'], 'team']]) === ['OK', 'OK'], '서로 다른 팀원 동시 수령');
$limited = $guest();
for ($i = 0; $i < 5; $i++) $check($req($limited, 'POST', 'team/join', ['code' => 'ZZZZZZZZ'])[0] === 404, '실패 코드도 횟수 기록');
$check($req($limited, 'POST', 'team/join', ['code' => 'ZZZZZZZZ'])[0] === 429, '코드 대입 속도 제한');
$oldCode = $req($zero, 'POST', 'team/create', ['metric' => 'games'])[1]['team']['code'];
$db->run('UPDATE kg_goal_teams SET week_start = ? WHERE code = ?', [Db::kstDay($p['weekStart'] - 7 * Goals::DAY), $oldCode]);
$check($req($zero, 'GET', 'team')[1]['team'] === null, '지난주 팀 숨김');
$check($req($zero, 'POST', 'team/create', ['metric' => 'games'])[0] === 200, '주 변경 뒤 새 팀');

$sid = 'gl' . bin2hex(random_bytes(5));
$db->run("INSERT INTO kg_stores (id,owner_id,name,type,status) VALUES (?,?,'목표 시험 매장','cafe','APPROVED')", [$sid, Admin::OWNER]);
for ($i = 0; $i < 22; $i++) $db->run('INSERT INTO kg_store_items (id,store_id,name,price) VALUES (?,?,?,1000)', ["$sid-$i", $sid, "상품$i"]);
for ($i = 0; $i < 19; $i++) $check($req($me, 'POST', 'clips', ['itemId' => "$sid-$i"])[0] === 200, '상품 담기');
$check($race([[$me['id'], 'clip', "$sid-19"], [$me['id'], 'clip', "$sid-20"]]) === ['CLIP_LIMIT', 'OK'], '동시 20개 제한');
$check($req($me, 'POST', 'clips', ['itemId' => "$sid-21"])[1]['code'] === 'CLIP_LIMIT', '21개 차단');
$check($req($me, 'POST', 'clips', ['itemId' => "$sid-0"])[0] === 200, '가득 찬 상태에서 같은 상품 기간 갱신');
$check(count($req($you, 'GET', 'clips')[1]['rows']) === 0, '다른 회원 담은 상품 비공개');
$expiry = Db::dtToMs($db->one('SELECT expires_at FROM kg_goal_clips WHERE user_id = ? AND item_id = ?', [$me['id'], "$sid-0"])['expires_at']);
$check(abs($expiry - $db->nowMs() - 7 * Goals::DAY) < 10000, '정확히 7일 보관');
$db->run('UPDATE kg_goal_clips SET expires_at = ? WHERE user_id = ?', [Db::msToDt($db->nowMs()), $me['id']]);
$check($req($me, 'GET', 'clips')[1]['rows'] === [], '만료 경계 포함 제외');
$check($req($me, 'POST', 'clips', ['itemId' => "$sid-21"])[0] === 200, '만료 정리 후 새 담기');
$db->run("UPDATE kg_stores SET status = 'PENDING' WHERE id = ?", [$sid]);
$check($req($me, 'GET', 'clips')[1]['rows'] === [] && $req($me, 'POST', 'clips', ['itemId' => "$sid-1"])[0] === 404, '미승인 매장 숨김·담기 차단');
$db->run("UPDATE kg_stores SET status = 'APPROVED' WHERE id = ?", [$sid]);
$req($me, 'POST', 'clips/remove', ['itemId' => "$sid-21"]);
$req($me, 'POST', 'clips', ['itemId' => "$sid-1"]);
$check($req($me, 'POST', 'clips/remove', ['itemId' => "$sid-1"])[1]['rows'] === [], '담은 상품 제거');
$req($me, 'POST', 'clips', ['itemId' => "$sid-2"]);
$db->run('DELETE FROM kg_store_items WHERE id = ?', ["$sid-2"]);
$check($req($me, 'GET', 'clips')[1]['rows'] === [], '삭제된 상품 숨김');

$req($me, 'POST', 'clips', ['itemId' => "$sid-3"]);
$req($you, 'POST', 'clips', ['itemId' => "$sid-4"]);
$db->tx(fn () => $app->link->mergeInto($me['id'], $you['id'], '목표 시험 계정 합침'));
$check(!$db->one('SELECT 1 FROM kg_goal_members WHERE user_id = ?', [$me['id']]), '합친 옛 계정 팀 정리');
$check(!$db->one('SELECT 1 FROM kg_goal_claims WHERE user_id = ?', [$me['id']]), '합친 옛 계정 지급 이력 이동');
$check($req($you, 'POST', 'daily/claim')[1]['code'] === 'ALREADY_CLAIMED' && $req($you, 'POST', 'team/claim')[1]['code'] === 'ALREADY_CLAIMED', '합쳐도 중복 보상 차단');
$check(count($req($you, 'GET', 'clips')[1]['rows']) === 2, '계정 합치기 상품 이동');
$check($req($me, 'GET', 'daily')[0] === 401, '합친 옛 쿠키 무효');
$withdraw = $app->handle(new Request('POST', '/v1/me/withdraw', ['origin' => $origin, 'cookie' => $you['cookie']], json_encode(['confirm' => '탈퇴'])));
$check($withdraw[0] === 200, '목표 회원 탈퇴');
foreach (['kg_goal_members', 'kg_goal_claims', 'kg_goal_clips'] as $t) $check(!$db->one("SELECT 1 FROM $t WHERE user_id IN (?,?)", [$me['id'], $you['id']]), '탈퇴 시 목표 개인정보 삭제');
foreach ($users as $u) {
    foreach (['kg_goal_members', 'kg_goal_claims', 'kg_goal_clips'] as $t) $db->run("DELETE FROM $t WHERE user_id = ?", [$u['id']]);
}
$db->run('DELETE t FROM kg_goal_teams t LEFT JOIN kg_goal_members m ON m.team_id = t.id WHERE m.team_id IS NULL');
$db->run('DELETE FROM kg_store_items WHERE store_id = ?', [$sid]); $db->run('DELETE FROM kg_stores WHERE id = ?', [$sid]);
echo "goals total: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
