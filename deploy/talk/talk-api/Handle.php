<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';
require_once __DIR__ . '/Person.php';
require_once __DIR__ . '/Phonebook.php';
require_once __DIR__ . '/Desk.php';

/**
 * 내가 정한 아이디. 톡 서버의 원래 아이디는 바꿀 수 없어, 겹치지 않는 새 이름을 원래 아이디에 이어 둔다.
 * 누구의 이름을 바꿀지는 화면이 보낸 값이 아니라 로그인 토큰으로만 정한다. 토큰과 이름은 기록하지 않는다.
 * 놓은 이름은 30일 동안 원래 주인만 다시 쓸 수 있다(남이 바로 가져가 사칭하지 못하게).
 * shortcut: 파일 하나에 모두 적는다, 회원이 1만 명을 넘으면 DB로 옮긴다
 */
final class Handle
{
    private const HOLD = 30 * 86400, WAIT = 7 * 86400, FOREVER = 9_000_000_000;
    /** 운영자처럼 보이는 이름과, 간편 로그인이 저절로 붙이는 앞머리 */
    private const RESERVED = '/^(admin|administrator|root|system|support|help|helpdesk|official|operator|manager|master|staff|security|moderator|notice|webmaster|postmaster|pathfinder.*|.*(kkakkaba|kakkaba|kkagkkaba).*|(kakao|naver|google)_.*)$/';
    /** @var callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} */
    private $http;

    /** @param array{synapse:string, origin:string, dir:string, adminToken?:string} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null) { $this->http = $http ?? [LocalHttp::class, 'request']; }

    /** 정한 아이디의 원래 아이디(서버 안에서만 쓴다). 없거나 놓은 아이디면 null */
    public static function userOf(string $dir, string $h): ?string
    {
        $f = $dir . '/handles.json'; if (!self::valid($h) || !is_file($f)) return null;
        $l = fopen($dir . '/lock', 'c'); if ($l === false || !flock($l, LOCK_SH)) return null;
        try { $x = json_decode((string) file_get_contents($f), true); } finally { flock($l, LOCK_UN); fclose($l); }
        $u = is_array($x) ? $x[$h]['u'] ?? null : null; return is_string($u) ? $u : null;
    }
    public static function valid(mixed $h): bool { return is_string($h) && preg_match('/^[a-z][a-z0-9_]{3,19}$/D', $h) === 1; }

    /** @return array{0:int,1:array} [HTTP 상태, 응답] */
    public function handle(string $method, array $headers, string $body, string $ip, int $now): array
    {
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (!LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
            $q = strlen($body) <= 60_000 ? json_decode($body, true) : null;
            if (!is_array($q) || count($q) !== 1) return [400, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
            $do = (string) array_key_first($q); $v = $q[$do];
            if ($do === 'login') return [404, self::err('NOT_FOUND', '없는 아이디예요')]; // 로그인은 id-login.php가 서버 안에서 바꿔 준다: 원래 아이디를 밖으로 알려 주지 않는다
            if ($do === 'free') { // 가입할 때 겹치는지
                if (!LocalHttp::perMinute($this->cfg['dir'] . '/rate', 'ip:' . $ip, 20, $now)) return self::slow();
                return [200, ['free' => !self::valid($v) || !isset($this->read()[$v])]];
            }
            if (!in_array($do, ['find', 'names', 'set', 'can', 'person', 'drop', 'findable', 'known', 'pw'], true)) return [400, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::perMinute($this->cfg['dir'] . '/rate', 'all:' . $ip, 120, $now)) return self::slow();
            $base = rtrim($this->cfg['synapse'], '/') . '/_matrix/client/v3';
            [$s, $who] = ($this->http)('GET', "$base/account/whoami", $m[1], null);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            $me = $who['user_id'] ?? null;
            if ($s !== 200 || !is_string($me) || !str_contains($me, ':')) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if ($do === 'known') {
                if (!LocalHttp::perMinute($this->cfg['dir'] . '/rate', 'known:' . $me, 6, $now)) return self::slow();
            } elseif (!LocalHttp::perMinute($this->cfg['dir'] . '/rate', (in_array($do, ['find', 'names', 'can'], true) ? 'me:' : 'set:') . $me, in_array($do, ['find', 'names', 'can'], true) ? 60 : 10, $now)) return self::slow();

            [$own, $server] = explode(':', substr($me, 1), 2);
            if ($do !== 'drop') $this->keepOwn($own, $me);
            if ($do === 'find') {
                $social = preg_match('/^(kakao|naver|google)_/', $v) === 1; // 간편 로그인 번호로는 누구도 찾지 못한다
                $x = self::valid($v) && !$social ? $this->read()[$v] ?? null : null; $u = $x['u'] ?? null;
                if ($u === null && $x !== null && $x['at'] === self::FOREVER) $u = "@$v:$server"; // 앱을 연 적 있는 회원의 원래 아이디
                $admin = (string) ($this->cfg['adminToken'] ?? '');
                if ($u === null && $x === null && self::valid($v) && !$social && $admin !== '') { // 간편 로그인 번호는 찾아 주지 않는다
                    [$s, $r] = ($this->http)('GET', rtrim($this->cfg['synapse'], '/') . "/_synapse/admin/v1/username_available?username=$v", $admin, null);
                    if ($s === 400 && ($r['errcode'] ?? '') === 'M_USER_IN_USE') $u = "@$v:$server";
                }
                return $u === null ? [404, self::err('NOT_FOUND', '없는 아이디예요')] : [200, ['user' => $u]];
            }
            if ($do === 'names') {
                if (!is_array($v) || count($v) > 200) return [400, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
                $by = [];
                foreach ($this->read() as $h => $x) if ($x['u'] !== null) $by[$x['u']] = (string) $h;
                $out = [];
                foreach ($v as $u) if (is_string($u) && isset($by[$u])) $out[$u] = $by[$u];
                return [200, ['names' => (object) $out]];
            }
            if ($do === 'person') {
                // 새 앱은 생년월일도 보낸다: 관리자가 정한 가입 항목대로 살피고, 생년월일은 어디에도 적지 않는다. 옛 앱은 아래에서 이름과 번호만 본다
                if (is_array($v) && array_key_exists('birth', $v)) {
                    $need = Desk::read($this->cfg['dir'])['signup'] + Desk::SIGNUP;
                    foreach (['name' => [40, '이름을'], 'phone' => [20, '전화번호를'], 'birth' => [10, '생년월일을']] as $k => [$max, $what]) {
                        $t = is_string($v[$k] ?? null) ? trim($v[$k]) : null;
                        $ok = $t === '' ? $need[$k] !== 'need' : $t !== null && LocalHttp::text($t, $max) && match ($k) { 'name' => true, 'phone' => Person::plain('a', $t) !== null, 'birth' => self::birthDay($t, $now) };
                        if (!$ok) return [422, self::err('BAD_PERSON', "$what 확인해 주세요.")];
                    }
                    if (trim($v['birth']) !== '' && self::under14(trim($v['birth']), $now)) return [403, self::err('UNDER_14', '만 14세가 되면 쓸 수 있어요.')];
                    if (trim($v['name']) === '' || trim($v['phone']) === '') { // 둘 다 있어야 같은 사람인지 견준다. 지웠으면 전에 적은 번호를 놓고 번호로 찾기도 끈다
                        if (($v['first'] ?? false) !== true) { Person::clear($this->cfg['dir'], $me); Phonebook::set($this->cfg['dir'], $me, null); }
                        return [200, ['ok' => true]];
                    }
                }
                $plain = is_array($v) ? Person::plain($v['name'] ?? null, $v['phone'] ?? null) : null;
                if ($plain === null) return [422, self::err('BAD_PERSON', '이름과 전화번호를 확인해 주세요.')];
                if (!Person::claim($this->cfg['dir'], $plain, $me, ($v['first'] ?? false) === true)) return [409, self::err('DUPLICATE', '이 이름과 전화번호로는 등록할 수 없어요. 내 번호가 맞다면 관리자에게 알려 주세요.')]; // '이미 있어요'라고 하면 남의 번호가 가입했는지 알 수 있다
                if (Person::owns($this->cfg['dir'], $plain, $me) && Phonebook::isOn($this->cfg['dir'], $me)) Phonebook::set($this->cfg['dir'], $me, Phonebook::hash($plain)); // 번호를 바꾸면 찾는 번호도 바뀐다
                return [200, ['ok' => true]];
            }
            if ($do === 'findable') { // null: 지금 상태, false: 끄기, {name, phone}: 켜기
                if ($v === false) Phonebook::set($this->cfg['dir'], $me, null);
                elseif ($v !== null) {
                    $plain = is_array($v) ? Person::plain($v['name'] ?? null, $v['phone'] ?? null) : null;
                    if ($plain === null || !Person::owns($this->cfg['dir'], $plain, $me)) return [422, self::err('BAD_PERSON', '내 정보의 이름과 전화번호를 다시 저장한 뒤 켜 주세요.')];
                    Phonebook::set($this->cfg['dir'], $me, Phonebook::hash($plain));
                }
                return [200, ['on' => Phonebook::isOn($this->cfg['dir'], $me)]];
            }
            if ($do === 'known') {
                if (!is_array($v) || !array_is_list($v) || $v === [] || count($v) > 1000 || array_filter($v, fn ($h) => !is_string($h) || preg_match('/^[\w-]{43}$/D', $h) !== 1)) return [400, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
                $got = Phonebook::find($this->cfg['dir'], $me, array_values(array_unique($v)), $now);
                return $got === null ? [429, self::err('DAILY', '오늘 찾을 수 있는 연락처 수를 넘었어요. 내일 다시 해 주세요.')] : [200, ['users' => (object) Phonebook::visible($got, $me, $this->cfg, $this->http)]];
            }
            if ($do === 'pw') { // 내 계정에 비밀번호를 정했다: 내가 정한 아이디로도 로그인하게
                return $this->write(function (array &$all) use ($me) { foreach ($all as $h => $x) if ($x['u'] === $me) { $all[$h]['pw'] = true; return [200, ['handle' => (string) $h]]; } return [404, self::err('NO_HANDLE', '먼저 내 아이디를 정해 주세요')]; });
            }
            if ($do === 'drop') { Person::drop($this->cfg['dir'], $me, ($this->cfg['returning']['on'] ?? false) === true ? (int) ($this->cfg['returning']['days'] ?? 0) : 0); Phonebook::set($this->cfg['dir'], $me, null); }
            $pick = $do === 'set' || $do === 'can'; // can: 바꾸지 않고 쓸 수 있는지만 본다
            $back = $pick && $v === $own; // 원래 아이디를 적으면 처음으로 되돌린다
            if ($pick && !$back) {
                if (!self::valid($v)) return [422, self::err('BAD_HANDLE', '영어 소문자로 시작하고, 영어 소문자·숫자·밑줄(_)로 4~20자를 적어 주세요.')];
                if (preg_match(self::RESERVED, $v) === 1) return [422, self::err('RESERVED', '쓸 수 없는 아이디예요. 다른 아이디를 적어 주세요.')];
                // 남의 원래 아이디인지: 관리자 토큰이 있으면 서버에 바로 묻고, 없으면 프로필이 보이는지로 안다(모르는 사람은 403).
                // 한 번이라도 앱을 연 사람의 원래 아이디는 keepOwn이 맡아 두어 여기까지 오지 않아도 막힌다
                $admin = (string) ($this->cfg['adminToken'] ?? '');
                [$s, $r] = $admin !== '' ? ($this->http)('GET', rtrim($this->cfg['synapse'], '/') . "/_synapse/admin/v1/username_available?username=$v", $admin, null)
                    : ($this->http)('GET', "$base/profile/" . rawurlencode("@$v:$server"), $m[1], null);
                if ($admin !== '' ? $s === 400 && ($r['errcode'] ?? '') === 'M_USER_IN_USE' : $s === 200) return self::taken();
                if ($admin !== '' ? $s !== 200 : !in_array($s, [403, 404], true)) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
            }
            if ($do === 'can') {
                $x = $this->read()[$v] ?? null;
                return $x === null || $x['k'] === hash('sha256', $me) || ($x['u'] === null && $x['at'] + self::HOLD <= $now) ? [200, ['can' => true]] : self::taken();
            }
            return $this->write(fn (array &$all) => $this->change($all, $me, $own, $do === 'set' && !$back ? $v : null, $do === 'drop', $now));
        } catch (\Throwable $t) {
            error_log('[talk-api] handle 실패: ' . get_class($t));
            return [503, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    /** 달력에 있는 날이고 오늘(한국 시간)보다 뒤가 아닌지 */
    private static function birthDay(string $d, int $now): bool
    {
        return preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $d, $m) === 1 && (int) $m[1] >= 1900 && checkdate((int) $m[2], (int) $m[3], (int) $m[1]) && $d <= gmdate('Y-m-d', $now + 32400);
    }
    private static function under14(string $d, int $now): bool { return (int) str_replace('-', '', $d) + 140000 > (int) gmdate('Ymd', $now + 32400); }

    /** 앱을 연 사람의 원래 아이디를 맡아 둔다: 남이 같은 이름을 새 아이디로 가져가 그 사람인 척하지 못하게 */
    private function keepOwn(string $own, string $me): void
    {
        if (!self::valid($own)) return;
        $row = ['u' => null, 'k' => hash('sha256', $me), 'at' => self::FOREVER]; $now = $this->read()[$own] ?? null;
        if ($now === null || ($now !== $row && $now['k'] === $row['k'])) $this->write(function (array &$all) use ($own, $row, $now) { if (($all[$own] ?? null) === $now) $all[$own] = $row; return []; });
    }
    /** $new가 null이면 놓기만 한다. 탈퇴($leaving)는 기다리지 않고 놓는다 */
    private function change(array &$all, string $me, string $own, ?string $new, bool $leaving, int $now): array
    {
        $key = hash('sha256', $me);
        foreach ($all as $h => $x) if ($x['u'] === null && $x['at'] + self::HOLD <= $now) unset($all[$h]);
        $old = null;
        foreach ($all as $h => $x) if ($x['u'] === $me) $old = (string) $h;
        if ($new === $old && !$leaving) return [200, ['handle' => $old]];
        if ($new !== null && isset($all[$new]) && $all[$new]['k'] !== $key) return self::taken();
        if ($old !== null && !$leaving && ($left = $all[$old]['at'] + self::WAIT - $now) > 0) return [429, self::err('WAIT', '아이디는 바꾼 뒤 7일이 지나야 다시 바꿀 수 있어요. ' . (int) ceil($left / 86400) . '일 남았어요.')];
        if ($leaving && isset($all[$own]) && $all[$own]['k'] === $key) $all[$own]['at'] = $now;
        $pw = $old !== null && ($all[$old]['pw'] ?? false) === true;
        if ($old !== null) $all[$old] = ['u' => null, 'k' => $key, 'at' => $now];
        if ($new !== null) $all[$new] = ['u' => $me, 'k' => $key, 'at' => $now] + ($pw ? ['pw' => true] : []);
        return [200, ['handle' => $new]];
    }

    private function read(): array { return $this->locked(LOCK_SH, fn () => $this->load()); }
    private function write(callable $f): array
    {
        return $this->locked(LOCK_EX, function () use ($f) {
            $all = $was = $this->load(); $out = $f($all);
            if ($all === $was) return $out;
            $tmp = $this->cfg['dir'] . '/new.json'; $s = json_encode((object) $all, JSON_THROW_ON_ERROR);
            if (file_put_contents($tmp, $s) !== strlen($s) || !rename($tmp, $this->cfg['dir'] . '/handles.json')) throw new \RuntimeException('STORAGE');
            return $out;
        });
    }
    private function locked(int $how, callable $f): array
    {
        LocalHttp::directory($this->cfg['dir']);
        $l = fopen($this->cfg['dir'] . '/lock', 'c');
        if ($l === false || !flock($l, $how)) throw new \RuntimeException('STORAGE');
        try { return $f(); } finally { flock($l, LOCK_UN); fclose($l); }
    }
    /** 파일이 손상됐으면 빈 목록으로 보지 않고 멈춘다: 남의 아이디를 다시 나눠 주지 않게 */
    private function load(): array
    {
        $f = $this->cfg['dir'] . '/handles.json';
        if (!is_file($f)) return [];
        $x = json_decode((string) file_get_contents($f), true);
        return is_array($x) ? $x : throw new \RuntimeException('STORAGE');
    }
    private static function taken(): array { return [409, self::err('TAKEN', '이미 쓰고 있거나 쓸 수 없는 아이디예요. 다른 아이디를 적어 주세요.')]; }
    private static function slow(): array { return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')]; }
    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
