<?php
declare(strict_types=1);
// php deploy/talk/tests/WeatherTest.php (인터넷 필요 없음. --live를 붙이면 모든 도시를 실제로 받아 본다)
require __DIR__ . '/../talk-api/Weather.php';
$dir = sys_get_temp_dir() . '/talk-wx-' . bin2hex(random_bytes(4));
$clean = function () use ($dir) { array_map('unlink', glob("$dir/*") ?: []); @rmdir($dir); };
$pass = 0; $fail = 0;
$check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
if (in_array('--live', $argv, true)) {
    $w = new Weather($dir);
    foreach (array_keys(Weather::CITIES) as $c) { $x = $w->get($c, time()); $check($x !== null && count($x['hours']) >= 24 && count($x['days']) >= 3, $c); if ($x) echo $c, ' ', $x['hours'][0]['temp'], '° ', $x['hours'][0]['text'], "\n"; }
    $clean(); echo "weather live: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
}
$now = strtotime('2026-12-25T02:00:00Z'); $calls = 0; $name = '서울특별시 중구 명동';
$one = fn (int $day, int $hour, float $t, int $pty, string $max = '-999.0') => "<data><hour>$hour</hour><day>$day</day><temp>$t</temp><tmx>$max</tmx><tmn>-999.0</tmn><sky>1</sky><pty>$pty</pty><wfKor>맑음</wfKor><pcp>0.0</pcp><sno>0.0</sno><pop>20</pop><ws>2.4000000000000004</ws><wdKor>북서</wdKor><reh>50</reh></data>";
$raw = function () use (&$name, $one) { $b = ''; for ($h = 12; $h <= 24; $h++) $b .= $one(0, $h, 2 - $h / 10, 0, '3.5'); for ($h = 1; $h <= 24; $h++) $b .= $one(1, $h, -$h / 4, $h === 9 ? 3 : 0); return "<rss><channel><item><category>$name</category><description><header><tm>202612251100</tm></header><body>$b" . $one(0, 99, 5, 0) . $one(1, 3, 999, 0) . '</body></description></item></channel></rss>'; };
$body = $raw(); $w = new Weather($dir, function (array $u) use (&$body, &$calls) { $calls++; return array_map(fn () => $body, $u); });
$a = $w->get('seoul', $now);
$check($a['hours'][0]['at'] === '2026-12-25T12:00:00+09:00' && $a['hours'][12]['at'] === '2026-12-26T00:00:00+09:00', '한국 시각, 24시는 다음 날 0시');
$check(count($a['hours']) === 30 && $a['hours'][0]['wind'] === 2.4 && $a['hours'][0]['dir'] === '북서', '틀린 시간과 온도는 버림');
$check(count($a['days']) === 2 && $a['days'][0]['max'] === 3.5 && $a['days'][0]['sky'] === 'sun' && $a['days'][1]['sky'] === 'snow' && $a['days'][1]['min'] === -6.0, '날짜별 최고·최저와 눈');
$w->get('seoul', $now + 1799); $check($calls === 1, '30분 동안 다시 받지 않음');
$body = ''; $check($w->get('seoul', $now + 1801) == $a && $calls === 2, '못 받으면 먼저 받은 예보'); $w->get('seoul', $now + 1830); $check($calls === 2, '실패해도 1분은 쉼');
$check($w->get('seoul', $now + 21601) === null, '여섯 시간 지난 예보는 보이지 않음');
// 새 예보가 두 시간 뒤부터 시작해도 지금 시간이 비지 않는다
$name = '인천광역시 남동구'; $body = $raw(); $b = $w->get('incheon', $now + 61);
$body = str_replace('<tm>202612251100</tm>', '<tm>202612251400</tm>', implode('', array_map(fn ($s) => preg_match('#<hour>(1[2-5])</hour><day>0</day>#', $s) ? '' : $s, preg_split('#(?=<data>)#', $raw())))); $t = strtotime('2026-12-25T14:20:00+09:00');
$b = $w->get('incheon', $t); $check($b['hours'][0]['at'] === '2026-12-25T14:00:00+09:00' && $b['hours'][2]['at'] === '2026-12-25T16:00:00+09:00' && $b['at'] === '2026-12-25T14:00:00+09:00', '앞 예보로 지금 시간을 잇는다');
$name = '서울특별시 동작구 신대방제2동'; $body = $raw(); $check($w->get('busan', $now) === null, '다른 동네의 날씨를 그 도시 것으로 보이지 않음');
$n = $calls; $check($w->get('../x', $now) === null && $calls === $n, '모르는 도시는 받지 않음');
$clean(); echo "weather: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
