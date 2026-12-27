<?php
declare(strict_types=1);

/** 실제 서버에 보내 확인: 64KB까지는 받고, 1바이트라도 넘으면 413 */
$status = static function (int $size): int {
    $ch = curl_init((getenv('KG_TEST_URL') ?: 'http://127.0.0.1:8099') . '/v1/rewards/exchanges');
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Expect:'],
        CURLOPT_POSTFIELDS => '{"x":1}' . str_repeat(' ', $size - 7)]);
    curl_exec($ch);
    return (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
};
$ok = $status(65536); $over = $status(65537);
if ($ok === 0 || $ok === 413) throw new RuntimeException("크기 한도 이내 요청 거부: $ok");
if ($over !== 413) throw new RuntimeException("크기 한도 초과 요청을 허용함: $over");
echo "Request body: 2 checks passed\n";
