<?php
declare(strict_types=1);
require __DIR__ . '/../talk-api/AddressSearch.php';

$pass = 0; $fail = 0;
$check = function (bool $ok, string $label) use (&$pass, &$fail): void { if ($ok) $pass++; else { $fail++; echo "FAIL: $label\n"; } };
$dir = sys_get_temp_dir() . '/talk-addr-' . bin2hex(random_bytes(8));
$token = bin2hex(random_bytes(16)); $key = 'test-key-' . bin2hex(random_bytes(8));
$cfg = ['synapse' => 'http://' . long2ip(2130706433), 'origin' => 'test-origin', 'jusoKey' => $key, 'rateDir' => $dir];
$h = ['authorization' => 'Bearer ' . $token];
$calls = []; $reply = [200, ['results' => ['common' => ['errorCode' => '0'], 'juso' => [['roadAddrPart1' => '서울특별시 강남구 테헤란로 152', 'roadAddrPart2' => ' (역삼동)', 'jibunAddr' => '서울특별시 강남구 역삼동 737', 'zipNo' => '06236'], ['roadAddrPart1' => '나쁜 값', 'zipNo' => '1']]]]];
$http = function ($method, $url, $tok, $body) use (&$calls, &$reply, $token): array {
    $calls[] = $url;
    if (str_ends_with(parse_url($url, PHP_URL_PATH), '/account/whoami')) return $tok === $token ? [200, ['user_id' => '@me:example.test']] : [401, null];
    if (!str_starts_with($url, 'https://business.juso.go.kr/')) throw new RuntimeException('다른 곳으로 가면 안 됨');
    return $reply;
};
$a = new AddressSearch($cfg, $http);
[$s, $r] = $a->handle('GET', $h, '테헤란로 152', 100);
$check($s === 200 && count($r['items']) === 1 && $r['items'][0]['zip'] === '06236' && $r['items'][0]['road'] === '서울특별시 강남구 테헤란로 152', '정상 검색, 잘못된 행 거름');
$check(!str_contains(json_encode($r), $key), '키는 응답에 없다');
$check(str_contains(end($calls), 'confmKey=' . $key) && str_contains(end($calls), 'resultType=json'), '키와 형식을 보낸다');
[$s] = $a->handle('GET', ['authorization' => 'Bearer ' . str_repeat('x', 20)], '테헤란로', 100); $check($s === 401, '회원이 아니면 401');
[$s] = $a->handle('GET', [], '테헤란로', 100); $check($s === 401, '토큰 없으면 401');
[$s] = $a->handle('POST', $h, '테헤란로', 100); $check($s === 405, 'GET만');
[$s] = $a->handle('GET', $h + ['origin' => 'evil'], '테헤란로', 100); $check($s === 403, '다른 출처 막기');
$n = count($calls); [$s, $r] = $a->handle('GET', $h, '1234', 100); $check($s === 200 && $r['items'] === [] && count($calls) === $n + 1, '숫자만은 바깥에 묻지 않음');
[$s, $r] = $a->handle('GET', $h, 'a<script>', 100); $check($s === 200 && $r['items'] === [], '특수문자 막기');
[$s] = (new AddressSearch(['jusoKey' => ''] + $cfg, $http))->handle('GET', $h, '테헤란로', 100); $check($s === 501, '키 없으면 501');
$reply = [200, ['results' => ['common' => ['errorCode' => 'E0001']]]]; [$s, $r] = $a->handle('GET', $h, '테헤란로', 100); $check($s === 503 && ($r['code'] ?? '') === 'ADDRESS_KEY', '키 오류는 503');
$reply = [200, ['results' => ['common' => ['errorCode' => 'E0006']]]]; [$s, $r] = $a->handle('GET', $h, '서울특별시', 100); $check($s === 200 && $r['items'] === [], '너무 넓은 검색은 빈 목록');
$reply = [500, null]; [$s] = $a->handle('GET', $h, '테헤란로', 100); $check($s === 502, '바깥 오류 502');
$ok = 0; for ($i = 0; $i < 25; $i++) { [$s] = $a->handle('GET', $h, '테헤란로', 200); if ($s === 429) $ok++; } $check($ok >= 5, '1분 20번 제한');
foreach (glob($dir . '/*') ?: [] as $f) unlink($f); @rmdir($dir);
echo "Address: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
