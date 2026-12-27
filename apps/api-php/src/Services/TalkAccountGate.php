<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;

/** Only the local Synapse admin endpoint may receive the server credential. */
final class TalkAccountGate
{
    private array $allowed = [];

    public function __construct(private readonly \Closure $lookup) {}

    public static function local(string $configPath): self
    {
        return new self(static function (string $id) use ($configPath): ?array {
            $cfg = is_readable($configPath) ? require $configPath : [];
            $base = rtrim((string) ($cfg['synapse'] ?? ''), '/');
            $token = $cfg['adminToken'] ?? null;
            if (!preg_match('~^https?://127\.0\.0\.1:[0-9]{1,5}$~D', $base)
                || !is_string($token) || !preg_match('/^[!-~]+$/D', $token)) return null;
            $ch = curl_init($base . '/_synapse/admin/v2/users/' . rawurlencode($id));
            curl_setopt_array($ch, [
                CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $token],
                CURLOPT_PROXY => '', CURLOPT_FOLLOWLOCATION => false, CURLOPT_RETURNTRANSFER => true,
                CURLOPT_CONNECTTIMEOUT => 2, CURLOPT_TIMEOUT => 4, CURLOPT_MAXFILESIZE => 262144,
            ]);
            $body = curl_exec($ch);
            if (!is_string($body) || curl_getinfo($ch, CURLINFO_RESPONSE_CODE) !== 200) return null;
            $data = json_decode($body, true);
            return is_array($data) ? $data : null;
        });
    }

    public function check(string $id): void
    {
        if (isset($this->allowed[$id])) return; // this instance lives for one HTTP request
        try { $user = ($this->lookup)($id); } catch (\Throwable) { $user = null; }
        if (($user['name'] ?? null) !== $id || !is_bool($user['suspended'] ?? null)) {
            throw new ApiError(503, 'TALK_STATE_UNAVAILABLE', '톡 계정 상태를 확인하지 못했어요');
        }
        if ($user['suspended'] || !empty($user['deactivated']) || !empty($user['locked'])) {
            throw new ApiError(403, 'TALK_ACCOUNT_BLOCKED', '톡에서 초대 및 계정 상태를 확인해 주세요');
        }
        $this->allowed[$id] = true;
    }
}
