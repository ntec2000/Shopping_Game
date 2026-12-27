<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';
require_once __DIR__ . '/Desk.php';

/**
 * 회원이 총괄 관리자에게 보내는 것: 도움 요청, 가게 실적(사장님이 켰을 때만), 답장 조언을 쓴 횟수.
 * 대화 내용은 받지 않는다. 명단과 같은 폴더(handleDir)의 care.json, shares.json, tips.json에 둔다.
 * 관리자 쪽 함수(helps, answer, sales, tips)는 Admins만 부른다.
 */
final class Care
{
    public const KINDS = ['order', 'shop', 'stop', 'other'], CHANNELS = ['delivery', 'parcel', 'pickup', 'visit', 'gift', 'trip', 'quote'], TIPS = ['show', 'pick', 'ai', 'link'];
    private const SHOP = 'com.kkakkabatalk.shop', KEEP = 180 * 86400, WON = 1_000_000_000_000;
    /** @var callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} */
    private $http;

    /** @param array{synapse:string, origin:string, dir:string, adminToken?:string} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null) { $this->http = $http ?? [LocalHttp::class, 'request']; }

    /** @return array{0:int,1:array} [HTTP 상태, 응답] */
    public function handle(string $method, array $headers, string $body, string $ip, int $now): array
    {
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (!LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
            $q = strlen($body) <= 6000 ? json_decode($body, true) : null; $do = is_array($q) ? ($q['do'] ?? null) : null; $dir = $this->cfg['dir'];
            if (!in_array($do, ['help', 'mine', 'share', 'unshare', 'tip'], true)) return [400, self::err('BAD_REQUEST', '요청을 읽지 못했어요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/D', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::perMinute("$dir/rate", 'care:' . $ip, 120, $now)) return self::slow();
            [$s, $who] = ($this->http)('GET', $this->api() . '/_matrix/client/v3/account/whoami', $m[1], null); $me = $who['user_id'] ?? null;
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            if ($s !== 200 || !is_string($me) || !str_contains($me, ':')) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::perMinute("$dir/rate", "care-$do:$me", $do === 'help' ? 3 : 30, $now)) return self::slow();

            if ($do === 'tip') { // 누가 썼는지는 남기지 않고 날마다 횟수만 센다
                if (!in_array($q['k'] ?? null, self::TIPS, true)) return self::bad();
                LocalHttp::store($dir, 'tips', [], function (array $x) use ($q, $now) { $d = self::day($now); $x[$d][$q['k']] = ($x[$d][$q['k']] ?? 0) + 1; ksort($x); return array_slice($x, -35, null, true); });
                return [200, (object) []];
            }
            if ($do === 'mine') {
                $x = self::read($dir, 'care'); $why = [];
                foreach (Desk::read($dir)['why'] ?? [] as $room => $w) if ($w['owner'] === $me) $why[$room] = $w['why'];
                return [200, ['helps' => array_values(array_map(fn ($h) => array_diff_key($h, ['user' => 1]), array_filter(array_reverse($x['helps'] ?? []), fn ($h) => $h['user'] === $me))), 'why' => (object) $why, 'shared' => array_map('strval', array_keys(array_filter(self::read($dir, 'shares'), fn ($s) => $s['owner'] === $me)))]];
            }
            if ($do === 'help') return $this->help($q, $me, $now);
            return $this->share($do, $q, $me, $now);
        } catch (\Throwable $t) {
            error_log('[talk-api] care 실패: ' . get_class($t));
            return [503, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    private function help(array $q, string $me, int $now): array
    {
        if (!in_array($q['kind'] ?? null, self::KINDS, true) || !LocalHttp::text($q['text'] ?? null, 500, 5)) return [422, self::err('BAD_REQUEST', '무슨 일인지 다섯 글자 넘게 적어 주세요.')];
        $text = trim(LocalHttp::clean($q['text'], 500)); $o = $q['order'] ?? null; $order = null;
        if (mb_strlen($text) < 5) return [422, self::err('BAD_REQUEST', '무슨 일인지 다섯 글자 넘게 적어 주세요.')];
        if ($o !== null) { // 주문에서는 가게, 상품 이름, 금액, 상태만 받는다. 주소와 요청 글은 받지 않는다
            if (!is_array($o) || !LocalHttp::text($o['shop'] ?? null, 60) || !LocalHttp::text($o['title'] ?? null, 100) || !LocalHttp::text($o['state'] ?? null, 20) || !self::won($o['price'] ?? null)) return self::bad();
            $order = ['shop' => LocalHttp::clean($o['shop'], 60), 'title' => LocalHttp::clean($o['title'], 100), 'price' => $o['price'], 'state' => LocalHttp::clean($o['state'], 20)];
        }
        $full = false;
        LocalHttp::store($this->cfg['dir'], 'care', ['seq' => 0, 'helps' => []], function (array $x) use ($q, $me, $now, $text, $order, &$full) {
            $x['helps'] = array_values(array_filter($x['helps'], fn ($h) => $h['at'] > $now - self::KEEP));
            $full = count(array_filter($x['helps'], fn ($h) => $h['user'] === $me && $h['state'] === 'open')) >= 5 || count($x['helps']) >= 3000;
            if (!$full) $x['helps'][] = ['id' => ++$x['seq'], 'user' => $me, 'kind' => $q['kind'], 'text' => $text, 'order' => $order, 'state' => 'open', 'say' => '', 'at' => $now, 'done' => null];
            return $x;
        });
        return $full ? [429, self::err('TOO_MANY', '답을 기다리는 요청이 이미 많아요. 답을 받은 뒤에 다시 보내 주세요.')] : [200, (object) []];
    }
    /** 사장님이 켠 가게의 이번 달 실적. 가게 주인인지는 톡 서버에 묻는다 */
    private function share(string $do, array $q, string $me, int $now): array
    {
        $room = $q['room'] ?? null; $dir = $this->cfg['dir'];
        if (!is_string($room) || strlen($room) > 255 || !preg_match('/^![A-Za-z0-9._~-]+(:[A-Za-z0-9.-]+(:\d{1,5})?)?$/D', $room)) return self::bad();
        if ($do === 'unshare') { LocalHttp::store($dir, 'shares', [], function (array $x) use ($room, $me) { if (($x[$room]['owner'] ?? null) === $me) unset($x[$room]); return $x; }); return [200, (object) []]; }
        $rows = []; $wait = $q['wait'] ?? null; $month = gmdate('Ym', $now + 32400);
        if (($q['month'] ?? null) !== $month || !is_array($q['rows'] ?? null) || !is_int($wait) || $wait < 0 || $wait > 100_000) return self::bad();
        foreach ($q['rows'] as $k => $r) {
            if (!in_array($k, self::CHANNELS, true) || !is_array($r) || !self::won($r['n'] ?? null) || !self::won($r['won'] ?? null) || !self::won($r['back'] ?? null)) return self::bad();
            $rows[$k] = ['n' => $r['n'], 'won' => $r['won'], 'back' => $r['back']];
        }
        if ((string) ($this->cfg['adminToken'] ?? '') === '') return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
        [$s, $r] = ($this->http)('GET', $this->api() . '/_synapse/admin/v1/rooms/' . rawurlencode($room), $this->cfg['adminToken'], null);
        if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
        if ($s !== 200 || ($r['room_type'] ?? null) !== self::SHOP || ($r['creator'] ?? null) !== $me) return [403, self::err('NOT_OWNER', '내 가게만 보낼 수 있어요.')];
        LocalHttp::store($dir, 'shares', [], function (array $x) use ($room, $me, $r, $month, $rows, $wait, $now) {
            $old = ($x[$room]['owner'] ?? null) === $me ? $x[$room]['months'] : []; $old[$month] = $rows; ksort($old);
            unset($x[$room]); $x[$room] = ['owner' => $me, 'name' => LocalHttp::clean((string) ($r['name'] ?? ''), 50), 'wait' => $wait, 'at' => $now, 'months' => array_slice($old, -3, null, true)];
            return array_slice($x, -5000, null, true);
        });
        return [200, (object) []];
    }

    /* ── 관리자가 보는 것 ── */
    public static function waiting(string $dir): int { return count(array_filter(self::read($dir, 'care')['helps'] ?? [], fn ($h) => $h['state'] === 'open')); }
    /** 기다리는 것부터, 최근 200개 */
    public static function helps(string $dir): array { $l = array_reverse(self::read($dir, 'care')['helps'] ?? []); usort($l, fn ($a, $b) => ($a['state'] !== 'open') <=> ($b['state'] !== 'open')); return array_slice($l, 0, 200); }
    /** @return ?bool 틀리면 null, 없으면 false */
    public static function answer(string $dir, array $q, int $now): ?bool
    {
        if (!is_int($q['id'] ?? null) || !in_array($q['state'] ?? null, ['open', 'done'], true) || !LocalHttp::text($q['say'] ?? null, 500, $q['state'] === 'done' ? 1 : 0)) return null;
        $say = trim(LocalHttp::clean($q['say'], 500)); if ($q['state'] === 'done' && $say === '') return null; $hit = false;
        LocalHttp::store($dir, 'care', ['seq' => 0, 'helps' => []], function (array $x) use ($q, $say, $now, &$hit) {
            foreach ($x['helps'] as &$h) if ($h['id'] === $q['id']) { $hit = true; $h = ['state' => $q['state'], 'say' => $say, 'done' => $q['state'] === 'done' ? $now : null] + $h; }
            return $x;
        });
        return $hit;
    }
    public static function sales(string $dir): array { $o = []; foreach (self::read($dir, 'shares') as $room => $s) $o[] = ['room' => (string) $room, 'months' => array_map(fn ($m) => (object) $m, $s['months'])] + $s; return $o; }
    /** 오늘까지 7일의 합 */
    public static function tips(string $dir, int $now): array
    {
        $from = self::day($now - 6 * 86400); $o = array_fill_keys(self::TIPS, 0);
        foreach (self::read($dir, 'tips') as $d => $r) if ((string) $d >= $from) foreach ($r as $k => $n) if (isset($o[$k])) $o[$k] += $n;
        return $o;
    }

    private static function read(string $dir, string $name): array { $f = "$dir/$name.json"; return is_file($f) ? json_decode((string) file_get_contents($f), true, 8, JSON_THROW_ON_ERROR) : []; }
    private static function day(int $now): string { return gmdate('Y-m-d', $now + 32400); }
    private static function won(mixed $v): bool { return is_int($v) && $v >= 0 && $v <= self::WON; }
    private function api(): string { return rtrim($this->cfg['synapse'], '/'); }
    private static function bad(): array { return [422, self::err('BAD_REQUEST', '적은 내용을 다시 확인해 주세요.')]; }
    private static function slow(): array { return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')]; }
    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
