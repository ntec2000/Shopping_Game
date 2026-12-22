<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/** 추천은 서버가 검사한다. 남의 계정 데이터나 제외 이유는 응답하지 않는다. */
final class Suggest
{
    private $http;
    public function __construct(private readonly array $cfg, ?callable $http = null)
    {
        $this->http = $http ?? [LocalHttp::class, 'request'];
    }

    private static function valid(mixed $id): bool
    {
        return is_string($id) && strlen($id) <= 255
            && preg_match('/^@[a-z0-9._=\/+\-]+:(?:[A-Za-z0-9](?:[A-Za-z0-9.\-]*[A-Za-z0-9])?|\[[0-9A-Fa-f:]+\])(?::[0-9]{1,5})?$/D', $id) === 1;
    }

    public function handle(string $kind, string $method, array $headers, string $body, int $now): array
    {
        try {
            if (!in_array($kind, ['suggest', 'added'], true) || $method !== ($kind === 'suggest' ? 'POST' : 'GET')) return self::error(405, 'METHOD_NOT_ALLOWED');
            // 같은 출처 GET은 Origin이 없을 수 있다. POST와 명시된 Origin은 기존 방식으로 검사한다.
            if (($method === 'POST' || isset($headers['origin'])) && ($headers['origin'] ?? '') !== ($this->cfg['origin'] ?? null)) return self::error(403, 'FORBIDDEN_ORIGIN');
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/D', $headers['authorization'] ?? '', $m) !== 1) return self::error(401, 'UNAUTHORIZED');
            if (!LocalHttp::localUrl($this->cfg['synapse'] ?? null) || strlen((string) ($this->cfg['adminToken'] ?? '')) < 10) return self::error(503, 'DISABLED');
            [$s, $who] = $this->get('/_matrix/client/v3/account/whoami', $m[1]);
            if ($s === 0 || $s >= 500) return self::error(502, 'MATRIX_ERROR');
            $me = $who['user_id'] ?? null;
            if ($s !== 200 || !self::valid($me)) return self::error(401, 'UNAUTHORIZED');
            if (!$this->allow($kind, $me, $now)) return self::error(429, 'RATE_LIMITED');
            if ($kind === 'suggest') {
                $q = strlen($body) <= 16000 ? json_decode($body) : null;
                if (!$q instanceof \stdClass || count(get_object_vars($q)) !== 1 || !is_array($q->ids ?? null)
                    || count($q->ids) < 1 || count($q->ids) > 30) return self::error(400, 'BAD_REQUEST');
                foreach ($q->ids as $id) if (!self::valid($id)) return self::error(400, 'BAD_REQUEST');
                $ok = [];
                foreach ($q->ids as $id) if ($id !== $me && $this->eligible($id, $me, $m[1])) $ok[] = $id;
                return [200, ['ok' => $ok]];
            }
            $mine = $this->account($me);
            if ($mine === null) throw new \RuntimeException('MATRIX');
            $friends = self::friends($mine); $ids = []; $seen = [];
            // 전체 역색인이 없다. 회원을 100명씩 최대 1,000명만 보므로 이후 회원은 누락될 수 있다.
            for ($from = 0; $from < 1000; $from += 100) {
                [$s, $r] = $this->get('/_synapse/admin/v2/users?from=' . $from . '&limit=100&guests=false&deactivated=false&order_by=name&dir=f');
                if ($s !== 200 || !is_array($r['users'] ?? null) || !array_is_list($r['users'])) throw new \RuntimeException('MATRIX');
                foreach (array_slice($r['users'], 0, 100) as $u) {
                    $id = $u['name'] ?? null;
                    if (!self::valid($id) || $id === $me || isset($seen[$id]) || array_key_exists($id, $friends) || !empty($u['deactivated'])) continue;
                    $seen[$id] = true;
                    $data = $this->account($id);
                    if ($data !== null && array_key_exists($me, self::friends($data)) && $this->eligible($id, $me, $m[1], $data)) $ids[] = $id;
                    if (count($ids) === 50) return [200, ['ids' => $ids]];
                }
                if (count($r['users']) < 100) break;
            }
            return [200, ['ids' => $ids]];
        } catch (\Throwable $t) {
            error_log('[talk-api] suggest 실패: ' . get_class($t));
            return self::error(502, 'SERVER_ERROR');
        }
    }

    private function eligible(string $id, string $me, string $token, ?array $data = null): bool
    {
        [$s, $u] = $this->get('/_synapse/admin/v2/users/' . rawurlencode($id));
        if ($s === 404) return false;
        if ($s !== 200 || ($u['name'] ?? null) !== $id || !array_key_exists('deactivated', $u)) throw new \RuntimeException('MATRIX');
        if (!in_array($u['deactivated'], [false, 0], true) || !empty($u['locked']) || !empty($u['suspended'])) return false;
        $data ??= $this->account($id);
        if ($data === null) return false;
        $ignored = $data['m.ignored_user_list']['ignored_users'] ?? [];
        if (!is_array($ignored)) throw new \RuntimeException('MATRIX');
        if (array_key_exists($me, $ignored)) return false;
        [$s, $p] = $this->get('/_matrix/client/v3/profile/' . rawurlencode($id), $token);
        if ($s === 404 || $s === 403) return false;
        if ($s !== 200 || !is_array($p)) throw new \RuntimeException('MATRIX');
        $public = $p['com.kkakkabatalk.profile_public'] ?? [];
        if (!is_array($public)) return false;
        return ($public['nosuggest'] ?? false) !== true;
    }

    private function account(string $id): ?array
    {
        [$s, $r] = $this->get('/_synapse/admin/v1/users/' . rawurlencode($id) . '/accountdata');
        if ($s === 404) return null;
        if ($s !== 200 || !is_array($r['global'] ?? null)) throw new \RuntimeException('MATRIX');
        return $r['global'];
    }

    private static function friends(array $data): array
    {
        $friends = $data['com.kkakkabatalk.friends']['friends'] ?? [];
        if (!is_array($friends)) throw new \RuntimeException('MATRIX');
        return $friends;
    }

    private function get(string $path, ?string $token = null): array
    {
        return ($this->http)('GET', rtrim($this->cfg['synapse'], '/') . $path, $token ?? $this->cfg['adminToken'], null);
    }

    /** 최근 3,600초의 호출 시각만 저장. 토큰·아이디 원문은 저장하지 않고 잠금 안에서 판정한다. */
    private function allow(string $kind, string $me, int $now): bool
    {
        $allowed = false;
        LocalHttp::store($this->cfg['rateDir'], 'suggest-' . hash('sha256', $kind . ':' . $me), [], function (array $times) use ($kind, $now, &$allowed): array {
            foreach ($times as $t) if (!is_int($t)) throw new \RuntimeException('STORAGE');
            $times = array_values(array_filter($times, fn ($t) => $t > $now - 3600));
            if (count($times) < ($kind === 'suggest' ? 60 : 20)) { $times[] = $now; $allowed = true; }
            return $times;
        });
        return $allowed;
    }

    private static function error(int $status, string $code): array
    {
        return [$status, ['code' => $code, 'message' => '요청을 처리하지 못했어요. 요청을 확인하거나 잠시 후 다시 시도해 주세요.']];
    }
}
