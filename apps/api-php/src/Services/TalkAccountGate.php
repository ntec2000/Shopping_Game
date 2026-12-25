<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;

/** Only the local Synapse admin endpoint may receive the server credential. */
final class TalkAccountGate
{
    private const QUIET = 3600;
    private array $allowed = [];

    /** @param ?\Closure(string):int $changedAt 관리자 임시 번호로 톡 비밀번호가 바뀐 시각(톡 서버 talk-handles/temp-pass.json), 없으면 0 */
    public function __construct(private readonly \Closure $lookup, private readonly ?\Closure $changedAt = null) {}

    public static function local(string $configPath): self
    {
        $changed = static function (string $id) use ($configPath): int {
            $cfg = is_readable($configPath) ? require $configPath : [];
            // 톡 서버 TempPass::changedMap과 같은 규칙: 본 파일, 깨지면 .bak, 둘 다 깨지면 막는다. 둘 다 없을 때만 0
            $f = rtrim((string) ($cfg['handleDir'] ?? dirname($configPath) . '/talk-handles'), '/\\') . '/temp-pass-changed.json';
            foreach ([$f, "$f.bak"] as $p) { if (!is_file($p)) continue; $x = json_decode((string) @file_get_contents($p), true); if (is_array($x)) return (int) ($x[$id] ?? 0); }
            if (is_file($f) || is_file("$f.bak")) throw new \RuntimeException('temp-pass');
            return 0;
        };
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
        }, $changed);
    }

    /** @param ?int $issuedAt 쿠키를 만든 시각. 그 뒤에 관리자 도움으로 톡 비밀번호가 바뀌었으면 쿠키를 받지 않는다(톡에서 다시 로그인하면 새 쿠키) */
    public function check(string $id, ?int $issuedAt = null, ?int $now = null): void
    {
        if ($this->changedAt !== null) {
            try { $at = ($this->changedAt)($id); } catch (\Throwable) { throw new ApiError(503, 'TALK_STATE_UNAVAILABLE', '톡 계정 상태를 확인하지 못했어요'); }
            // 바뀌기 전에 받아 둔 톡 증명(수명 1시간)으로 다시 들어오지 못하게, 바뀐 뒤 1시간은 새 쇼핑 로그인을 쉬고 그때까지 만든 쿠키도 받지 않는다
            if ($at > 0 && ($issuedAt ?? ($now ?? time())) < $at + self::QUIET) throw new ApiError(401, 'TALK_PASSWORD_CHANGED', '톡 비밀번호가 바뀌었어요. 한 시간 뒤 톡에서 다시 로그인해 주세요');
        }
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
