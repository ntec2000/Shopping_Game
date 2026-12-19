<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';
use Kkb\Http\ApiError;
use Kkb\Services\Admin;
$parse = new ReflectionMethod(Admin::class, 'adDateUtc');
foreach (['2026-02-30','2026-13-01','2026-12-01 24:00','2026-12-01 00:60'] as $v) {
    try { $parse->invoke(null, $v); throw new RuntimeException('Invalid accepted: '.$v); }
    catch (ApiError $e) { if ($e->status !== 422) throw $e; }
}
if ($parse->invoke(null, '2028-02-29 09:00') !== '2028-02-29 00:00:00') throw new RuntimeException('UTC conversion failed');
if ($parse->invoke(null, '') !== null) throw new RuntimeException('Empty date failed');
echo "Admin ad dates: 6 checks passed\n";
