<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 전국 공연·행사 (공개 GET /v1/events, 관리자 GET·POST /v1/admin/events, POST /v1/admin/events/refresh).
 * - 출처: KOPIS 공연예술통합전산망(공연), 한국관광공사 TourAPI(축제·행사). 둘 다 공공 Open API, 출처 표시 필수.
 * - 서버가 주기(기본 60분)마다 한 번만 가져와 파일 캐시에 저장하고, 화면은 이 서버에서만 받는다(CSP 그대로).
 *   cron 없이도 동작: 캐시가 오래됐을 때 첫 요청 하나만 새로 가져오고 나머지는 옛 캐시를 쓴다.
 * - API 키가 하나도 없으면 data/events-sample.json 예시(날짜는 오늘 기준)로 동작하고 sample=true 로 알린다.
 * - 포스터 이미지는 쓰지 않는다(저작권이 기획사에 있음). 글자 정보 + 원본 상세 링크만.
 * 설정은 kg_app_config 'events' 행(JSON). 새 표 없음. 기능 스위치 features.events (기본 꺼짐).
 */
final class Events
{
    public const DEFAULTS = ['kopis' => true, 'tour' => true, 'ttlMin' => 60];
    public const REGIONS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
    public const CREDITS = [
        'kopis' => ['name' => '(재)예술경영지원센터 공연예술통합전산망(KOPIS)', 'href' => 'https://www.kopis.or.kr'],
        'tour' => ['name' => '한국관광공사 TourAPI', 'href' => 'https://api.visitkorea.or.kr'],
    ];
    private const MAX_BYTES = 3_000_000;
    private const AHEAD_DAYS = 60;   // 오늘부터 60일 안에 하는 것만 모음
    private const LIST_MAX = 60;     // 한 번에 보내는 최대 개수

    public string $kopisKey = '';
    public string $tourKey = '';
    public string $cacheDir = '';
    public string $samplePath = '';
    /** 테스트용: fn(string $url): ?string */
    public ?\Closure $fetcher = null;

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    /** 공개 목록. region: 시도 짧은 이름, from/to: YYYY-MM-DD, kind: show|festival */
    public function feed(array $q = []): array
    {
        if ((int) ($this->cfg->get('features')['events'] ?? 0) !== 1) return ['on' => false, 'items' => []];
        $c = $this->cache();
        $today = self::today();
        $from = self::date($q['from'] ?? null) ?? $today;
        $to = self::date($q['to'] ?? null) ?? self::addDays($today, 30);
        if ($to < $from) [$from, $to] = [$to, $from];
        $region = in_array($q['region'] ?? null, self::REGIONS, true) ? $q['region'] : null;
        $kind = in_array($q['kind'] ?? null, ['show', 'festival'], true) ? $q['kind'] : null;
        $items = array_values(array_filter($c['items'], fn ($e) => $e['end'] >= $from && $e['start'] <= $to
            && ($region === null || $e['region'] === $region) && ($kind === null || $e['kind'] === $kind)));
        // 진행 중·곧 시작 순 (시작일 → 이름)
        usort($items, fn ($a, $b) => [max($a['start'], $from), $a['title']] <=> [max($b['start'], $from), $b['title']]);
        $used = array_values(array_unique(array_map(fn ($e) => $e['src'], $c['items'])));
        return ['on' => true, 'sample' => $c['sample'], 'updatedAt' => gmdate('Y-m-d\TH:i:s\Z', $c['t']), 'total' => count($items),
            'items' => array_slice($items, 0, self::LIST_MAX), 'regions' => self::REGIONS,
            'credits' => array_values(array_intersect_key(self::CREDITS, array_flip($used)))];
    }

    public function settings(): array
    {
        try { $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'events'"); }
        catch (\PDOException) { $row = null; }
        $v = $row ? json_decode((string) $row['config_value'], true) : null;
        return array_replace(self::DEFAULTS, is_array($v) ? array_intersect_key($v, self::DEFAULTS) : []);
    }

    /** 관리자 화면: 설정 + 키 유무 + 마지막 갱신 상태 (키 값은 절대 내보내지 않음) */
    public function adminView(): array
    {
        $old = $this->readCache();
        return $this->settings() + ['keys' => ['kopis' => $this->kopisKey !== '', 'tour' => $this->tourKey !== ''],
            'status' => $old ? ['updatedAt' => gmdate('Y-m-d\TH:i:s\Z', (int) $old['t']), 'count' => count($old['items'] ?? []), 'sample' => (bool) ($old['sample'] ?? false),
                'errors' => $old['errors'] ?? []] : null];
    }

    public function save(array $b): array
    {
        $ttl = (int) ($b['ttlMin'] ?? 60);
        if ($ttl < 30 || $ttl > 1440) throw ApiError::badRequest('BAD_EVENTS', '갱신 주기는 30분~1440분(하루) 사이로 정해 주세요');
        $v = ['kopis' => (bool) ($b['kopis'] ?? true), 'tour' => (bool) ($b['tour'] ?? true), 'ttlMin' => $ttl];
        $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('events', ?, ?)", [json_encode($v), 'events-' . gmdate('Ymd-His')]);
        return ['ok' => true] + $v;
    }

    /** 관리자 "지금 새로고침" / cron(bin/events-refresh.php). 실패한 소스는 옛 데이터를 남긴다 */
    public function refresh(): array
    {
        $c = $this->cache(true);
        return ['ok' => true, 'count' => count($c['items']), 'sample' => $c['sample'], 'errors' => $c['errors'] ?? []];
    }

    // ───────── 캐시 ─────────
    private function file(): string { return ($this->cacheDir !== '' ? $this->cacheDir : sys_get_temp_dir()) . '/kg-events.json'; }

    private function readCache(): ?array
    {
        $f = $this->file();
        $v = @is_file($f) ? json_decode((string) @file_get_contents($f), true) : null;
        return is_array($v) && is_array($v['items'] ?? null) ? $v : null;
    }

    /** @return array{t:int,sample:bool,items:list<array>,errors?:list<string>} */
    /** 글 카드에 쓸 행사 이름. 저장된 목록에 없는 행사면 null */
    public function title(string $id): ?string
    {
        if ((int) ($this->cfg->get('features')['events'] ?? 0) !== 1) return null;
        // 저장된 목록만 읽는다: 글 저장 잠금을 쥔 채 바깥 사이트를 기다리지 않게. 키가 없으면 예시 목록
        $st = $this->settings(); $keys = ($st['kopis'] && $this->kopisKey !== '') || ($st['tour'] && $this->tourKey !== '');
        foreach ($keys ? ($this->readCache()['items'] ?? []) : $this->sample() as $e) if (($e['id'] ?? null) === $id) return (string) $e['title'];
        return null;
    }

    private function cache(bool $force = false): array
    {
        $s = $this->settings();
        $useKopis = $s['kopis'] && $this->kopisKey !== '';
        $useTour = $s['tour'] && $this->tourKey !== '';
        if (!$useKopis && !$useTour) return ['t' => time(), 'sample' => true, 'items' => $this->sample()]; // 키 없음 → 예시

        $old = $this->readCache();
        $fresh = $old && !($old['sample'] ?? false) && time() - (int) $old['t'] < $s['ttlMin'] * 60 && ($old['day'] ?? '') === self::today();
        if ($fresh && !$force) return $old;
        // 한 요청만 새로 가져오고 나머지는 옛 캐시를 쓴다 (동시 접속 때 외부 요청 폭주 방지)
        $lock = @fopen($this->file() . '.lock', 'c');
        if ($lock && !flock($lock, LOCK_EX | ($force ? 0 : LOCK_NB))) { fclose($lock); return $old ?? ['t' => time(), 'sample' => false, 'items' => []]; }
        try {
            $prev = ($old && !($old['sample'] ?? false)) ? $old['items'] : [];
            $items = []; $errors = [];
            foreach (['kopis' => $useKopis, 'tour' => $useTour] as $src => $on) {
                if (!$on) continue;
                $got = $src === 'kopis' ? $this->loadKopis() : $this->loadTour();
                if ($got === null) { // 실패: 그 소스의 옛 데이터 유지
                    $errors[] = $src;
                    foreach ($prev as $e) if ($e['src'] === $src) $items[] = $e;
                } else array_push($items, ...$got);
            }
            $today = self::today();
            $items = array_values(array_filter($items, fn ($e) => $e['end'] >= $today));
            $v = ['t' => time(), 'day' => $today, 'sample' => false, 'items' => $items, 'errors' => $errors];
            if ($errors && $old) $v['t'] = time() - $s['ttlMin'] * 60 + 600; // 실패가 있으면 10분 뒤 다시 시도
            @file_put_contents($this->file(), json_encode($v, JSON_UNESCAPED_UNICODE), LOCK_EX);
            return $v;
        } finally { if ($lock) { flock($lock, LOCK_UN); fclose($lock); } }
    }

    /** 예시 데이터: 날짜는 오늘 기준으로 옮겨서 늘 "지금 하는 것"처럼 보인다. 링크 없음 */
    private function sample(): array
    {
        $j = $this->samplePath !== '' && is_file($this->samplePath) ? json_decode((string) file_get_contents($this->samplePath), true) : null;
        $today = self::today(); $out = [];
        foreach (($j['items'] ?? []) as $i => $e) {
            $start = self::addDays($today, (int) $e['s']);
            $out[] = ['id' => "sample:$i", 'src' => 'sample', 'kind' => $e['kind'], 'title' => $e['title'], 'place' => $e['place'], 'region' => $e['region'],
                'genre' => $e['genre'], 'start' => $start, 'end' => self::addDays($start, max(0, (int) $e['d'] - 1)), 'href' => null];
        }
        return $out;
    }

    // ───────── 소스 ─────────
    /** KOPIS 공연목록 (XML). 오늘~60일, 페이지당 100개 최대 3쪽 */
    private function loadKopis(): ?array
    {
        $out = []; $today = self::today();
        for ($p = 1; $p <= 3; $p++) {
            $url = 'https://www.kopis.or.kr/openApi/restful/pblprfr?' . http_build_query(['service' => $this->kopisKey,
                'stdate' => str_replace('-', '', $today), 'eddate' => str_replace('-', '', self::addDays($today, self::AHEAD_DAYS)), 'cpage' => $p, 'rows' => 100]);
            $body = $this->get($url);
            if ($body === null) return $p === 1 ? null : $out;
            $rows = self::parseKopis($body);
            if ($rows === null) return $p === 1 ? null : $out;
            array_push($out, ...$rows);
            if (count($rows) < 100) break;
        }
        return $out;
    }

    public static function parseKopis(string $xml): ?array
    {
        $x = self::xml($xml);
        if ($x === null) return null;
        $out = [];
        foreach ($x->db ?? [] as $d) {
            $id = (string) $d->mt20id;
            if (!preg_match('/^PF\d{1,12}$/', $id)) continue;
            $start = self::date(str_replace('.', '-', (string) $d->prfpdfrom)); $end = self::date(str_replace('.', '-', (string) $d->prfpdto));
            $title = self::clean((string) $d->prfnm, 80);
            if (!$start || !$end || $title === '') continue;
            $out[] = ['id' => "kopis:$id", 'src' => 'kopis', 'kind' => 'show', 'title' => $title, 'place' => self::clean((string) $d->fcltynm, 60),
                'region' => self::region((string) $d->area), 'genre' => self::clean((string) $d->genrenm, 20), 'start' => $start, 'end' => $end,
                'href' => 'https://www.kopis.or.kr/por/db/pblprfr/pblprfrView.do?menuId=MNU_00020&mt20Id=' . $id];
        }
        return $out;
    }

    /** TourAPI 행사정보조회(searchFestival2, JSON). 90일 전부터 시작한 것까지 받아 아직 안 끝난 것만 */
    private function loadTour(): ?array
    {
        $key = str_contains($this->tourKey, '%') ? rawurldecode($this->tourKey) : $this->tourKey; // 인코딩 키를 넣어도 동작
        $url = 'https://apis.data.go.kr/B551011/KorService2/searchFestival2?' . http_build_query(['serviceKey' => $key, 'MobileOS' => 'ETC',
            'MobileApp' => 'KkakkabaReward', '_type' => 'json', 'arrange' => 'C', 'numOfRows' => 300, 'pageNo' => 1,
            'eventStartDate' => str_replace('-', '', self::addDays(self::today(), -90))]);
        $body = $this->get($url);
        return $body === null ? null : self::parseTour($body, self::addDays(self::today(), self::AHEAD_DAYS));
    }

    public static function parseTour(string $json, string $until): ?array
    {
        $j = json_decode($json, true);
        $body = $j['response']['body'] ?? null;
        if (!is_array($body) || ($j['response']['header']['resultCode'] ?? '') !== '0000') return null;
        $rows = $body['items']['item'] ?? [];
        if (isset($rows['contentid'])) $rows = [$rows]; // 1개일 때 배열이 아닌 경우
        $out = [];
        foreach (is_array($rows) ? $rows : [] as $r) {
            $id = (string) ($r['contentid'] ?? '');
            $start = self::date((string) ($r['eventstartdate'] ?? '')); $end = self::date((string) ($r['eventenddate'] ?? ''));
            $title = self::clean((string) ($r['title'] ?? ''), 80);
            if (!preg_match('/^\d{1,12}$/', $id) || !$start || !$end || $title === '' || $start > $until) continue;
            $addr = self::clean((string) ($r['addr1'] ?? ''), 60);
            $out[] = ['id' => "tour:$id", 'src' => 'tour', 'kind' => 'festival', 'title' => $title, 'place' => $addr, 'region' => self::region($addr),
                'genre' => '축제·행사', 'start' => $start, 'end' => $end,
                'href' => 'https://korean.visitkorea.or.kr/search/search_list.do?keyword=' . rawurlencode($title)];
        }
        return $out;
    }

    // ───────── 도구 ─────────
    private function get(string $url): ?string
    {
        if ($this->fetcher) return ($this->fetcher)($url);
        if (!function_exists('curl_init')) return null;
        $ch = curl_init($url);
        $buf = '';
        curl_setopt_array($ch, [
            CURLOPT_HTTPHEADER => ['User-Agent: KkakkabaReward-Events/1.0'],
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 2, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 10,
            CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$buf) { $buf .= $chunk; return strlen($buf) > self::MAX_BYTES ? 0 : strlen($chunk); },
        ]);
        $ok = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        if ($ok === false || $code !== 200) { error_log("[kg-api] 공연·행사 소스 실패 $code " . parse_url($url, PHP_URL_HOST)); return null; } // 주소에 키가 있어 호스트만 기록
        return $buf;
    }

    /** 외부 엔티티·네트워크 접근 없이 XML 파싱 */
    private static function xml(string $s): ?\SimpleXMLElement
    {
        if (stripos($s, '<!DOCTYPE') !== false || stripos($s, '<!ENTITY') !== false) return null;
        $prev = libxml_use_internal_errors(true);
        $x = simplexml_load_string($s, \SimpleXMLElement::class, LIBXML_NONET | LIBXML_NOCDATA);
        libxml_clear_errors(); libxml_use_internal_errors($prev);
        return $x === false ? null : $x;
    }

    /** "서울특별시 중구 …", "경상북도", "강원특별자치도" → 시도 짧은 이름. 모르면 '기타' */
    public static function region(string $s): string
    {
        $s = trim($s);
        $map = ['충청북' => '충북', '충청남' => '충남', '전라북' => '전북', '전북특별' => '전북', '전라남' => '전남', '경상북' => '경북', '경상남' => '경남'];
        foreach ($map as $k => $v) if (str_starts_with($s, $k)) return $v;
        foreach (self::REGIONS as $r) if (str_starts_with($s, $r)) return $r;
        return '기타';
    }

    private static function clean(string $s, int $max): string
    {
        $s = html_entity_decode(strip_tags($s), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $s = trim(preg_replace('/[\x00-\x1F\x7F\s]+/u', ' ', $s) ?? '');
        return mb_strlen($s) > $max ? mb_substr($s, 0, $max - 1) . '…' : $s;
    }

    /** YYYY-MM-DD 또는 YYYYMMDD → YYYY-MM-DD (잘못되면 null) */
    private static function date(mixed $v): ?string
    {
        if (!is_string($v)) return null;
        $v = trim($v);
        if (preg_match('/^\d{8}$/D', $v) === 1) $v = substr($v, 0, 4) . '-' . substr($v, 4, 2) . '-' . substr($v, 6, 2);
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D', $v, $m) !== 1 || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) return null;
        return $v;
    }

    public static function today(): string { return (new \DateTimeImmutable('now', new \DateTimeZone('Asia/Seoul')))->format('Y-m-d'); }
    private static function addDays(string $d, int $n): string { return (new \DateTimeImmutable($d))->modify(($n >= 0 ? '+' : '') . "$n days")->format('Y-m-d'); }
}
