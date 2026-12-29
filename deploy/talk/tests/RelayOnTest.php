<?php
declare(strict_types=1);
// php deploy/talk/tests/RelayOnTest.php <리눅스용 kkb-relay> (임시 서버와 진짜 중계 프로그램으로 relay-on.php를 통째로 돌려 본다. 윈도 명령만 가짜)
$bin = $argv[1] ?? ''; if (!is_executable($bin)) { echo "kkb-relay를 먼저 만들어 주세요: cd deploy/talk/relay && go build -o /tmp/kkb-relay .\n"; exit(1); }
$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$d = sys_get_temp_dir() . '/relay-on-' . bin2hex(random_bytes(4)); mkdir("$d/web", 0700, true); mkdir("$d/run");
$src = dirname(__DIR__); copy("$src/relay/relay-on.php", "$d/run/relay-on.php"); copy($bin, "$d/run/kkb-relay.exe"); copy("$src/talk-api/Turn.php", "$d/run/Turn.php");
foreach (['LocalHttp.php', 'call-relay.php'] as $f) copy("$src/talk-api/$f", "$d/web/$f");
$p = random_int(20000, 40000); $c = $p + 1; $rp = $p + 2; $oldTurn = "<?php final class Turn { function __construct(\$c) {} function handle(...\$a) { return [503, []]; } }\n";
file_put_contents("$d/matrix.php", "<?php http_response_code(401); echo '{}';");
// 가짜 윈도 명령: 끄기면 중계를 멈추고, 켜기면 시작한다
file_put_contents("$d/ps.sh", "#!/bin/bash\ns=\$(echo \"\$1\" | base64 -d)\necho \"\$s\" >> $d/ps.log\n[ -f $d/pid ] && kill \$(cat $d/pid) 2>/dev/null; rm -f $d/pid\ncase \"\$s\" in *Register-ScheduledTask\\ -TaskName*) [ -f $d/refuse ] && { rm $d/refuse; exit 1; }; [ -f $d/broken ] && exit 1; chmod +x $d/home/kkb-relay.exe; $d/home/kkb-relay.exe $d/home/secret.txt 127.0.0.1:$rp >/dev/null 2>&1 & echo \$! > $d/pid;; esac\nexit 0\n"); chmod("$d/ps.sh", 0700);
$env = ['TALK_API_CONFIG' => "$d/conf.php", 'TALK_API_DIR' => "$d/web", 'TALK_API_PROBE' => "http://127.0.0.1:$p/call-relay.php", 'RELAY_HOME' => "$d/home", 'RELAY_PS' => "$d/ps.sh", 'RELAY_PORT' => (string) $rp] + getenv();
$null = [['file', '/dev/null', 'r'], ['file', '/dev/null', 'w'], ['file', '/dev/null', 'w']];
$srv = [proc_open([PHP_BINARY, '-d', 'opcache.enable=0', '-S', "127.0.0.1:$p", '-t', "$d/web"], $null, $x, null, $env), proc_open([PHP_BINARY, '-S', "127.0.0.1:$c", "$d/matrix.php"], $null, $x)];
for ($i = 0; $i < 50 && (!@fsockopen('127.0.0.1', $p) || !@fsockopen('127.0.0.1', $c)); $i++) usleep(100_000);
$run = function (array $args = [], array $more = []) use ($d, $env): array { exec(implode(' ', array_map(fn ($k, $v) => $k . '=' . escapeshellarg($v), array_keys($m = $more + array_intersect_key($env, array_flip(['TALK_API_CONFIG', 'TALK_API_DIR', 'TALK_API_PROBE', 'RELAY_HOME', 'RELAY_PS', 'RELAY_PORT']))), $m)) . ' ' . PHP_BINARY . " $d/run/relay-on.php " . implode(' ', $args) . ' 2>&1', $o, $s); return [$s, implode("\n", $o)]; };
$conf = fn () => (static fn () => require "$d/conf.php")();
$set = function (string $body) use ($d, $oldTurn) { array_map('unlink', glob("$d/conf.php.*.bak")); array_map('unlink', glob("$d/rate/*") ?: []); file_put_contents("$d/conf.php", $body); file_put_contents("$d/web/Turn.php", $oldTurn); };
$base = "    'synapse' => 'http://127.0.0.1:$c', 'origin' => 'https://talk.test', 'rateDir' => '$d/rate',\n    'tempPass' => ['on' => false],";
$shapes = ['손으로 쓴 모양' => "<?php\nreturn [\n$base\n];\n", '쉼표 없는 끝, CRLF' => str_replace("\n", "\r\n", "<?php\nreturn [\n" . rtrim($base, ',') . "\n];\n"), 'var_export 모양' => "<?php\nreturn array (\n$base\n);\n"];
foreach ($shapes as $n => $body) {
    $set($body); $was = $conf(); [$s, $o] = $run(); $now = $conf(); $sec = $now['turnSecret'] ?? '';
    $check($s === 0 && strlen($sec) === 64 && array_diff_key($now, ['turnSecret' => 1, 'turnUris' => 1]) == $was && $now['turnUris'][0] === 'turn:talk.test:3478?transport=udp', "$n: 켜짐 $o");
    $check(trim((string) @file_get_contents("$d/home/secret.txt")) === $sec && (fileperms("$d/home/secret.txt") & 077) === 0 && !str_contains($o . file_get_contents("$d/ps.log"), $sec), "$n: 비밀값이 같고 잠겨 있고 화면과 명령에 없음");
    $b = glob("$d/conf.php.*.bak"); $check(count($b) === 1 && file_get_contents($b[0]) === $body && (fileperms($b[0]) & 077) === 0, "$n: 잠근 복사본");
    sleep(1); [$s, $o] = $run(); $check($s === 0 && $conf()['turnSecret'] !== $sec && substr_count((string) file_get_contents("$d/conf.php"), 'turnSecret') === 1, "$n: 다시 설치하면 새 비밀값 한 줄 $o");
    sleep(1); [$s, $o] = $run(['off']); $check($s === 0 && $conf() == $was && !is_dir("$d/home"), "$n: 끄고 지움 $o");
}
$body = $shapes['손으로 쓴 모양']; $same = fn () => file_get_contents("$d/conf.php") === $body && file_get_contents("$d/web/Turn.php") === $oldTurn && !is_file("$d/pid");
$set($body); touch("$d/refuse"); [$s, $o] = $run(); $check($s === 1 && $same() && !is_dir("$d/home"), "예약 작업을 못 만듦: 되돌림 $o");
$set($body); [$s, $o] = $run([], ['TALK_API_PROBE' => "http://127.0.0.1:$p/none.php"]); $check($s === 1 && $same(), "켠 뒤 확인 실패: 되돌림 $o");
// 켜져 있는 것을 다시 설치하다 실패하면 전에 돌던 중계가 같은 비밀값으로 살아 있어야 한다
$set($body); [$s, $o] = $run(); $check($s === 0, "다시 설치 시험 준비 $o"); $on = (string) file_get_contents("$d/conf.php"); $sec = $conf()['turnSecret'];
$back = function () use ($d, $on, $sec): bool {
    if (file_get_contents("$d/conf.php") !== $on || trim((string) file_get_contents("$d/home/secret.txt")) !== $sec || (fileperms("$d/home/secret.txt") & 077) !== 0) return false;
    return is_file("$d/pid") && posix_kill((int) file_get_contents("$d/pid"), 0);
};
sleep(1); touch("$d/refuse"); [$s, $o] = $run(); $check($s === 1 && $back() && str_contains($o, '전에 돌던 중계도 다시 켰습니다'), "다시 설치 중 예약 작업 실패: 전의 중계가 살아남 $o");
sleep(1); [$s, $o] = $run([], ['TALK_API_PROBE' => "http://127.0.0.1:$p/none.php"]); $check($s === 1 && $back(), "다시 설치한 뒤 확인 실패: 전의 중계가 살아남 $o");
sleep(1); copy("$d/run/kkb-relay.exe", "$d/good"); file_put_contents("$d/run/kkb-relay.exe", "#!/bin/sh\nexit 1\n"); [$s, $o] = $run(); rename("$d/good", "$d/run/kkb-relay.exe"); $check($s === 1 && $back(), "새 프로그램이 돌지 않음: 전의 프로그램이 살아남 $o");
sleep(1); touch("$d/broken"); [$s, $o] = $run(); unlink("$d/broken"); $check($s === 1 && file_get_contents("$d/conf.php") === $on && str_contains($o, '다시 켜지 못했습니다'), "되살리지 못하면 그렇게 말함 $o");
[$s, $o] = $run(['off']); $check($s === 0, "정리 $o");
foreach ($srv as $x) proc_terminate($x);
exec('rm -rf ' . escapeshellarg($d));
echo "$pass passed, $fail failed\n"; exit($fail ? 1 : 0);
