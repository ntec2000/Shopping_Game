<?php
declare(strict_types=1);
require __DIR__ . '/../talk-api/Rendezvous.php';
$dir = sys_get_temp_dir() . '/rv-' . bin2hex(random_bytes(3));
$t = 1000;
$r = new Rendezvous(['dir' => $dir, 'origin' => 'https://kkakkabatalk.com', 'perMinute' => 8], function () use (&$t) { return $t; });
$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail) { $ok ? $pass++ : $fail++; if (!$ok) echo "FAIL $name\n"; };
$rid = str_repeat('A', 22); $O = 'https://kkakkabatalk.com';
$box = json_encode(['pub' => str_repeat('b', 87), 'iv' => str_repeat('c', 16), 'data' => str_repeat('d', 60)]);
$check($r->handle('GET', "rid=$rid", '', '1.1.1.1', $O)[0] === 404, '빈 칸');
$check($r->handle('POST', "rid=$rid", $box, '1.1.1.1', $O)[0] === 201, '넣기');
$check($r->handle('POST', "rid=$rid", $box, '1.1.1.1', $O)[0] === 409, '두 번 못 넣음');
[$s, $res] = $r->handle('GET', "rid=$rid", '', '1.1.1.1', $O);
$check($s === 200 && $res['box']['iv'] === str_repeat('c', 16), '꺼내기');
$check($r->handle('GET', "rid=$rid", '', '1.1.1.1', $O)[0] === 404, '한 번 꺼내면 지움');
$rid2 = str_repeat('B', 22);
$r->handle('POST', "rid=$rid2", $box, '2.2.2.2', $O); $t += 121;
$check($r->handle('GET', "rid=$rid2", '', '2.2.2.2', $O)[0] === 410, '2분 지나면 만료');
$check($r->handle('POST', 'rid=../../etc', $box, '3.3.3.3', $O)[0] === 400, '이상한 칸 이름');
$check($r->handle('POST', "rid=$rid", '{"pub":"x"}', '3.3.3.3', $O)[0] === 400, '이상한 상자');
$check($r->handle('GET', "rid=$rid", '', '3.3.3.3', 'https://evil.example')[0] === 403, '다른 사이트');
for ($i = 0; $i < 8; $i++) $r->handle('GET', "rid=$rid", '', '9.9.9.9', $O);
$check($r->handle('GET', "rid=$rid", '', '9.9.9.9', $O)[0] === 429, '횟수 제한');
$ld = $dir . '/limit'; $ok = 0;
for ($i = 0; $i < 12; $i++) $ok += (int) LocalHttp::perMinute($ld, 'x', 5, 6000);
$check($ok === 5 && LocalHttp::perMinute($ld, 'x', 5, 6060) && LocalHttp::perMinute($ld, 'y', 5, 6000), '정한 만큼만, 1분 뒤·다른 주소는 따로');
// 여러 요청이 한꺼번에 와도 정확히 센다
$code = 'require $argv[1]; $n=0; for($i=0;$i<40;$i++) $n+=(int)LocalHttp::perMinute($argv[2],"race",50,6000); echo $n;';
$procs = []; for ($i = 0; $i < 4; $i++) { $procs[] = [proc_open([PHP_BINARY, '-r', $code, __DIR__ . '/../talk-api/LocalHttp.php', $ld], [1 => ['pipe', 'w']], $pp), $pp[1]]; }
$sum = 0; foreach ($procs as [$p, $out]) { $sum += (int) stream_get_contents($out); fclose($out); proc_close($p); }
$check($sum === 50, "동시에 160번 와도 50번만 ($sum)");
$check(!LocalHttp::perMinute('', 'x', 5, 1), '기록할 수 없으면 막음');
echo "Rendezvous: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
