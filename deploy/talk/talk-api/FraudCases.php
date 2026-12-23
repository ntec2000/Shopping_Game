<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 사기·거짓 판매 신고(서버 PC, 파일 저장). 접수 번호와 진행 상태를 남긴다. fraud.php(회원)와 Admins.php(관리자)가 부른다.
 * - 계좌·전화번호처럼 보이는 긴 숫자는 저장하기 전에 가린다. 돈은 앱에서 오가지 않는다.
 * - 같은 사람이 같은 대상을 두 번 신고하면 처음 번호를 돌려준다. 하루 5건, 거짓 신고로 3번 닫히면 90일 동안 받지 않는다.
 * - 서로 다른 3명이 같은 판매 글을 신고하면 그 글을 장터 목록에서 잠시 가린다(정지는 사람이 정한다).
 * - 1년, 2000건까지만 둔다.
 */
final class FraudCases
{
    public const REASONS = ['nogoods', 'wrong', 'fake', 'offsite', 'privacy', 'other'];
    public const STATUS = ['received', 'checking', 'action', 'closed', 'false'];
    public const KINDS = ['listing', 'user', 'chat', 'shop', 'quote'];
    private const KEEP = 365 * 86400;

    /** 회원 요청(fraud.php): open·mine·against·appeal·hidden. 본문은 64KB까지(증거 대화 20줄 × 300자 한글이 들어가게). 로그인은 톡 서버에 물어 확인한다 @return array{0:int,1:array} */
    public static function handle(array $cfg, string $method, array $headers, string $body, string $ip, int $now, ?callable $http = null): array
    {
        $http ??= [LocalHttp::class, 'request'];
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (!LocalHttp::localUrl($cfg['synapse'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
            $q = strlen($body) <= 64000 ? json_decode($body, true, 8) : null; $do = is_array($q) ? ($q['do'] ?? null) : null;
            if (!in_array($do, ['open', 'mine', 'against', 'appeal', 'hidden'], true)) return [400, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/D', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::perMinute($cfg['dir'] . '/rate', 'fraud:' . $ip, 60, $now)) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
            [$s, $who] = $http('GET', rtrim($cfg['synapse'], '/') . '/_matrix/client/v3/account/whoami', $m[1], null);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            $me = $who['user_id'] ?? null; if ($s !== 200 || !self::uid($me)) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            $dir = $cfg['dir'];
            return match ($do) {
                'open' => self::open($dir, $me, $q, $now, self::fresh($cfg, $http, $me, $now)),
                'mine' => [200, ['cases' => self::mine($dir, $me, $now)]],
                'against' => [200, ['cases' => self::against($dir, $me, $now)]],
                'appeal' => is_string($q['no'] ?? null) && is_string($q['text'] ?? null) ? self::appeal($dir, $me, $q['no'], $q['text'], $now) : [422, self::err('INVALID_REQUEST', '해명할 내용을 적어 주세요')],
                'hidden' => [200, ['events' => self::hidden($dir, $now)]],
            };
        } catch (\Throwable $t) {
            error_log('[talk-api] fraud: ' . get_class($t));
            return [500, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    /** 신고 받기 @return array{0:int,1:array} */
    public static function open(string $dir, string $me, array $q, int $now, bool $fresh = false): array
    {
        $t = is_array($q['target'] ?? null) ? $q['target'] : [];
        $kind = $t['kind'] ?? null; $user = $t['user'] ?? null; $room = $t['room'] ?? ''; $event = $t['event'] ?? '';
        if (!in_array($kind, self::KINDS, true) || !in_array($q['reason'] ?? null, self::REASONS, true) || !self::uid($user) || $user === $me
            || !is_string($room) || ($room !== '' && preg_match('/^![A-Za-z0-9._~-]+(:[A-Za-z0-9.-]+(:\d{1,5})?)?$/D', $room) !== 1)
            || !is_string($event) || ($event !== '' && preg_match('/^\$[^\s\/#?]{1,511}$/D', $event) !== 1)) return [422, self::err('INVALID_REQUEST', '신고 내용을 다시 확인해 주세요')];
        $amount = $q['amount'] ?? 0; if (!is_int($amount) || $amount < 0 || $amount > 1_000_000_000) return [422, self::err('INVALID_REQUEST', '피해 금액을 숫자로 넣어 주세요')];
        $lines = [];
        foreach (array_slice(is_array($q['lines'] ?? null) ? $q['lines'] : [], 0, 20) as $l) if (is_array($l) && self::uid($l['who'] ?? null) && is_string($l['body'] ?? null) && is_int($l['ts'] ?? null))
            $lines[] = ['who' => $l['who'], 'body' => self::mask(LocalHttp::clean($l['body'], 300)), 'ts' => $l['ts']];
        $photos = array_values(array_filter(array_slice(is_array($q['photos'] ?? null) ? $q['photos'] : [], 0, 5), fn ($p) => is_string($p) && preg_match('/^mxc:\/\/[A-Za-z0-9.-]+(:\d{1,5})?\/[A-Za-z0-9_-]{1,255}$/D', $p) === 1));
        $row = ['no' => '', 'at' => $now, 'by' => $me, 'fresh' => $fresh, 'target' => ['kind' => $kind, 'user' => $user, 'room' => $room, 'event' => $event, 'title' => self::mask(LocalHttp::clean((string) ($t['title'] ?? ''), 60))],
            'reason' => $q['reason'], 'money' => $amount > 0 || ($q['money'] ?? false) === true, 'amount' => $amount, 'text' => self::mask(LocalHttp::clean((string) ($q['text'] ?? ''), 1000)),
            'lines' => $lines, 'photos' => $photos, 'status' => 'received', 'notes' => [], 'appeal' => null];
        $out = [0, []];
        self::edit($dir, function (array $all) use ($row, $me, $now, &$out) {
            foreach ($all as $c) if ($c['by'] === $me && $c['target']['user'] === $row['target']['user'] && $c['target']['event'] === $row['target']['event'] && $c['target']['kind'] === $row['target']['kind'] && !in_array($c['status'], ['closed', 'false'], true)) { $out = [200, ['no' => $c['no'], 'again' => true]]; return $all; }
            if (count(array_filter($all, fn ($c) => $c['by'] === $me && $c['status'] === 'false' && $c['at'] > $now - 90 * 86400)) >= 3) { $out = [403, self::err('FALSE_LIMIT', '사실과 다른 신고가 여러 번 확인되어 지금은 신고를 받을 수 없어요')]; return $all; }
            if (count(array_filter($all, fn ($c) => $c['by'] === $me && $c['at'] > $now - 86400)) >= 5) { $out = [429, self::err('RATE_LIMITED', '하루에 5건까지 신고할 수 있어요')]; return $all; }
            $row['no'] = 'F-' . gmdate('ymd', $now + 9 * 3600) . '-' . strtoupper(bin2hex(random_bytes(3)));
            $all[] = $row; $out = [200, ['no' => $row['no']]];
            return $all;
        }, $now);
        return $out;
    }

    /** 내가 한 신고(진행 상태와 관리자 답) */
    public static function mine(string $dir, string $me, int $now): array
    {
        return array_values(array_map(fn ($c) => ['no' => $c['no'], 'at' => $c['at'], 'title' => $c['target']['title'], 'kind' => $c['target']['kind'], 'reason' => $c['reason'], 'status' => $c['status'], 'answer' => $c['notes'] ? $c['notes'][count($c['notes']) - 1]['text'] : ''],
            array_reverse(array_filter(self::edit($dir, fn ($a) => $a, $now), fn ($c) => $c['by'] === $me))));
    }
    /** 나를 신고한 것: 누가 했는지·증거는 보이지 않는다 */
    public static function against(string $dir, string $me, int $now): array
    {
        return array_values(array_map(fn ($c) => ['no' => $c['no'], 'at' => $c['at'], 'title' => $c['target']['title'], 'reason' => $c['reason'], 'status' => $c['status'], 'appealed' => $c['appeal'] !== null],
            array_reverse(array_filter(self::edit($dir, fn ($a) => $a, $now), fn ($c) => $c['target']['user'] === $me && $c['status'] !== 'false'))));
    }
    /** 신고된 사람의 해명·이의 제기(한 번) */
    public static function appeal(string $dir, string $me, string $no, string $text, int $now): array
    {
        $text = self::mask(LocalHttp::clean($text, 1000)); if ($text === '') return [422, self::err('INVALID_REQUEST', '해명할 내용을 적어 주세요')];
        $out = [404, self::err('NOT_FOUND', '신고를 찾지 못했어요')];
        self::edit($dir, function (array $all) use ($me, $no, $text, $now, &$out) {
            foreach ($all as $i => $c) if ($c['no'] === $no && $c['target']['user'] === $me) {
                if ($c['appeal'] !== null) { $out = [409, self::err('ALREADY', '이미 해명을 보냈어요')]; return $all; }
                $all[$i]['appeal'] = ['at' => $now, 'text' => $text]; $out = [200, ['ok' => true]];
            }
            return $all;
        }, $now);
        return $out;
    }
    /** 가입 7일이 안 된 계정인지. 확인하지 못하면 새 계정으로 본다(숨김 수에 넣지 않는 쪽이 안전) */
    private static function fresh(array $cfg, callable $http, string $me, int $now): bool
    {
        if (strlen((string) ($cfg['adminToken'] ?? '')) < 10) return true;
        [$s, $u] = $http('GET', rtrim($cfg['synapse'], '/') . '/_synapse/admin/v2/users/' . rawurlencode($me), $cfg['adminToken'], null);
        $at = is_array($u) && is_int($u['creation_ts'] ?? null) ? $u['creation_ts'] : null; // Synapse는 밀리초
        return $s !== 200 || $at === null || ($at > 10_000_000_000 ? intdiv($at, 1000) : $at) > $now - 7 * 86400;
    }
    /** 서로 다른 3명 이상이 신고해 잠시 가린 판매 글. 가입 7일이 안 된 계정의 신고는 세지 않는다 */
    public static function hidden(string $dir, int $now): array
    {
        $who = [];
        foreach (self::edit($dir, fn ($a) => $a, $now) as $c) if ($c['target']['event'] !== '' && empty($c['fresh']) && !in_array($c['status'], ['closed', 'false'], true)) $who[$c['target']['event']][$c['by']] = true;
        return array_keys(array_filter($who, fn ($x) => count($x) >= 3));
    }
    /** 관리자 목록: 열린 것 → 돈 피해 → 새것 순. 같은 사람이 몇 번 신고됐는지 함께. 나를 신고한 것은 보이지 않는다(다른 관리자가 처리) */
    public static function adminList(string $dir, int $now, string $admin = ''): array
    {
        $all = self::edit($dir, fn ($a) => $a, $now); $count = [];
        foreach ($all as $c) $count[$c['target']['user']] = ($count[$c['target']['user']] ?? 0) + 1;
        $all = array_values(array_filter($all, fn ($c) => $c['target']['user'] !== $admin));
        usort($all, fn ($a, $b) => [in_array($a['status'], ['closed', 'false'], true), !$a['money'], -$a['at']] <=> [in_array($b['status'], ['closed', 'false'], true), !$b['money'], -$b['at']]);
        return array_map(fn ($c) => $c + ['sameTarget' => $count[$c['target']['user']]], array_slice($all, 0, 300));
    }
    public static function set(string $dir, string $admin, string $no, string $status, string $note, int $now): array
    {
        if (!in_array($status, self::STATUS, true)) return [422, self::err('INVALID_REQUEST', '상태를 다시 골라 주세요')];
        $out = [404, self::err('NOT_FOUND', '신고를 찾지 못했어요')];
        self::edit($dir, function (array $all) use ($admin, $no, $status, $note, $now, &$out) {
            foreach ($all as $i => $c) if ($c['no'] === $no) {
                if ($c['target']['user'] === $admin) { $out = [403, self::err('OWN_CASE', '나를 신고한 건은 다른 관리자가 처리해요')]; return $all; }
                $all[$i]['status'] = $status; $n = self::mask(LocalHttp::clean($note, 500));
                if ($n !== '') $all[$i]['notes'] = array_slice([...$c['notes'], ['at' => $now, 'by' => $admin, 'text' => $n]], -10);
                $out = [200, ['ok' => true]];
            }
            return $all;
        }, $now);
        return $out;
    }

    /** 계좌·전화번호처럼 보이는 긴 숫자를 가린다 */
    public static function mask(string $s): string { return (string) preg_replace('/\d[\d\s-]{8,}\d/u', '[숫자 가림]', $s); }
    private static function uid(mixed $u): bool { return is_string($u) && strlen($u) <= 255 && preg_match('/^@[a-z0-9._=\/+-]+:[A-Za-z0-9.-]+(:\d{1,5})?$/D', $u) === 1; }
    private static function edit(string $dir, callable $f, int $now): array
    {
        return LocalHttp::store($dir, 'fraud', [], fn (array $all) => array_slice($f(array_values(array_filter($all, fn ($c) => $c['at'] > $now - self::KEEP))), -2000));
    }
    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
