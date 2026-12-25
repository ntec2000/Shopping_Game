<?php
declare(strict_types=1);
// 오래된 기록 정리. 서버 예약 작업이 하루 한 번 돌린다(새벽). 화면 요청 안에서는 돌지 않는다.
//   php db-tidy.php <설정 파일>     또는 KG_SWEEP_CONFIG=<설정 파일>  (pay-sweep.php와 같은 설정 파일)
// - kg_rate_limits: 1분 단위 횟수 줄. 하루 지난 것은 쓸 데가 없다(가장 긴 제한 창도 하루).
// - kg_idempotency: 같은 요청을 두 번 처리하지 않게 남긴 답. 30일 지난 것은 앱이 다시 보내지 않는다.
// 한 번에 5,000줄씩 나눠 지워 잠금을 짧게 한다. 센 수만 찍고 회원 정보는 쓰지 않는다.
require __DIR__ . '/../src/autoload.php';

use Kkb\Db;

$until = microtime(true) + 240; set_time_limit(250);
$file = $argv[1] ?? (getenv('KG_SWEEP_CONFIG') ?: '');
$KG = $file !== '' && is_file($file) ? (array) require $file : [];
$conf = static fn (string $k, string $d = ''): string => (string) ($KG[$k] ?? (getenv($k) !== false ? getenv($k) : $d));
$lock = @fopen(rtrim($conf('KG_SWEEP_LOCK_DIR', sys_get_temp_dir()), '/\\') . '/kg-db-tidy.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) { echo "skip: running\n"; exit(0); }
try { $db = new Db($conf('KG_DB_DSN'), $conf('KG_DB_USER'), $conf('KG_DB_PASS')); } catch (Throwable) { fwrite(STDERR, "db: unavailable\n"); exit(1); }
$jobs = [
    'rate' => 'DELETE FROM kg_rate_limits WHERE window_start < UTC_TIMESTAMP() - INTERVAL 1 DAY LIMIT 5000',
    'idem' => 'DELETE FROM kg_idempotency WHERE created_at < UTC_TIMESTAMP(3) - INTERVAL 30 DAY LIMIT 5000',
];
foreach ($jobs as $name => $sql) {
    $n = 0;
    do { $k = $db->pdo->exec($sql); $n += (int) $k; } while ($k >= 5000 && microtime(true) < $until);
    echo "$name: $n\n";
}
// 보낸 뒤 기한이 지난 택배 주문은 받은 것으로 바꾼다
echo 'auto-received: ' . Kkb\Services\Mall::autoReceive($db, $until) . "\n";
// 14일 동안 받지 않은 선물은 끝내고 재고를 되돌린다
try { echo 'expired-gifts: ' . Kkb\Services\MallGifts::expire($db, $until) . "\n"; } catch (PDOException) { echo "expired-gifts: 0\n"; } // 0080 전 DB
try { Kkb\Services\Withdraw::tidy($db); echo "leave-reasons: ok\n"; } catch (PDOException) { echo "leave-reasons: 0\n"; } // 0084 전 DB
try { Kkb\Services\OpenPolls::tidy($db); echo "open-polls: ok\n"; } catch (PDOException) { echo "open-polls: 0\n"; } // 0083 전 DB
try { Kkb\Services\Surveys::tidy($db); echo "surveys: ok\n"; } catch (PDOException) { echo "surveys: 0\n"; } // 0085 전 DB
// 노래방 곡 목록: 매일 새 곡을 더하고 7일마다 전체를 다시 확인한다. 실패하면 이전 목록을 그대로 둔다
try { $sing = new Kkb\Services\Karaoke($db); $sing->key = trim($conf('KG_YOUTUBE_KEY')); echo 'karaoke: ' . json_encode($sing->refresh(min($until, microtime(true) + 150), true)) . "\n"; } catch (Throwable $e) { echo 'karaoke: failed ' . $e::class . "\n"; }
// 쇼핑몰 사진: 하루 지난 것 가운데 어디에도 쓰이지 않는 것만 지운다. 사진 올리기 안에서 하면 느려서 여기서만 한다
$dir = $conf('KG_UPLOAD_DIR');
if ($dir !== '' && is_dir($dir)) {
    echo 'orphan-photos: ' . Kkb\Services\Mall::sweepOrphans($db, $dir, $until) . "\n";
}
