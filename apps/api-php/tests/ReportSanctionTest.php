<?php
declare(strict_types=1);
// --unit은 가짜 PDO만 사용한다. 기본 실행은 run-api.sh의 폐기용 DB가 필요하다.
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\Request;
use Kkb\Ledger;
use Kkb\Services\Admin;
use Kkb\Services\ReportSanctions;
use Kkb\Services\Social;

$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void {
    if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; }
};

final class ReportTestStatement extends PDOStatement
{
    public function __construct() {}
    public function execute(?array $params = null): bool { return true; }
    public function fetch(int $mode = PDO::FETCH_DEFAULT, int $cursorOrientation = PDO::FETCH_ORI_NEXT, int $cursorOffset = 0): mixed { return ['s' => 7]; }
}
final class ReportTestPdo extends PDO
{
    public int $queries = 0;
    public function __construct(public int $errno) {}
    public function prepare(string $query, array $options = []): PDOStatement|false
    {
        $this->queries++;
        if (str_contains($query, 'FROM kg_gifts')) return new ReportTestStatement();
        $e = new PDOException('시험 DB 오류'); $e->errorInfo = ['42S02', $this->errno, '시험']; throw $e;
    }
}
foreach ([1146, 1054, 1142, 2006] as $errno) {
    $fake = (new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
    $pdo = new ReportTestPdo($errno);
    (new ReflectionProperty(Db::class, 'pdo'))->setValue($fake, $pdo);
    $thrown = false;
    try { (new ReportSanctions($fake))->assertAllowed('test-user'); } catch (PDOException) { $thrown = true; }
    $check($thrown === ($errno !== 1146) && $pdo->queries === 1, "제재 조회 1회·오류 $errno 처리");
    $social = new Social($fake, new Ledger($fake, Config::defaults()));
    $sum = new ReflectionMethod(Social::class, 'sum');
    $thrown = false; $result = null;
    try { $result = $sum->invoke($social, 'from_user', 'test-user', 1800000000000); } catch (PDOException) { $thrown = true; }
    $check($errno === 1146 ? $result === 7 && !$thrown : $thrown, "선물 합산 오류 $errno 처리");
}
$relay = new Kkb\Services\TalkRelay('https://example.invalid/talk-admin.php', str_repeat('k', 32)); $seen = [];
$relay->fetch = function ($url, $headers, $body) use (&$seen) { $seen = [$headers, $body]; return [200, ['server' => []]]; };
$check($relay->call('redact', ['roomId' => '!a:x', 'eventId' => '$e']) === ['server' => []] && json_decode($seen[1], true)['action'] === 'redact', '톡 관리 요청 모양');
[$time, $nonce, $sign] = array_map(fn ($h) => explode(': ', $h)[1], array_slice($seen[0], 1));
$check(hash_equals(hash_hmac('sha256', "$time\n$nonce\n{$seen[1]}", str_repeat('k', 32)), $sign), '톡 관리 서명');
$code = function (callable $f) { try { $f(); return ''; } catch (Kkb\Http\ApiError $e) { return $e->status . $e->codeName; } };
$check($code(fn () => $relay->call('block-room', [])) === '422BAD_TALK', '빈 방 번호 거절');
$relay->fetch = fn () => [0, null];
$check($code(fn () => $relay->call('status')) === '502TALK_FAIL', '톡 서버 연결 실패');
$check(str_starts_with($code(fn () => (new Kkb\Services\TalkRelay('http://evil.invalid/', str_repeat('k', 32)))->call('status')), '404'), 'https가 아니면 꺼짐');
echo "report-sanction unit: $pass passed, $fail failed\n";
if (($argv[1] ?? '') === '--unit') exit($fail ? 1 : 0);
if (!getenv('KG_DB_DSN')) { echo "SKIP: KG_DB_DSN 없음. DB 통합 시험을 실행하지 않았습니다.\n"; exit(2); }

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$origin = 'https://example.invalid';
$auth = new GuestCookieAuth($db, bin2hex(random_bytes(24)), $origin);
$cfg = Config::defaults();
$app = new App($db, $auth, new KgCouponClient($db, 3), false, $cfg);
$ledger = new Ledger($db, $cfg);
$users = [];
for ($i = 0; $i < 4; $i++) {
    [$uid, $cookie] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], ''));
    $db->tx(fn () => $ledger->credit($uid, 1000, '시험', 'admin:report-seed'));
    $users[] = ['id' => $uid, 'cookie' => explode(';', $cookie)[0]];
}
[$a, $b, $c, $d] = $users;
$req = function (?array $u, string $method, string $path, array $body = [], ?string $key = null) use ($app, $origin): array {
    return $app->handle(new Request($method, $path, ['origin' => $origin, 'cookie' => $u['cookie'] ?? '', 'idempotency-key' => $key ?? bin2hex(random_bytes(12))], json_encode($body ?: new stdClass())));
};
$admin = $app->admin;
$admin->user = 'review-test'; $password = bin2hex(random_bytes(16));
$admin->passHash = password_hash($password, PASSWORD_DEFAULT);
$admin->secret = bin2hex(random_bytes(24));
$admin->totpSecret = strtoupper(bin2hex(random_bytes(16))); // 아래에서 유효한 base32 문자로 바꾼다.
$admin->totpSecret = strtr($admin->totpSecret, '0189', 'ABCD');
[$status, , $headers] = $app->handle(new Request('POST', '/v1/admin/login', ['x-kg-admin' => '1'], json_encode(['user' => $admin->user, 'password' => $password, 'otp' => Admin::totp($admin->totpSecret, intdiv(time(), 30))])));
$check($status === 200, '관리자 기존 로그인');
$adminCookie = explode(';', $headers['Set-Cookie'])[0];
$adm = function (string $method, string $path, array $body = [], ?string $key = null, array $query = []) use ($app, $adminCookie): array {
    return $app->handle(new Request($method, '/v1/admin/' . $path, ['cookie' => $adminCookie, 'x-kg-admin' => '1'] + ($key === null ? [] : ['idempotency-key' => $key]), json_encode($body ?: new stdClass()), $query));
};
$target = 'post-' . bin2hex(random_bytes(8));
$body = ['kind' => 'post', 'targetId' => $target, 'reason' => 'spam', 'detail' => "가\x00나\n다\u{0085}라"];
$check($req(null, 'POST', '/v1/reports', $body)[0] === 401, '신고 로그인 필요');
$check($app->handle(new Request('POST', '/v1/reports', ['origin' => $origin, 'cookie' => $a['cookie']], json_encode($body ?: new stdClass())))[1]['code'] === 'IDEMPOTENCY_KEY_REQUIRED', '회원 신고 멱등키 필요');
foreach (['reports', 'sanctions'] as $path) $check($req($a, 'GET', '/v1/admin/' . $path)[0] === 401, '회원은 관리자 목록 불가');
$check($app->handle(new Request('POST', '/v1/admin/users/' . $a['id'] . '/sanction', ['cookie' => $adminCookie], '{}'))[0] === 403, 'X-KG-Admin 필요');
$key = bin2hex(random_bytes(12));
$first = $req($a, 'POST', '/v1/reports', $body, $key);
$check($first[0] === 200 && $first[1]['accepted'] === 1 && !isset($first[1]['userId']), '신고 접수·신고자 비공개');
$check($req($a, 'POST', '/v1/reports', $body, $key) === $first, '신고 멱등 재시도');
$check($req($a, 'POST', '/v1/reports', $body)[1]['accepted'] === 0, '새 키 같은 대상 중복 0건');
$check($req($a, 'POST', '/v1/reports', array_replace($body, ['targetId' => $target . '-new']), $key)[0] === 409, '같은 키 다른 신고 거절');
$req($b, 'POST', '/v1/reports', array_replace($body, ['reason' => 'abuse']));
$rows = $adm('GET', 'reports')[1]['rows'];
$group = array_values(array_filter($rows, fn ($r) => $r['targetId'] === $target));
$check(count($group) === 1 && $group[0]['count'] === 2 && $group[0]['detail'] === '가나다라', '대상별 한 줄·사유·제어문자 제거');
$check(array_keys($group[0]) === ['id', 'kind', 'targetId', 'reason', 'count', 'detail', 'status', 'createdAt'], '관리자 필드 계약·신고자 미노출');
$id = $group[0]['id'];
foreach (['kind' => 'invalid', 'reason' => 'fraud', 'detail' => str_repeat('가', 301), 'targetId' => ''] as $field => $value) {
    $check($req($c, 'POST', '/v1/reports', array_replace($body, [$field => $value]))[0] === 422, '입력 검사 ' . $field);
}
for ($i = 1; $i < 20; $i++) $check($req($a, 'POST', '/v1/reports', array_replace($body, ['targetId' => "$target-$i"]))[0] === 200, '하루 20건 이내');
$check($req($a, 'POST', '/v1/reports', array_replace($body, ['targetId' => "$target-over"]))[1]['code'] === 'REPORT_LIMIT', '21번째 신고 제한');
$check($req($a, 'POST', '/v1/reports', $body)[1]['accepted'] === 0, '한도 이후 중복도 조용히 0건');
$check(!$db->one('SELECT id FROM kg_community_reports WHERE target_id = ?', ["$target-over"]), '한도 초과 새 대상 롤백');
$db->run('UPDATE kg_community_reports SET kst_date = ? WHERE user_id = ?', [Db::kstDay($db->nowMs() - 86400000), $a['id']]);
$check($req($a, 'POST', '/v1/reports', array_replace($body, ['targetId' => "$target-next-day"]))[0] === 200, '한국 날짜 일일 한도 초기화');
$key = bin2hex(random_bytes(12));
$acted = $adm('POST', "reports/$id/hide", ['memo' => '확인'], $key);
$check($acted[0] === 200 && $acted[1]['status'] === 'hidden', '열린 신고 숨김');
$hiddenRows = array_values(array_filter($adm('GET', 'reports', [], null, ['status' => 'hidden'])[1]['rows'], fn ($r) => $r['targetId'] === $target));
$check(count($hiddenRows) === 1 && $hiddenRows[0]['count'] === 2, '같은 대상의 열린 신고를 함께 처리');
$check($adm('POST', "reports/$id/hide", ['memo' => '확인'], $key) === $acted, '관리자 키 재시도');
$check($adm('POST', "reports/$id/dismiss", ['memo' => '다시'])[0] === 409, '처리된 신고 409');
$check($req($c, 'POST', '/v1/reports', $body)[1]['accepted'] === 1, '다른 회원의 새 신고는 처리 전으로 접수');
$check($adm('POST', "reports/$id/action", [])[0] === 409, '새 신고가 와도 과거 처리 ID는 409');
$check($adm('GET', 'reports', [], null, ['status' => 'wrong'])[0] === 422, '상태 허용 목록');
foreach (['action' => 'actioned', 'dismiss' => 'dismissed'] as $action => $state) {
    $t = "$target-$action";
    $req($c, 'POST', '/v1/reports', array_replace($body, ['targetId' => $t]));
    $rid = $db->one('SELECT id FROM kg_community_reports WHERE target_id = ?', [$t])['id'];
    $check($adm('POST', "reports/$rid/$action", ['memo' => ''])[1]['status'] === $state, '관리자 처리 ' . $action);
    $check($adm('POST', "reports/$rid/hide", [])[0] === 409, '처리 후 전환 차단');
}
$sanction = fn (string $uid, string $kind, int $days = 1) => $adm('POST', 'users/' . rawurlencode($uid) . '/sanction', ['kind' => $kind, 'days' => $days, 'reason' => '시험 사유']);
$check($sanction('@missing:example.invalid', 'suspend')[0] === 404, '없는 Matrix 회원');
$check($sanction('missing', 'suspend')[0] === 404, '없는 kg 회원');
foreach (['warn', 'mute'] as $kind) {
    $r = $sanction($b['id'], $kind);
    $check($r[0] === 200 && $req($b, 'GET', '/v1/rewards/summary')[0] === 200, "$kind 기록은 쇼핑 차단 없음");
}
$mxid = '@test-' . bin2hex(random_bytes(6)) . ':example.invalid';
$db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mxid, $b['id']]);
$suspended = $sanction($mxid, 'suspend', 3);
$sid = $suspended[1]['id'];
$blocked = $req($b, 'GET', '/v1/rewards/summary');
$check($suspended[0] === 200 && $suspended[1]['userId'] === $b['id'] && $blocked[0] === 403 && $blocked[1]['code'] === 'SUSPENDED'
    && str_contains($blocked[1]['message'], '시험 사유') && str_contains($blocked[1]['message'], '끝나는 날:'), 'Matrix 회원 제재·사유·기한');
$check($req($b, 'POST', '/v1/reports', $body)[1]['code'] === 'SUSPENDED', '쓰기 요청도 차단');
$check($req($a, 'GET', '/v1/rewards/summary')[0] === 200, '다른 회원 사용 가능');
$app->matrix->url = 'https://example.invalid'; $app->matrix->serverName = 'example.invalid';
$app->matrix->fetch = fn ($url) => [200, ['sub' => $mxid]];
$check($req($d, 'POST', '/v1/auth/matrix', ['accessToken' => 'test-token'])[1]['code'] === 'SUSPENDED', '정지 계정으로 Matrix 로그인·합치기 차단');
$db->run('UPDATE kg_sanctions SET until_at = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND WHERE id = ?', [$sid]);
$check($req($b, 'GET', '/v1/rewards/summary')[0] === 200, '기한 지나면 같은 앱·쿠키로 즉시 복구');
$active = $adm('GET', 'sanctions', [], null, ['active' => '1'])[1]['rows'];
$check(!in_array($sid, array_column($active, 'id'), true), '기한 지난 제재 목록 제외');
$check(isset($active[0]) && array_keys($active[0]) === ['id', 'userId', 'kind', 'reason', 'createdAt', 'until'], '제재 목록 화면 필드 계약');
$ban = $sanction($b['id'], 'ban', 1); $banId = $ban[1]['id'];
$check($ban[1]['until'] === null && $req($b, 'GET', '/v1/rewards/summary')[0] === 403, 'ban은 기간 선택과 무관하게 영구');
$check($adm('POST', "sanctions/$banId/lift")[0] === 200 && $req($b, 'GET', '/v1/rewards/summary')[0] === 200, '풀면 즉시 복구');
$check($adm('POST', 'sanctions/999999999999/lift')[0] === 404, '없는 제재 해제');
foreach ([0, 1, 3, 7, 30] as $days) $check($sanction($c['id'], 'warn', $days)[0] === 200, '허용 제재 기간');
foreach ([-1, 2, 31] as $days) $check($sanction($c['id'], 'warn', $days)[0] === 422, '잘못된 제재 기간');
$check($sanction($c['id'], 'invalid')[0] === 422, '잘못된 제재 종류');
$check((int) $db->one("SELECT COUNT(*) n FROM kg_admin_audit WHERE action = 'report.hide' AND detail LIKE ?", ['%"id":' . $id . ',%'])['n'] === 1, '멱등 재시도 감사 한 번');
$check((int) $db->one("SELECT COUNT(*) n FROM kg_admin_audit WHERE action = 'sanction.lift' AND detail LIKE ?", ['%"id":' . $banId . '%'])['n'] >= 1, '해제 감사 기록');

// 표 이름 변경은 이 폐기용 DB에서만 실행하며 실패해도 반드시 복구한다.
$db->run('RENAME TABLE kg_sanctions TO kg_sanctions_test_missing');
try {
    $check($req($a, 'GET', '/v1/rewards/summary')[0] === 200, '0029 미적용 기존 로그인·포인트 조회');
    $check($req($a, 'POST', '/v1/rewards/attendance/claim')[0] === 200, '0029 미적용 기존 포인트 적립');
} finally { $db->run('RENAME TABLE kg_sanctions_test_missing TO kg_sanctions'); }
$db->run('RENAME TABLE kg_envelopes TO kg_envelopes_test_missing, kg_envelope_opens TO kg_envelope_opens_test_missing');
try {
    $check($req($a, 'GET', '/v1/rewards/summary')[0] === 200, '0028 미적용 자동 환불 조회 무시');
    $app->social->checkSendLimits($a['id'], 100, $db->nowMs());
    $app->social->checkReceiveLimit($b['id'], 100, $db->nowMs());
    $check(true, '0028 미적용 송수신 합산 유지');
} finally { $db->run('RENAME TABLE kg_envelopes_test_missing TO kg_envelopes, kg_envelope_opens_test_missing TO kg_envelope_opens'); }
echo "report-sanction total: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
