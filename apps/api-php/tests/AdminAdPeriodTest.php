<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';
use Kkb\Http\ApiError;
use Kkb\Services\Admin;
$period = new ReflectionMethod(Admin::class, 'adPeriod');
try {
    $period->invoke(null, '2026-12-02 10:00', '2026-12-01 10:00');
    throw new RuntimeException('종료 시간이 더 이른 광고 허용');
} catch (ApiError $e) { if ($e->status !== 422) throw $e; }
foreach ([['2026-12-01', '2026-12-02'], [null, null], ['2026-12-01', null], [null, '2026-12-01']] as [$start,$end]) $period->invoke(null, $start, $end);
echo "Admin ad period: 5 checks passed\n";
