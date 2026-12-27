<?php
declare(strict_types=1);
// php deploy/talk/tests/FraudCasesTest.php (DB·서버 필요 없음, 가짜 Synapse): 사기 신고 접수·중복·한도·가리기·해명·관리자 처리
require __DIR__ . '/../talk-api/FraudCases.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$dir = sys_get_temp_dir() . '/talk-fraud-' . bin2hex(random_bytes(4)); mkdir($dir, 0700, true);
$id = fn (string $n) => "@$n:talk.test"; $now = 1_800_000_000;
$http = function (string $m, string $url, string $tok, ?array $d = null) use ($id, $now) {
    if ($tok === 'adm-token-1' && preg_match('#/admin/v2/users/(.+)$#', $url, $x)) return [200, ['creation_ts' => (str_contains(rawurldecode($x[1]), 'newbie') ? $now - 86400 : $now - 30 * 86400) * 1000]]; // 밀리초
    return str_starts_with($tok, 'token-of-') ? [200, ['user_id' => $id(substr($tok, 9))]] : [401, null];
};
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'origin' => 'https://talk.test', 'dir' => $dir, 'adminToken' => 'adm-token-1'];
$ip = 0; $run = function (string $who, array $q, int $at = 0) use ($cfg, $http, $now, &$ip) { $ip++; return FraudCases::handle($cfg, 'POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode($q), "10.0.0.$ip", $now + $at, $http); };
$case = fn (string $event = '$ev1', string $reason = 'nogoods') => ['do' => 'open', 'target' => ['kind' => 'listing', 'user' => $id('seller'), 'room' => '!mk:talk.test', 'event' => $event, 'title' => '아이 자전거'], 'reason' => $reason, 'amount' => 50000, 'text' => '돈 보냈는데 연락이 없어요. 계좌 110-123-456789', 'lines' => [['who' => $id('seller'), 'body' => '먼저 입금해 주세요 010-1234-5678', 'ts' => 1]], 'photos' => ['mxc://talk.test/abc', 'https://evil/x']];

[$s, $r] = $run('a', $case()); $check($s === 200 && preg_match('/^F-\d{6}-[0-9A-F]{6}$/', $r['no']) === 1, '접수 번호');
$no = $r['no'];
[$s, $r] = $run('a', $case()); $check($s === 200 && $r['no'] === $no && ($r['again'] ?? false), '같은 신고는 처음 번호');
[$s, $r] = $run('seller', $case()); $check($s === 422, '자기 자신은 신고하지 못함');
[$s, $r] = (function () use ($cfg, $http, $now) { return FraudCases::handle($cfg, 'POST', ['origin' => 'https://evil.test', 'authorization' => 'Bearer token-of-a'], '{"do":"mine"}', '1.1.1.1', $now, $http); })(); $check($s === 403, '다른 주소에서 온 요청 막기');
[$s, $r] = $run('a', ['do' => 'open'] + ['target' => ['kind' => 'listing', 'user' => $id('seller')], 'reason' => 'hack']); $check($s === 422, '모르는 사유 막기');
$all = json_decode(file_get_contents("$dir/fraud.json"), true);
$check(!str_contains(json_encode($all, JSON_UNESCAPED_UNICODE), '110-123-456789') && !str_contains(json_encode($all, JSON_UNESCAPED_UNICODE), '010-1234-5678'), '계좌·전화 숫자 가림');
$check($all[0]['photos'] === ['mxc://talk.test/abc'], '우리 사진 주소만');
[, $r] = $run('a', ['do' => 'mine']); $check(count($r['cases']) === 1 && $r['cases'][0]['status'] === 'received', '내 신고 진행 상태');
[, $r] = $run('seller', ['do' => 'against']); $check(count($r['cases']) === 1 && !isset($r['cases'][0]['by']) && !isset($r['cases'][0]['lines']), '신고된 사람은 누가 했는지 모름');
[, $r] = $run('x', ['do' => 'hidden']); $check($r['events'] === [], '한 명 신고로는 가리지 않음');
$run('b', $case()); $run('newbie', $case());
[, $r] = $run('x', ['do' => 'hidden']); $check($r['events'] === [], '가입 7일 안 된 계정의 신고는 숨김 수에 넣지 않음');
$run('c', $case());
[, $r] = $run('x', ['do' => 'hidden']); $check($r['events'] === ['$ev1'], '세 명이 신고하면 목록에서 가림');
[$s] = $run('seller', ['do' => 'appeal', 'no' => $no, 'text' => '물건 보냈어요. 송장 있어요']); $check($s === 200, '해명');
[$s] = $run('seller', ['do' => 'appeal', 'no' => $no, 'text' => '또']); $check($s === 409, '해명은 한 번');
[$s] = $run('b', ['do' => 'appeal', 'no' => $no, 'text' => '남의 해명']); $check($s === 404, '남의 신고에는 해명 못 함');
$list = FraudCases::adminList($dir, $now); $check($list[0]['money'] === true && $list[0]['sameTarget'] === 4, '관리자 목록: 돈 피해, 같은 사람 신고 수');
[$s] = FraudCases::set($dir, $id('boss'), $no, 'action', '판매자 이용을 멈췄어요', $now); $check($s === 200, '관리자 처리');
[, $r] = $run('a', ['do' => 'mine']); $check($r['cases'][0]['status'] === 'action' && $r['cases'][0]['answer'] === '판매자 이용을 멈췄어요', '신고한 사람이 답을 봄');
[$s] = FraudCases::set($dir, $id('boss'), $no, 'bogus', '', $now); $check($s === 422, '모르는 상태 막기');
// 거짓 신고 3번이면 막기
foreach (['$f1', '$f2', '$f3'] as $e) { [, $r] = $run('liar', $case($e)); FraudCases::set($dir, $id('boss'), $r['no'], 'false', '', $now); }
[$s] = $run('liar', $case('$f4')); $check($s === 403, '거짓 신고 3번이면 받지 않음');
// 하루 5건
foreach (['$d1', '$d2', '$d3', '$d4', '$d5'] as $e) $run('busy', $case($e));
[$s] = $run('busy', $case('$d6')); $check($s === 429, '하루 5건');
[$s] = $run('busy', $case('$d6'), 86401); $check($s === 200, '다음 날은 다시');
// 신고당한 관리자는 자기 신고를 보지도, 처리하지도 못한다
$check(count(FraudCases::adminList($dir, $now, $id('seller'))) === 0 + count(array_filter(FraudCases::adminList($dir, $now), fn ($c) => $c['target']['user'] !== $id('seller'))), '신고당한 관리자 목록에 자기 신고 없음');
[$s, $r] = FraudCases::set($dir, $id('seller'), $no, 'closed', '', $now); $check($s === 403 && $r['code'] === 'OWN_CASE', '신고당한 관리자는 자기 신고를 처리 못 함');
// 긴 증거 대화(20줄 × 300자 한글)도 받는다
$long = ['lines' => array_map(fn ($i) => ['who' => $id('seller'), 'body' => str_repeat('가', 300), 'ts' => $i], range(1, 20))] + $case('$long1');
[$s, $r] = $run('longer', $long); $check($s === 200 && strlen(json_encode($long, JSON_UNESCAPED_UNICODE)) > 16000, '긴 증거 대화 받기');
echo "fraud: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
