<?php
declare(strict_types=1);
// 선택: 전국 공연·행사를 미리 새로 가져온다. cron 없이도 앱 요청 때 자동 갱신되므로 없어도 된다.
//   0 * * * * php /path/kg-api/bin/events-refresh.php   (설정은 public/index.php 와 같은 config.php 를 읽음)
require __DIR__ . '/../src/autoload.php';

use Kkb\Config;
use Kkb\Db;
use Kkb\Services\Events;

$root = dirname(__DIR__);
$file = is_file("$root/config.php") ? "$root/config.php" : null;
$c = $file ? (array) require $file : [];
$conf = fn (string $k, string $d = '') => (string) (getenv($k) ?: ($c[$k] ?? $d));
$db = new Db($conf('KG_DB_DSN'), $conf('KG_DB_USER'), $conf('KG_DB_PASS'));
$ev = new Events($db, Config::load($db));
$data = is_dir("$root/data") ? "$root/data" : dirname($root, 2) . '/data';
$ev->samplePath = "$data/events-sample.json";
$ev->kopisKey = trim($conf('KG_KOPIS_KEY'));
$ev->tourKey = trim($conf('KG_TOUR_KEY'));
$ev->cacheDir = $conf('KG_CACHE_DIR');
$r = $ev->refresh();
echo ($r['sample'] ? '예시 데이터(키 없음)' : "공연·행사 {$r['count']}개") . ($r['errors'] ? ' / 실패: ' . implode(',', $r['errors']) : '') . "\n";
