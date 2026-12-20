<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';
require_once __DIR__ . '/TalkAdmin.php';

/**
 * 앱 안의 관리자. 총관리자(owner)는 서버 PC에서만 정하고, 총관리자가 앱에서 다른 사람을 관리자로 지정하고 해제한다.
 * 누가 요청했는지는 화면이 보낸 값이 아니라 로그인 토큰으로만 정한다. 톡 서버(Synapse)의 관리자 권한은 주지 않는다.
 * 없는 아이디는 지정하지 않는다: 나중에 그 이름으로 가입한 사람이 관리자가 되지 않게.
 */
final class Admins
{
    /** @var callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} */
    private $http;

    /** @param array{synapse:string, origin:string, dir:string, serverName:string, adminToken?:string} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null) { $this->http = $http ?? [LocalHttp::class, 'request']; }

    /** @return array{0:int,1:array} [HTTP 상태, 응답] */
    public function handle(string $method, array $headers, string $body, string $ip, int $now): array
    {
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (!LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
            $q = strlen($body) <= 2000 ? json_decode($body, true) : null;
            $do = is_array($q) ? ($q['do'] ?? null) : null;
            if (!in_array($do, ['me', 'list', 'add', 'remove', 'status', 'suspend', 'lift'], true)) return [400, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/D', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::perMinute($this->cfg['dir'] . '/rate', 'admin:' . $ip, 120, $now)) return self::slow();
            [$s, $who] = ($this->http)('GET', $this->api() . '/_matrix/client/v3/account/whoami', $m[1], null);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            $me = $who['user_id'] ?? null;
            if ($s !== 200 || !is_string($me) || !str_contains($me, ':')) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            $all = $this->edit(fn (array $x) => $x);
            $role = self::role($all, $me);
            if ($do === 'me') return [200, ['role' => $role]];
            if ($role === null) return [403, self::err('NOT_ADMIN', '관리자만 쓸 수 있어요')];
            if (!LocalHttp::perMinute($this->cfg['dir'] . '/rate', 'admin:' . $me, 30, $now)) return self::slow();
            if ($do === 'list') return [200, self::view($all, $role)];
            if ($do === 'status') return $this->talk(['action' => 'status']);

            $user = $q['user'] ?? null;
            if (!is_string($user) || strlen($user) > 255 || preg_match('/^@[a-z0-9._=\/+-]+:' . preg_quote($this->cfg['serverName'], '/') . '$/D', $user) !== 1) return [422, self::err('BAD_USER', '아이디를 다시 확인해 주세요')];
            if ($do === 'suspend' || $do === 'lift') {
                if ($user === $me || self::role($all, $user) !== null) return [403, self::err('IS_ADMIN', '관리자는 이용을 멈출 수 없어요. 먼저 관리자에서 해제해 주세요.')];
                $r = $this->talk(['action' => 'sanction', 'userId' => $user, 'kind' => $do]);
                if ($r[0] === 200) $this->edit(fn (array $x) => self::note($x, $now, $me, $do, $user));
                return $r;
            }
            // 관리자 지정과 해제는 총관리자만. 관리자는 스스로 그만둘 수만 있다
            if ($role !== 'owner' && !($do === 'remove' && $user === $me)) return [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
            if ($user === $all['owner']) return [409, self::err('IS_OWNER', '총관리자는 여기서 바꿀 수 없어요')];
            if ($do === 'add' && !$this->exists($user, $m[1])) return [404, self::err('NOT_FOUND', '가입한 사람을 찾지 못했어요. 그 사람이 새 앱을 한 번 연 뒤 다시 해 주세요.')];
            $out = $this->edit(function (array $x) use ($do, $user, $me, $now) {
                if (self::role($x, $me) === null || isset($x['admins'][$user]) === ($do === 'add')) return $x; // 기다리는 사이 해제됐거나 이미 그대로
                if ($do === 'add') $x['admins'][$user] = ['at' => $now, 'by' => $me]; else unset($x['admins'][$user]);
                return self::note($x, $now, $me, $do, $user);
            });
            return [200, self::view($out, self::role($out, $me))];
        } catch (\Throwable $t) {
            error_log('[talk-api] admin 실패: ' . get_class($t));
            return [503, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    /** 서버 PC의 명령줄에서만 부른다. 아이디는 원래 아이디나 새로 정한 아이디 @return string 정해진 원래 아이디 */
    public function setOwner(string $name, int $now): string
    {
        $name = strtolower(ltrim(trim($name), '@'));
        $user = $this->handles()[$name]['u'] ?? "@$name:{$this->cfg['serverName']}";
        if (!$this->exists($user, '')) throw new \DomainException('가입한 사람을 찾지 못했습니다. 그 아이디로 새 앱에 로그인해 한 번 연 뒤 다시 실행하세요.');
        $this->edit(function (array $x) use ($user, $now) {
            unset($x['admins'][$user]); $x['owner'] = $user;
            return self::note($x, $now, 'server', 'owner', $user);
        });
        return $user;
    }

    /** 새 앱을 한 번이라도 연 사람은 아이디 파일에 있다. 없으면 톡 서버에 묻는다 */
    private function exists(string $user, string $token): bool
    {
        $key = hash('sha256', $user);
        foreach ($this->handles() as $x) if (($x['k'] ?? null) === $key) return true;
        $admin = (string) ($this->cfg['adminToken'] ?? '');
        if ($admin !== '') {
            [$s, $r] = ($this->http)('GET', $this->api() . '/_synapse/admin/v2/users/' . rawurlencode($user), $admin, null);
            return $s === 200 && ($r['name'] ?? null) === $user && ($r['deactivated'] ?? false) === false;
        }
        return $token !== '' && ($this->http)('GET', $this->api() . '/_matrix/client/v3/profile/' . rawurlencode($user), $token, null)[0] === 200;
    }
    private function handles(): array
    {
        $f = $this->cfg['dir'] . '/handles.json';
        return is_file($f) ? json_decode((string) file_get_contents($f), true, 8, JSON_THROW_ON_ERROR) : [];
    }
    private function talk(array $b): array
    {
        $r = (new TalkAdmin($this->cfg, $this->http))->act($b);
        return match ($r[0]) { 200 => $r, 503 => [503, self::err('DISABLED', '톡 서버에 관리자 토큰을 넣으면 쓸 수 있어요.')], 404 => [404, self::err('NOT_FOUND', '없는 아이디예요')], default => [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')] };
    }
    private function api(): string { return rtrim($this->cfg['synapse'], '/'); }

    private static function role(array $x, string $user): ?string { return $x['owner'] === $user ? 'owner' : (isset($x['admins'][$user]) ? 'admin' : null); }
    private static function view(array $x, ?string $role): array
    {
        $rows = [['user' => $x['owner'], 'role' => 'owner']];
        foreach ($x['admins'] as $u => $a) $rows[] = ['user' => (string) $u, 'role' => 'admin', 'at' => $a['at']];
        return ['role' => $role, 'admins' => $role === null ? [] : $rows, 'log' => $role === null ? [] : array_reverse(array_slice($x['log'], -30))];
    }
    private static function note(array $x, int $now, string $by, string $do, string $user): array
    {
        $x['log'] = array_slice([...$x['log'], ['at' => $now, 'by' => $by, 'do' => $do, 'user' => $user]], -500);
        return $x;
    }
    /** 파일이 손상됐으면 빈 목록으로 보지 않고 멈춘다 */
    private function edit(callable $f): array
    {
        $dir = $this->cfg['dir']; LocalHttp::directory($dir);
        $l = fopen("$dir/admins.lock", 'c');
        if ($l === false || !flock($l, LOCK_EX)) throw new \RuntimeException('STORAGE');
        try {
            $was = is_file("$dir/admins.json") ? json_decode((string) file_get_contents("$dir/admins.json"), true, 8, JSON_THROW_ON_ERROR) : ['owner' => null, 'admins' => [], 'log' => []];
            $new = $f($was);
            if ($new === $was) return $new;
            $s = json_encode($new, JSON_THROW_ON_ERROR);
            if (file_put_contents("$dir/admins.new", $s) !== strlen($s) || !rename("$dir/admins.new", "$dir/admins.json")) throw new \RuntimeException('STORAGE');
            return $new;
        } finally { flock($l, LOCK_UN); fclose($l); }
    }
    private static function slow(): array { return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')]; }
    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
