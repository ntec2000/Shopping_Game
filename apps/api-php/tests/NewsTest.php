<?php
declare(strict_types=1);
// php tests/NewsTest.php — 한 줄 뉴스 티커: RSS/Atom 읽기, 보안 거름, 캐시·오래된 캐시, 켜기·끄기 (DB 없이 sqlite 메모리)
require __DIR__ . '/../src/autoload.php';
use Kkb\Config;
use Kkb\Db;
use Kkb\Services\News;

$fail = 0; $pass = 0;
$check = function (bool $ok, string $name) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };

// sqlite 메모리 DB를 Db 안에 넣는다 (Db 생성자는 MariaDB 전용 SET 문을 써서)
$db = (new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
$pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$pdo->exec('CREATE TABLE kg_app_config (config_key TEXT PRIMARY KEY, config_value TEXT, policy_version TEXT)');
(fn ($p) => $this->pdo = $p)->call($db, $pdo);
$cfgWith = function (int $on): Config { $r = new ReflectionClass(Config::class); $c = $r->newInstanceWithoutConstructor(); $v = Config::DEFAULTS; $v['features']['news'] = $on; (fn ($x) => $this->values = $x)->call($c, $v); return $c; };

$rss = <<<XML
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>t</title>
<item><title><![CDATA[[속보] 한파 특보 <b>발효</b> &amp; 주의]]></title><link>https://news.example.com/a/1</link><pubDate>Sat, 12 Dec 2026 10:00:00 +0900</pubDate></item>
<item><title>일반 기사 제목</title><link>https://news.example.com/a/2</link><pubDate>Sat, 12 Dec 2026 09:00:00 +0900</pubDate></item>
<item><title>위험한 링크</title><link>javascript:alert(1)</link></item>
<item><title>http 링크</title><link>http://news.example.com/a/3</link></item>
</channel></rss>
XML;
$atom = '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>아톰 글</title><link rel="alternate" href="https://blog.example.com/p/1"/><updated>2026-12-12T01:00:00Z</updated></entry></feed>';

$r = News::parseFeed($rss, '예시');
$check(count($r) === 2, 'RSS: https 링크만 남김 (javascript:, http: 제외)');
$check($r[0]['title'] === '[속보] 한파 특보 발효 & 주의' && $r[0]['urgent'] === true && $r[1]['urgent'] === false, 'RSS: 태그 제거·엔티티 풀기·속보 표시');
$check($r[0]['at'] === '2026-12-12T01:00:00Z' && $r[0]['source'] === '예시', 'RSS: 시간 UTC, 출처 이름');
$a = News::parseFeed($atom, 'A');
$check(count($a) === 1 && $a[0]['href'] === 'https://blog.example.com/p/1', 'Atom 읽기');
$check(News::parseFeed('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><rss><channel><item><title>&e;</title><link>https://x.example.com/</link></item></channel></rss>', 'x') === null, 'XXE 문서 거부');
$check(News::parseFeed('not xml', 'x') === null, '깨진 문서는 실패');

// 꺼져 있으면 빈 목록
$n = new News($db, $cfgWith(0));
$check($n->feed() === ['on' => false, 'items' => []], '기능 꺼짐: 빈 목록');

$dir = sys_get_temp_dir() . '/kg-news-test-' . bin2hex(random_bytes(4)); mkdir($dir);
$calls = 0; $up = true;
$n = new News($db, $cfgWith(1));
$n->cacheDir = $dir;
$n->fetcher = function (string $url) use (&$calls, &$up, $rss) { $calls++; return $up ? $rss : null; };

// 저장 검사
$bad = function (array $b) use ($n) { try { $n->save($b); return false; } catch (\Kkb\Http\ApiError) { return true; } };
$check($bad(['sources' => [['type' => 'rss', 'url' => 'http://x.example.com/rss', 'label' => 'x']]]), 'http 주소 거부');
$check($bad(['sources' => [['type' => 'rss', 'url' => 'https://127.0.0.1/rss', 'label' => 'x']]]) && $bad(['sources' => [['type' => 'rss', 'url' => 'https://intranet.local/rss', 'label' => 'x']]]), 'IP·내부 주소 거부');
$check($bad(['sources' => [['type' => 'rss', 'url' => 'https://x.example.com/rss', 'label' => '']]]), '출처 이름 필수');
$n->save(['speed' => 'fast', 'manual' => [['text' => '오늘 21시 서버 점검', 'urgent' => true], ['text' => '끝난 공지', 'until' => '2020-01-01T00:00'], ['text' => '나쁜 링크', 'href' => 'javascript:x']],
    'sources' => [['type' => 'rss', 'url' => 'https://news.example.com/rss', 'label' => '예시뉴스']]]);
$f = $n->feed();
$check($f['on'] && $f['speed'] === 'fast' && count($f['items']) === 4, '공지 2 + RSS 2 (지난 공지 빠짐)');
$check($f['items'][0]['urgent'] && $f['items'][1]['urgent'] && !$f['items'][3]['urgent'], '긴급이 앞에');
$check(!isset(array_column($f['items'], 'href', 'title')['나쁜 링크']), '공지 링크도 https·앱 경로만');
$n->feed(); $n->feed();
$check($calls === 1, '5분 캐시: 외부 요청 1번 (첫 소스)');
// 캐시가 오래됐는데 소스가 죽으면 옛 결과를 그대로
foreach (glob("$dir/kg-news-*.json") as $file) { $j = json_decode(file_get_contents($file), true); $j['t'] -= 600; file_put_contents($file, json_encode($j)); }
$up = false;
$check(count($n->feed()['items']) === 4 && $calls === 2, '소스 실패: 1시간까지 옛 캐시 사용');
$n->feed();
$check($calls === 2, '실패 뒤 1분은 다시 안 부름');
$check($n->test(['type' => 'rss', 'url' => 'https://news.example.com/rss', 'label' => 'x'])['ok'] === false, '미리 가져오기: 실패 표시');
$check($n->test(['type' => 'naver', 'query' => '속보', 'label' => 'N'])['ok'] === false, '네이버 키 없으면 실패');

$up = true;
$n->save(['manual' => [['text' => '오늘 21시 서버 점검', 'urgent' => true]], 'sources' => [['type' => 'rss', 'url' => 'https://news.example.com/rss', 'label' => '예시뉴스'], ['type' => 'rss', 'url' => 'https://ent.example.com/rss', 'label' => '연예예시', 'cat' => 'entertainment']]]);
$all = $n->feed(); $ent = $n->feed('entertainment'); $eco = $n->feed('economy');
$check(count($all['items']) === 3 && array_column($all['cats'], 'id') === ['general', 'entertainment'], '분야 목록 (같은 제목은 한 번만)');
$check(count($eco['items']) === 2 && $eco['items'][1]['urgent'], '분야 고르기: 공지·속보는 늘 함께');
$check($n->feed('nope')['items'] === $all['items'], '모르는 분야는 전체');

array_map('unlink', glob("$dir/*")); rmdir($dir);
echo "News: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
