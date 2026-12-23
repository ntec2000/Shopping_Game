<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';
require_once __DIR__ . '/Desk.php';
require_once __DIR__ . '/TwoStep.php';

/**
 * 초대 코드. 코드 하나로 가입 허락, 초대한 사람, 들어갈 방을 함께 준다.
 * 새 계정은 Synapse의 이용 정지(suspend)로 묶어 둔다. 관리자가 정지한 사람은 코드로 풀리지 않는다.
 * 방에 들이는 일은 코드를 만든 사람의 이름으로 톡 서버에 부탁한다. 그 사람에게 권한이 없으면 톡 서버가 거절한다.
 */
final class Invites
{
    private const EMPTY = ['in' => [], 'codes' => []], ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', LIVE = 30;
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
            if (!LocalHttp::localUrl($this->cfg['synapse']) || (string) ($this->cfg['adminToken'] ?? '') === '') return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
            $q = strlen($body) <= 2000 ? json_decode($body, true) : null; $do = is_array($q) ? ($q['do'] ?? null) : null;
            if (!in_array($do, ['enter', 'use', 'make', 'list', 'stop', 'joined'], true)) return [400, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/D', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!$this->rate('ip:' . $ip, 60, $now)) return self::slow();
            [$s, $who] = ($this->http)('GET', $this->api() . '/_matrix/client/v3/account/whoami', $m[1], null);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            $me = $who['user_id'] ?? null;
            if ($s !== 200 || !is_string($me) || !str_ends_with($me, ':' . $this->cfg['serverName'])) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!$this->rate($do === 'use' ? 'use:' . $me : 'me:' . $me, $do === 'use' ? 5 : 30, $now)) return self::slow();
            return match ($do) { 'enter' => [200, ['in' => $this->enter($me, $now)]], 'use' => $this->useCode($me, $q, $now), 'make' => $this->make($me, $m[1], $q, $now), 'list' => $this->list($me, $m[1], $q, $now), 'stop' => $this->stop($me, $m[1], $q, $now), 'joined' => $this->joined($me) };
        } catch (\Throwable $t) {
            error_log('[talk-api] invite 실패: ' . get_class($t)); // 메시지에 토큰이 섞일 수 있어 종류만 남긴다
            return [503, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    /** 써도 되는 사람인지. 초대가 필요 없을 때와 그 전에 가입한 사람은 여기서 풀어 준다 */
    private function enter(string $me, int $now): bool
    {
        $desk = Desk::read($this->cfg['dir']);
        if ($this->isIn($me) || isset($desk['stopped'][$me])) return true; // 정지된 사람은 지금처럼 앱을 열고 이의 신청을 할 수 있다
        [$s, $u] = $this->admin('GET', '/v2/users/' . rawurlencode($me));
        if ($s !== 200 || !is_int($u['creation_ts'] ?? null)) throw new RuntimeException('MATRIX');
        if (!$desk['inviteOnly'] || $this->isAdmin($me) || $u['creation_ts'] < $desk['inviteSince']) { $this->admit($me, $now); return true; } // 한 사람을 물으면 가입 시각을 초로 준다
        if (($u['suspended'] ?? false) !== true) $this->suspend($me, true);
        return false;
    }

    private function useCode(string $me, array $q, int $now): array
    {
        $code = self::code($q['code'] ?? null); $no = [404, self::err('BAD_CODE', '쓸 수 없는 초대 코드예요. 코드를 다시 확인하거나 새 코드를 받아 주세요.')];
        if ($code === null) return $no;
        if (isset(Desk::read($this->cfg['dir'])['stopped'][$me])) return [403, self::err('STOPPED', '이용이 정지된 계정이에요.')];
        $in = $this->enter($me, $now); $key = substr(hash('sha256', $me), 0, 16); $got = null; $why = null;
        $this->edit(function (array $x) use ($code, $key, $in, $now, $me, &$got, &$why) {
            $c = $x['codes'][$code] ?? null; $got = null;
            if ($c === null || $c['until'] <= $now || (!isset($c['used'][$key]) && count($c['used']) >= $c['max'])) return $x;
            if (!$in && (($c['once'] ?? false) ? !Desk::read($this->cfg['dir'])['friendJoin'] : !$this->isAdmin($c['by']))) { $why = 'ADMIN'; return $x; } // 연락처 초대(once)는 만든 사람이 관리자여도 회원 코드: '회원의 연락처 초대로도 가입'을 켰을 때만 가입까지
            if (!isset($c['used'][$key]) && $c['by'] !== $me) $x['joins'] = array_slice([...($x['joins'] ?? []), [$c['by'], $me, $now]], -5000); // 누가 누구를 초대했는지(서로 친구로 잇는 데만 쓴다)
            $got = $c; $x['codes'][$code]['used'][$key] = $now; return $x;
        });
        if ($got === null) return $why === null ? $no : [403, self::err('NEED_ADMIN_CODE', '이 코드로는 가입할 수 없어요. 운영자가 준 초대 코드를 넣어 주세요.')];
        if (!$in) $this->admit($me, $now);
        $room = $got['room'];
        if ($room !== null && $got['by'] !== $me && !$this->bring($got['by'], $me, $room, $now)) return [200, ['from' => $got['by'], 'room' => null, 'missed' => true]];
        $from = $got['by'] === $me ? null : $got['by'];
        return [200, ['from' => $from, 'room' => $room] + ($from !== null && ($n = $this->nameOf($from)) !== null ? ['name' => $n] : [])]; // 함께 있는 방이 없어도 초대한 분 이름이 친구 목록에 바로 보이게
    }

    private function make(string $me, string $token, array $q, int $now): array
    {
        $room = $q['room'] ?? null; $max = $q['max'] ?? null; $days = $q['days'] ?? null; $once = ($q['once'] ?? false) === true; // once: 회원이 연락처 초대로 보내는 한 사람용 코드(1명, 7일까지)
        if ($once && ($room !== null || $max !== 1 || !is_int($days) || $days > 7)) return [422, self::err('BAD_REQUEST', '적은 내용을 다시 확인해 주세요.')];
        if (!is_int($max) || $max < 1 || $max > 2000 || !is_int($days) || $days < 1 || $days > 30 || ($room !== null && !self::isRoom($room))) return [422, self::err('BAD_REQUEST', '적은 내용을 다시 확인해 주세요.')];
        if (!$this->enter($me, $now) || isset(Desk::read($this->cfg['dir'])['stopped'][$me]) || ($room === null && !$once && !$this->isAdmin($me))) return [403, self::err('NOT_ADMIN', '관리자만 쓸 수 있어요')];
        if (!$once && $this->isAdmin($me) && !$this->proved($me, $token, $now)) return [403, self::err('NEED_CODE', '총괄 관리자 화면에서 여섯 자리 숫자를 먼저 넣어 주세요.')]; // 관리자의 코드는 가입까지 허락한다
        if ($room !== null) { // 들어가 있는 방만. 부를 권한은 쓸 때 톡 서버가 확인한다
            [$s, $r] = ($this->http)('GET', $this->api() . '/_matrix/client/v3/rooms/' . rawurlencode($room) . '/state/m.room.member/' . rawurlencode($me), $token, null);
            if ($s !== 200 || ($r['membership'] ?? null) !== 'join') return [403, self::err('NOT_MEMBER', '들어가 있는 방의 코드만 만들 수 있어요.')];
        }
        $code = ''; $full = false; $until = $now + $days * 86400;
        $this->edit(function (array $x) use ($me, $room, $max, $until, $now, $once, &$code, &$full) {
            $x['codes'] = array_filter($x['codes'], fn ($c) => $c['until'] > $now); // 끝난 코드는 지운다
            if ($full = count(array_filter($x['codes'], fn ($c) => $c['by'] === $me)) >= self::LIVE) return $x;
            do { $code = ''; for ($i = 0; $i < 8; $i++) $code .= self::ABC[random_int(0, strlen(self::ABC) - 1)]; } while (isset($x['codes'][$code]));
            $x['codes'][$code] = ['by' => $me, 'room' => $room, 'max' => $max, 'until' => $until, 'used' => []] + ($once ? ['once' => true] : []); return $x;
        });
        return $full ? [409, self::err('TOO_MANY', '코드가 너무 많아요. 안 쓰는 코드를 먼저 지워 주세요.')] : [200, ['code' => $code, 'until' => $until] + ($once ? ['joins' => Desk::read($this->cfg['dir'])['friendJoin']] : [])]; // joins=false: 이 코드로는 새로 가입할 수 없다(보내는 사람에게 미리 알린다)
    }

    /** 내가 만든 코드. 관리자는 모두의 코드를 본다 */
    private function list(string $me, string $token, array $q, int $now): array
    {
        $all = $this->isAdmin($me) && $this->proved($me, $token, $now); $room = $q['room'] ?? null; $out = [];
        foreach ($this->read()['codes'] as $k => $c) if ($c['until'] > $now && ($all || $c['by'] === $me) && ($room === null || $c['room'] === $room)) $out[] = ['code' => (string) $k, 'by' => $c['by'], 'room' => $c['room'], 'max' => $c['max'], 'used' => count($c['used']), 'until' => $c['until'], 'joins' => ($c['once'] ?? false) ? Desk::read($this->cfg['dir'])['friendJoin'] : $this->isAdmin($c['by'])];
        return [200, ['codes' => array_reverse($out)]];
    }
    /** 내 초대로 들어온 사람(mine)과 나를 초대한 사람(by). 기록이 없던 예전 가입은 코드에 남은 가입 표시(아이디 해시)로 찾는다 */
    private function joined(string $me): array
    {
        $x = $this->read(); $h = fn (string $id) => substr(hash('sha256', $id), 0, 16); $key = $h($me); $out = []; $hashes = [];
        foreach ($x['joins'] ?? [] as $j) {
            if (!is_array($j) || count($j) !== 3) continue; [$by, $who, $at] = $j;
            if ($by === $me && is_string($who)) $out[$who] = ['id' => $who, 'at' => (int) $at, 'how' => 'mine'];
            elseif ($who === $me && is_string($by)) $out[$by] ??= ['id' => $by, 'at' => (int) $at, 'how' => 'by'];
        }
        foreach ($x['codes'] as $c) {
            if ($c['by'] !== $me && isset($c['used'][$key])) $out[$c['by']] ??= ['id' => $c['by'], 'at' => (int) $c['used'][$key], 'how' => 'by'];
            if ($c['by'] === $me) foreach ($c['used'] as $k => $at) $hashes[$k] = (int) $at;
        }
        foreach ($out as $o) unset($hashes[$h($o['id'])]);
        unset($hashes[$key]);
        for ($from = 0; $hashes && $from < 1000; $from += 100) { // 남은 해시는 회원 목록에서 맞춰 본다(최대 1,000명)
            [$s, $r] = $this->admin('GET', '/v2/users?from=' . $from . '&limit=100&guests=false&deactivated=false&order_by=name&dir=f');
            if ($s !== 200 || !is_array($r['users'] ?? null)) throw new RuntimeException('MATRIX');
            foreach ($r['users'] as $u) { $id = $u['name'] ?? null; if (is_string($id) && isset($hashes[$h($id)])) { $out[$id] = ['id' => $id, 'at' => $hashes[$h($id)], 'how' => 'mine']; unset($hashes[$h($id)]); } }
            if (count($r['users']) < 100) break;
        }
        unset($out[$me]); usort($out, fn ($a, $b) => $b['at'] <=> $a['at']);
        foreach (array_slice(array_keys($out), 0, 30) as $i) if (($n = $this->nameOf($out[$i]['id'])) !== null) $out[$i]['name'] = $n; // 초대로 이어진 두 사람에게만 서로의 표시 이름
        return [200, ['people' => array_values($out)]];
    }

    private function stop(string $me, string $token, array $q, int $now): array
    {
        $code = self::code($q['code'] ?? null); $all = $this->isAdmin($me) && $this->proved($me, $token, $now); $ok = false;
        if ($code !== null) $this->edit(function (array $x) use ($code, $me, $all, &$ok) { if ($ok = isset($x['codes'][$code]) && ($all || $x['codes'][$code]['by'] === $me)) unset($x['codes'][$code]); return $x; });
        return $ok ? [200, (object) []] : [404, self::err('BAD_CODE', '이미 지운 코드예요.')];
    }

    /** 초대 확인을 기다리는 새 회원인지. enter()가 막는 사람과 같다. $ms: 가입 시각(밀리초) */
    public static function waiting(array $desk, array $in, string $user, ?int $ms): bool
    {
        return $desk['inviteOnly'] && $ms !== null && intdiv($ms, 1000) >= $desk['inviteSince'] && !isset($in[$user]) && !isset($desk['stopped'][$user]) && !str_starts_with($user, '@kkb-system-');
    }
    public function entered(): array { return $this->read()['in']; }
    /** 관리자가 코드 없이 들여보낸다. 권한은 부르는 쪽이 확인한다 */
    public function allow(string $user, int $now): void { $this->admit($user, $now); }

    /** 정지를 먼저 풀고 적는다: 풀지 못했는데 들어온 사람으로 남지 않게 */
    private function admit(string $me, int $now): void { $this->suspend($me, false); $this->edit(function (array $x) use ($me, $now) { $x['in'][$me] = $now; return $x; }); }
    private function suspend(string $me, bool $on): void
    {
        [$s] = ($this->http)('PUT', $this->api() . '/_synapse/admin/v1/suspend/' . rawurlencode($me), $this->cfg['adminToken'], ['suspend' => $on]);
        if ($s !== 200) throw new RuntimeException('MATRIX');
    }
    /** 코드를 만든 사람의 1분짜리 토큰으로 초대한다. 토큰은 저장하거나 밖으로 보내지 않는다 */
    private function bring(string $by, string $me, string $room, int $now): bool
    {
        [$s, $r] = $this->admin('GET', '/v1/users/' . rawurlencode($me) . '/joined_rooms');
        if ($s === 200 && in_array($room, $r['joined_rooms'] ?? [], true)) return true;
        [$s, $t] = ($this->http)('POST', $this->api() . '/_synapse/admin/v1/users/' . rawurlencode($by) . '/login', $this->cfg['adminToken'], ['valid_until_ms' => ($now + 60) * 1000]);
        if ($s !== 200 || !is_string($t['access_token'] ?? null)) return false;
        return ($this->http)('POST', $this->api() . '/_matrix/client/v3/rooms/' . rawurlencode($room) . '/invite', $t['access_token'], ['user_id' => $me])[0] === 200;
    }

    private function isIn(string $me): bool { return isset($this->read()['in'][$me]); }
    /** 2단계 인증을 켠 관리자는 숫자를 맞힌 로그인만 */
    private function proved(string $me, string $token, int $now): bool { return TwoStep::state($this->cfg['dir'], $me, $token, $now) !== 'need'; }
    private function isAdmin(string $u): bool
    {
        $f = $this->cfg['dir'] . '/admins.json'; $x = is_file($f) ? json_decode((string) file_get_contents($f), true, 8, JSON_THROW_ON_ERROR) : [];
        return ($x['owner'] ?? null) === $u || isset($x['admins'][$u]);
    }
    private function read(): array { $f = $this->cfg['dir'] . '/invites.json'; return is_file($f) ? json_decode((string) file_get_contents($f), true, 8, JSON_THROW_ON_ERROR) : self::EMPTY; }
    private function edit(callable $f): array { return LocalHttp::store($this->cfg['dir'], 'invites', self::EMPTY, $f); }
    private function nameOf(string $id): ?string { [$s, $u] = $this->admin('GET', '/v2/users/' . rawurlencode($id)); $n = $s === 200 ? ($u['displayname'] ?? null) : null; return is_string($n) && trim($n) !== '' ? mb_substr(trim($n), 0, 40) : null; }
    private function admin(string $method, string $path): array { return ($this->http)($method, $this->api() . '/_synapse/admin' . $path, $this->cfg['adminToken'], null); }
    private function api(): string { return rtrim($this->cfg['synapse'], '/'); }
    private function rate(string $who, int $max, int $now): bool { return LocalHttp::perMinute($this->cfg['dir'] . '/rate', 'invite-' . $who, $max, $now); }
    /** 띄어쓰기, 줄표, 소문자로 적어도 받는다 */
    private static function code(mixed $s): ?string { $s = is_string($s) && strlen($s) <= 40 ? strtoupper(preg_replace('/[\s-]+/', '', $s)) : ''; return preg_match('/^[' . self::ABC . ']{8}$/D', $s) === 1 ? $s : null; }
    private static function isRoom(mixed $r): bool { return is_string($r) && strlen($r) <= 255 && preg_match('/^![A-Za-z0-9._~-]+(:[A-Za-z0-9.-]+(:\d{1,5})?)?$/D', $r) === 1; }
    private static function slow(): array { return [429, self::err('RATE_LIMITED', '너무 자주 시도했어요. 1분 뒤에 다시 해 주세요.')]; }
    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
