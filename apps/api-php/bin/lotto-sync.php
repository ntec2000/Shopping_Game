<?php
declare(strict_types=1);
// 로또 역대 당첨 번호 모으기 (선택). cron 없이도 6시간마다 첫 요청 때 5회차씩 자동으로 모은다.
// 처음 한 번 몰아서 받으려면: php /kg-api/bin/lotto-sync.php  (한 번에 300회차, 다 받을 때까지 여러 번 실행)
//   10 0 * * 0 php /path/kg-api/bin/lotto-sync.php
require __DIR__ . '/../src/autoload.php';

use Kkb\Db;
use Kkb\Services\LottoDraws;

$root = dirname(__DIR__);
$c = is_file("$root/config.php") ? (array) require "$root/config.php" : [];
$conf = fn (string $k, string $d = '') => (string) (getenv($k) ?: ($c[$k] ?? $d));
$ld = new LottoDraws(new Db($conf('KG_DB_DSN'), $conf('KG_DB_USER'), $conf('KG_DB_PASS')));
if ($conf('KG_LOTTO_URL') !== '') $ld->url = $conf('KG_LOTTO_URL');
$r = $ld->sync(300);
echo "추가 {$r['added']}회차, 마지막 {$r['latest']}회" . ($r['error'] ? " · {$r['error']}" : '') . "\n";
