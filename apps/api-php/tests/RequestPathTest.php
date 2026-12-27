<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';

use Kkb\Http\Request;

foreach ([
    ['/api', '/'],
    ['/api/v1/rewards', '/v1/rewards'],
    ['/apiary/v1/rewards', '/apiary/v1/rewards'],
    ['/apiv1/rewards', '/apiv1/rewards'],
] as [$uri, $expected]) {
    $_SERVER['REQUEST_URI'] = $uri;
    $actual = Request::fromGlobals('/api')->path;
    if ($actual !== $expected) throw new RuntimeException("경로 오류: $uri => $actual (기대: $expected)");
}
echo "Request paths: 4 checks passed\n";
