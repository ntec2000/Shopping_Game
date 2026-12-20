<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';

use Kkb\Http\ApiError;
use Kkb\Services\ReturnPolicy;

$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void {
    if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; }
};
$error = function (callable $fn, string $code) use ($check): void {
    try { $fn(); $check(false, $code); }
    catch (ApiError $e) { $check($e->codeName === $code, $code); }
};

foreach (['return', 'exchange'] as $type) foreach (['broken', 'wrong', 'size', 'mind'] as $reason) {
    $check(ReturnPolicy::request(['type' => $type, 'reason' => $reason]) === ['type' => $type, 'reason' => $reason, 'detail' => ''], '유효한 신청');
}
$check(ReturnPolicy::request(['type' => 'return', 'reason' => 'broken', 'detail' => '  파손  '])['detail'] === '파손', '상세 공백 정리');
$check(ReturnPolicy::request(['type' => 'return', 'reason' => 'broken', 'detail' => str_repeat('가', 600)])['detail'] === str_repeat('가', 600), '한글 600자 허용');
$error(fn () => ReturnPolicy::request(['type' => 'return', 'reason' => 'broken', 'detail' => str_repeat('가', 601)]), 'BAD_RETURN_DETAIL');
$error(fn () => ReturnPolicy::request(['type' => 'refund', 'reason' => 'broken']), 'BAD_RETURN_TYPE');
$error(fn () => ReturnPolicy::request(['type' => 'return', 'reason' => 'unknown']), 'BAD_RETURN_REASON');
$error(fn () => ReturnPolicy::request(['type' => 'return', 'reason' => 'broken', 'detail' => "a\0b"]), 'BAD_RETURN_DETAIL');
$error(fn () => ReturnPolicy::request(['type' => 'return', 'reason' => 'broken', 'detail' => "\xFF"]), 'BAD_RETURN_DETAIL');
$error(fn () => ReturnPolicy::request(['type' => 'return', 'reason' => 'broken', 'amount' => 100]), 'UNKNOWN_FIELD');
$check(ReturnPolicy::decide('requested', 'approve') === 'approved', '요청 승인');
$check(ReturnPolicy::decide('requested', 'reject') === 'rejected', '요청 반려');
foreach (['approved', 'rejected', 'unknown'] as $state) $error(fn () => ReturnPolicy::decide($state, 'approve'), 'BAD_RETURN_STATUS');
$error(fn () => ReturnPolicy::decide('requested', 'refund'), 'BAD_RETURN_ACTION');
echo "Return policy: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
