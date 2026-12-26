<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 총괄 관리자가 정한 것: 공지, AI 켜고 끄기, 답장 조언 낱말, 수수료율(셈만 한다), 가게 심사와 보류, 신고 처리 상태.
 * 명단과 같은 폴더(handleDir)의 desk.json에 둔다. 누가 부를 수 있는지는 Admins가 확인한다.
 */
final class Desk
{
    public const FEES = ['market', 'offline', 'delivery', 'gift', 'travel'], WORDS = ['trip', 'birthday', 'quote'];
    private const EMPTY = ['ai' => true, 'review' => false, 'talkOnly' => false, 'inviteOnly' => false, 'friendJoin' => false, 'square' => '', 'widgets' => [], 'inviteSince' => 0, 'fee' => [], 'words' => [], 'notices' => [], 'seq' => 0, 'shops' => [], 'why' => [], 'reports' => [], 'stopped' => [], 'support' => null, 'company' => null, 'signup' => [], 'limits' => [], 'nudge' => ['auto' => false, 'days' => 14]];
    /** 회사 정보: 이름 => [가장 긴 글자, 꼭 있어야 하는지]. 빈 것은 화면에 보이지 않는다 */
    private const COMPANY = ['name' => [40, true], 'ceo' => [40, true], 'address' => [120, true], 'bizNo' => [12, true], 'mailOrderNo' => [40, false], 'phone' => [20, false], 'email' => [100, true], 'officer' => [40, false], 'host' => [60, false]];
    /** 가입할 때 묻는 것의 처음 값. need 꼭, ask 적고 싶으면, off 묻지 않음 */
    public const SIGNUP = ['name' => 'need', 'phone' => 'need', 'birth' => 'need', 'addr' => 'ask'];
    /** 관리자가 고치는 한도: [가장 적게, 가장 많게]. 정하지 않으면 서버 설정 파일의 값을 쓴다 */
    private const LIMITS = ['aiMinute' => [1, 60], 'aiDay' => [1, 5000], 'cloudDay' => [1, 100000]];

    public static function read(string $dir): array
    {
        $f = "$dir/desk.json";
        return is_file($f) ? json_decode((string) file_get_contents($f), true, 8, JSON_THROW_ON_ERROR) + self::EMPTY : self::EMPTY;
    }
    public static function edit(string $dir, callable $f): array { return LocalHttp::store($dir, 'desk', self::EMPTY, fn (array $x) => $f($x + self::EMPTY)); }

    /** 로그인하지 않아도 볼 수 있는 것만. 신고, 회원, 누가 정했는지는 넣지 않는다 */
    public static function open(string $dir): array
    {
        $x = self::read($dir); $of = fn (string $s) => array_map('strval', array_keys($x['shops'], $s, true));
        return ['ai' => $x['ai'], 'support' => $x['support'], 'company' => $x['company'], 'signup' => $x['signup'] + self::SIGNUP, 'talkOnly' => $x['talkOnly'], 'square' => $x['square'], 'widgets' => (object) $x['widgets'], 'fee' => (object) $x['fee'], 'words' => (object) $x['words'], 'notices' => array_reverse(array_map(fn (array $n) => array_diff_key($n, ['pushed' => 1]), $x['notices'])), 'shops' => ['review' => $x['review'], 'hold' => $of('hold'), 'ok' => $x['review'] ? $of('ok') : []]];
    }

    /** 상담 톡을 받을 계정과 답하는 시간, 글을 지우는 날수. 빈 아이디는 끄기 @return array{0:?array}|null 틀리면 null */
    public static function support(array $q, array $all): ?array
    {
        $user = $q['user'] ?? null; $hours = $q['hours'] ?? ''; $days = $q['days'] ?? 180;
        if ($user === '') return [null];
        if (!is_string($user) || $user !== $all['owner'] && !isset($all['admins'][$user]) || !LocalHttp::text($hours, 40, 0) || !is_int($days) || $days < 1 || $days > 365) return null;
        return [['user' => $user, 'days' => $days, 'hours' => trim(LocalHttp::clean($hours, 40))]];
    }

    /** 약관과 화면 아래에 보일 회사 정보 @return ?array 틀리면 null */
    public static function company(mixed $q): ?array
    {
        if (!is_array($q) || array_diff_key($q, self::COMPANY)) return null;
        $o = [];
        foreach (self::COMPANY as $k => [$max, $need]) {
            if (!LocalHttp::text($v = $q[$k] ?? '', $max, 0)) return null;
            $o[$k] = trim(LocalHttp::clean($v, $max));
            if ($need && $o[$k] === '') return null;
        }
        if ($o['phone'] !== '' && (!preg_match('/^\+?\d[\d-]{6,18}$/D', $o['phone']) || strlen(preg_replace('/\D/', '', $o['phone'])) < 8)) return null;
        return self::bizNo($o['bizNo']) && filter_var($o['email'], FILTER_VALIDATE_EMAIL) !== false ? $o : null;
    }
    /** 사업자등록번호의 마지막 자리는 앞 아홉 자리로 정해진다: 잘못 옮겨 적은 번호를 거른다 */
    public static function bizNo(string $v): bool
    {
        if (!preg_match('/^\d{3}-\d{2}-\d{5}$/D', $v)) return false;
        $d = array_map('intval', str_split(str_replace('-', '', $v))); $sum = intdiv($d[8] * 5, 10);
        foreach ([1, 3, 7, 1, 3, 7, 1, 3, 5] as $i => $w) $sum += $d[$i] * $w;
        return (10 - $sum % 10) % 10 === $d[9];
    }
    /** @return ?array 틀리면 null */
    public static function signup(mixed $q): ?array
    {
        if (!is_array($q) || array_diff_key($q, self::SIGNUP) || array_diff_key(self::SIGNUP, $q)) return null;
        foreach ($q as $v) if (!in_array($v, ['need', 'ask', 'off'], true)) return null;
        return $q['addr'] === 'need' ? null : $q; // 주소는 꼭 받을 까닭이 없다(개인정보 최소 수집)
    }
    /** @return ?array 틀리면 null */
    public static function limits(mixed $q): ?array
    {
        if (!is_array($q) || array_diff_key($q, self::LIMITS)) return null;
        foreach ($q as $k => $v) if (!is_int($v) || $v < self::LIMITS[$k][0] || $v > self::LIMITS[$k][1]) return null;
        return $q;
    }
    /** 서버 설정 파일의 AI 한도에 관리자가 정한 값을 덮는다 */
    public static function aiCfg(array $ai, array $limits): array
    {
        if (isset($limits['aiMinute'])) $ai['perMinute'] = $limits['aiMinute'];
        if (isset($limits['aiDay'])) $ai['perDay'] = $limits['aiDay'];
        if (isset($limits['cloudDay']) && is_array($ai['cloud'] ?? null)) $ai['cloud']['perDay'] = $limits['cloudDay'];
        return $ai;
    }

    /** @return ?array 틀리면 null */
    public static function policy(array $q): ?array
    {
        if (!is_bool($q['ai'] ?? null) || !is_bool($q['review'] ?? null) || !is_array($q['fee'] ?? null) || !is_array($q['words'] ?? null)) return null;
        $fee = $words = [];
        foreach (self::FEES as $k) {
            $v = $q['fee'][$k] ?? 0;
            if ((!is_int($v) && !is_float($v)) || $v < 0 || $v > 30 || abs($v * 10 - round($v * 10)) > 1e-6) return null;
            if ($v > 0) $fee[$k] = round($v, 1);
        }
        foreach (self::WORDS as $k) {
            $l = $q['words'][$k] ?? [];
            if (!is_array($l) || !array_is_list($l) || count($l) > 8) return null;
            foreach ($l as $w) if (!LocalHttp::text($w, 12) || trim($w) !== $w || LocalHttp::clean($w, 12) !== $w) return null;
            if ($l) $words[$k] = array_values(array_unique($l));
        }
        $on = array_filter(array_intersect_key($q, ['talkOnly' => 1, 'inviteOnly' => 1, 'friendJoin' => 1]), 'is_bool'); // 전에 받아 둔 앱은 보내지 않는다. 그때는 지금 값을 지킨다
        return $on + ['ai' => $q['ai'], 'review' => $q['review'], 'fee' => $fee, 'words' => $words];
    }
    /** 화면마다 놓을 위젯 차례와 끈 위젯(off). 이름 글자만 살피고, 모르는 위젯은 앱이 건너뛴다 @return ?array 틀리면 null */
    public static function widgets(mixed $q): ?array
    {
        if (!is_array($q)) return null;
        $out = [];
        foreach (['home', 'friends', 'me', 'off'] as $k) {
            $l = $q[$k] ?? [];
            if (!is_array($l) || !array_is_list($l) || count($l) > 40) return null;
            foreach ($l as $w) if (!is_string($w) || !preg_match('/^[a-z]{2,16}$/D', $w)) return null;
            $out[$k] = array_values(array_unique($l));
        }
        return $out;
    }
    /** 소식 하나. kind: news 업데이트, notice 공지, ad 광고(제목 앞에 '(광고)'를 서버가 붙인다). img는 우리 톡 서버에 올린 그림, link는 앱 안 화면이나 https 주소 @return ?array 틀리면 null */
    public static function notice(array $q, int $now): ?array
    {
        if (!LocalHttp::text($q['title'] ?? null, 60) || !LocalHttp::text($q['body'] ?? null, 600) || !in_array($q['to'] ?? null, ['all', 'shop'], true)) return null;
        $title = trim(LocalHttp::clean($q['title'], 60)); $body = trim(implode("\n", array_map(fn ($l) => LocalHttp::clean($l, 600), preg_split('/\R/u', $q['body']))));
        $kind = $q['kind'] ?? 'notice'; $img = $q['img'] ?? ''; $link = $q['link'] ?? '';
        if ($title === '' || $body === '' || !in_array($kind, ['news', 'notice', 'ad'], true) || $kind === 'ad' && $q['to'] !== 'all' || !is_string($img) || !is_string($link)) return null;
        if ($img !== '' && !preg_match('#^mxc://[A-Za-z0-9.:\-]{1,255}/[A-Za-z0-9_\-]{1,255}$#D', $img)) return null;
        if ($link !== '' && !preg_match('~^(?:#/[A-Za-z0-9/_?=&%.\-]{0,200}|https://[A-Za-z0-9.\-]{3,255}(?:[/?#][\x21-\x7e]{0,400})?)$~D', $link)) return null;
        return ['title' => ($kind === 'ad' ? '(광고) ' : '') . $title, 'body' => $body, 'to' => $q['to'], 'at' => $now, 'kind' => $kind] + array_filter(['img' => $img, 'link' => $link]);
    }
    public static function reportKey(array $r): string { return substr(hash('sha256', json_encode([$r['at'] ?? null, $r['roomId'] ?? null, $r['eventId'] ?? null, $r['reporter'] ?? null], JSON_THROW_ON_ERROR)), 0, 16); }
}
