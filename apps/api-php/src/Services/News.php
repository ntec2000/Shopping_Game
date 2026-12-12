<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 한 줄 뉴스 티커 (공개 GET /v1/news, 관리자 GET·POST /v1/admin/news).
 * - 화면은 우리 서버만 부른다(CSP connect-src 'self' 유지). 서버가 외부 소스를 5분마다 한 번만 가져와 파일 캐시에 둔다.
 * - 소스: manual(관리자가 직접 쓰는 긴급 공지), rss(이용 허락을 받은 RSS/Atom 주소), naver(네이버 검색 API 뉴스, 키는 config.php).
 * - 내보내는 것은 제목 + 원문 링크 + 출처 이름뿐 (본문·사진 없음). 링크는 https만.
 * - 외부 소스가 실패하면 마지막 성공 결과를 최대 1시간까지 그대로 쓴다. 기능이 꺼져 있으면 빈 목록.
 * 설정은 kg_app_config 의 'news' 행(JSON). 표를 새로 만들 필요 없음.
 */
final class News
{
    public const DEFAULTS = [
        'speed' => 'normal',          // slow | normal | fast
        'maxItems' => 15,
        'ttlSec' => 300,               // 외부 소스 캐시 5분
        'manual' => [],                // [{text, href?, urgent?, until?(ISO, KST)}]
        'sources' => [],               // [{type:'rss', url, label} | {type:'naver', query, label}]
    ];
    /** 분야 (소스마다 하나). 화면은 ?cat= 으로 한 분야만 받을 수 있다. 긴급(속보)은 어느 분야에서나 맨 앞 */
    public const CATS = ['general' => '종합', 'economy' => '경제', 'entertainment' => '연예', 'sports' => '스포츠', 'life' => '생활', 'notice' => '공지'];
    private const STALE_SEC = 3600;
    private const MAX_BYTES = 600_000;

    public string $naverId = '';
    public string $naverSecret = '';
    public string $cacheDir = '';
    /** 테스트용: 외부 요청을 바꿔 끼운다. fn(string $url, array $headers): ?string */
    public $fetcher = null;

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    // ───────── 공개 ─────────
    public function feed(?string $cat = null): array
    {
        if ($cat !== null && $cat !== '' && $cat !== 'urgent' && !isset(self::CATS[$cat])) $cat = null;
        if ((int) ($this->cfg->get('features')['news'] ?? 0) !== 1) return ['on' => false, 'items' => []];
        $s = $this->settings();
        $items = [];
        foreach ($s['manual'] as $m) {
            if (!empty($m['until']) && strtotime((string) $m['until']) !== false && strtotime((string) $m['until']) < time()) continue;
            $items[] = ['title' => $m['text'], 'href' => $m['href'] ?? null, 'source' => '까까바 공지', 'urgent' => (bool) ($m['urgent'] ?? false), 'at' => null, 'cat' => 'notice'];
        }
        foreach ($s['sources'] as $src) foreach ($this->cached($src, (int) $s['ttlSec']) as $it) $items[] = $it + ['cat' => $src['cat'] ?? 'general'];
        // 분야 고르기: 공지·긴급은 어느 분야 화면에도 함께 나온다
        if ($cat) $items = array_values(array_filter($items, fn ($it) => $it['urgent'] || $it['cat'] === 'notice' || $it['cat'] === $cat));
        // 긴급 먼저, 같은 제목은 한 번만
        $seen = [];
        $items = array_values(array_filter($items, function ($it) use (&$seen) {
            $k = mb_strtolower(preg_replace('/\s+/u', '', $it['title']) ?? '');
            if ($k === '' || isset($seen[$k])) return false;
            return $seen[$k] = true;
        }));
        usort($items, fn ($a, $b) => ($b['urgent'] <=> $a['urgent']) ?: strcmp((string) $b['at'], (string) $a['at']));
        $cats = array_values(array_unique(array_map(fn ($x) => $x['cat'] ?? 'general', $s['sources'])));
        return ['on' => true, 'speed' => $s['speed'], 'cats' => array_map(fn ($c) => ['id' => $c, 'name' => self::CATS[$c] ?? $c], $cats), 'items' => array_slice($items, 0, (int) $s['maxItems'])];
    }

    // ───────── 관리자 ─────────
    public function settings(): array
    {
        try { $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'news'"); }
        catch (\PDOException) { $row = null; }
        $v = $row ? json_decode((string) $row['config_value'], true) : null;
        return array_replace(self::DEFAULTS, is_array($v) ? $v : []);
    }

    /** 관리자 저장: 값 검사 후 'news' 행에 통째로 쓴다 */
    public function save(array $b): array
    {
        $speed = in_array($b['speed'] ?? null, ['slow', 'normal', 'fast'], true) ? $b['speed'] : 'normal';
        $max = (int) ($b['maxItems'] ?? 15);
        if ($max < 1 || $max > 30) throw ApiError::badRequest('BAD_NEWS', '보여 줄 개수는 1~30개예요');
        $manual = [];
        foreach (array_slice(is_array($b['manual'] ?? null) ? $b['manual'] : [], 0, 10) as $m) {
            $t = self::clean((string) ($m['text'] ?? ''), 80);
            if ($t === '') continue;
            $href = self::href((string) ($m['href'] ?? ''), true);
            $until = (string) ($m['until'] ?? '');
            $manual[] = array_filter(['text' => $t, 'href' => $href, 'urgent' => (bool) ($m['urgent'] ?? false), 'until' => preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/', $until) ? substr($until, 0, 16) . '+09:00' : null], fn ($x) => $x !== null);
        }
        $sources = [];
        foreach (array_slice(is_array($b['sources'] ?? null) ? $b['sources'] : [], 0, 6) as $src) {
            $label = self::clean((string) ($src['label'] ?? ''), 20);
            $cat = isset(self::CATS[$src['cat'] ?? '']) && ($src['cat'] ?? '') !== 'notice' ? $src['cat'] : 'general';
            if ($label === '') throw ApiError::badRequest('BAD_NEWS', '소스마다 출처 이름을 적어 주세요 (화면에 표시돼요)');
            if (($src['type'] ?? '') === 'rss') {
                $url = (string) ($src['url'] ?? '');
                if (!self::safeUrl($url)) throw ApiError::badRequest('BAD_NEWS', 'RSS 주소는 https:// 로 시작하는 공개 주소만 돼요');
                $sources[] = ['type' => 'rss', 'url' => $url, 'label' => $label, 'cat' => $cat];
            } elseif (($src['type'] ?? '') === 'naver') {
                $q = self::clean((string) ($src['query'] ?? ''), 30);
                if ($q === '') throw ApiError::badRequest('BAD_NEWS', '네이버 뉴스 검색어를 적어 주세요');
                $sources[] = ['type' => 'naver', 'query' => $q, 'label' => $label, 'cat' => $cat];
            }
        }
        $v = ['speed' => $speed, 'maxItems' => $max, 'ttlSec' => 300, 'manual' => $manual, 'sources' => $sources];
        $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('news', ?, ?)", [json_encode($v, JSON_UNESCAPED_UNICODE), 'news-' . gmdate('Ymd-His')]);
        foreach (glob($this->dir() . '/kg-news-*.json') ?: [] as $f) @unlink($f); // 소스가 바뀌었으니 캐시 비움
        return ['ok' => true] + $v;
    }

    /** 관리자 "미리 가져오기": 한 소스를 캐시 없이 바로 읽어 본다 */
    public function test(array $src): array
    {
        $items = $this->load($src);
        return ['ok' => $items !== null, 'items' => array_slice($items ?? [], 0, 5)];
    }

    // ───────── 내부 ─────────
    private function dir(): string { return $this->cacheDir !== '' ? $this->cacheDir : sys_get_temp_dir(); }

    /** @return list<array> */
    private function cached(array $src, int $ttl): array
    {
        $file = $this->dir() . '/kg-news-' . substr(hash('sha256', json_encode($src)), 0, 16) . '.json';
        $old = @is_file($file) ? json_decode((string) @file_get_contents($file), true) : null;
        $age = is_array($old) ? time() - (int) ($old['t'] ?? 0) : PHP_INT_MAX;
        if ($age < $ttl) return $old['items'] ?? [];
        // 한 요청만 새로 가져오고 나머지는 옛 캐시를 쓴다 (동시 접속 때 외부 요청 폭주 방지)
        $lock = @fopen($file . '.lock', 'c');
        if ($lock && !flock($lock, LOCK_EX | LOCK_NB)) { fclose($lock); return $age < self::STALE_SEC ? ($old['items'] ?? []) : []; }
        try {
            $items = $this->load($src);
            if ($items === null) {
                if (is_array($old)) { $old['t'] = time() - $ttl + 60; @file_put_contents($file, json_encode($old, JSON_UNESCAPED_UNICODE), LOCK_EX); } // 1분 뒤 다시 시도
                return $age < self::STALE_SEC ? ($old['items'] ?? []) : [];
            }
            @file_put_contents($file, json_encode(['t' => time(), 'items' => $items], JSON_UNESCAPED_UNICODE), LOCK_EX);
            return $items;
        } finally { if ($lock) { flock($lock, LOCK_UN); fclose($lock); } }
    }

    /** @return list<array>|null 실패면 null */
    private function load(array $src): ?array
    {
        $label = (string) ($src['label'] ?? '');
        if (($src['type'] ?? '') === 'naver') {
            if ($this->naverId === '' || $this->naverSecret === '') return null;
            $body = $this->get('https://openapi.naver.com/v1/search/news.json?display=20&sort=date&query=' . rawurlencode((string) $src['query']),
                ['X-Naver-Client-Id: ' . $this->naverId, 'X-Naver-Client-Secret: ' . $this->naverSecret]);
            $j = $body === null ? null : json_decode($body, true);
            if (!is_array($j['items'] ?? null)) return null;
            $out = [];
            foreach ($j['items'] as $it) {
                $href = self::href((string) ($it['originallink'] ?? '') ?: (string) ($it['link'] ?? ''));
                $t = self::clean((string) ($it['title'] ?? ''), 90);
                if ($href !== null && $t !== '') $out[] = ['title' => $t, 'href' => $href, 'source' => $label, 'urgent' => self::isUrgent($t), 'at' => self::iso((string) ($it['pubDate'] ?? ''))];
            }
            return $out;
        }
        if (($src['type'] ?? '') !== 'rss' || !self::safeUrl((string) ($src['url'] ?? ''))) return null;
        $body = $this->get((string) $src['url'], ['Accept: application/rss+xml, application/atom+xml, application/xml;q=0.9']);
        return $body === null ? null : self::parseFeed($body, $label);
    }

    /** RSS 2.0 / Atom 읽기. 외부 엔티티·네트워크 접근 없이 파싱 */
    public static function parseFeed(string $xml, string $label): ?array
    {
        if (stripos($xml, '<!DOCTYPE') !== false || stripos($xml, '<!ENTITY') !== false) return null; // XXE·엔티티 폭탄 차단
        $prev = libxml_use_internal_errors(true);
        $x = simplexml_load_string($xml, \SimpleXMLElement::class, LIBXML_NONET | LIBXML_NOCDATA);
        libxml_clear_errors(); libxml_use_internal_errors($prev);
        if ($x === false) return null;
        $out = [];
        $rows = isset($x->channel->item) ? $x->channel->item : ($x->entry ?? []);
        foreach ($rows as $it) {
            $link = (string) ($it->link ?? '');
            if ($link === '' && isset($it->link)) foreach ($it->link as $l) { if ((string) ($l['rel'] ?? 'alternate') === 'alternate') { $link = (string) $l['href']; break; } }
            $href = self::href(trim($link));
            $t = self::clean((string) ($it->title ?? ''), 90);
            $at = (string) ($it->pubDate ?? $it->updated ?? $it->published ?? '');
            if ($href !== null && $t !== '') $out[] = ['title' => $t, 'href' => $href, 'source' => $label, 'urgent' => self::isUrgent($t), 'at' => self::iso($at)];
            if (count($out) >= 30) break;
        }
        return $out;
    }

    private function get(string $url, array $headers): ?string
    {
        if ($this->fetcher) return ($this->fetcher)($url, $headers);
        if (!function_exists('curl_init')) return null;
        $ch = curl_init($url);
        $buf = '';
        curl_setopt_array($ch, [
            CURLOPT_HTTPHEADER => array_merge(['User-Agent: KkakkabaReward-NewsTicker/1.0'], $headers),
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 2, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 5,
            CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$buf) { $buf .= $chunk; return strlen($buf) > self::MAX_BYTES ? 0 : strlen($chunk); },
        ]);
        $ok = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        if ($ok === false || $code !== 200) { error_log("[kg-api] 뉴스 소스 실패 $code " . parse_url($url, PHP_URL_HOST)); return null; }
        return $buf;
    }

    /** https 공개 주소만 (IP 직접 입력·내부 이름 금지: 서버 내부망 요청 방지) */
    private static function safeUrl(string $u): bool
    {
        if (strlen($u) > 300 || !preg_match('~^https://([a-z0-9.-]+\.[a-z]{2,})(:443)?(/[^\s"<>]*)?$~i', $u, $m)) return false;
        return !preg_match('/(^|\.)(localhost|local|internal)$/i', $m[1]);
    }

    private static function href(string $u, bool $allowApp = false): ?string
    {
        $u = trim($u);
        if ($allowApp && preg_match('~^#/[\w\-/?=&]*$~', $u)) return $u;
        return preg_match('~^https://[^\s"<>]{4,400}$~', $u) ? $u : null;
    }

    private static function clean(string $s, int $max): string
    {
        $s = html_entity_decode(strip_tags($s), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $s = trim(preg_replace('/[\x00-\x1F\x7F\s]+/u', ' ', $s) ?? '');
        return mb_strlen($s) > $max ? mb_substr($s, 0, $max - 1) . '…' : $s;
    }

    private static function isUrgent(string $t): bool { return (bool) preg_match('/^\s*[\[\(【]?\s*(속보|긴급|1보)/u', $t); }

    private static function iso(string $d): ?string
    {
        $t = $d === '' ? false : strtotime($d);
        return $t === false ? null : gmdate('Y-m-d\TH:i:s\Z', $t);
    }
}
