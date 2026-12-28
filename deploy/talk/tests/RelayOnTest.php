<?php
declare(strict_types=1);
// php deploy/talk/tests/RelayOnTest.php (가짜 Cloudflare와 이 PC의 임시 서버로 call-relay-on.php를 통째로 돌려 본다)
$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$d = sys_get_temp_dir() . '/relay-on-' . bin2hex(random_bytes(4)); mkdir("$d/web", 0700, true); mkdir("$d/run");
$src = dirname(__DIR__); copy("$src/call-relay-on.php", "$d/run/call-relay-on.php");
foreach (['Turn.php', 'call-relay.php'] as $f) copy("$src/talk-api/$f", "$d/web/$f");
$lib = (string) file_get_contents("$src/talk-api/LocalHttp.php"); $oldLib = (string) preg_replace('/^.*CURLSSLOPT_NATIVE_CA.*\n/m', '', $lib);
$id = str_repeat('a1', 16); $key = str_repeat('k3y_', 10); $p = random_int(20000, 40000); $c = $p + 1;
file_put_contents("$d/cf.php", "<?php if (str_ends_with(\$_SERVER['REQUEST_URI'], '/account/whoami')) { http_response_code(401); exit('{}'); } header('Content-Type: application/json'); if ((\$_SERVER['HTTP_AUTHORIZATION'] ?? '') !== 'Bearer $key' || !str_contains(\$_SERVER['REQUEST_URI'], '$id')) { http_response_code(401); exit('{}'); } http_response_code(201); echo '{\"iceServers\":[{\"urls\":[\"turn:turn.cloudflare.com:3478?transport=udp\"],\"username\":\"u\",\"credential\":\"c\"}]}';");
$env = ['TALK_API_CONFIG' => "$d/conf.php", 'TALK_API_DIR' => "$d/web", 'TALK_API_PROBE' => "http://127.0.0.1:$p/call-relay.php", 'TALK_API_CF' => "http://127.0.0.1:$c"] + getenv();
$null = [['file', '/dev/null', 'r'], ['file', '/dev/null', 'w'], ['file', '/dev/null', 'w']];
$srv = [proc_open([PHP_BINARY, '-d', 'opcache.enable=0', '-S', "127.0.0.1:$p", '-t', "$d/web"], $null, $x, null, $env), proc_open([PHP_BINARY, '-S', "127.0.0.1:$c", "$d/cf.php"], $null, $x, null, $env)];
for ($i = 0; $i < 50 && (!@fsockopen('127.0.0.1', $p) || !@fsockopen('127.0.0.1', $c)); $i++) usleep(100_000);
$run = function (string $stdin = '', array $args = [], array $more = []) use ($d, $env): array {
    array_map('unlink', glob("$d/rate/*") ?: []);
    $h = proc_open([PHP_BINARY, "$d/run/call-relay-on.php", ...$args], [['pipe', 'r'], ['pipe', 'w'], ['pipe', 'w']], $io, null, $more + $env);
    fwrite($io[0], $stdin); fclose($io[0]); $o = stream_get_contents($io[1]) . stream_get_contents($io[2]); return [proc_close($h), $o];
};
$conf = fn () => (static fn () => require "$d/conf.php")(); $bak = fn () => glob("$d/{conf.php,web/LocalHttp.php}.*.bak", GLOB_BRACE);
$set = function (string $body) use ($d, $oldLib, $bak) { array_map('unlink', $bak()); file_put_contents("$d/conf.php", $body); file_put_contents("$d/web/LocalHttp.php", $oldLib); };
$base = "    'synapse' => 'http://127.0.0.1:$c', 'origin' => 'https://talk.test', 'rateDir' => '$d/rate',\n    // 'turnKeyId' => '32자리 Key ID', 'turnApiToken' => 'API 토큰',\n    'tempPass' => ['on' => false],";
$shapes = ['손으로 쓴 모양' => "<?php\nreturn [\n$base\n];\n", '쉼표 없는 끝, CRLF' => str_replace("\n", "\r\n", "<?php\nreturn [\n" . rtrim($base, ',') . "\n];\n"), 'var_export 모양' => "<?php\nreturn array (\n" . rtrim($base, ',') . ",\n);\n"];
foreach ($shapes as $n => $body) {
    $set($body); $was = $conf(); file_put_contents("$d/run/통화키.txt", "\xEF\xBB\xBF$id\r\n$key\r\n");
    [$s, $o] = $run();
    $check($s === 0 && $conf() == $was + ['turnKeyId' => $id, 'turnApiToken' => $key], "$n: 두 값만 늘고 켜짐 $o");
    $check(!str_contains($o, $key) && !str_contains($o, $id), "$n: 열쇠를 화면에 내보내지 않음");
    $check(!is_file("$d/run/통화키.txt"), "$n: 통화키.txt 지움");
    $b = $bak(); $check(count($b) === 2 && file_get_contents($b[0]) === $body && (fileperms($b[0]) & 077) === 0, "$n: 잠근 복사본");
    $check(str_contains((string) file_get_contents("$d/web/LocalHttp.php"), 'CURLSSLOPT_NATIVE_CA'), "$n: 인증서 확인 줄");
    array_map('unlink', $b); [$s] = $run("$id\n$key\n"); $check($s === 0 && substr_count((string) file_get_contents("$d/conf.php"), $key) === 1, "$n: 다시 실행해도 한 줄, 물어보는 칸");
    array_map('unlink', $bak()); [$s] = $run('', ['off']); $check($s === 0 && $conf() == $was, "$n: 끄기");
}
$set($shapes['손으로 쓴 모양']); file_put_contents("$d/통화키.txt", "$id\n$key\n"); [$s] = $run(); $check($s === 0 && $conf()['turnKeyId'] === $id && !is_file("$d/통화키.txt"), '바로 위 폴더의 통화키.txt');
$same = fn (string $body) => file_get_contents("$d/conf.php") === $body && file_get_contents("$d/web/LocalHttp.php") === $oldLib;
$body = $shapes['손으로 쓴 모양'];
foreach (['틀린 열쇠' => "$id\n" . str_repeat('x', 40) . "\n", '모양이 아님' => "abc\n$key\n", '빈 칸' => "\n\n"] as $n => $in) { $set($body); [$s, $o] = $run($in); $check($s === 1 && $same($body) && $bak() === [], "$n: 바꾸지 않음 $o"); }
$set($body); [$s, $o] = $run("$id\n$key\n", [], ['TALK_API_PROBE' => "http://127.0.0.1:$p/none.php"]); $check($s === 1 && $same($body), "켠 뒤 확인 실패: 되돌림 $o");
$set($body); [$s] = $run("$id\n$key\n", [], ['TALK_API_CF' => 'http://127.0.0.1:1']); $check($s === 1 && $same($body), 'Cloudflare에 닿지 못함: 바꾸지 않음');
foreach ($srv as $x) proc_terminate($x);
exec('rm -rf ' . escapeshellarg($d));
echo "$pass passed, $fail failed\n"; exit($fail ? 1 : 0);
