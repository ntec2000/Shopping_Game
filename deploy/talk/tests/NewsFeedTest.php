<?php
declare(strict_types=1);
// php deploy/talk/tests/NewsFeedTest.php (인터넷 필요 없음. --live를 붙이면 실제 주소에서 받아 본다)
require __DIR__ . '/../talk-api/NewsFeed.php';
$dir = sys_get_temp_dir() . '/talk-news-' . bin2hex(random_bytes(4));
$clean = function () use ($dir) { array_map('unlink', glob("$dir/*") ?: []); @rmdir($dir); };
if (in_array('--live', $argv, true)) { echo json_encode((new NewsFeed($dir))->get(time()), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES), "\n"; $clean(); exit; }
$pass = 0; $fail = 0;
$check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$now = strtotime('2026-12-20T02:00:00Z');
$item = fn (string $t, string $l, string $d) => "<item><title><![CDATA[$t]]></title><link><![CDATA[$l]]></link><pubDate>$d</pubDate></item>";
$rss = fn (string ...$i) => '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>' . implode('', $i) . '</channel></rss>';
$m = 'http://www.mcst.go.kr/a.jsp?x=1&amp;y='; $calls = 0;
$data = [
    '문화체육관광부' => "\n\n" . $rss($item("새 <b>소식</b> &lsquo;하나&rsquo;", $m . 1, 'Thu, 17 Dec 2026 08:08:53 KST'), $item('다른 곳 링크', 'https://evil.test/', 'Thu, 17 Dec 2026 08:08:53 KST'), $item('위험한 링크', 'javascript:alert(1)', 'Thu, 17 Dec 2026 08:08:53 KST'),
        $item('옛날 소식', $m . 2, 'Thu, 17 Dec 2020 08:08:53 KST'), $item('앞날 소식', $m . 3, 'Thu, 31 Dec 2026 08:08:53 KST'), $item('날짜 없음', $m . 4, '')),
    '행정안전부' => $rss($item('한글 날짜', 'https://www.mois.go.kr/b', '토, 19 12월 2026 10:00:00 KST')),
    '서울시 문화' => $rss(...array_map(fn ($n) => $item("서울 $n", "https://news.seoul.go.kr/$n", "2026-12-1$n 10:00:00"), [8, 7, 6, 5, 4])),
    '보건복지부' => '<?xml version="1.0"?><!DOCTYPE r [<!ENTITY x SYSTEM "file:///c:/windows/win.ini">]><rss><channel><item><title>&x;</title></item></channel></rss>',
    '식품의약품안전처' => '<html>점검 중',
    'weather' => '<rss><channel><item><description><body><data seq="0"><temp>-2.0</temp><sky>4</sky><pty>0</pty><wfKor>흐림</wfKor></data></body></description></item></channel></rss>',
];
$f = new NewsFeed($dir, function (array $urls) use (&$data, &$calls) { $calls++; return $data; });
$a = $f->get($now); $t = array_column($a['news'], 'title');
$check($t === ['한글 날짜', '서울 8', '서울 7', '새 소식 ‘하나’', '서울 6', '서울 5'], '새것 먼저, 기관마다 4개, 틀린 항목 버림: ' . implode('/', $t));
$check($a['news'][0]['at'] === '2026-12-19T01:00:00+00:00' && $a['news'][3]['url'] === 'https://www.mcst.go.kr/a.jsp?x=1&y=1', '한국 시각과 https 링크');
$check($a['weather'] == ['city' => '서울', 'temp' => -2, 'sky' => 'cloud', 'text' => '흐림'] && !isset($a['next']), '날씨');
$f->get($now + 599); $check($calls === 1, '10분 동안 다시 받지 않음');
$data = []; $b = $f->get($now + 601);
$check($calls === 2 && $b['news'] == $a['news'] && $b['weather'] === null && $b['updatedAt'] === $a['updatedAt'], '못 받으면 먼저 받은 소식. 지난 날씨는 보이지 않음');
$f->get($now + 630); $check($calls === 2, '실패해도 1분은 쉼');
$h = fopen("$dir/news.json", 'c+'); flock($h, LOCK_EX);
$check($f->get($now + 9999)['news'] == $a['news'] && $calls === 2, '다른 요청이 받는 중이면 기다리지 않음'); flock($h, LOCK_UN); fclose($h);
$clean(); echo "news: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
