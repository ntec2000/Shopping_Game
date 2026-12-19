<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';
use Kkb\Auth\MatrixOpenId;
use Kkb\Http\ApiError;

$n = 0;
$check = static function (bool $ok) use (&$n): void { if (!$ok) throw new RuntimeException('검증 실패 ' . ($n + 1)); $n++; };
$reject = static function (callable $fn, int $status) use ($check): void { try { $fn(); $check(false); } catch (ApiError $e) { $check($e->status === $status); } };
$auth = new MatrixOpenId('chat.example.org', 'https://matrix.example.org');
$body = ['matrix_server_name' => 'chat.example.org', 'token_type' => 'Bearer', 'access_token' => 'valid-token'];
$check($auth->validateInput($body) === 'valid-token');
$check($auth->subject(['sub' => '@alice:chat.example.org']) === '@alice:chat.example.org');
foreach (['evil.example', 'chat.example.org.evil', 'https://chat.example.org'] as $host) $reject(fn () => $auth->validateInput(array_replace($body, ['matrix_server_name' => $host])), 401);
foreach (['', "token\nheader", str_repeat('x', 2049), [], null] as $token) $reject(fn () => $auth->validateInput(array_replace($body, ['access_token' => $token])), 401);
$reject(fn () => $auth->validateInput(array_replace($body, ['token_type' => 'bearer'])), 401);
foreach (['@a:evil.example', '@a:chat.example.org.evil', "@a:chat.example.org\n", '@:chat.example.org', [], null] as $sub) $reject(fn () => $auth->subject(['sub' => $sub]), 401);
foreach (['http://matrix.example.org', 'https://a@matrix.example.org', 'https://matrix.example.org?x=1', 'https://matrix.example.org/#x', 'https://matrix.example.org/path'] as $url) $reject(fn () => (new MatrixOpenId('chat.example.org', $url))->validateInput($body), 503);
$reject(fn () => (new MatrixOpenId('', ''))->validateInput($body), 503);
echo "Matrix OpenID: $n checks passed\n";
