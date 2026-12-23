<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';
require_once __DIR__ . '/Handle.php';
require_once __DIR__ . '/Desk.php';

/**
 * 관리자 임시 번호: 총관리자가 회원 확인(등록 번호로 직접 전화)을 마친 뒤 만들어 주는 '새 비밀번호를 한 번 정할 수 있는 표'.
 * 번호를 톡 비밀번호로 넣지 않는다. 회원이 아이디·번호·새 비밀번호를 함께 보내면 서버가 표를 확인하고 reset_password로 새 비밀번호를 넣는다(모든 기기 로그아웃).
 * 번호는 8자리, 10분, 한 번, 5번 틀리면 없앤다. 서버에는 번호 대신 열쇠(temp-pass.key, 표와 다른 파일)를 섞은 HMAC만 둔다.
 * 기록(temp-pass.log)은 덧붙이기만 하고 앱에서 지우는 길이 없다. 번호·해시·비밀번호·이름·전화번호는 어디에도 적지 않는다.
 * 스위치(cfg tempPass.on)는 처음에 꺼 두고 서버 PC에서만 켠다.
 */
final class TempPass
{
    public const CHECKED = 1800, TTL = 600, TRIES = 5, WAIT = 86400, RECENT = 30 * 86400, NOTICE = 7 * 86400, ADMIN_BLOCK = 7 * 86400, TWO_STEP_AGE = 72 * 3600, PER_USER_DAY = 1;
    /** 실패 답은 모두 이 시간(ms)에 맞춘다: 없는 아이디, 번호 없음, 틀림, 지남이 시간으로 갈리지 않게 */
    private const FLOOR_MS = 400;

    /** since: 켠 시각(유닉스 초 또는 'YYYY-MM-DD HH:MM' 한국 시간). 없으면 만들기를 막는다 @return array{on:bool, waitIfDevices:bool, social:string, perDay:int, since:?int} */
    public static function opts(array $cfg): array
    {
        $o = is_array($cfg['tempPass'] ?? null) ? $cfg['tempPass'] : [];
        return ['on' => ($o['on'] ?? false) === true, 'waitIfDevices' => ($o['waitIfDevices'] ?? true) !== false, 'social' => ($o['social'] ?? 'refuse') === 'allow' ? 'allow' : 'refuse', 'perDay' => max(1, min(20, (int) ($o['perDay'] ?? 5))), 'since' => self::since($o['since'] ?? null)];
    }
    private static function since(mixed $v): ?int
    {
        if (is_int($v) && $v > 1_600_000_000) return $v;
        if (!is_string($v) || !preg_match('/^\d{4}-\d\d-\d\d \d\d:\d\d$/', $v)) return null;
        $d = DateTimeImmutable::createFromFormat('!Y-m-d H:i', $v, new DateTimeZone('Asia/Seoul'));
        return $d === false || $d->format('Y-m-d H:i') !== $v ? null : $d->getTimestamp(); // '25:99'처럼 없는 시각은 넘어가지 않게 막는다
    }

    /** 새 비밀번호 규칙: 10자 이상, 숫자와 소문자를 함께. 톡 서버 규칙과 상관없이 여기서 직접 본다 */
    public static function strong(mixed $pw): bool
    {
        return is_string($pw) && strlen($pw) <= 200 && preg_match('//u', $pw) === 1 && mb_strlen($pw) >= 10 && preg_match('/\d/', $pw) === 1 && preg_match('/\p{Ll}/u', $pw) === 1 && preg_match('/\p{Cc}/u', $pw) !== 1;
    }

    /**
     * 회원 확인. 만들 때와 쓸 때 두 번 부른다.
     * @param array $u 톡 서버 관리 API의 회원 정보 @param array $admins admins.json @return ?string 막는 까닭(코드), 없으면 null
     */
    public static function refuse(array $u, string $user, string $by, array $admins, array $desk, array $opts, int $now): ?string
    {
        if ($user === $by || ($admins['owner'] ?? null) === $user || isset($admins['admins'][$user])) return 'IS_ADMIN';
        if (($u['admin'] ?? false) === true || ($u['user_type'] ?? null) !== null || ($u['is_guest'] ?? false) === true) return 'IS_ADMIN';
        if (($u['name'] ?? null) !== $user || ($u['deactivated'] ?? false) === true || ($u['locked'] ?? false) === true || ($u['suspended'] ?? false) === true || isset($desk['stopped'][$user])) return 'NOT_ACTIVE';
        if (($admins['released'][$user] ?? 0) > $now - self::RECENT) return 'RELEASED'; // 잘리는 기록(log) 말고 따로 둔 시각을 본다
        foreach ($admins['log'] ?? [] as $l) if (($l['do'] ?? '') === 'release' && ($l['user'] ?? '') === $user && ($l['at'] ?? 0) > $now - self::RECENT) return 'RELEASED';
        if ($opts['social'] === 'refuse' && is_array($u['external_ids'] ?? null) && $u['external_ids'] !== []) return 'SOCIAL';
        return null;
    }

    /** 회원의 기기가 최근 30일 안에 쓰였는지 */
    public static function recentDevice(?array $devices, int $now): bool
    {
        foreach ($devices['devices'] ?? [] as $d) if (is_int($d['last_seen_ts'] ?? null) && intdiv($d['last_seen_ts'], 1000) > $now - self::RECENT) return true;
        return false;
    }

    /**
     * 총관리자의 발행. 기다림이 필요하면 'wait'를 걸고, 기다림이 끝났거나 필요 없으면 번호를 만든다.
     * @return array{0:string,1:?string,2:?int} [결과(wait|code|limit|user-limit|cancelled), 번호(한 번만), 기다림이 끝나는 시각]
     */
    public static function issue(string $dir, string $user, string $by, string $how, bool $needWait, array $opts, int $now): array
    {
        $out = ['limit', null, null];
        self::edit($dir, function (array $x) use ($dir, $user, $by, $how, $needWait, $opts, $now, &$out) {
            $day = intdiv($now + 32400, 86400); // 한국 시간 하루
            $made = array_values(array_filter($x['made'], fn ($r) => $r['day'] === $day));
            // 켠 시각(설정의 tempPass.since)부터 하루: 앱이 꺼짐을 하루 기억하므로 그동안은 알림을 못 볼 수 있다. 시각이 없거나 앞날이면 막는다
            $since = $opts['since'] ?? null; if ($since === null || $since > $now) { $out = ['nosince', null, null]; return $x; }
            if ($now - $since < self::WAIT) { $out = ['warming', null, $since + self::WAIT]; return $x; } // 켠 뒤 하루: 앱이 꺼짐을 하루 기억하므로 그동안은 알림을 못 볼 수 있다
            $chk = $x['checked'][$user] ?? null; // 6: 같은 관리자가 30분 안에 이름·번호를 맞춰 본 결과가 '맞음'이어야 한다
            if (($chk['by'] ?? '') !== $by || ($chk['at'] ?? 0) < $now - self::CHECKED) { $out = ['unchecked', null, null]; return $x; }
            if (count($made) >= $opts['perDay']) return $x; // 2: 요청(기다림 시작)도 하루 수에 든다
            $mine = array_values(array_filter($made, fn ($r) => $r['user'] === $user));
            $okToday = ($x['changed'][$user] ?? 0) >= $day * 86400 - 32400;
            if (count($mine) >= self::PER_USER_DAY + 1 || ($mine !== [] && $okToday)) { $out = ['user-limit', null, null]; return $x; } // 7: 실패했으면 그날 한 번 더
            $r = $x['users'][$user] ?? null; $st = $r['state'] ?? '';
            if ($st === 'ready' && $r['exp'] < $now) { $x['users'] = self::back($x['users'], $user, $r); $r = $x['users'][$user] ?? null; $st = $r['state'] ?? ''; } // 번호를 한 번도 안 넣고 10분이 지났어도 마친 기다림은 살린다
            if ($st === 'cancelled' && $r['at'] > $now - self::WAIT) { $out = ['cancelled', null, null]; return $x; }
            if ($st === 'wait' && $r['at'] + 2 * self::WAIT <= $now) { unset($x['users'][$user]); $st = ''; self::log($dir, $now, 'wait-expire', '', $user); } // 2: 기다림이 끝난 뒤 24시간만
            $waited = $st === 'wait' && $r['at'] + self::WAIT <= $now ? $r['at'] : null;
            if ($needWait && $waited === null) {
                if ($st !== 'wait') { $x['users'][$user] = ['state' => 'wait', 'at' => $now, 'by' => $by, 'how' => $how]; $x['made'] = [...$made, ['day' => $day, 'user' => $user, 'kind' => 'request']]; self::log($dir, $now, 'request', $by, $user, $how); }
                $out = ['wait', null, $x['users'][$user]['at'] + self::WAIT]; return $x;
            }
            $code = sprintf('%08d', random_int(0, 99_999_999));
            $x['users'][$user] = ['state' => 'ready', 'at' => $now, 'by' => $by, 'how' => $how, 'exp' => $now + self::TTL, 'h' => self::mac($dir, $user, $code), 'bad' => 0] + ($waited !== null ? ['w' => $waited] : []); // 회원당 하나: 앞 번호는 바로 못 쓴다
            unset($x['checked'][$user]);
            $x['made'] = [...$made, ['day' => $day, 'user' => $user]];
            self::log($dir, $now, 'issue', $by, $user, $how);
            $out = ['code', $code, null]; return $x;
        });
        return $out;
    }

    /**
     * 회원이 번호로 새 비밀번호를 정한다. 잠근 채 확인하고 '쓰는 중'으로 바꾼 뒤에만 톡 서버를 부른다. 자동으로 로그인시키지 않는다.
     * @param callable(string $user): ?string $recheck 쓸 때 다시 막는 까닭 @param callable(string $user, string $pw): string $reset 'ok'|'fail'|'unknown'
     * @return array{0:int,1:array}
     */
    public static function useCode(array $cfg, mixed $id, mixed $code, mixed $pw, string $ip, int $now, callable $recheck, callable $reset, ?callable $sleep = null): array
    {
        $dir = $cfg['dir']; $t0 = hrtime(true); $sleep ??= static fn (int $us) => usleep($us);
        $no = function () use ($t0, $sleep): array { $left = self::FLOOR_MS * 1000 - intdiv(hrtime(true) - $t0, 1000); if ($left > 0) $sleep($left); return [403, ['code' => 'BAD_CODE', 'message' => '아이디나 임시 번호를 확인해 주세요. 번호는 10분 안에 한 번만 쓸 수 있어요.']]; };
        if (!self::opts($cfg)['on']) return [503, ['code' => 'DISABLED', 'message' => '지금은 쓸 수 없어요. 고객센터에 알려 주세요.']];
        if (!self::strong($pw)) return [422, ['code' => 'WEAK_PASSWORD', 'message' => '새 비밀번호는 10자 이상, 숫자와 영어 소문자를 함께 넣어 주세요.']];
        $id = is_string($id) && strlen($id) <= 255 ? strtolower(trim($id)) : '';
        $rate = $cfg['rateDir'] ?? $dir . '/rate';
        if (!LocalHttp::perMinute($rate, 'tp:' . $ip, 10, $now) || !LocalHttp::perMinute($rate, 'tp:' . hash('sha256', $id), 3, $now)) return [429, ['code' => 'RATE_LIMITED', 'message' => '잠시 후 다시 해 주세요.']];
        $server = $cfg['serverName']; $local = preg_replace('/^@/', '', $id); $local = str_ends_with($local, ':' . $server) ? substr($local, 0, -strlen(':' . $server)) : $local;
        $user = Handle::valid($local) ? Handle::userOf($dir, $local) : null;
        if ($user === null && preg_match('#^[a-z0-9._=/-]{1,64}$#', $local) === 1) $user = "@$local:$server";
        if ($user === null || !is_string($code) || preg_match('/^\d{8}$/D', $code) !== 1) return $no();
        $ok = false;
        self::edit($dir, function (array $x) use ($dir, $user, $code, $now, &$ok) {
            $r = $x['users'][$user] ?? null;
            if (($r['state'] ?? '') !== 'ready') return $x;
            if ($r['exp'] < $now) { $x['users'] = self::back($x['users'], $user, $r); self::log($dir, $now, 'expire', '', $user); return $x; }
            if (!hash_equals($r['h'], self::mac($dir, $user, $code))) {
                if (++$r['bad'] >= self::TRIES) { unset($x['users'][$user]); self::log($dir, $now, 'bad-5', '', $user); } else { $x['users'][$user] = $r; self::log($dir, $now, 'bad', '', $user); }
                return $x;
            }
            $x['users'][$user] = ['state' => 'using'] + $r; $ok = true; return $x; // 같은 번호로 두 번 와도 하나만 여기까지 온다
        });
        if (!$ok) return $no();
        $why = $recheck($user); $res = 'fail';
        if ($why === null) {
            $before = self::changedMap($dir)[$user] ?? null;
            self::setChanged($dir, $user, $now); // 바꾸기 전에 먼저 적는다: 마지막 저장이 실패해도 옛 쇼핑 로그인은 끊긴다
            $res = $reset($user, $pw); // 'ok' | 'fail'(확실히 안 바뀜) | 'unknown'
            if ($res === 'fail') self::setChanged($dir, $user, $before); // 확실히 안 바뀐 때만 되돌린다
        }
        $done = $res === 'ok';
        self::edit($dir, function (array $x) use ($user, $now, $done) { if ($done) { unset($x['users'][$user]); $x['changed'][$user] = $now; } else $x['users'] = self::back($x['users'], $user, $x['users'][$user] ?? []); return $x; }); // 실패해도 번호는 없앤다(다시 쓰면 두 번 쓰일 수 있다)
        self::log($dir, $now, $done ? 'used' : ($why !== null ? 'refused-' . strtolower($why) : 'failed'), '', $user);
        if ($done) return [200, ['ok' => true]];
        return $why !== null ? $no() : [502, ['code' => 'MATRIX_ERROR', 'message' => '비밀번호를 바꾸지 못했어요. 관리자에게 새 번호를 받아 주세요.']];
    }

    /**
     * temp-pass.php: use(로그인 전, 아이디·번호·새 비밀번호), notice·cancel(로그인한 본인).
     * @param callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} $http
     * @return array{0:int,1:array}
     */
    public static function gate(array $cfg, string $method, array $headers, string $body, string $ip, int $now, ?callable $http = null, ?callable $sleep = null): array
    {
        $http ??= [LocalHttp::class, 'request'];
        try {
            if ($method !== 'POST') return [405, ['code' => 'METHOD_NOT_ALLOWED', 'message' => '허용되지 않는 요청이에요']];
            if (($headers['origin'] ?? '') !== $cfg['origin'] || ($headers['sec-fetch-site'] ?? 'same-origin') !== 'same-origin') return [403, ['code' => 'FORBIDDEN_ORIGIN', 'message' => '허용되지 않은 요청이에요']];
            if (!LocalHttp::localUrl($cfg['synapse']) || (string) ($cfg['adminToken'] ?? '') === '') return [503, ['code' => 'DISABLED', 'message' => '업데이트 중이에요']];
            $q = strlen($body) <= 2048 ? json_decode($body, true) : null; $do = is_array($q) ? ($q['do'] ?? null) : null;
            $api = rtrim($cfg['synapse'], '/'); $adm = (string) $cfg['adminToken'];
            if ($do === 'use') {
                $recheck = function (string $user) use ($cfg, $http, $api, $adm, $now): ?string {
                    [$s, $u] = $http('GET', $api . '/_synapse/admin/v2/users/' . rawurlencode($user), $adm, null);
                    if ($s !== 200 || !is_array($u)) return 'NOT_ACTIVE';
                    $admins = LocalHttp::store($cfg['dir'], 'admins', ['owner' => null, 'admins' => [], 'log' => []], fn (array $x) => $x);
                    return self::refuse($u, $user, '', $admins, Desk::read($cfg['dir']), self::opts($cfg), $now);
                };
                $reset = function (string $user, string $pw) use ($http, $api, $adm): string { $s = $http('POST', $api . '/_synapse/admin/v1/reset_password/' . rawurlencode($user), $adm, ['new_password' => $pw, 'logout_devices' => true])[0]; return $s === 200 ? 'ok' : ($s === 0 || $s >= 500 ? 'unknown' : 'fail'); };
                return self::useCode($cfg, $q['id'] ?? null, $q['code'] ?? null, $q['password'] ?? null, $ip, $now, $recheck, $reset, $sleep);
            }
            if ($do !== 'notice' && $do !== 'cancel') return [400, ['code' => 'BAD_REQUEST', 'message' => '요청을 읽지 못했어요']];
            if (!self::opts($cfg)['on']) return [200, ['notice' => null, 'off' => true]]; // 꺼져 있으면 앱이 하루 동안 다시 묻지 않는다
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/D', $headers['authorization'] ?? '', $m) !== 1) return [401, ['code' => 'UNAUTHORIZED', 'message' => '다시 로그인해 주세요']];
            if (!LocalHttp::perMinute($cfg['rateDir'] ?? $cfg['dir'] . '/rate', 'tpn:' . $ip, 30, $now)) return [429, ['code' => 'RATE_LIMITED', 'message' => '잠시 후 다시 해 주세요.']];
            [$s, $who] = $http('GET', $api . '/_matrix/client/v3/account/whoami', $m[1], null);
            $me = $who['user_id'] ?? null;
            if ($s !== 200 || !is_string($me)) return [$s === 0 || $s >= 500 ? 502 : 401, ['code' => 'UNAUTHORIZED', 'message' => '다시 로그인해 주세요']];
            if ($do === 'cancel') return [200, ['cancelled' => self::cancel($cfg['dir'], $me, $now)]];
            return [200, ['notice' => self::notice($cfg['dir'], $me, $now)]];
        } catch (\Throwable $t) {
            error_log('[talk-api] temp-pass 실패: ' . get_class($t)); // 번호·비밀번호가 섞이지 않게 종류만
            return [503, ['code' => 'SERVER_ERROR', 'message' => '잠시 후 다시 시도하세요']];
        }
    }

    /** 회원 본인에게 보여 줄 알림: 요청, 번호 만듦, 비밀번호 바뀜(7일). 가져간 사람이 지울 수 없게 서버 기록에서 읽는다 */
    public static function notice(string $dir, string $user, int $now): ?array
    {
        $x = self::edit($dir, fn (array $a) => $a);
        $r = $x['users'][$user] ?? null; // 막을 수 있는 요청을 '바뀜'보다 먼저 보인다
        if (($r['state'] ?? '') === 'wait' && $r['at'] + 2 * self::WAIT > $now) return ['kind' => 'wait', 'at' => $r['at'], 'until' => $r['at'] + self::WAIT];
        if (($r['state'] ?? '') === 'ready' && $r['exp'] >= $now) return ['kind' => 'ready', 'at' => $r['at']];
        if (($c = $x['changed'][$user] ?? 0) > $now - self::NOTICE) return ['kind' => 'changed', 'at' => $c];
        return null;
    }
    /** 회원이 '내가 한 게 아니에요'를 누른다: 기다림이나 만든 번호를 없애고 24시간 다시 못 만든다 */
    public static function cancel(string $dir, string $user, int $now): bool
    {
        $hit = false;
        self::edit($dir, function (array $x) use ($user, $now, &$hit) { if (in_array($x['users'][$user]['state'] ?? '', ['wait', 'ready'], true)) { $hit = true; $x['users'][$user] = ['state' => 'cancelled', 'at' => $now]; } return $x; });
        if ($hit) self::log($dir, $now, 'cancel', $user, $user);
        return $hit;
    }
    /** 관리자로 지정할 때: 살아 있는 번호를 없앤다. 임시 번호로 바꾼 지 7일 안이면 true(지정하지 않는다) */
    public static function blockAdmin(string $dir, string $user, int $now): bool
    {
        $x = self::edit($dir, function (array $x) use ($user) { unset($x['users'][$user]); return $x; });
        return ($x['changed'][$user] ?? 0) > $now - self::ADMIN_BLOCK;
    }
    /** 최근 기록(관리자 화면). 번호·해시는 처음부터 적지 않는다 @return list<array> */
    public static function recent(string $dir, int $n = 50): array
    {
        $f = "$dir/temp-pass.log"; if (!is_file($f)) return [];
        $lines = array_slice(file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [], -$n);
        return array_reverse(array_values(array_filter(array_map(fn ($l) => json_decode($l, true), $lines), 'is_array')));
    }

    /** 오늘 더 만들 수 있는 수(관리자 화면) */
    public static function left(string $dir, array $opts, int $now): int
    {
        $day = intdiv($now + 32400, 86400); $x = self::edit($dir, fn (array $a) => $a);
        return max(0, $opts['perDay'] - count(array_filter($x['made'], fn ($r) => $r['day'] === $day)));
    }
    /** 쇼핑이 읽는 '바뀐 시각' 작은 파일. 쓸 때마다 같은 내용을 .bak에도 쓰고, 본 파일이 깨지면 .bak을 읽는다. 둘 다 깨지면 예외(쇼핑은 막는다) @return array<string,int> */
    public static function changedMap(string $dir): array
    {
        $f = "$dir/temp-pass-changed.json";
        foreach ([$f, "$f.bak"] as $p) { if (!is_file($p)) continue; $x = json_decode((string) @file_get_contents($p), true); if (is_array($x)) return $x; }
        if (is_file($f) || is_file("$f.bak")) throw new RuntimeException('STORAGE');
        return [];
    }
    private static function setChanged(string $dir, string $user, ?int $at): void
    {
        $f = "$dir/temp-pass-changed.json"; $lock = fopen("$f.lock", 'c'); if ($lock === false || !flock($lock, LOCK_EX)) throw new RuntimeException('STORAGE');
        try {
            $x = self::changedMap($dir); if ($at === null) unset($x[$user]); else $x[$user] = $at;
            // 본 파일과 .bak을 같은 내용으로 둘 다 새로 쓴다(.bak이 한 판 옛것이면 본 파일이 깨질 때 마지막 회원의 옛 쿠키가 되살아난다)
            $s = json_encode($x, JSON_THROW_ON_ERROR);
            foreach ([$f, "$f.bak"] as $p) { $tmp = "$p.tmp"; if (file_put_contents($tmp, $s) !== strlen($s) || !rename($tmp, $p)) throw new RuntimeException('STORAGE'); }
        } finally { flock($lock, LOCK_UN); fclose($lock); }
    }
    /** 6: 총관리자가 이름·번호를 맞춰 본 결과. 맞음만 30분 남긴다 */
    public static function checked(string $dir, string $user, string $by, bool $match, int $now): void
    {
        self::edit($dir, function (array $x) use ($user, $by, $match, $now) { if ($match) $x['checked'][$user] = ['by' => $by, 'at' => $now]; else unset($x['checked'][$user]); return $x; });
    }
    /** 번호를 못 쓰고 끝났을 때: 이미 마친 기다림이 아직 24시간 안이면 되살려 다시 기다리지 않게 한다 */
    private static function back(array $users, string $user, array $r): array
    {
        if (isset($r['w'])) $users[$user] = ['state' => 'wait', 'at' => $r['w'], 'by' => $r['by'] ?? '', 'how' => $r['how'] ?? '']; else unset($users[$user]);
        return $users;
    }
    private static function log(string $dir, int $now, string $do, string $by, string $user, string $how = ''): void
    {
        $s = json_encode(['at' => $now, 'do' => $do, 'by' => $by, 'user' => $user] + ($how === '' ? [] : ['how' => $how]), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE) . "\n";
        if (file_put_contents("$dir/temp-pass.log", $s, FILE_APPEND | LOCK_EX) !== strlen($s)) throw new RuntimeException('STORAGE'); // 기록을 못 남기면 진행하지 않는다
    }
    private static function mac(string $dir, string $user, string $code): string
    {
        $f = "$dir/temp-pass.key";
        if (!is_file($f)) { $k = bin2hex(random_bytes(32)); $h = @fopen($f, 'x'); if ($h !== false) { fwrite($h, $k); fclose($h); @chmod($f, 0600); } } // 'x': 둘이 동시에 만들어도 먼저 만든 하나만 남는다
        $k = trim((string) @file_get_contents($f)); if (strlen($k) < 64) throw new RuntimeException('STORAGE');
        return hash_hmac('sha256', $user . "\n" . $code, $k);
    }
    private static function edit(string $dir, callable $f): array { return LocalHttp::store($dir, 'temp-pass', ['users' => [], 'made' => [], 'changed' => [], 'checked' => []], $f); }
}
