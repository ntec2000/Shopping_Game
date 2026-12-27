<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';
use Kkb\Http\ApiError;
use Kkb\Services\Owner;
foreach ([['date','2026-02-30'], ['date','2026-02-29'], ['kstDt','2026-02-30T12:00'], ['kstDt','2026-01-01T24:00']] as [$method,$value]) {
    try {
        (new ReflectionMethod(Owner::class, $method))->invoke(null, $value, '날짜');
        throw new RuntimeException("잘못된 날짜 허용: $value");
    } catch (ApiError $e) {
        if ($e->status !== 422) throw $e;
    }
}
foreach ([['date','2028-02-29'], ['kstDt','2028-02-29T23:59']] as [$method,$value]) {
    (new ReflectionMethod(Owner::class, $method))->invoke(null, $value, '날짜');
}
echo "Owner dates: 6 checks passed\n";
