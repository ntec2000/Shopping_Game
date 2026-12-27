<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';
require_once __DIR__ . '/FraudCases.php';
require_once __DIR__ . '/TalkAdmin.php';
require_once __DIR__ . '/Person.php';
require_once __DIR__ . '/Desk.php';
require_once __DIR__ . '/Care.php';
require_once __DIR__ . '/Invites.php';
require_once __DIR__ . '/Phonebook.php';
require_once __DIR__ . '/TwoStep.php';
require_once __DIR__ . '/TempPass.php';
require_once __DIR__ . '/PushGate.php';
require_once __DIR__ . '/Nudge.php';

/**
 * 앱 안의 관리자. 총관리자(owner)는 서버 PC에서만 정하고, 총관리자가 앱에서 다른 사람을 관리자로 지정하고 해제한다.
 * 누가 요청했는지는 화면이 보낸 값이 아니라 로그인 토큰으로만 정한다. 톡 서버(Synapse)의 관리자 권한은 주지 않는다.
 * 없는 아이디는 지정하지 않는다: 나중에 그 이름으로 가입한 사람이 관리자가 되지 않게.
 */
final class Admins
{
    private const SHOP = 'com.kkakkabatalk.shop';
    /** @var callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} */
    private $http;

    /** @param array{synapse:string, origin:string, dir:string, serverName:string, adminToken?:string} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null, private readonly ?\Closure $push = null) { $this->http = $http ?? [LocalHttp::class, 'request']; }

    /** @return array{0:int,1:array} [HTTP 상태, 응답] */
    public function handle(string $method, array $headers, string $body, string $ip, int $now): array
    {
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (!LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
            $q = strlen($body) <= 6000 ? json_decode($body, true) : null;
            $do = is_array($q) ? ($q['do'] ?? null) : null;
            if (!in_array($do, ['shopdoc-ticket', 'guard', 'me', 'list', 'add', 'remove', 'status', 'suspend', 'lift', 'admit', 'release', 'members', 'rooms', 'report', 'shop', 'notice', 'notice-del', 'notice-push', 'policy', 'support', 'company', 'signup', 'limits', 'square', 'widgets', 'helps', 'help', 'sales', '2fa-start', '2fa', '2fa-off', 'fraud', 'fraud-set', 'tp-person', 'tp-issue', 'tp-log', 'person', 'nudge', 'nudge-all', 'nudge-set'], true)) return [400, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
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
            $two = TwoStep::state($this->cfg['dir'], $me, $m[1], $now);
            if (!LocalHttp::perMinute($this->cfg['dir'] . '/rate', 'admin:' . $me, 90, $now)) return self::slow();
            if ($do === '2fa-start') return ($key = TwoStep::start($this->cfg['dir'], $me)) === null ? [409, self::err('ALREADY_ON', '이미 켜져 있어요.')] : [200, ['key' => $key]];
            if ($do === '2fa' || $do === '2fa-off') {
                $r = TwoStep::check($this->cfg['dir'], $me, $m[1], $q['code'] ?? null, $now);
                if ($r !== 'ok') return $r === 'wait' ? [429, self::err('TOO_MANY_CODES', '여러 번 틀려서 15분 동안 쉬어요.')] : [403, self::err('BAD_CODE', '숫자가 맞지 않아요. 인증 앱에 지금 보이는 여섯 자리를 적어 주세요.')];
                if ($do === '2fa-off') TwoStep::off($this->cfg['dir'], $me);
                if ($do === '2fa-off' || $two === 'off') $this->edit(fn (array $x) => self::note($x, $now, $me, $do === '2fa-off' ? '2fa-off' : '2fa-on', $me));
                return [200, (object) []];
            }
            if ($two === 'need' && $do !== 'tp-issue') return [403, self::err('NEED_CODE', '인증 앱의 여섯 자리 숫자를 적어 주세요.')]; // 임시 번호는 어차피 새 숫자를 받는다
            // 스위치(requireTwoStep)를 켜면 2단계 인증을 안 켠 관리자는 관리 화면(2단계 인증 켜기)만 본다. 지금 관리자가 갇히지 않게 처음에는 꺼 둔다
            if ($two === 'off' && ($this->cfg['requireTwoStep'] ?? false) === true && $do !== 'list') return [403, self::err('NEED_TWO_STEP', '먼저 2단계 인증을 켜 주세요. 관리자 화면 위에서 켤 수 있어요.')];
            if ($do === 'shopdoc-ticket') return $this->shopDocTicket($q, $me, $two, $now);
            if ($do === 'guard') return $role === 'owner' ? self::guard((string) ($this->cfg['guardStatus'] ?? 'C:/xampp/kg-guard/state/status.json'), $now) : [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
            if ($do === 'tp-log') return $role === 'owner' ? [200, ['log' => TempPass::recent($this->cfg['dir'])]] : [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
            if ($do === 'list') return [200, self::view($all, $role) + ['two' => $two === 'ok', 'nudge' => Desk::read($this->cfg['dir'])['nudge']]];
            if ($do === 'status') return $this->status($now);
            if ($do === 'nudge-set') { // 자동 알림. 서버 PC의 작업 스케줄러가 하루 한 번 my-admin.php nudge 를 부를 때만 나간다
                if ($role !== 'owner') return [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
                if (($v = Nudge::settings($q)) === null) return [422, self::err('BAD_REQUEST', '적은 내용을 다시 확인해 주세요.')];
                Desk::edit($this->cfg['dir'], fn (array $x) => ['nudge' => $v] + $x);
                $this->edit(fn (array $x) => self::note($x, $now, $me, 'nudge-set', '', ($v['auto'] ? '켬' : '끔') . ', ' . $v['days'] . '일'));
                return [200, $v];
            }
            if ($do === 'nudge-all') {
                if ($role !== 'owner') return [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
                if (!is_int($from = $q['from'] ?? 0) || $from < 0 || $from > 1_000_000) return [422, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
                if ($from === 0) $this->edit(fn (array $x) => self::note($x, $now, $me, 'nudge-all', ''));
                return $this->nudgeStep($from, $now);
            }
            if ($do === 'helps') return [200, ['helps' => Care::helps($this->cfg['dir'])]];
            if ($do === 'fraud') return [200, ['cases' => FraudCases::adminList($this->cfg['dir'], $now, $me)]];
            if ($do === 'fraud-set') { if (!is_string($q['no'] ?? null) || !is_string($q['status'] ?? null)) return [422, self::err('INVALID_REQUEST', '요청을 읽지 못했어요')];
                $r = FraudCases::set($this->cfg['dir'], $me, $q['no'], $q['status'], is_string($q['note'] ?? null) ? $q['note'] : '', $now);
                if ($r[0] === 200) $this->edit(fn (array $x) => self::note($x, $now, $me, 'fraud', '', $q['no'] . ' ' . $q['status'])); return $r; }
            if ($do === 'sales') return [200, ['shops' => Care::sales($this->cfg['dir'])]];
            if (in_array($do, ['members', 'rooms', 'report', 'shop', 'notice', 'notice-del', 'notice-push', 'policy', 'support', 'company', 'signup', 'limits', 'square', 'widgets', 'help'], true)) return $this->desk($do, $q, $me, $role, $all, $now);

            if ($do === 'release') { // 남이 먼저 적은 이름과 전화번호를 풀어 준다
                $plain = Person::plain($q['name'] ?? null, $q['phone'] ?? null);
                if ($plain === null) return [422, self::err('BAD_PERSON', '이름과 전화번호를 확인해 주세요.')];
                $old = Person::release($this->cfg['dir'], $plain);
                if ($old === null) return [404, self::err('NOT_FOUND', '이 이름과 전화번호를 쓰는 계정이 없어요.')];
                Phonebook::set($this->cfg['dir'], $old, null);
                $this->edit(function (array $x) use ($now, $me, $do, $old) { $x['released'][$old] = $now; return self::note($x, $now, $me, $do, $old); }); // 30일 막기는 잘리지 않는 released에서 본다
                return [200, ['user' => $old]];
            }
            $user = $q['user'] ?? null;
            if (!is_string($user) || strlen($user) > 255 || preg_match('/^@[a-z0-9._=\/+-]+:' . preg_quote($this->cfg['serverName'], '/') . '$/D', $user) !== 1) return [422, self::err('BAD_USER', '아이디를 다시 확인해 주세요')];
            if ($do === 'nudge') {
                if (($why = $this->nudgeStop($now)) !== null) return $why;
                [$s, $u] = $this->admin('GET', '/v2/users/' . rawurlencode($user));
                if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
                if ($s !== 200 || ($u['deactivated'] ?? false)) return [404, self::err('NOT_FOUND', '없는 아이디예요')];
                if (($l = Nudge::lacks($user, (string) ($u['displayname'] ?? ''), $this->handles())) === []) return [409, self::err('ALREADY', '이미 아이디와 이름을 정한 회원이에요.')];
                $r = $this->nudgeOne($user, $l, $now);
                if ($r === 'sent') $this->edit(fn (array $x) => self::note($x, $now, $me, 'nudge', $user));
                return match ($r) { 'sent' => [200, (object) []], 'soon' => [409, self::err('TOO_SOON', '이 회원에게는 며칠 안에 이미 보냈어요.')], 'fail' => [502, self::err('PUSH_UNREACHABLE', '알림을 보내지 못했어요. 잠시 뒤에 다시 보내 주세요.')], default => [409, self::err('NO_DEVICE', '이 회원은 알림을 켜지 않아 보낼 수 없어요. 앱을 열면 아이디와 이름을 정하는 화면이 먼저 나와요.')] };
            }
            if ($do === 'person') return $this->person($q, $me, $role, $two, $user, $now);
            if ($do === 'tp-person' || $do === 'tp-issue') return $this->tempPass($do, $q, $me, $role, $user, $all, $m[1], $now);
            if ($do === 'admit') { // 초대 코드 없이 가입한 사람을 들여보낸다
                if ((string) ($this->cfg['adminToken'] ?? '') === '') return [503, self::err('DISABLED', '톡 서버에 관리자 토큰을 적으면 볼 수 있어요.')];
                [$s, $u] = $this->admin('GET', '/v2/users/' . rawurlencode($user)); $inv = new Invites($this->cfg, $this->http);
                if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
                if ($s !== 200 || !is_int($u['creation_ts'] ?? null) || !Invites::waiting(Desk::read($this->cfg['dir']), $inv->entered(), $user, $u['creation_ts'] * 1000)) return [409, self::err('NOT_WAITING', '가입을 기다리는 회원이 아니에요. 목록을 새로 불러와 주세요.')];
                $inv->allow($user, $now); $this->edit(fn (array $x) => self::note($x, $now, $me, $do, $user));
                return [200, (object) []];
            }
            if ($do === 'suspend' || $do === 'lift') {
                if ($user === $me || self::role($all, $user) !== null) return [403, self::err('IS_ADMIN', '관리자는 이용을 멈출 수 없어요. 먼저 관리자에서 해제해 주세요.')];
                $r = $this->talk(['action' => 'sanction', 'userId' => $user, 'kind' => $do]);
                if ($r[0] === 200) {
                    $this->edit(fn (array $x) => self::note($x, $now, $me, $do, $user));
                    Desk::edit($this->cfg['dir'], function (array $x) use ($do, $user, $now) { unset($x['stopped'][$user]); if ($do === 'suspend') $x['stopped'][$user] = $now; return $x; });
                }
                return $r;
            }
            // 관리자 지정과 해제는 총관리자만. 관리자는 스스로 그만둘 수만 있다
            if ($role !== 'owner' && !($do === 'remove' && $user === $me)) return [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
            if ($user === $all['owner']) return [409, self::err('IS_OWNER', '총관리자는 여기서 바꿀 수 없어요')];
            if ($do === 'add' && !$this->exists($user, $m[1])) return [404, self::err('NOT_FOUND', '가입한 사람을 찾지 못했어요. 그 사람이 새 앱을 한 번 연 뒤 다시 해 주세요.')];
            if ($do === 'add' && TempPass::blockAdmin($this->cfg['dir'], $user, $now)) return [409, self::err('RECENT_RESET', '관리자 도움으로 비밀번호를 바꾼 지 7일이 지나지 않았어요. 그 뒤에 지정해 주세요.')];
            if ($do === 'add') { require_once __DIR__ . '/Passkey.php'; Passkey::forgetUser($this->cfg, $user); } // 관리자는 패스키를 쓰지 않는다
            $out = $this->edit(function (array $x) use ($do, $user, $me, $now) {
                if (self::role($x, $me) === null || isset($x['admins'][$user]) === ($do === 'add')) return $x; // 기다리는 사이 해제됐거나 이미 그대로
                if ($do === 'add') $x['admins'][$user] = ['at' => $now, 'by' => $me]; else unset($x['admins'][$user]);
                return self::note($x, $now, $me, $do, $user);
            });
            if ($do === 'remove') Desk::edit($this->cfg['dir'], fn (array $x) => (($x['support']['user'] ?? '') === $user ? ['support' => null] : []) + $x); // 해제한 관리자는 상담도 받지 않는다
            return [200, self::view($out, self::role($out, $me))];
        } catch (\Throwable $t) {
            error_log('[talk-api] admin 실패: ' . get_class($t));
            return [503, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    /**
     * 회원 상세의 신상(이름·전화번호·생년월일·주소)과 동의 상태. 고객 문의 때 본인을 확인하는 데만 쓴다(처리방침).
     * 2단계 인증을 맞힌 관리자만. 처음에는 가린 값만 주고, 다 보는 것(open)은 총관리자가 까닭을 적을 때만. 볼 때마다 기록한다.
     * 회원이 '위 정보를 모으고 쓰는 데 동의'하지 않았으면 값을 주지 않는다. 주민등록번호는 받지 않는다.
     */
    private function person(array $q, string $me, string $role, string $two, string $user, int $now): array
    {
        if ($two !== 'ok') return [403, self::err('NEED_TWO_STEP', '이 화면을 보려면 먼저 2단계 인증을 켜 주세요.')];
        if ((string) ($this->cfg['adminToken'] ?? '') === '') return [503, self::err('DISABLED', '톡 서버에 관리자 토큰을 적으면 볼 수 있어요.')];
        $open = ($q['open'] ?? null) === true; $why = is_string($q['why'] ?? null) ? trim($q['why']) : '';
        if ($open && $role !== 'owner') return [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
        if ($open && (!LocalHttp::text($why, 60, 2) || preg_match('/\p{Cc}/u', $why))) return [422, self::err('BAD_REASON', '까닭을 2~60자로 적어 주세요.')];
        [$s, $r] = $this->admin('GET', '/v1/users/' . rawurlencode($user) . '/accountdata');
        if ($s === 404) return [404, self::err('NOT_FOUND', '없는 아이디예요')];
        if ($s !== 200) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
        $g = $r['account_data']['global'] ?? []; $info = $g['com.kkakkabatalk.my_info'] ?? []; $ok = $g['com.kkakkabatalk.consent'] ?? []; $b = $g['com.kkakkabatalk.profile2']['birthday'] ?? null;
        $t = fn (string $k) => is_string($info[$k] ?? null) ? trim($info[$k]) : ''; $at = fn (mixed $v) => is_int($v) && $v > 0 ? $v : null;
        $agreed = is_string($info['agreed'] ?? null) && $info['agreed'] !== '';
        $birth = is_array($b) && is_int($b['y'] ?? null) ? sprintf('%04d-%02d-%02d', $b['y'], (int) ($b['m'] ?? 0), (int) ($b['d'] ?? 0)) : '';
        $row = ['name' => $t('name'), 'phone' => $t('phone'), 'birth' => $birth, 'addr' => trim($t('zip') . ' ' . $t('addr') . ' ' . $t('addr2'))];
        if (!$open) $row = ['name' => self::veilName($row['name']), 'phone' => self::veilPhone($row['phone']), 'birth' => $birth === '' ? '' : substr($birth, 0, 4) . '-**-**', 'addr' => $row['addr'] === '' ? '' : implode(' ', array_slice(explode(' ', $t('addr')), 0, 2)) . ' ***'];
        // 관리 기록은 최근 500개만 두어서, 개인정보를 본 기록은 잘리지 않는 파일에 따로 쌓는다. 적지 못하면 보여 주지 않는다
        if (@file_put_contents($this->cfg['dir'] . '/person-views.jsonl', json_encode(['at' => $now, 'by' => $me, 'user' => $user, 'open' => $open, 'why' => $open ? $why : ''], JSON_UNESCAPED_UNICODE) . "\n", FILE_APPEND | LOCK_EX) === false) return [503, self::err('LOG_FAILED', '열람 기록을 남기지 못해 열지 않았어요.')];
        $this->edit(fn (array $x) => self::note($x, $now, $me, $open ? 'person-open' : 'person', $user, $open ? $why : ''));
        return [200, ['agreedMs' => $agreed ? $at($info['at'] ?? null) : null, 'agreed' => $agreed, 'row' => $agreed ? $row : null, 'open' => $open, 'canOpen' => $role === 'owner',
            'terms' => ['v' => is_string($ok['v'] ?? null) ? $ok['v'] : null, 'at' => $at($ok['at'] ?? null)], 'opt' => array_map($at, ['loc' => $ok['loc'] ?? null, 'mkt' => $ok['mkt'] ?? null, 'ads' => $ok['ads'] ?? null, 'night' => $ok['night'] ?? null])]];
    }
    /** 홍길동 → 홍*동, 두 글자는 홍* */
    private static function veilName(string $n): string { $c = mb_str_split($n); $k = count($c); return $k < 2 ? ($k ? '*' : '') : $c[0] . str_repeat('*', max(1, $k - 2)) . ($k > 2 ? $c[$k - 1] : ''); }
    /** 뒤 네 자리만 남긴다 */
    private static function veilPhone(string $p): string { $d = preg_replace('/\D/', '', $p) ?? ''; return $d === '' ? '' : '***-****-' . (strlen($d) > 7 ? substr($d, -4) : '****'); }

    /**
     * 임시 번호. 총관리자만, 스위치가 켜졌을 때만, 2단계 인증을 켠 지 72시간이 지난 뒤, 발행할 때마다 인증 앱 숫자를 새로 맞혀야 한다.
     * tp-person: 회원이 알려 준 이름·전화번호가 그 계정에 적힌 것인지 맞음/아님만 답한다(전화는 이 번호로 관리자가 직접 건다)
     */
    private function tempPass(string $do, array $q, string $me, string $role, string $user, array $all, string $token, int $now): array
    {
        $dir = $this->cfg['dir']; $o = TempPass::opts($this->cfg);
        if (!$o['on']) return [503, self::err('DISABLED', '임시 번호는 아직 꺼져 있어요. 서버 PC에서 켜요.')];
        if ($role !== 'owner') return [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
        if ((string) ($this->cfg['adminToken'] ?? '') === '') return [503, self::err('DISABLED', '톡 서버에 관리자 토큰을 넣으면 쓸 수 있어요.')];
        $since = TwoStep::since($dir, $me); // 이름·번호 맞춰 보기도 2단계 인증을 켠 총관리자만
        if ($since === null) return [403, self::err('NEED_TWO_STEP', '먼저 2단계 인증을 켜 주세요.')];
        if ($now - $since < TempPass::TWO_STEP_AGE) return [403, self::err('TWO_STEP_NEW', '2단계 인증을 켠 지 72시간이 지나야 쓸 수 있어요.')];
        if ($do === 'tp-person') {
            $plain = Person::plain($q['name'] ?? null, $q['phone'] ?? null);
            if ($plain === null) return [422, self::err('BAD_PERSON', '이름과 전화번호를 확인해 주세요.')];
            $match = Person::owns($dir, $plain, $user);
            TempPass::checked($dir, $user, $me, $match, $now); // 만들 때 서버가 이 결과를 본다
            $this->edit(fn (array $x) => self::note($x, $now, $me, 'tp-person', $user)); // 무엇을 넣었는지는 적지 않는다
            return [200, ['match' => $match, 'left' => TempPass::left($dir, $o, $now)]];
        }
        $c = TwoStep::check($dir, $me, $token, $q['code'] ?? null, $now);
        if ($c !== 'ok') return $c === 'wait' ? [429, self::err('TOO_MANY_CODES', '여러 번 틀려서 15분 동안 쉬어요.')] : [403, self::err('BAD_CODE', '인증 앱에 지금 보이는 여섯 자리를 새로 적어 주세요.')];
        $how = $q['how'] ?? null;
        if (!in_array($how, ['call', 'other'], true)) return [422, self::err('BAD_HOW', '어떻게 본인을 확인했는지 골라 주세요.')];
        [$s, $u] = $this->admin('GET', '/v2/users/' . rawurlencode($user));
        if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
        if ($s !== 200 || !is_array($u)) return [404, self::err('NOT_FOUND', '없는 아이디예요')];
        $why = TempPass::refuse($u, $user, $me, $all, Desk::read($dir), $o, $now);
        if ($why !== null) return [409, self::err($why, match ($why) {
            'IS_ADMIN' => '관리자·시스템 계정과 나 자신에게는 만들 수 없어요. 관리자는 서버 PC에서 되찾아요.',
            'NOT_ACTIVE' => '탈퇴했거나 이용이 멈춘 계정이에요.',
            'RELEASED' => '이름·전화번호를 푼 지 30일이 지나지 않은 계정이에요.',
            default => '간편 로그인(카카오·네이버·구글)을 쓰는 회원이에요. 그 서비스에서 계정을 되찾도록 안내해 주세요.' })];
        $wait = false;
        if ($o['waitIfDevices']) { [$s, $d] = $this->admin('GET', '/v2/users/' . rawurlencode($user) . '/devices'); if ($s !== 200) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')]; $wait = TempPass::recentDevice($d, $now); }
        [$r, $code, $until] = TempPass::issue($dir, $user, $me, $how, $wait, $o, $now);
        if ($r === 'code') { require_once __DIR__ . '/Passkey.php'; Passkey::forgetUser($this->cfg, $user); } // 쓸 때만 부른다: 패스키 파일이 빠져도 관리자 화면은 돈다 // 임시 번호를 받으면 그 회원의 패스키를 모두 지운다
        $this->edit(fn (array $x) => self::note($x, $now, $me, 'tp-' . $r, $user));
        return match ($r) {
            'code' => [200, ['code' => $code, 'expires' => $now + TempPass::TTL, 'left' => TempPass::left($dir, $o, $now)]],
            'nosince' => [409, self::err('NO_SINCE', "서버 설정에 켠 시각(tempPass.since, 예: '2026-12-24 09:00')이 없어요. 켠 시각을 적은 뒤 24시간이 지나야 만들 수 있어요.")],
            'warming' => [409, self::err('WARMING', '임시 번호를 켠 뒤 24시간이 지나야 만들 수 있어요. 그동안 회원 앱이 알림을 받을 준비를 해요.')],
            'wait' => [202, ['waitUntil' => $until]],
            'cancelled' => [409, self::err('CANCELLED', '회원이 \'내가 한 게 아니에요\'를 눌렀어요. 24시간 동안 만들 수 없어요.')],
            'user-limit' => [429, self::err('USER_LIMIT', '이 회원에게는 오늘 이미 만들었어요.')],
            'unchecked' => [409, self::err('NOT_CHECKED', '먼저 회원의 이름과 전화번호를 넣어 \'맞음\'을 확인해 주세요(30분 안).')],
            default => [429, self::err('DAY_LIMIT', '오늘 만들 수 있는 수를 다 썼어요. 늘리려면 서버 PC에서 바꿔요.')] };
    }

    /** 현황: 톡 서버가 아는 숫자에 최근 7일 가입, 오늘 쓴 사람, AI 사용, 신고 처리 상태를 더한다 */
    /**
     * 사업자등록증 서명표: 이 관리자, 이 사진 하나, 할 일 하나(보기·확인·지우기), 60초. 쇼핑 서버가 같은 비밀값(talkAdmin.secret)으로 확인하고 한 번만 받는다.
     * 2단계 인증을 켜고 이번 로그인에서 숫자를 맞힌 관리자만 받는다.
     */
    private function shopDocTicket(array $q, string $me, string $two, int $now): array
    {
        if ($two !== 'ok') return [403, self::err($two === 'off' ? 'NEED_TWO_STEP' : 'NEED_CODE', $two === 'off' ? '이 화면을 보려면 먼저 2단계 인증을 켜 주세요.' : '인증 앱의 여섯 자리 숫자를 적어 주세요.')];
        $secret = (string) ($this->cfg['talkAdmin']['secret'] ?? '');
        if (strlen($secret) < 32) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
        $doc = $q['doc'] ?? null;
        $act = $q['act'] ?? 'view'; // 할 일까지 묶어 보기 표로 지우지 못하게
        // 대상: 등록증 번호(보기·확인·지우기) 또는 'lineads'(광고줄 저장: 모든 회원에게 보이는 링크라서), 'settings'(운영 설정 저장: 포인트와 기능이 한꺼번에 바뀌어서)
        $ok = $doc === 'lineads' || $doc === 'settings' ? $act === 'save' : is_string($doc) && preg_match('/^[a-f0-9]{32}$/D', $doc) === 1 && in_array($act, ['view', 'check', 'remove'], true);
        if (!$ok) return [422, self::err('BAD_DOC', '대상과 할 일을 확인해 주세요')];
        $payload = rtrim(strtr(base64_encode((string) json_encode(['a' => $me, 'd' => $doc, 'w' => $act, 'e' => $now + 60, 'n' => bin2hex(random_bytes(16))])), '+/', '-_'), '=');
        return [200, ['ticket' => $payload . '.' . hash_hmac('sha256', "shopdoc-ticket\n" . $payload, $secret)]];
    }

    private function status(int $now): array
    {
        $r = $this->talk(['action' => 'status']);
        if ($r[0] !== 200) return $r;
        $x = Desk::read($this->cfg['dir']); $o = $r[1];
        if ($o['reports'] !== null) $o['reports'] = array_map(fn (array $p) => $p + ['key' => $k = Desk::reportKey($p), 'state' => $x['reports'][$k] ?? 'open'], $o['reports']);
        $from = intdiv($now + 32400, 86400) * 86400 - 32400; $week = array_fill(0, 7, 0); // 한국 시간 0시
        $new = $this->since('creation_ts', ($from - 6 * 86400) * 1000);
        foreach ($new ?? [] as $ms) $week[min(6, 6 - (int) ceil(($from * 1000 - $ms) / 86400000))]++;
        $seen = $this->since('last_seen_ts', $from * 1000);
        $ai = null;
        if (is_string($d = $this->cfg['ai']['dir'] ?? null) && is_dir($d)) {
            $ai = 0;
            foreach (glob($d . '/*.json') ?: [] as $f) { $v = json_decode((string) @file_get_contents($f), true); if (($v['day'] ?? null) === gmdate('Ymd', $now) && is_int($v['count'] ?? null)) $ai += $v['count']; }
        }
        $wait = $x['review'] ? count(array_filter($this->rooms()['shops'] ?? [], fn ($s) => $s['state'] === 'wait')) : 0;
        return [200, $o + ['week' => $new === null ? null : $week, 'today' => $seen === null ? null : count($seen), 'aiToday' => $ai, 'shopsWaiting' => $wait, 'helpsWaiting' => Care::waiting($this->cfg['dir']), 'tips' => Care::tips($this->cfg['dir'], $now), 'policy' => ['ai' => $x['ai'], 'support' => $x['support'], 'review' => $x['review'], 'talkOnly' => $x['talkOnly'], 'inviteOnly' => $x['inviteOnly'], 'limits' => $this->limits($x['limits']), 'fee' => (object) $x['fee'], 'words' => (object) $x['words']]]];
    }
    /** 지금 쓰이는 AI 한도(관리자가 정한 값이 먼저) */
    private function limits(array $set): array
    {
        $a = Desk::aiCfg(is_array($this->cfg['ai'] ?? null) ? $this->cfg['ai'] : [], $set);
        return ['aiMinute' => (int) ($a['perMinute'] ?? 6), 'aiDay' => (int) ($a['perDay'] ?? 100)] + (is_array($a['cloud'] ?? null) ? ['cloudDay' => (int) ($a['cloud']['perDay'] ?? 500)] : []);
    }
    /** 이 시각 뒤의 값(밀리초)만. shortcut: 최근 1,000명까지만 센다, 하루 가입이나 사용자가 그보다 많아지면 DB에서 센다 @return ?list<int> */
    private function since(string $by, int $ms): ?array
    {
        $out = [];
        for ($i = 0; $i < 1000; $i += 100) {
            [$s, $r] = $this->admin('GET', "/v2/users?from=$i&limit=100&guests=false&deactivated=false&order_by=$by&dir=b");
            if ($s !== 200 || !is_array($r['users'] ?? null)) return null;
            foreach ($r['users'] as $u) { $t = $u[$by] ?? null; if (!is_int($t) || $t < $ms) return $out; $out[] = $t; }
            if (count($r['users']) < 100) break;
        }
        return $out;
    }
    /** 방은 종류와 수만 알려 주고, 이름은 모두에게 보이는 가게만 준다. shortcut: 큰 방부터 1,000개까지 */
    private function rooms(): ?array
    {
        $x = Desk::read($this->cfg['dir']); $n = ['one' => 0, 'group' => 0, 'club' => 0, 'shop' => 0]; $shops = []; $locked = 0;
        for ($i = 0; $i < 1000; $i += 100) {
            [$s, $r] = $this->admin('GET', "/v1/rooms?from=$i&limit=100&order_by=joined_members&dir=b");
            if ($s !== 200 || !is_array($r['rooms'] ?? null)) return null;
            foreach ($r['rooms'] as $o) {
                if (!is_string($id = $o['room_id'] ?? null)) continue;
                $many = (int) ($o['joined_members'] ?? 0); $kind = match ($o['room_type'] ?? null) { self::SHOP => 'shop', 'm.space' => 'club', default => $many > 2 ? 'group' : 'one' };
                $n[$kind]++; if (($o['encryption'] ?? null) !== null) $locked++;
                $state = $x['shops'][$id] ?? ($x['review'] ? 'wait' : 'ok');
                if ($kind === 'shop' && (($o['public'] ?? false) === true || $state === 'hold')) $shops[] = ['room' => $id, 'name' => LocalHttp::clean((string) ($o['name'] ?? ''), 50), 'owner' => is_string($o['creator'] ?? null) ? $o['creator'] : null, 'fans' => max(0, $many - 1), 'state' => $state];
            }
            if (count($r['rooms']) < 100) break;
        }
        return ['count' => $n, 'locked' => $locked, 'shops' => $shops];
    }
    private function members(array $q, array $all): array
    {
        $text = $q['q'] ?? ''; $from = $q['from'] ?? 0; $stop = ($q['only'] ?? '') === 'stopped'; $desk = Desk::read($this->cfg['dir']); $x = $desk['stopped']; $in = (new Invites($this->cfg, $this->http))->entered();
        $waits = fn (array $u) => ($u['admin'] ?? false) !== true && self::role($all, (string) $u['name']) === null && Invites::waiting($desk, $in, (string) $u['name'], is_int($u['creation_ts'] ?? null) ? $u['creation_ts'] : null);
        if (!is_string($text) || mb_strlen($text) > 60 || !is_int($from) || $from < 0 || $from > 1_000_000) return [422, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
        $hs = $this->handles(); $miss = in_array($q['only'] ?? '', ['id', 'name'], true) ? $q['only'] : null; $lacks = fn (array $u) => ($u['admin'] ?? false) === true ? [] : Nudge::lacks((string) $u['name'], (string) ($u['displayname'] ?? ''), $hs); $told = Nudge::sent($this->cfg['dir']);
        $name = strtolower(ltrim(trim($text), '@')); $one = $name === '' ? null : ($this->handles()[$name]['u'] ?? null); $rows = []; $total = 0; $next = null;
        if ($miss !== null) { // shortcut: 최근 가입한 3,000명까지만 본다. 더 많아지면 이름으로 찾는다
            $found = [];
            for ($i = 0; $i < 3000; $i += 100) {
                [$s, $r] = $this->admin('GET', "/v2/users?from=$i&limit=100&guests=false&deactivated=false&order_by=creation_ts&dir=b" . ($name === '' ? '' : '&name=' . rawurlencode($name)));
                if ($s !== 200 || !is_array($r['users'] ?? null)) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
                array_push($found, ...array_filter($r['users'], fn (array $u) => in_array($miss, $lacks($u), true)));
                if (count($r['users']) < 100) break;
            }
            $total = count($found); $rows = array_slice($found, $from, 20); if ($from + 20 < $total) $next = $from + 20;
        } elseif (($q['only'] ?? '') === 'wait') { // shortcut: 최근 가입한 1,000명까지만 본다
            $found = [];
            for ($i = 0; $desk['inviteOnly'] && $i < 1000; $i += 100) {
                [$s, $r] = $this->admin('GET', "/v2/users?from=$i&limit=100&guests=false&deactivated=false&order_by=creation_ts&dir=b" . ($name === '' ? '' : '&name=' . rawurlencode($name)));
                if ($s !== 200 || !is_array($r['users'] ?? null)) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
                array_push($found, ...array_filter($r['users'], $waits));
                if (count($r['users']) < 100 || intdiv((int) (end($r['users'])['creation_ts'] ?? 0), 1000) < $desk['inviteSince']) break;
            }
            $total = count($found); $rows = array_slice($found, $from, 20); if ($from + 20 < $total) $next = $from + 20;
        } elseif ($stop || $one !== null) {
            $ids = $one !== null ? (!$stop || isset($x[$one]) ? [$one] : []) : array_map('strval', array_keys(array_reverse($x, true)));
            $total = count($ids); if ($from + 20 < $total) $next = $from + 20;
            foreach (array_slice($ids, $from, 20) as $u) { [$s, $r] = $this->admin('GET', '/v2/users/' . rawurlencode($u)); if ($s === 200 && is_array($r)) $rows[] = ['creation_ts' => (int) ($r['creation_ts'] ?? 0) * 1000] + $r; } // 한 사람을 물으면 초로 준다
        } else {
            [$s, $r] = $this->admin('GET', "/v2/users?from=$from&limit=20&guests=false&deactivated=false&order_by=creation_ts&dir=b" . ($name === '' ? '' : '&name=' . rawurlencode($name)));
            if ($s !== 200 || !is_array($r['users'] ?? null)) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
            $rows = $r['users']; $total = (int) ($r['total'] ?? 0); if ($from + 20 < $total) $next = $from + 20;
        }
        return [200, ['total' => $total, 'next' => $next, 'users' => array_map(fn (array $u) => ['user' => (string) $u['name'], 'name' => LocalHttp::clean((string) ($u['displayname'] ?? ''), 60), 'at' => $u['creation_ts'] ?? null, 'seen' => $u['last_seen_ts'] ?? null, 'stopped' => isset($x[$u['name']]), 'wait' => $waits($u), 'lacks' => $lacks($u), 'nudged' => isset($told[$u['name']]) ? $told[$u['name']] * 1000 : null, 'role' => self::role($all, (string) $u['name']) ?? (($u['admin'] ?? false) === true ? 'server' : null)], $rows)]];
    }
    /** 총괄 관리자의 일. 정책은 총관리자만 바꾼다 */
    private function desk(string $do, array $q, string $me, string $role, array $all, int $now): array
    {
        $dir = $this->cfg['dir']; $bad = [422, self::err('BAD_REQUEST', '적은 내용을 다시 확인해 주세요.')];
        $done = function (string $what = '') use ($do, $q, $me, $now) { $this->edit(fn (array $x) => self::note($x, $now, $me, $do . (isset($q['state']) ? '-' . $q['state'] : ''), '', $what)); return [200, (object) []]; };
        if ($do === 'square') { // 공개 게시판 방은 관리자가 만든 것만 회원에게 알린다. 주소(#square)는 누구나 먼저 차지할 수 있다
            if (!is_string($id = $q['room'] ?? null) || !preg_match('/^![A-Za-z0-9._=\-]{1,120}(:[A-Za-z0-9.\-]{1,200}(:\d{1,5})?)?$/D', $id)) return $bad;
            $was = Desk::read($dir)['square'];
            Desk::edit($dir, fn (array $x) => ['square' => $id] + $x);
            return $done(($was === '' ? '' : "$was → ") . $id); // 어느 방으로 바꿨는지 관리 기록에 남긴다
        }
        if ($do === 'widgets') { // 앱 화면에 놓을 위젯
            if (($w = Desk::widgets($q['plan'] ?? null)) === null) return $bad;
            Desk::edit($dir, fn (array $x) => ['widgets' => $w] + $x);
            return $done('');
        }
        if ($do === 'support') {
            if ($role !== 'owner') return [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
            if (($s = Desk::support($q, $all)) === null) return $bad;
            Desk::edit($dir, fn (array $x) => ['support' => $s[0]] + $x);
            return $done($s[0]['user'] ?? '끔');
        }
        if ($do === 'company' || $do === 'signup' || $do === 'limits') { // 회사 정보, 가입할 때 묻는 것, AI 한도
            if ($role !== 'owner') return [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
            if (($v = [Desk::class, $do]($q['v'] ?? null)) === null) return $bad;
            $was = [];
            Desk::edit($dir, function (array $x) use ($do, $v, &$was) { $was = $x[$do] ?? []; return [$do => $v] + $x; });
            return $done(implode(', ', array_keys(array_filter($v, fn ($n, $k) => $n !== ($was[$k] ?? null), ARRAY_FILTER_USE_BOTH)))); // 어느 칸을 바꿨는지만 남긴다
        }
        if ($do === 'notice' || $do === 'notice-del') {
            $id = $q['id'] ?? null;
            if ($do === 'notice' && ($n = Desk::notice($q, $now)) === null || $do !== 'notice' && !is_int($id)) return $bad;
            Desk::edit($dir, function (array $x) use ($do, &$id, &$n) {
                if ($do !== 'notice') { $n = null; foreach ($x['notices'] as $o) if ($o['id'] === $id) $n = $o; $x['notices'] = array_values(array_filter($x['notices'], fn ($o) => $o['id'] !== $id)); return $x; }
                $x['notices'] = array_slice([...$x['notices'], ['id' => $id = ++$x['seq']] + $n], -50); return $x;
            });
            if ($n === null) return [404, self::err('NOT_FOUND', '이미 지운 공지예요.')];
            $r = $done($n['title']); return $do === 'notice' ? [200, ['id' => $id]] : $r;
        }
        if ($do === 'notice-push') return $this->noticePush($q, $now);
        if ($do === 'help') return ($r = Care::answer($dir, $q, $now)) === null ? $bad : ($r ? $done('#' . $q['id']) : [404, self::err('NOT_FOUND', '이미 지워진 요청이에요.')]);
        if ($do === 'report') {
            if (!is_string($q['key'] ?? null) || !preg_match('/^[0-9a-f]{16}$/D', $q['key']) || !in_array($q['state'] ?? null, ['open', 'hold', 'done'], true)) return $bad;
            Desk::edit($dir, function (array $x) use ($q) { unset($x['reports'][$q['key']]); if ($q['state'] !== 'open') $x['reports'][$q['key']] = $q['state']; $x['reports'] = array_slice($x['reports'], -2000, null, true); return $x; });
            return $done();
        }
        if ($do === 'policy') {
            if ($role !== 'owner') return [403, self::err('OWNER_ONLY', '총관리자만 할 수 있어요')];
            if (($p = Desk::policy($q)) === null) return $bad;
            $was = [];
            if ($p['review'] && !Desk::read($dir)['review']) { // 심사를 켜는 순간 이미 열려 있던 가게가 사라지지 않게
                if (($r = $this->rooms()) === null) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
                foreach ($r['shops'] as $s) $was[$s['room']] = 'ok';
            }
            Desk::edit($dir, fn (array $x) => ['shops' => $x['shops'] + $was, 'inviteSince' => ($p['inviteOnly'] ?? false) && !$x['inviteOnly'] ? $now : $x['inviteSince']] + $p + $x); // 켜기 전에 가입한 사람은 그대로 쓴다
            return $done();
        }
        if ($do === 'shop') {
            $room = $q['room'] ?? null; $why = $q['why'] ?? '';
            if (!LocalHttp::text($why, 200, 0) || !is_string($room) || strlen($room) > 255 || !preg_match('/^![A-Za-z0-9._~-]+(:[A-Za-z0-9.-]+(:\d{1,5})?)?$/D', $room) || !in_array($q['state'] ?? null, ['ok', 'hold'], true)) return $bad;
            [$s, $r] = $this->admin('GET', '/v1/rooms/' . rawurlencode($room));
            if ($s !== 200 || ($r['room_type'] ?? null) !== self::SHOP) return [$s === 0 || $s >= 500 ? 502 : 404, self::err('NOT_FOUND', '가게를 찾지 못했어요.')];
            [$s] = ($this->http)('PUT', $this->api() . '/_matrix/client/v3/directory/list/room/' . rawurlencode($room), (string) ($this->cfg['adminToken'] ?? ''), ['visibility' => $q['state'] === 'ok' ? 'public' : 'private']);
            if ($s !== 200) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
            Desk::edit($dir, function (array $x) use ($q, $room, $r, $why) { $x['shops'][$room] = $q['state']; unset($x['why'][$room]); if ($q['state'] === 'hold' && trim($why) !== '') $x['why'][$room] = ['owner' => $r['creator'] ?? null, 'why' => trim(LocalHttp::clean($why, 200))]; return $x; });
            return $done(LocalHttp::clean((string) ($r['name'] ?? ''), 50));
        }
        if ((string) ($this->cfg['adminToken'] ?? '') === '') return [503, self::err('DISABLED', '톡 서버에 관리자 토큰을 넣으면 쓸 수 있어요.')];
        if ($do === 'members') return $this->members($q, $all);
        $r = $this->rooms();
        return $r === null ? [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')] : [200, $r];
    }
    private const PUSH_STEP = 10;
    /**
     * 소식 알림을 회원 10명씩 보낸다. 화면이 끝날 때까지 다시 부른다(서버 하나가 오래 멈추지 않게).
     * 어디까지 보냈는지 먼저 적고 보내서, 두 번 눌러도 같은 사람에게 두 번 가지 않는다. 광고는 광고 받기에 동의한 사람에게만, 밤 9시부터 아침 8시까지는 보내지 않는다.
     */
    /** 보낼 수 없는 때면 그 답 */
    private function nudgeStop(int $now): ?array
    {
        if ((string) ($this->cfg['adminToken'] ?? '') === '' || empty($this->cfg['push']['dir'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
        return Nudge::day($now) ? null : [422, self::err('NIGHT', '안내 알림은 아침 9시부터 밤 9시까지만 보낼 수 있어요.')];
    }
    /** @return 'sent'|'soon'|'none'|'fail' */
    private function nudgeOne(string $user, array $lacks, int $now): string
    {
        [$s, $p] = $this->admin('GET', '/v1/users/' . rawurlencode($user) . '/pushers'); $to = [];
        foreach (array_slice($s === 200 && is_array($p['pushers'] ?? null) ? $p['pushers'] : [], 0, 5) as $d) if (is_array($d['data'] ?? null)) $to[] = ['app_id' => $d['app_id'] ?? '', 'pushkey' => $d['pushkey'] ?? null, 'data' => ['text' => Nudge::text($lacks)] + $d['data']];
        if ($to === []) return 'none';
        if (!Nudge::take($this->cfg['dir'], $user, Desk::read($this->cfg['dir'])['nudge']['days'], $now)) return 'soon';
        try { $r = ($this->push ?? fn (array $l) => (new Push($this->cfg))->notify('POST', json_encode(['notification' => ['event_id' => '$name', 'room_id' => 'name', 'devices' => $l]], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)))($to); }
        catch (\Throwable $t) { error_log('[talk-api] 안내 알림 실패: ' . get_class($t)); $r = [502]; }
        $dead = count($r[1]['rejected'] ?? []) >= count($to); // 알림을 끄거나 앱을 지운 기기뿐
        if (($r[0] ?? 200) === 200 && !$dead) return 'sent';
        Nudge::release($this->cfg['dir'], $user); return $dead ? 'none' : 'fail';
    }
    /** 회원을 차례로 훑어 정하지 않은 사람에게만 보낸다. 앱이 at부터 이어서 부른다 */
    private function nudgeStep(int $from, int $now): array
    {
        if (($why = $this->nudgeStop($now)) !== null) return $why;
        [$s, $r] = $this->admin('GET', '/v2/users?deactivated=false&guests=false&order_by=creation_ts&from=' . $from . '&limit=' . self::PUSH_STEP);
        if ($s !== 200 || !is_array($r['users'] ?? null) || !is_int($r['total'] ?? null)) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
        $n = ['sent' => 0, 'soon' => 0, 'none' => 0, 'fail' => 0]; $h = $this->handles();
        foreach ($r['users'] as $u) if (is_string($name = $u['name'] ?? null) && ($u['admin'] ?? false) !== true && ($l = Nudge::lacks($name, (string) ($u['displayname'] ?? ''), $h)) !== []) {
            try { $n[$this->nudgeOne($name, $l, $now)]++; } catch (\Throwable $t) { error_log('[talk-api] 안내 알림 실패: ' . get_class($t)); }
        }
        return [200, ['done' => $from + self::PUSH_STEP >= $r['total'], 'at' => min($from + self::PUSH_STEP, $r['total']), 'total' => $r['total']] + $n];
    }
    /** 서버 PC의 작업 스케줄러가 하루 한 번 부른다. 총관리자가 자동 알림을 켰을 때만 보낸다 */
    public function autoNudge(int $now): string
    {
        if (!Desk::read($this->cfg['dir'])['nudge']['auto']) return '자동 알림이 꺼져 있습니다.';
        $sent = 0;
        for ($at = 0;;) { [$s, $r] = $this->nudgeStep($at, $now); if ($s !== 200) return "멈춤: {$r['message']} (보낸 수 $sent)"; $sent += $r['sent']; if ($r['done']) return "보낸 수 $sent"; $at = $r['at']; }
    }
    private function noticePush(array $q, int $now): array
    {
        if (!is_int($id = $q['id'] ?? null)) return [422, self::err('BAD_REQUEST', '적은 내용을 다시 확인해 주세요.')];
        if (empty($this->cfg['push']['dir'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
        $hour = (int) gmdate('G', $now + 9 * 3600); $n = null; $from = -1; $night = false;
        Desk::edit($this->cfg['dir'], function (array $x) use ($id, $hour, &$n, &$from, &$night) {
            foreach ($x['notices'] as &$o) if ($o['id'] === $id && $o['to'] === 'all') {
                $n = $o; $from = $o['pushed'] ?? 0; $night = ($o['kind'] ?? '') === 'ad' && ($hour >= 21 || $hour < 8);
                if (!$night && $from >= 0) $o['pushed'] = $from + self::PUSH_STEP;
            }
            unset($o); return $x;
        });
        if ($n === null) return [404, self::err('NOT_FOUND', '이미 지운 공지예요.')];
        if ($night) return [422, self::err('NIGHT', '광고 알림은 밤 9시부터 아침 8시까지 보낼 수 없어요.')];
        if ($from < 0) return [200, ['done' => true, 'sent' => 0]];
        [$s, $r] = $this->admin('GET', '/v2/users?deactivated=false&guests=false&order_by=creation_ts&from=' . $from . '&limit=' . self::PUSH_STEP);
        if ($s !== 200 || !is_array($r['users'] ?? null) || !is_int($r['total'] ?? null)) { $this->pushedAt($id, $from); return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')]; }
        // 광고 알림은 맨 앞에 (광고), 그다음 보낸 곳, 끝에 그만 받는 방법을 적는다(정보통신망법 제50조제4항)
        $sent = 0; $text = ($n['kind'] ?? '') === 'ad' ? '(광고) 까까바톡: ' . mb_substr(mb_substr($n['title'], 5), 0, 50) . ' / 수신거부: 소식 > 광고 그만 받기' : mb_substr('까까바톡 소식: ' . $n['title'], 0, 100);
        foreach ($r['users'] as $u) if (is_string($name = $u['name'] ?? null)) {
            $user = '/v1/users/' . rawurlencode($name); [$s, $p] = $this->admin('GET', "$user/pushers"); $to = [];
            foreach (array_slice($s === 200 && is_array($p['pushers'] ?? null) ? $p['pushers'] : [], 0, 5) as $d) if (is_array($d['data'] ?? null)) $to[] = ['app_id' => $d['app_id'] ?? '', 'pushkey' => $d['pushkey'] ?? null, 'data' => ['text' => $text] + $d['data']];
            if ($to === [] || !$this->wants($user, $n['kind'] ?? 'notice')) continue;
            try { ($this->push ?? fn (array $l) => (new Push($this->cfg))->notify('POST', json_encode(['notification' => ['event_id' => '$news', 'room_id' => 'news', 'devices' => $l]], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)))($to); $sent++; } catch (\Throwable $t) { error_log('[talk-api] 소식 알림 실패: ' . get_class($t)); }
        }
        $done = $from + self::PUSH_STEP >= $r['total']; if ($done) $this->pushedAt($id, -1);
        return [200, ['done' => $done, 'sent' => $sent, 'at' => min($from + self::PUSH_STEP, $r['total']), 'total' => $r['total']]];
    }
    private function pushedAt(int $id, int $at): void { Desk::edit($this->cfg['dir'], function (array $x) use ($id, $at) { foreach ($x['notices'] as &$o) if ($o['id'] === $id) $o['pushed'] = $at; unset($o); return $x; }); }
    /** 소식 알림을 끄지 않았고, 광고면 광고 받기에 동의했는지. 확인하지 못하면 보내지 않는다 */
    private function wants(string $user, string $kind): bool
    {
        [$s, $r] = $this->admin('GET', "$user/accountdata"); $g = $r['account_data']['global'] ?? null; if ($s !== 200 || !is_array($g)) return false;
        $c = $g['com.kkakkabatalk.consent'] ?? [];
        return ($g['com.kkakkabatalk.news']['mute'] ?? false) !== true && ($kind !== 'ad' || ($c['age14'] ?? false) === true && ($c['ads'] ?? 0) > 0);
    }
    private function admin(string $method, string $path): array { return ($this->http)($method, $this->api() . '/_synapse/admin' . $path, (string) ($this->cfg['adminToken'] ?? ''), null); }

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

    /** 서버 PC의 명령줄에서만 부른다. 휴대폰을 잃어버린 관리자의 2단계 인증을 끈다 */
    public function dropTwoStep(string $name, int $now): string
    {
        $name = strtolower(ltrim(trim($name), '@')); $user = $this->handles()[$name]['u'] ?? "@$name:{$this->cfg['serverName']}";
        if (self::role($this->edit(fn (array $x) => $x), $user) === null) throw new \DomainException('관리자가 아닌 아이디입니다.');
        TwoStep::off($this->cfg['dir'], $user); $this->edit(fn (array $x) => self::note($x, $now, 'server', '2fa-off', $user));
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

    /** 서버 지킴이(파일 바뀜·통신량)가 남긴 상태를 읽기만 한다. 회원별 값은 없다 */
    public static function guard(string $file, int $now): array
    {
        if (!is_file($file)) return [200, ['off' => true, 'message' => '아직 켜지 않았어요']];
        $raw = @file_get_contents($file, false, null, 0, 2_000_000);
        $j = is_string($raw) ? json_decode($raw, true, 16) : null;
        if (!is_array($j)) return [200, ['off' => false, 'broken' => true, 'message' => '지킴이 기록을 읽지 못했어요']];
        $at = is_int($j['at'] ?? null) ? $j['at'] : 0;
        return [200, ['off' => false, 'stale' => $at < ($now - 1800) * 1000, 'status' => array_intersect_key($j, ['at' => 1, 'alerts' => 1, 'traffic' => 1, 'files' => 1])]];
    }
    private static function role(array $x, string $user): ?string { return $x['owner'] === $user ? 'owner' : (isset($x['admins'][$user]) ? 'admin' : null); }
    private static function view(array $x, ?string $role): array
    {
        $rows = [['user' => $x['owner'], 'role' => 'owner']];
        foreach ($x['admins'] as $u => $a) $rows[] = ['user' => (string) $u, 'role' => 'admin', 'at' => $a['at']];
        return ['role' => $role, 'admins' => $role === null ? [] : $rows, 'log' => $role === null ? [] : array_reverse(array_slice($x['log'], -30))];
    }
    private static function note(array $x, int $now, string $by, string $do, string $user, string $what = ''): array
    {
        $x['log'] = array_slice([...$x['log'], ['at' => $now, 'by' => $by, 'do' => $do, 'user' => $user] + ($what === '' ? [] : ['what' => $what])], -500);
        return $x;
    }
    private function edit(callable $f): array { return LocalHttp::store($this->cfg['dir'], 'admins', ['owner' => null, 'admins' => [], 'log' => []], $f); }
    private static function slow(): array { return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')]; }
    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
