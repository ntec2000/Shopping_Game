<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 톡 한 줄 소식: 정부·서울시 새 소식 제목과 기상청 날씨. 열쇠와 설정 없이 동작한다.
 * 제목, 출처, 원문 링크만 쓰고 본문과 사진은 가져오지 않는다. 주소는 아래 목록으로 고정이다.
 * 10분마다 한 사람의 요청으로만 새로 받고, 받지 못하면 먼저 받은 것을 보여 준다.
 */
final class NewsFeed
{
    private const FEEDS = [
        '문화체육관광부' => 'https://www.mcst.go.kr/common/rss/press.jsp',
        '보건복지부' => 'https://www.mohw.go.kr/rss/board.es?mid=a10503000000&bid=0027',
        '식품의약품안전처' => 'https://www.mfds.go.kr/www/rss/brd.do?brdId=ntc0021',
        '행정안전부' => 'https://www.mois.go.kr/gpms/view/jsp/rss/rss.jsp?ctxCd=1012',
        '서울시 문화' => 'https://news.seoul.go.kr/culture/feed',
        '서울시 안전' => 'https://news.seoul.go.kr/safe/feed',
    ];
    private const WEATHER = 'https://www.weather.go.kr/w/rss/dfs/hr1-forecast.do?zone=1114055000'; // 서울 중구
    /** @var callable(array<string,string>): array<string,string> */
    private $http;

    public function __construct(private readonly string $dir, ?callable $http = null) { $this->http = $http ?? self::download(...); }

    public function get(int $now): array
    {
        LocalHttp::directory($this->dir);
        $h = fopen($this->dir . '/news.json', 'c+');
        if ($h === false) throw new \RuntimeException('STORAGE');
        try {
            // 누가 받는 중이면 기다리지 않고 먼저 받은 것을 준다. 처음 한 번만 기다린다
            $mine = flock($h, LOCK_EX | LOCK_NB) || (is_file($this->dir . '/last.json') ? false : flock($h, LOCK_EX));
            $old = json_decode((string) @file_get_contents($this->dir . '/last.json'), true) ?: ['next' => 0, 'news' => [], 'weather' => null, 'updatedAt' => gmdate('c', 0)];
            if (!$mine || $old['next'] > $now) return self::show($old);
            $raw = ($this->http)(self::FEEDS + ['weather' => self::WEATHER]);
            $news = [];
            foreach (self::FEEDS as $source => $url) array_push($news, ...self::items($raw[$source] ?? '', $source, (string) parse_url($url, PHP_URL_HOST), $now));
            usort($news, fn ($a, $b) => $b['at'] <=> $a['at']);
            $weather = self::weather($raw['weather'] ?? '');
            $new = ['next' => $now + ($news ? 600 : 60), 'news' => $news ?: $old['news'], 'weather' => $weather, 'updatedAt' => $news ? gmdate('c', $now) : $old['updatedAt']];
            $tmp = $this->dir . '/new.json';
            if (file_put_contents($tmp, json_encode($new, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)) === false || !rename($tmp, $this->dir . '/last.json')) throw new \RuntimeException('STORAGE');
            return self::show($new);
        } finally { flock($h, LOCK_UN); fclose($h); }
    }
    private static function show(array $x): array { unset($x['next']); return $x; }

    /** @return list<array{title:string,url:string,source:string,at:string}> 2주 안의 새 소식 4개까지 */
    private static function items(string $raw, string $source, string $host, int $now): array
    {
        $out = [];
        foreach (self::xml($raw)?->channel->item ?? [] as $i) {
            $title = trim(LocalHttp::clean((string) preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags((string) $i->title), ENT_QUOTES | ENT_HTML5, 'UTF-8')), 90));
            $url = preg_replace('#^http://#', 'https://', html_entity_decode(trim((string) $i->link), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            $at = self::time((string) $i->pubDate);
            // 링크는 그 기관 주소만 받는다
            if ($title === '' || $at === null || $at > $now + 3600 || $at < $now - 14 * 86400 || preg_match('/[\s"<>]/', $url) || !filter_var($url, FILTER_VALIDATE_URL) || parse_url($url, PHP_URL_HOST) !== $host || parse_url($url, PHP_URL_USER) !== null) continue;
            $out[] = ['title' => $title, 'url' => $url, 'source' => $source, 'at' => gmdate('c', $at)];
            if (count($out) === 4) break;
        }
        return $out;
    }
    private static function time(string $s): ?int
    {
        if (preg_match('/(\d{1,2}) (\d{1,2})월 (\d{4}) (\d\d:\d\d:\d\d)/u', $s, $m)) $s = "$m[3]-$m[2]-$m[1] $m[4]"; // 행정안전부는 달을 한글로 쓴다
        try { return (new \DateTimeImmutable(str_replace('KST', '+0900', trim($s)) ?: '-', new \DateTimeZone('Asia/Seoul')))->getTimestamp(); } catch (\Exception) { return null; }
    }
    private static function weather(string $raw): ?array
    {
        $d = self::xml($raw)?->channel->item->description->body->data[0] ?? null;
        if ($d === null || !is_numeric($t = (string) $d->temp) || $t < -50 || $t > 60) return null;
        $sky = self::sky($d);
        return ['city' => '서울', 'temp' => (float) $t, 'sky' => $sky, 'text' => LocalHttp::clean((string) $d->wfKor, 10)];
    }
    public static function sky(\SimpleXMLElement $d): string { return match ((int) $d->pty) { 0 => (int) $d->sky === 1 ? 'sun' : 'cloud', 2, 3 => 'snow', default => 'rain' }; }
    public static function xml(string $raw): ?\SimpleXMLElement
    {
        if ($raw === '' || stripos($raw, '<!DOCTYPE') !== false || stripos($raw, '<!ENTITY') !== false) return null; // 외부 파일을 읽게 하는 XML은 받지 않는다
        $was = libxml_use_internal_errors(true);
        $x = simplexml_load_string(ltrim($raw), options: LIBXML_NONET);
        libxml_clear_errors(); libxml_use_internal_errors($was);
        return $x ?: null;
    }

    /** 한꺼번에 받는다. 다른 주소로 넘기는 응답과 4MB가 넘는 응답은 버린다 */
    public static function download(array $urls): array
    {
        $m = curl_multi_init(); $all = []; $out = [];
        foreach ($urls as $k => $url) {
            $out[$k] = '';
            $c = $all[$k] = curl_init($url);
            curl_setopt_array($c, [CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 8, CURLOPT_ENCODING => '', CURLOPT_USERAGENT => 'Mozilla/5.0',
                CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA, // 윈도 PHP에 인증서 목록 파일이 없어도 윈도의 목록으로 확인한다
                CURLOPT_WRITEFUNCTION => static function ($c, string $x) use (&$out, $k): int { if (strlen($out[$k]) + strlen($x) > 4_000_000) return 0; $out[$k] .= $x; return strlen($x); }]);
            curl_multi_add_handle($m, $c);
        }
        do { $s = curl_multi_exec($m, $run); if ($run) curl_multi_select($m, 1); } while ($run && $s === CURLM_OK);
        while ($i = curl_multi_info_read($m)) if ($i['result'] !== CURLE_OK) { $k = array_search($i['handle'], $all, true); $out[$k] = ''; error_log("[talk-api] news $k: " . curl_strerror($i['result'])); }
        foreach ($all as $k => $c) { if (curl_getinfo($c, CURLINFO_RESPONSE_CODE) !== 200) $out[$k] = ''; curl_multi_remove_handle($m, $c); }
        curl_multi_close($m);
        return $out;
    }
}
