<?php
declare(strict_types=1);
// php deploy/talk/tests/LinkCardTest.php (인터넷 필요 없음. 뒤에 주소를 붙이면 실제로 받아 본다)
require __DIR__ . '/../talk-api/LinkCard.php';
$dir = sys_get_temp_dir() . '/talk-lc-' . bin2hex(random_bytes(4)); $cfg = ['synapse' => 'http://127.0.0.1:1', 'origin' => 'https://talk.test', 'rateDir' => "$dir/rate", 'linkCard' => true];
$who = fn ($m, $u, $t) => $t === 'good-token-1' ? [200, ['user_id' => '@a:talk.test']] : [401, null]; $H = ['origin' => 'https://talk.test', 'authorization' => 'Bearer good-token-1'];
$ask = fn (LinkCard $l, string $u, int $now = 1000, ?array $h = null) => $l->handle('POST', $h ?? $H, json_encode(['url' => $u]), $now);
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$end = function () use ($dir) { foreach (glob("$dir/{*,rate/*,card/*}", GLOB_BRACE) ?: [] as $f) if (is_file($f)) unlink($f); foreach (["$dir/rate", "$dir/card", $dir] as $d) @rmdir($d); };
if (count($argv) > 1) { foreach (array_slice($argv, 1) as $u) { $r = $ask(new LinkCard($cfg, "$dir/card", $who), $u, time())[1]['card'] ?? null; if ($r) $r['image'] = $r['image'] ? substr($r['image'], 0, 30) . ' ' . strlen($r['image']) : null; echo json_encode($r, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), "\n"; } $end(); exit; }

foreach (['http://a.com/', 'https://127.0.0.1/', 'https://169.254.169.254/latest/meta-data/', 'https://2130706433/', 'https://[::1]/', 'https://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f000001/', 'http://[::1]/', 'http://localhost/', 'http://printer/', 'http://a.local/', 'https://a.com:8008/', 'http://a.com:443/', 'https://u:p@a.com/', 'file:///c:/x', 'ftp://a.com/', "https://a.com/\r\nX: 1", 'https://a.com\\@b.com/'] as $u) $check(LinkCard::parts($u) === null, "열지 않음: $u");
$check(LinkCard::parts('https://www.youtube.com/live/zVHsFPOj2H8?si=a') !== null, '보통 주소는 받음');
foreach (['127.0.0.1', '10.0.0.1', '172.16.5.5', '192.168.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '198.18.0.1', '::1'] as $ip) $check(!LinkCard::outside($ip), "안쪽 주소: $ip");
$check(LinkCard::outside('142.250.206.14'), '바깥 주소');
foreach (['https://www.youtube.com/live/zVHsFPOj2H8?si=x', 'https://youtu.be/zVHsFPOj2H8?t=3', 'https://m.youtube.com/watch?a=1&v=zVHsFPOj2H8', 'https://youtube.com/shorts/zVHsFPOj2H8'] as $u) $check(LinkCard::youtube($u) === 'zVHsFPOj2H8', "유튜브: $u");
$check(LinkCard::youtube('https://youtube.com.evil.io/watch?v=zVHsFPOj2H8') === null, '가짜 유튜브');
$m = LinkCard::meta('<!-- <meta property="og:title" content="숨은 글"> --><script>"<meta property=og:title content=x>"</script><title>제목</title><meta content=\'가게 "문" &amp; 창\' property="og:title"><meta name=description content="설명 > 끝"><meta property="og:image" content="/a b.png">', 'text/html; charset=utf-8');
$check($m === ['title' => '가게 "문" & 창', 'description' => '설명 > 끝', 'image' => '/a b.png'], 'meta 읽기');
$check(LinkCard::meta(iconv('UTF-8', 'CP949', '<meta charset="euc-kr"><title>한글 제목</title>'), 'text/html')['title'] === '한글 제목', 'EUC-KR');
$check(LinkCard::join('https://a.com/x/y.html?q=1', '/a b.png') === 'https://a.com/a%20b.png' && LinkCard::join('https://a.com/x/y.html', 'z.png') === 'https://a.com/x/z.png' && LinkCard::join('https://a.com/', '//b.com/그.png') === 'https://b.com/%EA%B7%B8.png' && LinkCard::join('https://a.com/', 'javascript:alert(1)') === null && LinkCard::join('https://a.com/', 'https://192.168.0.1/a.png') === null && LinkCard::join('https://a.com/', 'http://b.com/a.png') === null, '그림 주소 붙이기');
$png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAADIAAAAyCAIAAACRXR/mAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAAUElEQVRYhe3OMQHAIADAMMDSPOEJtzOwpxc7EgWZzz7jf9btwDetQqvQKrQKrUKr0Cq0Cq1Cq9AqtAqtQqvQKrQKrUKr0Cq0Cq1Cq9AqtIoXIFMBlmP9JdcAAAAASUVORK5CYII=');
$n = 0; $bad = false; $l = new LinkCard($cfg, "$dir/card", $who, function (string $u, int $max) use (&$n, &$bad, $png) { $n++; if ($bad) return null; return str_ends_with($u, '.png') ? ['url' => $u, 'type' => 'image/png', 'body' => $png] : ['url' => 'https://b.com/final', 'type' => 'text/html', 'body' => "<title>  새\n 글 </title><meta property=og:image content=/p.png>"]; });
$r = $ask($l, 'https://a.com/1'); $check($r[0] === 200 && $r[1]['card']['title'] === '새 글' && $r[1]['card']['host'] === 'b.com' && str_starts_with((string) $r[1]['card']['image'], 'data:image/'), '카드');
$ask($l, 'https://a.com/1', 2000); $check($n === 2, '하루 동안 다시 받지 않음'); $ask($l, 'https://a.com/1', 1000 + 86400); $check($n === 4, '하루 뒤 다시 받음');
$check(!str_contains(implode('', scandir("$dir/card")), 'a.com') && !str_contains((string) file_get_contents(glob("$dir/card/*.json")[0]), 'a.com/1'), '주소를 적어 두지 않음');
$y = new LinkCard($cfg, "$dir/card", $who, fn (string $u, int $max) => str_contains($u, 'oembed') ? ['url' => $u, 'type' => 'application/json', 'body' => json_encode(['html' => '<iframe src="x" title="설명회 &amp; 라이브"></iframe>'])] : (str_contains($u, 'ytimg') ? null : ['url' => $u, 'type' => 'text/html', 'body' => '<title> - YouTube</title><meta name="title" content="">']));
$check($ask($y, 'https://www.youtube.com/live/zVHsFPOj2H8')[1]['card'] === ['title' => '설명회 & 라이브', 'text' => '', 'host' => 'www.youtube.com', 'image' => null], '유튜브가 제목을 비워 줄 때');
foreach ([[], ['linkCard' => false], ['linkCard' => 1]] as $o) $check($ask(new LinkCard($o + array_diff_key($cfg, ['linkCard' => 1]), "$dir/card", $who, fn () => throw new Exception('열면 안 됨')), 'https://a.com/9')[0] === 404, '꺼져 있으면 열지 않음');
$bad = true; $check($ask($l, 'https://a.com/2') === [200, ['card' => null]], '못 받으면 카드 없음');
$check($ask($l, 'https://a.com/1', 1000, ['origin' => 'https://evil.test'] + $H)[0] === 403 && $ask($l, 'https://a.com/1', 1000, ['authorization' => 'Bearer bad-token-22'] + $H)[0] === 401 && $ask($l, 'http://127.0.0.1/')[0] === 400 && $l->handle('GET', $H, '', 1)[0] === 405, '로그인·주소 확인');
for ($i = 0; $i < 41; $i++) $r = $ask($l, 'https://a.com/1', 60000); $check($r[0] === 429, '1분 한도');
$end(); echo "link card: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
