<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';
require_once __DIR__ . '/IdLogin.php';
require_once __DIR__ . '/vendor/passkeys-php/src/WebAuthn.php';

use ReportUri\Passkeys\WebAuthn;
use ReportUri\Passkeys\WebAuthnException;

/**
 * 패스키 로그인 (서버 PC 전용, 스위치 passkey.on 기본 꺼짐). 들어오는 곳은 passkey-api.php.
 * - 서명 확인은 report-uri/passkeys-php v2.0.1(MIT). ES256·RS256만 받고, origin은 설정값과 글자까지 같아야 한다.
 * - 로그인은 Synapse JWT(ES256)로 talk-api가 서버 안에서만 한다. JWT는 앱에 주지 않는다. 만들기 전에 계정이 있는지 관리 API로 본다.
 * - 총관리자·관리자·Synapse 관리자·kkb-system- 계정은 등록도 로그인도 막는다.
 * - 등록 직전 다시 확인(비밀번호 또는 간편 로그인 표)은 서버가 하고, 그때 받은 토큰은 바로 로그아웃한다.
 * - 새 패스키는 24시간 뒤부터 로그인에 쓴다. 한 회원 5개까지. 없는 패스키와 틀린 서명은 같은 답·같은 시간.
 * - 저장은 웹 루트 밖 SQLite 한 파일(passkey.dir). 비밀번호·토큰은 기록하지 않는다(토큰은 해시만, 도전값 묶기에).
 */
final class Passkey
{
    private const MAX = 5;
    private const WAIT = 86_400;        // 새 패스키를 로그인에 쓰기까지
    private const CHAL_TTL = 300;
    private const FLOOR_MS = 400;
    private const ALGS = [-7, -257];    // ES256, RS256

    /** @var callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} */
    private $http;
    /** @var callable(string $url, array $data, string $ip): array{0:int,1:?array} */
    private $login;
    /** @var callable(int $us): void */
    private $sleep;
    private ?PDO $db = null;

    /** @param array{synapse:string, origin:string, serverName:string, adminToken:string, dir:string, rateDir:string, passkey:array} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null, ?callable $login = null, ?callable $sleep = null)
    {
        $this->http = $http ?? [LocalHttp::class, 'request'];
        $this->login = $login ?? [IdLogin::class, 'post'];
        $this->sleep = $sleep ?? static fn (int $us) => usleep($us);
    }

    /** @return array{0:int,1:array} */
    public function handle(string $method, array $headers, string $body, string $ip, int $now): array
    {
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin'] || ($headers['sec-fetch-site'] ?? 'same-origin') !== 'same-origin') return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            $pk = $this->cfg['passkey'] ?? [];
            if (($pk['on'] ?? false) !== true || !LocalHttp::localUrl($this->cfg['synapse']) || !is_string($pk['dir'] ?? null) || !is_file((string) ($pk['jwtKey'] ?? ''))) return [503, self::err('DISABLED', '업데이트 중이에요')];
            $q = strlen($body) <= 16_384 ? json_decode($body, true) : null;
            if (!is_array($q) || !is_string($q['do'] ?? null)) return [400, self::err('BAD_REQUEST', '요청이 올바르지 않아요')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'pk:' . $ip, 30, $now)) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
            return match ($q['do']) {
                'login-options' => $this->loginOptions($now),
                'login' => $this->loginFinish($q, $ip, $now),
                'reg-options', 'register', 'list', 'delete', 'after-change' => $this->mine($q, $headers, $ip, $now),
                default => [400, self::err('BAD_REQUEST', '요청이 올바르지 않아요')],
            };
        } catch (\Throwable $t) {
            error_log('[talk-api] passkey 실패: ' . get_class($t)); // 토큰이 섞이지 않게 종류만
            return [500, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    // ---- 로그인 ----

    private function loginOptions(int $now): array
    {
        $wa = $this->wa();
        $args = $wa->getGetArgs([], 60, true, true, true, true, true, 'required');
        $this->putChal('get', null, null, $wa->getChallenge()->getBinaryString(), $now);
        return [200, ['publicKey' => $args->publicKey]];
    }

    private function loginFinish(array $q, string $ip, int $now): array
    {
        $t0 = hrtime(true);
        $no = function () use ($t0): array { $left = self::FLOOR_MS * 1000 - intdiv(hrtime(true) - $t0, 1000); if ($left > 0) ($this->sleep)($left); return [403, self::err('NO_PASSKEY', '패스키로 로그인하지 못했어요. 다른 방법으로 로그인해 주세요.')]; };
        $id = self::b64($q['id'] ?? null); $cd = self::b64($q['clientDataJSON'] ?? null); $ad = self::b64($q['authenticatorData'] ?? null); $sig = self::b64($q['signature'] ?? null); $uh = self::b64($q['userHandle'] ?? null);
        if ($id === null || $cd === null || $ad === null || $sig === null || strlen($id) > 1023) return $no();
        $chal = $this->takeChal('get', self::chalOf($cd), null, null, $now);  // 도전값은 확인 전에 지운다
        $row = $this->one('SELECT * FROM creds WHERE id = ?', [self::enc($id)]);
        $pem = $row['pem'] ?? $this->dummy(); // 없는 패스키도 같은 확인을 거쳐 시간을 맞춘다
        $wa = $this->wa(); $ok = false;
        try { $ok = $chal !== null && $this->exactOrigin($cd) && $wa->processGet($cd, $ad, $sig, $pem, $chal, null, true, true); } catch (WebAuthnException) { $ok = false; }
        if ($row === null || !$ok) {
            if ($row !== null) LocalHttp::perMinute($this->cfg['rateDir'], 'pkf:' . $row['user'], 5, $now); // 이 계정의 패스키 실패만 센다
            return $no();
        }
        $user = (string) $row['user'];
        if ($uh !== null && !hash_equals((string) $row['handle'], self::enc($uh))) return $no();
        if (!LocalHttp::perMinute($this->cfg['rateDir'], 'pkf:' . $user, 5, $now)) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
        if ((int) $row['usable'] === PHP_INT_MAX) return [403, self::err('PASSKEY_OFF', '꺼진 패스키예요. 다른 방법으로 로그인해 주세요.')];
        if ((int) $row['usable'] > $now) return [403, self::err('PASSKEY_WAIT', '새로 등록한 패스키는 등록하고 24시간 뒤부터 쓸 수 있어요.')];
        // 서명 횟수: 둘 다 0이면 통과. 늘지 않았으면 동기화 패스키는 기록·알림, 기기에 묶인 패스키는 거부하고 끈다
        $sc = (int) ($wa->getSignatureCounter() ?? 0); $prev = (int) $row['sign'];
        if (($sc !== 0 || $prev !== 0) && $sc <= $prev) {
            if ((int) $row['be'] !== 1) { $this->run('UPDATE creds SET usable = ? WHERE id = ?', [PHP_INT_MAX, $row['id']]); error_log('[talk-api] passkey 복제 의심, 끔'); return $no(); }
            $this->run('UPDATE creds SET alert = ? WHERE id = ?', [$now, $row['id']]); error_log('[talk-api] passkey 서명 횟수가 늘지 않음(동기화)');
        }
        [$s, $u] = ($this->http)('GET', $this->base() . '/_synapse/admin/v2/users/' . rawurlencode($user), $this->cfg['adminToken'], null);
        if ($s === 404) { $this->forget($user); return $no(); }
        if ($s !== 200 || !is_array($u)) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
        if (!empty($u['deactivated'])) { $this->forget($user); return [403, self::err('DEACTIVATED', '탈퇴한 계정이에요.')]; }
        if (!empty($u['locked'])) return [401, self::err('LOCKED', '잠긴 계정이에요. 고객센터에 문의해 주세요.')];
        if ($this->blocked($user, $u)) return $no();
        $this->run('UPDATE creds SET sign = ?, last = ? WHERE id = ?', [max($sc, $prev), $now, $row['id']]);
        [$s, $r] = ($this->login)($this->base() . '/_matrix/client/v3/login', ['type' => 'org.matrix.login.jwt', 'token' => $this->jwt($user, $now), 'initial_device_display_name' => '까까바톡 웹'], $ip);
        if ($s === 200 && ($r['user_id'] ?? null) === $user && is_string($r['access_token'] ?? null)) return [200, array_intersect_key($r, ['user_id' => 1, 'access_token' => 1, 'device_id' => 1]) + ['recovery' => true]];
        if ($s === 429) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
        return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
    }

    // ---- 내 패스키 (로그인한 회원) ----

    private function mine(array $q, array $headers, string $ip, int $now): array
    {
        if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
        [$s, $who] = ($this->http)('GET', $this->base() . '/_matrix/client/v3/account/whoami', $m[1], null);
        $user = $who['user_id'] ?? null;
        if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
        if ($s !== 200 || !is_string($user)) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
        if (!LocalHttp::perMinute($this->cfg['rateDir'], 'pkm:' . $user, 10, $now)) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
        $tok = hash('sha256', $m[1]);
        switch ($q['do']) {
            case 'list': return [200, ['items' => $this->list($user)]];
            case 'delete':
                $id = is_string($q['id'] ?? null) ? $q['id'] : '';
                $this->run('DELETE FROM creds WHERE id = ? AND user = ?', [$id, $user]);
                return [200, ['items' => $this->list($user)]];
            case 'after-change': // 비밀번호 변경·모두 로그아웃·탈퇴 뒤: 회원이 고른 것만 남기고 지운다(탈퇴는 keep 없이)
                $keep = array_values(array_filter(is_array($q['keep'] ?? null) ? $q['keep'] : [], 'is_string'));
                foreach ($this->list($user) as $c) if (!in_array($c['id'], $keep, true)) $this->run('DELETE FROM creds WHERE id = ? AND user = ?', [$c['id'], $user]);
                return [200, ['items' => $this->list($user)]];
        }
        [$s, $u] = ($this->http)('GET', $this->base() . '/_synapse/admin/v2/users/' . rawurlencode($user), $this->cfg['adminToken'], null);
        if ($s !== 200 || !is_array($u)) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
        if ($this->blocked($user, $u)) return [403, self::err('NOT_FOR_ADMIN', '관리자 계정은 패스키를 쓸 수 없어요.')];
        if ($q['do'] === 'reg-options') {
            if (count($this->list($user)) >= self::MAX) return [409, self::err('TOO_MANY', '패스키는 5개까지 등록할 수 있어요. 안 쓰는 것을 먼저 지워 주세요.')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'pkr:' . $ip, 5, $now)) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
            [$s] = ($this->http)('GET', $this->base() . '/_matrix/client/v3/user/' . rawurlencode($user) . '/account_data/com.kkakkabatalk.keybox' /* 앱의 '비밀 대화 열쇠 보관'(crypt.ts KEYBOX) */, $m[1], null);
            if ($s !== 200) return [409, self::err('NEED_RECOVERY', '먼저 설정 > 백업에서 비밀 대화 열쇠 보관을 켜 주세요.')];
            if (!$this->reauth($user, $q, $ip)) return [403, self::err('REAUTH', '비밀번호를 다시 확인해 주세요.')];
            $wa = $this->wa();
            $args = $wa->getCreateArgs(self::dec($this->handleOf($user)), $user, $user, 60, 'required', 'required', null, array_map(fn ($c) => self::dec($c['id']), $this->list($user)));
            $args->publicKey->pubKeyCredParams = array_values(array_filter($args->publicKey->pubKeyCredParams, fn ($p) => in_array($p->alg, self::ALGS, true)));
            $this->putChal('create', $user, $tok, $wa->getChallenge()->getBinaryString(), $now);
            return [200, ['publicKey' => $args->publicKey]];
        }
        // register
        $cd = self::b64($q['clientDataJSON'] ?? null); $ao = self::b64($q['attestationObject'] ?? null);
        if ($cd === null || $ao === null || strlen($ao) > 8192) return [400, self::err('BAD_REQUEST', '요청이 올바르지 않아요')];
        $bad = [403, self::err('BAD_PASSKEY', '패스키를 등록하지 못했어요. 처음부터 다시 해 주세요.')];
        $chal = $this->takeChal('create', self::chalOf($cd), $user, $tok, $now);
        if ($chal === null || !$this->exactOrigin($cd)) return $bad;
        try { $d = $this->wa()->processCreate($cd, $ao, $chal, true, true); } catch (WebAuthnException) { return $bad; }
        $key = openssl_pkey_get_public($d->credentialPublicKey); $det = $key ? openssl_pkey_get_details($key) : false;
        $okAlg = is_array($det) && ($det['type'] === OPENSSL_KEYTYPE_RSA || $det['type'] === OPENSSL_KEYTYPE_EC && ($det['ec']['curve_name'] ?? '') === 'prime256v1');
        if (!$okAlg) return [403, self::err('BAD_PASSKEY', '이 기기의 패스키 방식은 쓸 수 없어요.')];
        if (count($this->list($user)) >= self::MAX) return [409, self::err('TOO_MANY', '패스키는 5개까지 등록할 수 있어요.')];
        $name = is_string($q['name'] ?? null) ? LocalHttp::clean($q['name'], 30) : '';
        try {
            $this->run('INSERT INTO creds (id, user, handle, pem, sign, be, created, usable, last, alert, name) VALUES (?,?,?,?,?,?,?,?,0,0,?)',
                [self::enc($d->credentialId), $user, $this->handleOf($user), $d->credentialPublicKey, (int) ($d->signatureCounter ?? 0), $d->isBackupEligible ? 1 : 0, $now, $now + self::WAIT, $name === '' ? '패스키' : $name]);
        } catch (\PDOException) { return $bad; } // 이미 있는 패스키 번호(남의 것 포함)
        // 이 회원의 다른 기기가 알 수 있게 계정 자료에 남긴다(앱이 열릴 때와 30초마다 확인해 알린다)
        ($this->http)('PUT', $this->base() . '/_matrix/client/v3/user/' . rawurlencode($user) . '/account_data/com.kkakkabatalk.passkey', $m[1], ['at' => $now, 'name' => $name === '' ? '패스키' : $name]);
        return [200, ['at' => $now, 'items' => $this->list($user), 'notice' => '새 패스키를 등록했어요. 24시간 뒤부터 로그인에 쓸 수 있어요. 내가 등록하지 않았다면 바로 지우고 비밀번호를 바꿔 주세요.']];
    }

    /** 등록 직전 다시 확인. 받은 토큰은 바로 로그아웃한다 */
    private function reauth(string $user, array $q, string $ip): bool
    {
        if (is_string($q['password'] ?? null) && $q['password'] !== '' && strlen($q['password']) <= 512) $data = ['type' => 'm.login.password', 'identifier' => ['type' => 'm.id.user', 'user' => $user], 'password' => $q['password']];
        elseif (is_string($q['loginToken'] ?? null) && preg_match('/^[\x21-\x7e]{8,512}$/', $q['loginToken']) === 1) $data = ['type' => 'm.login.token', 'token' => $q['loginToken']];
        else return false;
        [$s, $r] = ($this->login)($this->base() . '/_matrix/client/v3/login', $data + ['initial_device_display_name' => '패스키 확인'], $ip);
        if ($s !== 200 || !is_string($r['access_token'] ?? null)) return false;
        ($this->http)('POST', $this->base() . '/_matrix/client/v3/logout', $r['access_token'], []);
        return ($r['user_id'] ?? null) === $user;
    }

    /** 관리자·총관리자·Synapse 관리자·시스템 계정 */
    private function blocked(string $user, array $u): bool
    {
        if (!empty($u['admin']) || str_starts_with($user, '@kkb-system-')) return true;
        $a = LocalHttp::store($this->cfg['dir'], 'admins', ['owner' => null, 'admins' => [], 'log' => []], fn (array $x) => $x);
        return ($a['owner'] ?? null) === $user || isset($a['admins'][$user]);
    }

    // ---- 다른 곳에서 부르는 것 ----

    /** 임시 번호 발급, 관리자 지정 때 그 회원의 패스키를 모두 지운다 */
    public static function forgetUser(array $cfg, string $user): void
    {
        if (!is_string($cfg['passkey']['dir'] ?? null) || !is_file($cfg['passkey']['dir'] . '/passkey.sqlite')) return;
        (new self($cfg))->forget($user);
    }

    private function forget(string $user): void { $this->run('DELETE FROM creds WHERE user = ?', [$user]); $this->run('DELETE FROM handles WHERE user = ?', [$user]); }

    // ---- 도우미 ----

    private function list(string $user): array
    {
        $st = $this->pdo()->prepare('SELECT id, name, created, usable, last, be, alert FROM creds WHERE user = ? ORDER BY created');
        $st->execute([$user]);
        return array_map(fn ($r) => ['id' => $r['id'], 'name' => $r['name'], 'created' => (int) $r['created'], 'usableAt' => (int) $r['usable'] === PHP_INT_MAX ? null : (int) $r['usable'], 'lastUsed' => (int) $r['last'] ?: null, 'synced' => (int) $r['be'] === 1, 'alert' => (int) $r['alert'] ?: null], $st->fetchAll(PDO::FETCH_ASSOC));
    }

    private function handleOf(string $user): string
    {
        $h = $this->one('SELECT handle FROM handles WHERE user = ?', [$user]);
        if ($h !== null) return $h['handle'];
        $this->run('INSERT OR IGNORE INTO handles (user, handle) VALUES (?, ?)', [$user, self::enc(random_bytes(32))]); // 아이디와 관계없는 무작위 user handle
        return $this->one('SELECT handle FROM handles WHERE user = ?', [$user])['handle'];
    }

    private function putChal(string $kind, ?string $user, ?string $tok, string $chal, int $now): void
    {
        $this->run('DELETE FROM chal WHERE exp < ?', [$now]);
        $this->run('INSERT INTO chal (id, kind, user, tok, exp) VALUES (?,?,?,?,?)', [self::enc($chal), $kind, $user, $tok, $now + self::CHAL_TTL]);
    }

    /** 도전값을 지우면서 꺼낸다: 한 번만 쓰이고, 등록은 같은 회원·같은 토큰이어야 한다 */
    private function takeChal(string $kind, ?string $chal, ?string $user, ?string $tok, int $now): ?string
    {
        if ($chal === null) return null;
        $db = $this->pdo(); $db->exec('BEGIN IMMEDIATE'); // 동시에 와도 잠금을 기다린다(busy_timeout 3초). 그냥 BEGIN은 바로 SQLITE_BUSY
        try {
            $st = $db->prepare('SELECT * FROM chal WHERE id = ?'); $st->execute([self::enc($chal)]); $r = $st->fetch(PDO::FETCH_ASSOC);
            $db->prepare('DELETE FROM chal WHERE id = ?')->execute([self::enc($chal)]);
            $db->exec('COMMIT');
        } catch (\Throwable $t) { $db->exec('ROLLBACK'); throw $t; }
        if (!$r || $r['kind'] !== $kind || (int) $r['exp'] < $now || $r['user'] !== $user || ($tok !== null && !hash_equals((string) $r['tok'], $tok))) return null;
        return $chal;
    }

    private function exactOrigin(string $cd): bool { $c = json_decode($cd, true); return is_array($c) && ($c['origin'] ?? null) === $this->cfg['origin'] && ($c['crossOrigin'] ?? false) !== true; }
    private static function chalOf(string $cd): ?string { $c = json_decode($cd, true); return is_array($c) && is_string($c['challenge'] ?? null) ? self::b64($c['challenge']) : null; }

    private function wa(): WebAuthn { return new WebAuthn('까까바톡', $this->rpId(), true); }
    private function rpId(): string { return (string) ($this->cfg['passkey']['rpId'] ?? parse_url($this->cfg['origin'], PHP_URL_HOST)); }
    private function base(): string { return rtrim($this->cfg['synapse'], '/'); }

    /** Synapse jwt_config(ES256)용 30초짜리 표. talk-api 안에서만 쓰고 앱에는 주지 않는다 */
    private function jwt(string $user, int $now): string
    {
        $local = substr(explode(':', $user, 2)[0], 1);
        $pk = $this->cfg['passkey'];
        $b = fn (array $x) => self::enc(json_encode($x, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
        $msg = $b(['alg' => 'ES256', 'typ' => 'JWT']) . '.' . $b(['sub' => $local, 'iss' => $pk['issuer'] ?? 'kkb-passkey', 'aud' => $pk['audience'] ?? 'synapse', 'iat' => $now, 'exp' => $now + 30]);
        $key = openssl_pkey_get_private((string) file_get_contents($pk['jwtKey']));
        if ($key === false || !openssl_sign($msg, $der, $key, OPENSSL_ALGO_SHA256)) throw new RuntimeException('JWT');
        return $msg . '.' . self::enc(self::rawSig($der));
    }

    /** openssl의 DER 서명을 JWT의 r||s(64바이트)로 */
    public static function rawSig(string $der): string
    {
        $o = 2; if ((ord($der[1]) & 0x80) !== 0) $o += ord($der[1]) & 0x7f;
        $out = '';
        for ($i = 0; $i < 2; $i++) {
            if (ord($der[$o]) !== 0x02) throw new RuntimeException('JWT');
            $n = ord($der[$o + 1]); $v = ltrim(substr($der, $o + 2, $n), "\0"); $o += 2 + $n;
            $out .= str_pad($v, 32, "\0", STR_PAD_LEFT);
        }
        return $out;
    }

    /** 없는 패스키도 같은 시간이 걸리게 확인할 가짜 공개키 */
    private function dummy(): string
    {
        $f = $this->cfg['passkey']['dir'] . '/dummy.pem';
        if (!is_file($f)) {
            $conf = $this->cfg['passkey']['dir'] . '/openssl.cnf'; // 윈도 PHP는 설정 파일 없이 열쇠를 못 만든다(PushGate와 같은 방법)
            if (!is_file($conf)) file_put_contents($conf, "[req]\ndistinguished_name=dn\n[dn]\n", LOCK_EX);
            $k = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1', 'private_key_bits' => 2048, 'config' => $conf]) ?: throw new RuntimeException('EC');
            file_put_contents($f, openssl_pkey_get_details($k)['key'], LOCK_EX);
        }
        return (string) file_get_contents($f);
    }

    private function pdo(): PDO
    {
        if ($this->db) return $this->db;
        LocalHttp::directory($this->cfg['passkey']['dir']);
        $db = new PDO('sqlite:' . $this->cfg['passkey']['dir'] . '/passkey.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $db->exec('PRAGMA busy_timeout = 3000');
        $db->exec('CREATE TABLE IF NOT EXISTS creds (id TEXT PRIMARY KEY, user TEXT NOT NULL, handle TEXT NOT NULL, pem TEXT NOT NULL, sign INTEGER NOT NULL, be INTEGER NOT NULL, created INTEGER NOT NULL, usable INTEGER NOT NULL, last INTEGER NOT NULL, alert INTEGER NOT NULL, name TEXT NOT NULL)');
        $db->exec('CREATE INDEX IF NOT EXISTS creds_user ON creds(user)');
        $db->exec('CREATE TABLE IF NOT EXISTS handles (user TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE)');
        $db->exec('CREATE TABLE IF NOT EXISTS chal (id TEXT PRIMARY KEY, kind TEXT NOT NULL, user TEXT, tok TEXT, exp INTEGER NOT NULL)');
        return $this->db = $db;
    }
    private function run(string $sql, array $a): void { $this->pdo()->prepare($sql)->execute($a); }
    private function one(string $sql, array $a): ?array { $st = $this->pdo()->prepare($sql); $st->execute($a); $r = $st->fetch(PDO::FETCH_ASSOC); return $r ?: null; }

    private static function enc(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
    private static function dec(string $s): string { return (string) base64_decode(strtr($s, '-_', '+/'), true); }
    private static function b64(mixed $s): ?string { if (!is_string($s) || $s === '' || strlen($s) > 12_000 || preg_match('/^[A-Za-z0-9_-]+$/', $s) !== 1) return null; $d = base64_decode(strtr($s, '-_', '+/'), true); return $d === false ? null : $d; }
    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
