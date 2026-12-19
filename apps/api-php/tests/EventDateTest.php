<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';
use Kkb\Services\Events;
$parse = new ReflectionMethod(Events::class, 'date');
foreach (['2026-1231', '202612-31', '20260229'] as $input) {
    if ($parse->invoke(null, $input) !== null) throw new RuntimeException('잘못된 날짜 허용: '.$input);
}
foreach (['20261231', '2026-12-31'] as $input) {
    if ($parse->invoke(null, $input) !== '2026-12-31') throw new RuntimeException('정상 날짜 거부: '.$input);
}
echo "Event dates: 5 checks passed\n";
