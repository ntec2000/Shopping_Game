<?php
declare(strict_types=1);
$base = getenv('KG_TEST_URL') ?: 'http://127.0.0.1:8099';
$pdo = new PDO((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$pdo->exec("SET time_zone = '+00:00'");
$pdo->exec("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', '{\"rateLimitPerMinute\": 100000}', 'test')");

$fail = 0; $pass = 0;
function check(bool $ok, string $name): void { global $fail, $pass; if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } }
function u(int $n): string { return sprintf('00000000-0000-4000-8000-%012d', $n); }
function idk(): string { return bin2hex(random_bytes(12)); }
function req(string $method, string $path, int $user = 1, ?array $body = null, ?string $key = null): array {
    global $base;
    $ch = curl_init($base . $path);
    $h = ['Content-Type: application/json'];
    if ($user > 0) $h[] = "Authorization: Bearer dev-$user";
    if (isset($GLOBALS['testNow'])) $h[] = 'X-KG-Test-Now: ' . $GLOBALS['testNow'];
    if ($method === 'POST') $h[] = 'Idempotency-Key: ' . ($key ?? idk());
    curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $h,
        CURLOPT_POSTFIELDS => $method === 'POST' ? json_encode($body ?? new stdClass()) : null]);
    $raw = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    return [$code, json_decode((string) $raw, true)];
}
/** 같은 요청 n개를 동시에 보낸다 */
function burst(int $n, string $path, int $user, callable $keyFn, ?array $body = null): array {
    global $base;
    $mh = curl_multi_init(); $hs = [];
    for ($i = 0; $i < $n; $i++) {
        $ch = curl_init($base . $path);
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_POSTFIELDS => json_encode($body ?? new stdClass()),
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', "Authorization: Bearer dev-$user", 'Idempotency-Key: ' . $keyFn($i)]]);
        curl_multi_add_handle($mh, $ch); $hs[] = $ch;
    }
    do { curl_multi_exec($mh, $running); curl_multi_select($mh); } while ($running);
    return array_map(fn ($ch) => [curl_getinfo($ch, CURLINFO_RESPONSE_CODE), json_decode((string) curl_multi_getcontent($ch), true)], $hs);
}
$sql = fn (string $q, array $p = []) => (function () use ($pdo, $q, $p) { $s = $pdo->prepare($q); $s->execute($p); return $s; })();
