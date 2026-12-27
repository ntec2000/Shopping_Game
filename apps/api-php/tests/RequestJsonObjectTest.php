<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';
use Kkb\Http\ApiError;
use Kkb\Http\Request;
foreach (['[]', '[1,2]', 'null', 'true', '"text"'] as $body) {
    try {
        (new Request('POST', '/', [], $body))->json();
        throw new RuntimeException('JSON 객체가 아닌 본문 허용: ' . $body);
    } catch (ApiError $e) {
        if ($e->status !== 422) throw $e;
    }
}
foreach (['{}', '{"value":1}'] as $body) {
    (new Request('POST', '/', [], $body))->json();
}
echo "JSON object: 7 checks passed\n";

