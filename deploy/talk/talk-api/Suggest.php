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
            if (!in_array($kind, ['suggest', 'added', 'members'], true) || ($method !== ($kind === 'suggest' ? 'POST' : 'GET') && !($kind === 'members' && $method === 'POST'))) return self::error(405, 'METHOD_NOT_ALLOWED');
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
            if ($kind === 'members') return $this->members($me, $mine, $method, $body);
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

    /** '가입한 모든 회원 추천에 나를 보이기'를 직접 켠 사람 목록(서버 파일). POST로 켜고 끄고, GET은 40명씩 살펴 최대 20명.
     *  사진·이름만 준다. 전화번호는 없다. 친구·서로 차단·탈퇴·정지는 뺀다 */
    private function members(string $me, array $mine, string $method, string $body): array
    {
        if ($method === 'POST') {
            $q = strlen($body) <= 200 ? json_decode($body) : null;
            if (!$q instanceof \stdClass || count(get_object_vars($q)) !== 1 || !is_bool($q->show ?? null)) return self::error(400, 'BAD_REQUEST');
            LocalHttp::store($this->cfg['rateDir'], 'suggest-all', [], function (array $all) use ($me, $q): array { if ($q->show) $all[$me] = $all[$me] ?? time(); else unset($all[$me]); return $all; });
            return [200, ['show' => $q->show]];
        }
        if (preg_match('/^(0|[1-9][0-9]{0,5})$/D', $body) !== 1) return self::error(400, 'BAD_REQUEST');
        $on = LocalHttp::store($this->cfg['rateDir'], 'suggest-all', [], fn (array $a): array => $a); $all = array_keys($on);
        usort($all, fn ($p, $q) => [$on[$q], $p] <=> [$on[$p], $q]); // 최근에 켠 사람(새로 가입한 사람)부터
        $ignored = $mine['m.ignored_user_list']['ignored_users'] ?? [];
        $skip = self::friends($mine) + (is_array($ignored) ? $ignored : []);
        $out = []; $at = (int) $body; $i = $at;
        for (; $i < count($all) && $i < $at + 40 && count($out) < 20; $i++) {
            $id = $all[$i];
            if (!self::valid($id) || $id === $me || array_key_exists($id, $skip)) continue;
            [$s, $u] = $this->get('/_synapse/admin/v2/users/' . rawurlencode($id));
            if ($s === 404) continue;
            if ($s !== 200 || ($u['name'] ?? null) !== $id) throw new \RuntimeException('MATRIX');
            if (!in_array($u['deactivated'] ?? null, [false, 0], true) || !empty($u['locked']) || !empty($u['suspended'])) continue;
            $data = $this->account($id);
            $theirs = $data['m.ignored_user_list']['ignored_users'] ?? [];
            if ($data === null || !is_array($theirs) || array_key_exists($me, $theirs)) continue;
            $face = $u['avatar_url'] ?? null; $made = is_int($u['creation_ts'] ?? null) ? $u['creation_ts'] : 0;
            $out[] = ['id' => $id, 'joined' => $made > 99999999999 ? intdiv($made, 1000) : $made, 'name' => mb_substr(is_string($u['displayname'] ?? null) ? $u['displayname'] : '', 0, 40),
                'avatar' => is_string($face) && preg_match('#^mxc://[A-Za-z0-9.\-:]+/[A-Za-z0-9_\-]+$#D', $face) === 1 ? $face : null];
        }
        return [200, ['people' => $out, 'next' => $i < count($all) ? $i : null]];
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
        if ($s === 404) return false;
        if ($s === 403) return true; // 같은 방이 없어 프로필을 못 볼 때(서버 설정). 끈 표시를 알 수 없으니 막지 않는다
        if ($s !== 200 || !is_array($p)) throw new \RuntimeException('MATRIX');
        $public = $p['com.kkakkabatalk.profile_public'] ?? [];
        if (!is_array($public)) return false;
        return ($public['nosuggest'] ?? false) !== true;
    }

    private function account(string $id): ?array
    {
        [$s, $r] = $this->get('/_synapse/admin/v1/users/' . rawurlencode($id) . '/accountdata');
        if ($s === 404) return null;
        $g = $r['account_data']['global'] ?? null; // Synapse 관리 API는 account_data 안에 global을 준다
        if ($s !== 200 || !is_array($g)) throw new \RuntimeException('MATRIX');
        return $g;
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
            // members도 시간당 20번: 한 번에 20명까지라 회원 전체를 한꺼번에 받지 못한다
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
