<?php
declare(strict_types=1);
// php tests/EventsTest.php — 전국 공연·행사: 꺼짐, 키 없을 때 예시, KOPIS·TourAPI 파싱, 캐시·실패 시 옛 데이터, 필터 (DB 없이 sqlite 메모리)
require __DIR__ . '/../src/autoload.php';
use Kkb\Config;
use Kkb\Db;
use Kkb\Services\Events;

$fail = 0; $pass = 0;
$check = function (bool $ok, string $name) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };

$db = (new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
$pdo = new PDO('sqlite::memory:', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$pdo->exec('CREATE TABLE kg_app_config (config_key TEXT PRIMARY KEY, config_value TEXT, policy_version TEXT)');
(fn ($p) => $this->pdo = $p)->call($db, $pdo);
$cfgWith = function (int $on): Config { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); $v = Config::DEFAULTS; $v['features']['events'] = $on; (fn ($x) => $this->values = $x)->call($c, $v); return $c; };
$dir = sys_get_temp_dir() . '/kg-ev-test-' . getmypid(); @mkdir($dir);
$mk = function (int $on = 1) use ($db, $cfgWith, $dir) { $e = new Events($db, $cfgWith($on)); $e->cacheDir = $dir; $e->samplePath = __DIR__ . '/../../../data/events-sample.json'; return $e; };
$today = Events::today();
$plus = fn (int $n) => (new DateTimeImmutable($today))->modify("+$n days")->format('Y-m-d');

$check($mk(0)->feed() === ['on' => false, 'items' => []], '기능 꺼짐(기본): 빈 목록');

// 키 없음 → 예시
$f = $mk()->feed();
$check($f['on'] && $f['sample'] && $f['total'] > 5 && $f['credits'] === [], '키 없음: 예시 데이터, 출처 없음');
$check(count(array_filter($f['items'], fn ($e) => $e['end'] < $today)) === 0, '끝난 행사는 안 나옴');
$check(array_unique(array_column($mk()->feed(['region' => '강원'])['items'], 'region')) === ['강원'], '지역 필터');
$check(array_unique(array_column($mk()->feed(['kind' => 'festival'])['items'], 'kind')) === ['festival'], '종류 필터');
$check($mk()->feed(['region' => '<script>'])['total'] === $f['total'], '이상한 지역 값은 무시');
$one = $mk()->feed(['from' => $plus(3), 'to' => $plus(3)]);
$check(count(array_filter($one['items'], fn ($e) => $e['start'] > $plus(3) || $e['end'] < $plus(3))) === 0 && $one['total'] > 0, '날짜 필터');

// 파싱
$kx = '<?xml version="1.0" encoding="UTF-8"?><dbs><db><mt20id>PF123456</mt20id><prfnm>테스트 &lt;b&gt;뮤지컬&lt;/b&gt;</prfnm><prfpdfrom>' . str_replace('-', '.', $today) . '</prfpdfrom><prfpdto>' . str_replace('-', '.', $plus(10)) . '</prfpdto><fcltynm>어느 극장</fcltynm><poster>http://x/p.gif</poster><area>경상북도</area><genrenm>뮤지컬</genrenm></db>'
    . '<db><mt20id>../evil</mt20id><prfnm>x</prfnm><prfpdfrom>2026.01.01</prfpdfrom><prfpdto>2026.01.02</prfpdto></db></dbs>';
$k = Events::parseKopis($kx);
$check(count($k) === 1 && $k[0]['region'] === '경북' && $k[0]['title'] === '테스트 뮤지컬' && str_ends_with($k[0]['href'], 'mt20Id=PF123456') && !isset($k[0]['poster']), 'KOPIS 파싱 (태그 제거, 지역, 포스터 안 씀, 이상한 id 거름)');
$check(Events::parseKopis('<!DOCTYPE x [<!ENTITY a "b">]><dbs/>') === null, 'XML 엔티티 차단');
$tj = json_encode(['response' => ['header' => ['resultCode' => '0000'], 'body' => ['items' => ['item' => [
    ['contentid' => '111', 'title' => '눈꽃 축제', 'addr1' => '강원특별자치도 평창군', 'eventstartdate' => str_replace('-', '', $plus(-3)), 'eventenddate' => str_replace('-', '', $plus(5))],
    ['contentid' => '222', 'title' => '먼 축제', 'addr1' => '제주특별자치도', 'eventstartdate' => '20991231', 'eventenddate' => '20991231'],
]]]]], JSON_UNESCAPED_UNICODE);
$t = Events::parseTour($tj, $plus(60));
$check(count($t) === 1 && $t[0]['region'] === '강원' && $t[0]['kind'] === 'festival' && str_starts_with($t[0]['href'], 'https://korean.visitkorea.or.kr/'), 'TourAPI 파싱 (먼 미래 제외)');
$check(Events::parseTour('{"response":{"header":{"resultCode":"30"}}}', $plus(60)) === null, 'TourAPI 오류 응답');
$check(Events::region('전북특별자치도 전주시') === '전북' && Events::region('세종특별자치시') === '세종' && Events::region('해외') === '기타', '지역 이름 정리');

// 키 있음: 캐시, 실패 시 옛 데이터 유지, 키는 주소에만 (응답·관리자 화면엔 없음)
$calls = 0; $down = false;
$e = $mk(); $e->kopisKey = 'SECRETKOPIS'; $e->tourKey = 'SECRET%2BTOUR';
$e->fetcher = function (string $url) use (&$calls, &$down, $kx, $tj) { $calls++; if ($down) return null; return str_contains($url, 'kopis') ? $kx : $tj; };
$f = $e->feed();
$check(!$f['sample'] && $f['total'] === 2 && count($f['credits']) === 2 && $calls === 2, '실제 소스 2개 → 2건, 출처 2개');
$e->feed(); $check($calls === 2, '캐시 안에서는 다시 안 가져옴');
$down = true; $r = $e->refresh();
$check($r['count'] === 2 && $r['errors'] === ['kopis', 'tour'], '소스 실패해도 옛 데이터 유지');
$view = json_encode($e->adminView());
$check(!str_contains($view, 'SECRET') && !str_contains(json_encode($e->feed()), 'SECRET') && str_contains($view, '"kopis":true'), '키 값은 화면·응답에 안 나감');
$e->save(['kopis' => false, 'tour' => true, 'ttlMin' => 120]);
$check($e->settings() === ['kopis' => false, 'tour' => true, 'ttlMin' => 120], '설정 저장');
try { $e->save(['ttlMin' => 5]); $check(false, '짧은 주기 거부'); } catch (\Kkb\Http\ApiError) { $check(true, '짧은 주기 거부'); }

array_map('unlink', glob("$dir/*") ?: []); @rmdir($dir);
echo "Events: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
