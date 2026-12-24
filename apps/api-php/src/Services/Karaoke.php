<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 노래방 반주 찾기 (YouTube Data API v3 search.list).
 * - 열쇠는 이 서버의 config.php(KG_YOUTUBE_KEY)에만 있다. 비어 있으면 on=false를 돌려주고, 앱은 주소 붙여 넣기만 보인다.
 * - 유튜브로는 찾는 말만 보낸다(누가 찾았는지는 보내지 않는다). 다른 곳에 넣을 수 있는 영상만 찾는다.
 * - 하루에 100번만 찾을 수 있는 한도라 같은 말은 7일 동안 다시 묻지 않는다. 영상은 받거나 저장하지 않는다.
 */
final class Karaoke
{
    public const DAY = 95, MINE = 15, KEEP = 604800;
    /** 곡 목록으로 쓰는 금영 노래방 공식 채널의 공개 재생목록 => 갈래(0 인기, 1 최신, 2 애창곡, 3 일본곡) */
    public const LISTS = ['PLt1UQ3o9-dDA4pjnF8Rl2BFQKGh1QnGSx' => 0, 'PLt1UQ3o9-dDBchGmtusrjeKCt-jTDbs5I' => 1, 'PLt1UQ3o9-dDB8q4b6dbm8s0sG97rUkrSc' => 2, 'PLt1UQ3o9-dDB-1ewA-f2mT7jzGw4Jyor8' => 2, 'PLt1UQ3o9-dDAZpYP2krpnRDg7W4Stxeur' => 2, 'PLt1UQ3o9-dDDgyysYYQ9uFPUtoc_MtkUI' => 2, 'PLt1UQ3o9-dDAmRWpCfkl1N6kdZvgsF0RR' => 3];
    private const OWNER = '@KARAOKEKY', PART = 20;
    public string $key = '';
    public ?\Closure $fetcher = null;

    public function __construct(private Db $db) {}

    /** @return array{on:bool,items:list<array{id:string,title:string,by:string}>,full?:bool} */
    public function search(string $uid, string $q): array
    {
        if ($this->key === '') return ['on' => false, 'items' => []];
        $q = trim(preg_replace('/\s+/u', ' ', $q) ?? '');
        if (mb_strlen($q) < 2 || mb_strlen($q) > 60) throw ApiError::badRequest('SING_QUERY', '노래 이름이나 가수를 2~60자로 넣어 주세요');
        if (!preg_match('/노래방|karaoke|반주|\bMR\b/iu', $q)) $q .= ' 노래방';
        $row = 'sing.' . substr(hash('sha256', mb_strtolower($q)), 0, 32); $old = $this->read($row);
        if (($old['until'] ?? 0) > time()) return ['on' => true, 'items' => $old['items']];
        if (!$this->spend($uid)) return ['on' => true, 'items' => $old['items'] ?? [], 'full' => true];
        $items = $this->fetch($q);
        if ($items === null) return ['on' => true, 'items' => $old['items'] ?? [], 'full' => true];
        $this->write($row, ['until' => time() + self::KEEP, 'items' => $items]);
        $this->db->run("DELETE FROM kg_app_config WHERE config_key LIKE 'sing.%' AND policy_version = 'sing' AND CAST(JSON_VALUE(config_value, '$.until') AS UNSIGNED) < ?", [time()]);
        return ['on' => true, 'items' => $items];
    }

    /**
     * 곡 목록. 열쇠 없이도 되게, 재생목록에 담긴 영상 번호는 앱의 공식 플레이어가 알려 주고(grow) 서버는 제목과 앱 재생 가능 여부를 확인해 모아 둔다.
     * need: 아직 없거나 7일이 지난 재생목록. 유튜브 규칙(30일)에 맞춰 28일이 지나면 지운다.
     * @return array{lists:list<array{kind:int,items:list<array{0:string,1:string}>}>,need:list<string>}
     */
    public function book(): array
    {
        $lists = $need = [];
        foreach (self::LISTS as $id => $kind) {
            $r = $this->read("sing.l.$id"); if (($r['until'] ?? 0) <= time()) $r = [];
            if (($r['fresh'] ?? 0) <= time()) $need[] = $id;
            $items = []; foreach ($r['items'] ?? [] as $v => $t) if ($t !== '') $items[] = [(string) $v, $t];
            if ($items) $lists[] = ['kind' => $kind, 'items' => $items];
        }
        return ['lists' => $lists, 'need' => $need];
    }

    /** 재생목록의 영상 번호를 20개씩 받아 확인한다. 금영 공식 채널의 앱 재생 가능한 영상만 남기므로 엉뚱한 번호를 보내도 목록이 바뀌지 않는다 */
    public function grow(mixed $list, mixed $ids, bool $last): array
    {
        if (!is_string($list) || !isset(self::LISTS[$list]) || !is_array($ids) || count($ids) > self::PART) throw ApiError::badRequest('SING_LIST', '곡 목록을 확인해 주세요');
        $ids = array_values(array_unique(array_filter($ids, fn ($v) => is_string($v) && preg_match('/^[\w-]{11}$/D', $v))));
        $row = "sing.l.$list"; $old = $this->read($row); if (($old['fresh'] ?? 0) > time()) return ['ok' => true];
        $got = $this->titles(($old['wip'] ?? 0) > time() - 3600 ? array_values(array_filter($ids, fn ($v) => !isset($old['next'][$v]))) : $ids);
        $this->db->tx(function () use ($row, $got, $last) {
            $this->db->run("INSERT IGNORE INTO kg_app_config(config_key,config_value,policy_version) VALUES(?,'{}','sing')", [$row]);
            $r = json_decode((string) ($this->db->one('SELECT config_value FROM kg_app_config WHERE config_key=? FOR UPDATE', [$row])['config_value'] ?? '{}'), true) ?: [];
            if (($r['fresh'] ?? 0) > time()) return;
            // 다시 모으는 중이면(26일 안) 이어서, 아니면 새로
            $new = ($r['wip'] ?? 0) > time() - 3600 ? ($r['next'] ?? []) : [];
            $new = array_slice($new + $got, 0, 300, true); $done = $last && count(array_filter($new, fn ($t) => $t !== '')) >= 20;
            $this->write($row, $done ? ['until' => time() + 4 * self::KEEP, 'fresh' => time() + self::KEEP, 'items' => $new] : ['until' => $r['until'] ?? time() + self::KEEP, 'fresh' => 0, 'items' => $r['items'] ?? [], 'wip' => time(), 'next' => $new]);
        });
        return ['ok' => true];
    }

    /** @param list<string> $ids @return array<string,string> 영상 번호 => 제목(금영 공식 영상이 아니거나 앱에서 못 틀면 '') */
    private function titles(array $ids): array
    {
        $url = fn (string $id) => 'https://www.youtube.com/oembed?' . http_build_query(['format' => 'json', 'url' => "https://www.youtube.com/watch?v=$id"], '', '&', PHP_QUERY_RFC3986);
        $ans = [];
        if ($this->fetcher) foreach ($ids as $id) $ans[$id] = ($this->fetcher)($url($id));
        else {
            $m = curl_multi_init(); curl_multi_setopt($m, CURLMOPT_MAX_HOST_CONNECTIONS, 5); $cs = [];
            foreach ($ids as $id) { $cs[$id] = $c = curl_init($url($id)); curl_setopt_array($c, [CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_MAXFILESIZE => 100000]); curl_multi_add_handle($m, $c); }
            do { $s = curl_multi_exec($m, $run); if ($run) curl_multi_select($m, 0.5); } while ($run && $s === CURLM_OK);
            foreach ($cs as $id => $c) { $ans[$id] = [(int) curl_getinfo($c, CURLINFO_RESPONSE_CODE), json_decode((string) curl_multi_getcontent($c), true)]; curl_multi_remove_handle($m, $c); }
        }
        $out = [];
        foreach ($ans as $id => [$code, $d]) $out[$id] = $code === 200 && is_array($d) && strcasecmp(basename((string) ($d['author_url'] ?? '')), self::OWNER) === 0 ? self::clean($d['title'] ?? '', 200) : '';
        return $out;
    }

    /** 주소로 넣은 영상의 제목과, 앱 안에서 틀 수 있는지 (유튜브 oEmbed, 열쇠가 필요 없다) @return array{ok:bool,title:string,by:string} */
    public function video(string $id): array
    {
        if (!preg_match('/^[\w-]{11}$/D', $id)) throw ApiError::badRequest('SING_VIDEO', '유튜브 영상 주소를 확인해 주세요');
        $row = "sing.v.$id"; $old = $this->read($row); if (($old['until'] ?? 0) > time()) return $old['v'];
        $url = 'https://www.youtube.com/oembed?' . http_build_query(['format' => 'json', 'url' => "https://www.youtube.com/watch?v=$id"], '', '&', PHP_QUERY_RFC3986);
        if ($this->fetcher) [$code, $d] = ($this->fetcher)($url);
        else {
            $c = curl_init($url);
            curl_setopt_array($c, [CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 4, CURLOPT_CONNECTTIMEOUT => 2, CURLOPT_MAXFILESIZE => 100000]);
            $raw = curl_exec($c); $code = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE); $d = json_decode((string) $raw, true);
        }
        if (!in_array($code, [200, 400, 401, 403, 404], true)) return ['ok' => true, 'title' => '', 'by' => '']; // 유튜브가 잠깐 답하지 않으면 막지 않는다. 플레이어가 다시 확인한다
        $v = ['ok' => $code === 200, 'title' => $code === 200 ? self::clean($d['title'] ?? '', 100) : '', 'by' => $code === 200 ? self::clean($d['author_name'] ?? '', 60) : ''];
        $this->write($row, ['until' => time() + ($v['ok'] ? self::KEEP : 3600), 'v' => $v]);
        return $v;
    }
    private static function clean(mixed $v, int $n): string { return is_string($v) ? mb_substr(trim(preg_replace('/[\p{Cc}\p{Cf}]+/u', ' ', html_entity_decode($v, ENT_QUOTES | ENT_HTML5, 'UTF-8')) ?? ''), 0, $n) : ''; }

    /** 오늘 찾은 횟수: 모두 합쳐 DAY번, 한 사람 MINE번. 사람은 줄인 해시로만 적고 날이 바뀌면 지운다 */
    private function spend(string $uid): bool
    {
        return $this->db->tx(function () use ($uid) {
            $day = (new \DateTimeImmutable('now', new \DateTimeZone('America/Los_Angeles')))->format('Y-m-d'); // 유튜브 한도가 새로 차는 때(태평양 시각 자정)
            $this->db->run("INSERT IGNORE INTO kg_app_config(config_key,config_value,policy_version) VALUES('sing.count',?,'sing')", [json_encode(['until' => 4102444800])]);
            $n = json_decode((string) ($this->db->one("SELECT config_value FROM kg_app_config WHERE config_key='sing.count' FOR UPDATE")['config_value'] ?? '{}'), true) ?: [];
            if (($n['day'] ?? '') !== $day) $n = ['until' => 4102444800, 'day' => $day, 'all' => 0, 'who' => []];
            $me = substr(hash('sha256', $day . $uid), 0, 12);
            if ($n['all'] >= self::DAY || ($n['who'][$me] ?? 0) >= self::MINE) return false;
            $n['all']++; $n['who'][$me] = ($n['who'][$me] ?? 0) + 1; $this->write('sing.count', $n);
            return true;
        });
    }

    /** @return list<array{id:string,title:string,by:string}>|null 유튜브가 답하지 않으면 null */
    private function fetch(string $q): ?array
    {
        $url = 'https://www.googleapis.com/youtube/v3/search?' . http_build_query(['part' => 'snippet', 'type' => 'video', 'videoEmbeddable' => 'true', 'safeSearch' => 'strict', 'regionCode' => 'KR', 'relevanceLanguage' => 'ko', 'maxResults' => 20, 'q' => $q], '', '&', PHP_QUERY_RFC3986);
        if ($this->fetcher) $d = ($this->fetcher)($url);
        else {
            $c = curl_init($url); // 열쇠는 주소가 아니라 머리글로 보낸다(기록에 남지 않게)
            curl_setopt_array($c, [CURLOPT_HTTPHEADER => ['X-Goog-Api-Key: ' . $this->key], CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 5, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_MAXFILESIZE => 1000000]);
            $raw = curl_exec($c); $d = curl_getinfo($c, CURLINFO_RESPONSE_CODE) === 200 ? json_decode((string) $raw, true) : null;
        }
        if (!is_array($d) || !is_array($d['items'] ?? null)) return null;
        $out = [];
        foreach ($d['items'] as $i) {
            $id = $i['id']['videoId'] ?? ''; $t = self::clean($i['snippet']['title'] ?? '', 100);
            if (is_string($id) && preg_match('/^[\w-]{11}$/', $id) && $t !== '') $out[] = ['id' => $id, 'title' => $t, 'by' => self::clean($i['snippet']['channelTitle'] ?? '', 60)];
        }
        return $out;
    }
    private function read(string $k): array { return json_decode((string) ($this->db->one('SELECT config_value FROM kg_app_config WHERE config_key=?', [$k])['config_value'] ?? '{}'), true) ?: []; }
    private function write(string $k, array $v): void { $this->db->run("REPLACE INTO kg_app_config(config_key,config_value,policy_version) VALUES(?,?,'sing')", [$k, json_encode($v, JSON_UNESCAPED_UNICODE)]); }
}
