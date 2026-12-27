<?php
declare(strict_types=1);
// php tests/ClientIpTest.php — DB 없이 손님 주소와 프록시 신뢰 범위를 확인한다.
require __DIR__ . '/../src/autoload.php';

use Kkb\Http\ClientIp;
use Kkb\Http\Request;

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$savedServer = $_SERVER;
$savedProxy = ClientIp::$trustedProxy;
$cases = [
    ['빈 설정', '', '192.0.2.1', '198.51.100.2', '192.0.2.1'],
    ['공백 설정', ' , ', '192.0.2.1', '198.51.100.2', '192.0.2.1'],
    ['믿는 주소', '192.0.2.1', '192.0.2.1', '198.51.100.2', '198.51.100.2'],
    ['믿지 않는 주소의 위조 헤더', '192.0.2.1', '192.0.2.9', '198.51.100.2', '192.0.2.9'],
    ['부분 일치는 무시', '192.0.2.10', '192.0.2.1', '198.51.100.2', '192.0.2.1'],
    ['여러 프록시와 마지막 값', '192.0.2.9, 192.0.2.1', '192.0.2.1', '203.0.113.8, 198.51.100.2 ', '198.51.100.2'],
    ['잘못된 마지막 값', '192.0.2.1', '192.0.2.1', '198.51.100.2, invalid', '192.0.2.1'],
    ['범위를 벗어난 IP', '192.0.2.1', '192.0.2.1', '999.1.1.1', '192.0.2.1'],
    ['포트가 붙은 IP', '192.0.2.1', '192.0.2.1', '198.51.100.2:80', '192.0.2.1'],
    ['빈 마지막 값', '192.0.2.1', '192.0.2.1', '198.51.100.2, ', '192.0.2.1'],
    ['헤더 없음', '192.0.2.1', '192.0.2.1', null, '192.0.2.1'],
    ['IPv6 프록시와 손님', '192.0.2.1, 2001:db8::1', '2001:db8::1', '203.0.113.8, 2001:db8::2', '2001:db8::2'],
    ['믿지 않는 IPv6', '2001:db8::1', '2001:db8::9', '2001:db8::2', '2001:db8::9'],
    ['시험용 주소 유지', 'test-ip', null, '198.51.100.2', 'test-ip'],
    ['빈 접속 주소는 시험용 주소보다 우선', '', '', '198.51.100.2', ''],
];
try {
    $check(ClientIp::$trustedProxy === '', '기본 설정은 빈 값');
    foreach ($cases as [$name, $trusted, $remote, $forwarded, $expected]) {
        ClientIp::$trustedProxy = $trusted;
        if ($remote === null) unset($_SERVER['REMOTE_ADDR']);
        else $_SERVER['REMOTE_ADDR'] = $remote;
        $headers = ['x-test-ip' => 'test-ip'];
        if ($forwarded !== null) $headers['x-forwarded-for'] = $forwarded;
        $check(ClientIp::get(new Request('GET', '/', $headers, '')) === $expected, $name);
    }
    unset($_SERVER['REMOTE_ADDR']);
    $check(ClientIp::get(new Request('GET', '/', [], '')) === '', '주소가 모두 없으면 빈 값');
} finally {
    $_SERVER = $savedServer;
    ClientIp::$trustedProxy = $savedProxy;
}

echo "client-ip: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
