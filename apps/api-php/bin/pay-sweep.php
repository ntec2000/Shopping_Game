<?php
declare(strict_types=1);
// 결제 확인 중 쓸기. 서버 예약 작업이 1분마다 돌린다(화면 요청 안에서는 돌지 않는다). features.pay가 꺼져 있으면 바로 끝난다.
//   php pay-sweep.php <설정 파일>     또는 KG_SWEEP_CONFIG=<설정 파일>
// 설정 파일: 값을 배열로 돌려주는 PHP 파일(config.php와 같은 모양). 쓰는 이름: KG_DB_DSN, KG_DB_USER, KG_DB_PASS, KG_ENV, KG_PAY_PROVIDER, KG_PAY_TEST, KG_PAY_TEST_SECRET
//   (결제사를 붙이면 그 결제사의 열쇠 이름이 더해진다). 잠금 파일은 KG_SWEEP_LOCK_DIR(없으면 이 계정의 임시 폴더)에 둔다.
// 화면과 기록에는 센 수와 결제 번호만 나온다. 접속 정보·주문한 사람은 쓰지 않는다.
require __DIR__ . '/../src/autoload.php';

use Kkb\{App, Config, Db};
use Kkb\Auth\KakkabaSessionAuth;
use Kkb\Coupons\KgCouponClient;

$until = microtime(true) + 45; set_time_limit(50);
$file = $argv[1] ?? (getenv('KG_SWEEP_CONFIG') ?: '');
$KG = $file !== '' && is_file($file) ? (array) require $file : [];
$conf = static fn (string $k, string $d = ''): string => (string) ($KG[$k] ?? (getenv($k) !== false ? getenv($k) : $d));
$dir = $conf('KG_SWEEP_LOCK_DIR', sys_get_temp_dir());
$lock = @fopen(rtrim($dir, '/\\') . '/kg-pay-sweep.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) { echo "skip: running\n"; exit(0); } // 앞 작업이 아직 돌면 건너뛴다
try {
    $db = new Db($conf('KG_DB_DSN'), $conf('KG_DB_USER'), $conf('KG_DB_PASS'));
} catch (Throwable) { fwrite(STDERR, "db: unavailable\n"); exit(1); }
$cfg = Config::load($db);
if (!$cfg->get('features.pay')) { echo "skip: pay off\n"; exit(0); }
$app = new App($db, new KakkabaSessionAuth(), new KgCouponClient($db), false, $cfg);
$app->gateway = Kkb\Pay\TestGateway::select($conf('KG_ENV', 'production'), $conf('KG_PAY_PROVIDER'), $conf('KG_PAY_TEST') === '1', $conf('KG_PAY_TEST_SECRET'), []);
$done = $app->payments()->sweep(20, $until);
echo "checked {$done['checked']}, retried {$done['retried']}\n";
