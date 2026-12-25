<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 대화 속 링크의 대표 그림·제목·설명. 로그인한 회원만 쓴다.
 * 주소는 몸통(POST)으로만 받고 어디에도 적지 않는다: 보관 이름은 주소를 알아볼 수 없게 바꾼 값이고 하루 뒤 지운다.
 * 안쪽 주소(이 PC, 공유기, 사설망)와 우리 서버 자신은 열지 않는다. 이름을 한 번만 풀어 그 IP로 고정하고, 넘겨주는 주소마다 다시 확인한다.
 */
final class LinkCard
{
    private const HTML = 700_000, YOUTUBE = 2_500_000, IMAGE = 3_000_000, KEEP = 86400, RETRY = 600, TOTAL = 12.0; // TOTAL: 글과 그림을 받는 시간을 모두 더해 12초까지
    private float $until = 0.0;
    /** @var callable(string,string,string,?array):array{0:int,1:?array} */
    private $http;
    /** @var callable(string,int):?array{url:string,type:string,body:string} */
    private $open;

    /** @param array{synapse:string, origin:string, rateDir:string} $cfg */
    public function __construct(private readonly array $cfg, private readonly string $dir, ?callable $http = null, ?callable $open = null)
    {
        $this->http = $http ?? [LocalHttp::class, 'request'];
        $this->open = $open ?? $this->open(...);
    }

    /** @return array{0:int,1:array} */
    public function handle(string $method, array $headers, string $body, int $now): array
    {
        if (($this->cfg['linkCard'] ?? false) !== true) return [404, self::err('DISABLED')]; // 기본은 꺼짐. 앱은 404를 받으면 더 묻지 않는다
        if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED')];
        if (($headers['origin'] ?? '') !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN')];
        $q = strlen($body) <= 4096 ? json_decode($body, true) : null; $url = is_array($q) ? $q['url'] ?? null : null;
        if (!is_string($url) || self::parts($url) === null) return [400, self::err('BAD_REQUEST')];
        if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED')];
        if (!LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED')];
        [$s, $who] = ($this->http)('GET', rtrim($this->cfg['synapse'], '/') . '/_matrix/client/v3/account/whoami', $m[1], null);
        if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE')];
        if ($s !== 200 || !is_string($me = $who['user_id'] ?? null)) return [401, self::err('UNAUTHORIZED')];
        if (!LocalHttp::perMinute($this->cfg['rateDir'], 'link:' . $me, 40, $now)) return [429, self::err('TOO_MANY')];
        return [200, ['card' => $this->card($url, $now)]];
    }

    private function card(string $url, int $now): ?array
    {
        LocalHttp::directory($this->dir);
        if (random_int(1, 50) === 1) foreach (glob($this->dir . '/*.json') ?: [] as $old) if ((int) @filemtime($old) < time() - self::KEEP) @unlink($old);
        $f = $this->dir . '/' . hash('sha256', $url) . '.json';
        $h = fopen($f, 'c+'); if ($h === false) throw new RuntimeException('STORAGE');
        try {
            if (!flock($h, LOCK_EX)) throw new RuntimeException('STORAGE'); // 여러 명이 같은 주소를 함께 봐도 한 번만 받는다
            $was = json_decode((string) stream_get_contents($h), true);
            if (is_array($was) && $was['until'] > $now) return $was['card'];
            $this->until = microtime(true) + self::TOTAL; $card = $this->read($url);
            LocalHttp::write($h, ['until' => $now + ($card ? self::KEEP : self::RETRY), 'card' => $card]);
            return $card;
        } finally { flock($h, LOCK_UN); fclose($h); }
    }

    /** @return ?array{title:string,text:string,host:string,image:?string} */
    private function read(string $url): ?array
    {
        $yt = self::youtube($url);
        $r = ($this->open)($yt ? "https://www.youtube.com/watch?v=$yt" : $url, $yt ? self::YOUTUBE : self::HTML);
        $m = $r !== null && preg_match('#^(text/html|application/xhtml\+xml)\b#i', $r['type']) === 1 ? self::meta($r['body'], $r['type'], $yt !== null) : null;
        if ($yt && ($m['title'] ?? '') === '') { // 유튜브가 화면을 안 주면 공개 안내(oEmbed)로
            $r = ($this->open)('https://www.youtube.com/oembed?format=json&url=' . rawurlencode("https://www.youtube.com/watch?v=$yt"), self::HTML);
            $j = json_decode($r['body'] ?? '', true); $in = is_string($j['html'] ?? null) && preg_match('/ title="([^"]+)"/', $j['html'], $x) ? html_entity_decode($x[1], ENT_QUOTES | ENT_HTML5, 'UTF-8') : ''; // 라이브는 제목이 재생 틀 안에만 온다
            $m = ['title' => $j['title'] ?? $in, 'description' => $j['author_name'] ?? '', 'image' => ''];
        }
        if ($r === null || $m === null) return null;
        if ($yt) $m['image'] = "https://i.ytimg.com/vi/$yt/hqdefault.jpg";
        $host = (string) parse_url($r['url'], PHP_URL_HOST);
        $title = self::line($m['title'], 120); if ($title === '') return null;
        $img = $m['image'] !== '' ? self::join($r['url'], $m['image']) : null;
        return ['title' => $title, 'text' => self::line($m['description'], 200), 'host' => LocalHttp::clean($host, 100), 'image' => $img === null ? null : $this->picture($img)];
    }

    public static function youtube(string $url): ?string
    {
        $p = parse_url($url); $host = strtolower($p['host'] ?? ''); $path = $p['path'] ?? '';
        if (!in_array($host, ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'], true)) return null;
        parse_str($p['query'] ?? '', $q);
        $id = $host === 'youtu.be' ? substr($path, 1) : (preg_match('#^/(?:live|shorts|embed)/([^/]+)#', $path, $m) ? $m[1] : ($path === '/watch' ? $q['v'] ?? '' : ''));
        return is_string($id) && preg_match('/^[\w-]{11}$/D', $id) === 1 ? $id : null;
    }

    /** @return array{title:string,description:string,image:string} */
    public static function meta(string $html, string $type, bool $og = false): array
    {
        if ($og) $html = preg_match('/<meta (?:property|name)="(?:og:)?title".*/s', $html, $m) ? substr($m[0], 0, 8000) : ''; // 유튜브는 대표 글이 80만 자 뒤에 있다
        $set = preg_match('/charset\s*=\s*["\']?([\w-]+)/i', $type . ' ' . substr($html, 0, 4096), $m) ? strtoupper($m[1]) : 'UTF-8';
        if (in_array($set, ['EUC-KR', 'KS_C_5601-1987', 'KSC5601'], true)) $set = 'CP949';
        if ($set !== 'UTF-8') { $x = @iconv($set, 'UTF-8//IGNORE', $html); if (is_string($x)) $html = $x; }
        if (preg_match('//u', $html) !== 1) $html = (string) @iconv('UTF-8', 'UTF-8//IGNORE', $html); // 중간에 잘린 글자를 버린다
        $html = (string) preg_replace('#<!--.*?-->|<(script|style)\b.*?</\1\s*>#is', '', $html); $got = [];
        preg_match_all('/<meta\b(?:[^>"\']|"[^"]*"|\'[^\']*\')*>/i', $html, $tags);
        foreach ($tags[0] as $t) {
            preg_match_all('/([\w:-]+)\s*=\s*(?:"([^"]*)"|\'([^\']*)\'|([^\s"\'>]+))/', $t, $a, PREG_SET_ORDER); $at = [];
            foreach ($a as $x) $at[strtolower($x[1])] ??= $x[4] ?? $x[3] ?? $x[2];
            $k = strtolower($at['property'] ?? $at['name'] ?? ''); if ($k !== '' && trim($at['content'] ?? '') !== '') $got[$k] ??= html_entity_decode(trim($at['content']), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
        $title = preg_match('#<title\b[^>]*>(.*?)</title>#is', $html, $x) ? html_entity_decode($x[1], ENT_QUOTES | ENT_HTML5, 'UTF-8') : '';
        return ['title' => $got['og:title'] ?? $got['twitter:title'] ?? $title, 'description' => $got['og:description'] ?? $got['twitter:description'] ?? $got['description'] ?? '',
            'image' => $got['og:image:secure_url'] ?? $got['og:image'] ?? $got['og:image:url'] ?? $got['twitter:image'] ?? ''];
    }
    private static function line(mixed $s, int $max): string { return is_string($s) ? trim(LocalHttp::clean((string) preg_replace('/\s+/u', ' ', $s), $max)) : ''; }

    /** 그림을 우리 서버가 대신 받아 준다(보는 사람의 IP가 그 사이트로 가지 않는다). 가로 600으로 다시 그려 숨은 정보도 떨어진다 */
    private function picture(string $url): ?string
    {
        $r = ($this->open)($url, self::IMAGE); if ($r === null || $r['body'] === '') return null;
        $i = @getimagesizefromstring($r['body']);
        if (!$i || !in_array($i[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP, IMAGETYPE_GIF], true) || $i[0] < 40 || $i[1] < 40 || $i[0] * $i[1] > 13_000_000) return null;
        if (!function_exists('imagecreatefromstring')) return strlen($r['body']) > 600_000 ? null : 'data:' . $i['mime'] . ';base64,' . base64_encode($r['body']); // GD가 꺼진 서버
        $src = @imagecreatefromstring($r['body']); if (!$src) return null;
        $w = min(600, $i[0]); $h = max(1, (int) round($i[1] * $w / $i[0])); $out = imagecreatetruecolor($w, $h);
        imagefill($out, 0, 0, (int) imagecolorallocate($out, 255, 255, 255)); imagecopyresampled($out, $src, 0, 0, 0, 0, $w, $h, $i[0], $i[1]);
        ob_start(); imagejpeg($out, null, 78); return 'data:image/jpeg;base64,' . base64_encode((string) ob_get_clean());
    }

    /** @return ?array{scheme:string,host:string,port:int} 열어도 되는 모양의 주소만 */
    public static function parts(string $url): ?array
    {
        if (strlen($url) > 2000 || preg_match('/[\x00-\x20\x7f\\\\]/', $url)) return null;
        $p = parse_url($url); $s = strtolower($p['scheme'] ?? ''); $h = strtolower($p['host'] ?? '');
        if (!is_array($p) || $s !== 'https' || isset($p['user']) || isset($p['pass'])) return null;
        $port = $p['port'] ?? 443;
        // 이름이 있는 주소만: 숫자로 적은 IP(10진·16진 포함)와 점 없는 이름은 받지 않는다
        if ($port !== 443 || preg_match('/^(?=.{4,253}$)([a-z0-9_]([a-z0-9_-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/D', $h) !== 1 || preg_match('/\.(local|localhost|internal|lan|home|arpa|test|example|invalid|onion)$/D', $h)) return null;
        return ['scheme' => $s, 'host' => $h, 'port' => $port];
    }
    /** 인터넷에 열린 IPv4인지 */
    public static function outside(string $ip): bool
    {
        return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false
            && preg_match('/^(0|10|127|22[4-9]|23\d|24\d|25[0-5])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|^169\.254\.|^192\.0\.[02]\.|^192\.88\.99\.|^198\.(1[89]|51)\.|^203\.0\.113\./', $ip) !== 1;
    }
    public static function join(string $base, string $to): ?string
    {
        $b = self::parts($base); if ($b === null) return null; $root = $b['scheme'] . '://' . $b['host'];
        $to = str_replace(' ', '%20', trim($to)); $to = (string) preg_replace_callback('/[\x80-\xff]+/', fn ($m) => rawurlencode($m[0]), $to);
        $u = match (true) {
            preg_match('#^https?://#i', $to) === 1 => $to,
            str_starts_with($to, '//') => $b['scheme'] . ':' . $to,
            preg_match('#^[a-z][a-z0-9+.-]*:#i', $to) === 1 => '',
            str_starts_with($to, '/') => $root . $to,
            default => $root . preg_replace('#[^/]*$#', '', parse_url($base, PHP_URL_PATH) ?: '/') . $to,
        };
        return self::parts($u) === null ? null : $u;
    }

    private function open(string $url, int $max): ?array
    {
        $own = gethostbynamel((string) parse_url($this->cfg['origin'], PHP_URL_HOST)) ?: [];
        for ($hop = 0; $hop < 4; $hop++) {
            $left = (int) (($this->until - microtime(true)) * 1000); if ($left < 200) return null;
            $p = self::parts($url); if ($p === null) return null;
            $ips = gethostbynamel($p['host']) ?: []; if (!$ips) return null;
            foreach ($ips as $ip) if (!self::outside($ip) || in_array($ip, $own, true)) return null; // 하나라도 안쪽이면 열지 않는다
            $body = ''; $full = false; $ch = curl_init($url);
            curl_setopt_array($ch, [CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROXY => '', CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
                CURLOPT_RESOLVE => ["{$p['host']}:{$p['port']}:$ips[0]"], // 확인한 IP로 고정: 다시 묻는 사이에 안쪽 주소로 바꿔치지 못한다
                CURLOPT_CONNECTTIMEOUT_MS => min(3000, $left), CURLOPT_TIMEOUT_MS => min(6000, $left), CURLOPT_ENCODING => '', CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; LinkPreview/1.0)', CURLOPT_HTTPHEADER => ['Accept-Language: ko,en;q=0.7'],
                CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA,
                CURLOPT_WRITEFUNCTION => static function ($c, string $x) use (&$body, &$full, $max): int { if (strlen($body) + strlen($x) > $max) { $full = true; $body .= substr($x, 0, $max - strlen($body)); return 0; } $body .= $x; return strlen($x); }]);
            $ok = curl_exec($ch); $s = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE); $type = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE); $next = (string) curl_getinfo($ch, CURLINFO_REDIRECT_URL); curl_close($ch);
            if ($s >= 300 && $s < 400 && $next !== '') { $url = $next; continue; }
            if ($s !== 200 || ($ok === false && !($full && $max !== self::IMAGE))) return null; // 긴 글은 앞부분만 있으면 된다. 잘린 그림은 쓰지 않는다
            return ['url' => $url, 'type' => $type, 'body' => $body];
        }
        return null;
    }
    private static function err(string $code): array { return ['code' => $code, 'message' => '링크 그림을 불러오지 못했어요']; }
}
