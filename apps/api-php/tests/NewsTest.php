<?php
declare(strict_types=1);
// php tests/NewsTest.php — 한 줄 공지 티커: 켜기·끄기, 링크 검사, 끝난 공지, 긴급 먼저 (DB 없이 sqlite 메모리)
require __DIR__ . '/../src/autoload.php';
use Kkb\Config;
use Kkb\Db;
use Kkb\Services\News;

$fail = 0; $pass = 0;
$check = function (bool $ok, string $name) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };

$db = (new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
$pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$pdo->exec('CREATE TABLE kg_app_config (config_key TEXT PRIMARY KEY, config_value TEXT, policy_version TEXT)');
(fn ($p) => $this->pdo = $p)->call($db, $pdo);
$cfgWith = function (int $on): Config { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); $v = Config::DEFAULTS; $v['features']['news'] = $on; (fn ($x) => $this->values = $x)->call($c, $v); return $c; };

$check((new News($db, $cfgWith(0)))->feed() === ['on' => false, 'items' => []], '기능 꺼짐(기본): 빈 목록');
$n = new News($db, $cfgWith(1));
$bad = function (array $b) use ($n) { try { $n->save($b); return false; } catch (\Kkb\Http\ApiError) { return true; } };
$check($bad(['manual' => [['text' => 'x', 'href' => 'javascript:alert(1)']]]) && $bad(['manual' => [['text' => 'x', 'href' => 'http://a.com']]]), '링크: 앱 경로·https만');
$check($bad(['manual' => [['text' => str_repeat('가', 81)]]]), '80자 넘으면 거부');
$n->save(['speed' => 'fast', 'manual' => [['text' => '이벤트 <b>안내</b>', 'href' => '#/live'], ['text' => '끝난 공지', 'until' => '2020-01-01T00:00'], ['text' => '긴급 점검', 'urgent' => true, 'href' => 'https://kkakkaba.com/notice'], ['text' => '   ']]]);
$f = $n->feed();
$check($f['on'] && $f['speed'] === 'fast' && count($f['items']) === 2, '끝난 공지·빈 줄 빠짐');
$check($f['items'][0]['title'] === '긴급 점검' && $f['items'][0]['urgent'] && $f['items'][1]['title'] === '이벤트 안내', '긴급 먼저, 태그 제거');
$check($n->settings()['manual'][1]['until'] === '2020-01-01T00:00+09:00', '끝나는 때는 한국 시간');

echo "News: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
