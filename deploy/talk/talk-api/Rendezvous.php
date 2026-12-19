<?php
declare(strict_types=1);

/**
 * QR로 PC 로그인 중계함. 휴대폰이 넣은 암호문(PC만 열 수 있음)을 PC가 한 번 꺼내 가면 지운다.
 * - 내용은 암호문뿐(토큰 원문을 모름). 120초 지나면 버림. 같은 칸에 두 번 못 넣음.
 * - IP당 1분 30번까지. 파일 저장(작은 PC 서버, DB 불필요).
 */
final class Rendezvous
{
    private const TTL = 120;
    /** @param array{dir:string, origin:string, perMinute?:int} $cfg */
    public function __construct(private array $cfg, private ?\Closure $now = null) {}

    private function now(): int { return $this->now ? ($this->now)() : time(); }

    /** @return array{0:int,1:array<string,mixed>} */
    public function handle(string $method, string $query, string $body, string $ip, string $origin): array
    {
        if ($origin !== '' && $origin !== $this->cfg['origin']) return [403, ['code' => 'ORIGIN']];
        if (!$this->rate($ip)) return [429, ['code' => 'RATE_LIMIT']];
        parse_str($query, $q);
        $rid = is_string($q['rid'] ?? null) ? $q['rid'] : '';
        if (!preg_match('/^[A-Za-z0-9_-]{22}$/', $rid)) return [400, ['code' => 'BAD_RID']];
        $dir = $this->cfg['dir'];
        if (!is_dir($dir)) @mkdir($dir, 0700, true);
        $this->sweep($dir);
        $file = $dir . '/' . $rid . '.json';
        if ($method === 'POST') {
            $box = json_decode($body, true);
            if (!is_array($box) || count($box) !== 3) return [400, ['code' => 'BAD_BOX']];
            foreach (['pub' => 87, 'iv' => 16] as $k => $len) if (!is_string($box[$k] ?? null) || !preg_match('/^[A-Za-z0-9_-]{' . $len . '}$/', $box[$k])) return [400, ['code' => 'BAD_BOX']];
            if (!is_string($box['data'] ?? null) || !preg_match('/^[A-Za-z0-9_-]{40,2048}$/', $box['data'])) return [400, ['code' => 'BAD_BOX']];
            $h = @fopen($file, 'x'); // 이미 있으면 실패 → 한 칸에 한 번만
            if ($h === false) return [409, ['code' => 'TAKEN']];
            fwrite($h, json_encode(['at' => $this->now(), 'box' => $box]));
            fclose($h);
            return [201, ['ok' => true]];
        }
        if ($method === 'GET') {
            $tmp = $file . '.' . bin2hex(random_bytes(4));
            if (!@rename($file, $tmp)) return [404, ['code' => 'EMPTY']]; // 아직 없음 → PC는 2초 뒤 다시
            $row = json_decode((string) @file_get_contents($tmp), true);
            @unlink($tmp);
            if (!is_array($row) || $this->now() - (int) ($row['at'] ?? 0) > self::TTL) return [410, ['code' => 'EXPIRED']];
            return [200, ['box' => $row['box']]];
        }
        return [405, ['code' => 'METHOD']];
    }

    private function sweep(string $dir): void
    {
        if (random_int(1, 20) !== 1) return;
        foreach (glob($dir . '/*.json') ?: [] as $f) if ($this->now() - (int) @filemtime($f) > self::TTL) @unlink($f);
    }

    private function rate(string $ip): bool
    {
        $dir = $this->cfg['dir'] . '/rate';
        if (!is_dir($dir)) @mkdir($dir, 0700, true);
        $f = $dir . '/' . hash('sha256', $ip) . '-' . intdiv($this->now(), 60);
        $n = (int) @file_get_contents($f) + 1;
        @file_put_contents($f, (string) $n, LOCK_EX);
        return $n <= ($this->cfg['perMinute'] ?? 30);
    }
}
