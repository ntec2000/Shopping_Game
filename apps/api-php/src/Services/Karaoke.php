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
    /** 노래방 회사 => 공식 유튜브 채널. 태진(tj)은 다른 앱에서 트는 것을 막아 두어(플레이어 오류 150) 곡 이름만 보여 준다 */
    public const COS = ['ky' => '@KARAOKEKY', 'assa' => '@magicsing8009', 'es' => '@Walkmedia90', 'tj' => '@TJ노래방TJKaraoke'];
    public const BLOCKED = ['tj'];
    /** 곡 목록으로 쓰는 공식 채널의 공개 재생목록 => [회사, 갈래(0 인기, 1 최신, 2 애창곡, 3 일본곡)]. UU로 시작하면 그 채널이 올린 영상 전체(새것 먼저) */
    public const LISTS = [
        'PLt1UQ3o9-dDA4pjnF8Rl2BFQKGh1QnGSx' => ['ky', 0], 'PLt1UQ3o9-dDBchGmtusrjeKCt-jTDbs5I' => ['ky', 1], 'UUDqaUIUSJP5EVMEI178Zfag' => ['ky', 1],
        'PLt1UQ3o9-dDB8q4b6dbm8s0sG97rUkrSc' => ['ky', 2], 'PLt1UQ3o9-dDB-1ewA-f2mT7jzGw4Jyor8' => ['ky', 2], 'PLt1UQ3o9-dDAZpYP2krpnRDg7W4Stxeur' => ['ky', 2], 'PLt1UQ3o9-dDDgyysYYQ9uFPUtoc_MtkUI' => ['ky', 2], 'PLt1UQ3o9-dDAmRWpCfkl1N6kdZvgsF0RR' => ['ky', 3],
        'UUFumn6op29lOyzUU85bpQ2Q' => ['assa', 1], 'PLKcOqgmBv6FytlAJQXHXL34N-HFd8e_qS' => ['assa', 2], 'PLKcOqgmBv6FwJDy86gx3R_-XuTcM2Gk11' => ['assa', 2],
        'UUGuWJdxIqGOZYv4FfxMJnmA' => ['es', 1], 'PLcGh1-iiT2oaieQ37jA1csjT9PIhYu39G' => ['es', 2],
        'UUZUhx8ClCv6paFW7qi3qljg' => ['tj', 1],
    ];
    private const PART = 20, MAX = 300, NEWS = 86400;
    /** 노래방 곡이 아닌 영상(외국 노래, 악기 연주, 사용법) */
    private const SKIP = '/\| *[A-Z][a-z]+$|색소폰|드럼|사용 ?설명/u';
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
     * 곡 목록. 재생목록에 담긴 영상 번호는 서버가 매일 새 영상 소식으로, 앱의 공식 플레이어가 7일마다 통째로(grow) 알려 준다.
     * need: 아직 없거나 7일이 지난 재생목록. 유튜브 규칙(30일)에 맞춰 28일 동안 다시 확인하지 못한 목록은 보이지 않는다.
     * stale: 새 영상 소식을 본 지 하루가 지났다. 앱이 refresh를 한 번 불러 준다(새벽 작업이 없어도 갱신되게).
     */
    public function book(string $uid = ''): array
    {
        $lists = $need = []; $at = 0; $stale = false;
        foreach (self::LISTS as $id => [$co, $kind]) {
            $r = $this->read("sing.l.$id"); if (($r['until'] ?? 0) <= time()) $r = ['next' => 0, 'look' => $r['look'] ?? 0, 'hold' => $r['hold'] ?? 0];
            if (($r['fresh'] ?? 0) <= time() && !in_array($co, self::BLOCKED, true)) $need[] = $id;
            if (max($r['look'] ?? 0, $r['hold'] ?? 0) <= time()) $stale = true;
            $items = []; foreach ($r['items'] ?? [] as $v => $t) if ($t !== '') $items[] = [(string) $v, $t];
            if ($items) { $lists[] = ['co' => $co, 'kind' => $kind, 'items' => $items]; $at = max($at, (int) ($r['at'] ?? 0)); }
        }
        $added = $mine = [];
        try {
            foreach ($this->db->all("SELECT video_id v, title t, singer s, co FROM kg_sing_songs WHERE state='ok' ORDER BY checked_at DESC LIMIT 1000") as $x) $added[] = [$x['v'], $x['t'], $x['s'], $x['co']];
            if ($uid !== '') foreach ($this->db->all('SELECT title t, singer s, state FROM kg_sing_songs WHERE user_id=? ORDER BY created_at DESC LIMIT 10', [$uid]) as $x) $mine[] = [$x['t'], $x['s'], $x['state']];
        } catch (\PDOException) {} // 0082 전 DB
        return ['lists' => $lists, 'need' => $need, 'stale' => $stale, 'at' => $at, 'added' => $added, 'mine' => $mine];
    }

    /** 재생목록의 영상 번호를 20개씩 받아 확인한다. 그 회사 공식 채널의 영상만 남기므로 엉뚱한 번호를 보내도 목록이 바뀌지 않는다 */
    public function grow(mixed $list, mixed $ids, bool $last): array
    {
        if (!is_string($list) || !isset(self::LISTS[$list]) || !is_array($ids) || count($ids) > self::PART) throw ApiError::badRequest('SING_LIST', '곡 목록을 확인해 주세요');
        $ids = array_values(array_unique(array_filter($ids, fn ($v) => is_string($v) && preg_match('/^[\w-]{11}$/D', $v))));
        $row = "sing.l.$list"; $old = $this->read($row); if (($old['fresh'] ?? 0) > time()) return ['ok' => true];
        $got = array_filter($this->titles(self::LISTS[$list][0], ($old['wip'] ?? 0) > time() - 3600 ? array_values(array_filter($ids, fn ($v) => !isset($old['next'][$v]))) : $ids), fn ($t) => $t !== null);
        $this->change($row, function (array $r) use ($got, $last) {
            if (($r['fresh'] ?? 0) > time()) return $r;
            // 다시 모으는 중이면(한 시간 안) 이어서, 아니면 새로
            $new = ($r['wip'] ?? 0) > time() - 3600 ? ($r['next'] ?? []) : [];
            $new = array_slice($new + $got, 0, self::MAX, true);
            if ($last && count(array_filter($new, fn ($t) => $t !== '')) >= 20) return ['until' => time() + 4 * self::KEEP, 'fresh' => time() + self::KEEP, 'look' => $r['look'] ?? 0, 'hold' => $r['hold'] ?? 0, 'full' => time() + self::KEEP, 'at' => time(), 'items' => $new];
            return ['wip' => time(), 'next' => $new, 'fresh' => 0, 'until' => $r['until'] ?? time() + self::KEEP] + $r;
        });
        return ['ok' => true];
    }

    /**
     * 서버가 스스로 하는 갱신. 새벽 작업(bin/db-tidy.php)은 full=true로, 앱은 하루 한 번 full=false로 부른다.
     * - 매일: 재생목록마다 유튜브가 공개하는 새 영상 소식(RSS, 최근 15개)에서 새 곡을 더한다. 열쇠가 필요 없다.
     * - 7일마다(full): 가지고 있던 곡이 아직 있는지 하나씩 다시 확인하고, 열쇠가 있으면 재생목록 전체를 공식 API로 새로 읽는다.
     * 유튜브가 답하지 않거나 곡이 갑자기 절반 아래로 줄면 이전 목록을 그대로 두고 한 시간 뒤에 다시 한다.
     * @return array{ok:int,failed:int,added:int}
     */
    public function refresh(float $until, bool $full = false): array
    {
        $out = ['ok' => 0, 'failed' => 0, 'added' => 0];
        foreach (self::LISTS as $id => [$co]) {
            if (microtime(true) >= $until) break;
            $row = "sing.l.$id"; $go = false; $all = false; $old = [];
            // 여러 요청이 함께 와도 한 목록은 한 번만: 먼저 한 시간을 맡아 둔다
            $this->change($row, function (array $r) use (&$go, &$all, &$old, $full) {
                $all = $full && ($r['full'] ?? 0) <= time(); $go = ($all || ($r['look'] ?? 0) <= time()) && ($r['hold'] ?? 0) <= time();
                $old = ($r['until'] ?? 0) > time() ? ($r['items'] ?? []) : [];
                return $go ? ['hold' => time() + 3600] + $r : $r;
            });
            if (!$go) continue;
            $whole = $all && $this->key !== '' ? $this->playlist($id) : null; $ids = $whole ?? $this->feed($id);
            if ($ids === null) { $out['failed']++; continue; }
            $ask = $all ? array_values(array_unique([...$ids, ...($whole === null ? array_map('strval', array_keys($old)) : [])])) : array_values(array_filter($ids, fn ($v) => !isset($old[$v])));
            $got = []; $lost = 0;
            foreach (array_chunk(array_slice($ask, 0, self::MAX), self::PART) as $part) {
                if (microtime(true) >= $until) { $lost = PHP_INT_MAX; break; }
                foreach ($this->titles($co, $part) as $v => $t) if ($t === null) { $lost++; if (isset($old[$v])) $got[$v] = $old[$v]; } else $got[$v] = $t;
            }
            $new = $all ? $got : array_slice($got + $old, 0, self::MAX, true);
            if ($lost > max(2, count($ask) / 5) || ($all && !self::enough($new, $old))) { $out['failed']++; continue; }
            $this->change($row, function (array $r) use ($new, $all, $whole) {
                $r = ['items' => $new, 'look' => time() + self::NEWS, 'hold' => 0, 'at' => time()] + $r;
                if ($all) $r = ['until' => time() + 4 * self::KEEP, 'full' => time() + self::KEEP] + ($whole === null ? [] : ['fresh' => time() + self::KEEP]) + $r;
                if (($r['until'] ?? 0) <= time()) $r['until'] = time() + 4 * self::KEEP; return $r;
            });
            $out['ok']++; $out['added'] += count(array_filter($new, fn ($t, $v) => $t !== '' && !isset($old[$v]), ARRAY_FILTER_USE_BOTH));
        }
        if ($full) $this->recheck($until);
        return $out;
    }

    /** 회원이 더한 곡이 아직 있는지 7일마다. 지워졌거나 막힌 영상만 감춘다 */
    private function recheck(float $until): void
    {
        try { $rows = $this->db->all("SELECT video_id v FROM kg_sing_songs WHERE state='ok' AND checked_at < UTC_TIMESTAMP(3) - INTERVAL 7 DAY ORDER BY checked_at LIMIT 200"); } catch (\PDOException) { return; }
        foreach (array_chunk(array_column($rows, 'v'), self::PART) as $part) {
            if (microtime(true) >= $until) return;
            foreach ($this->ask($part) as $v => [$code]) if (in_array($code, [200, 400, 401, 403, 404], true)) $this->db->run("UPDATE kg_sing_songs SET state=?, checked_at=UTC_TIMESTAMP(3) WHERE video_id=? AND state='ok'", [$code === 200 ? 'ok' : 'gone', $v]);
        }
    }

    /** 새 목록으로 바꿔도 되는지: 비어 있지 않고, 있던 곡의 절반은 넘어야 한다 */
    private static function enough(array $new, array $old): bool
    {
        $n = fn (array $a) => count(array_filter($a, fn ($t) => $t !== '')); return $n($new) > 0 && $n($new) * 2 >= $n($old);
    }

    /** 유튜브가 누구에게나 공개하는 재생목록 소식(RSS)의 영상 번호. 답하지 않으면 null @return list<string>|null */
    private function feed(string $list): ?array
    {
        $url = 'https://www.youtube.com/feeds/videos.xml?playlist_id=' . rawurlencode($list); [$code, $raw] = $this->fetcher ? ($this->fetcher)($url) : $this->get($url);
        if ($code !== 200 || !is_string($raw) || !preg_match_all('#<yt:videoId>([\w-]{11})</yt:videoId>#', $raw, $m)) return null;
        return array_values(array_unique($m[1]));
    }

    /** 재생목록의 영상 번호 전부(공식 API playlistItems, 50개에 1점). 열쇠가 있을 때만 @return list<string>|null */
    private function playlist(string $list): ?array
    {
        $ids = []; $page = '';
        do {
            $url = 'https://www.googleapis.com/youtube/v3/playlistItems?' . http_build_query(['part' => 'contentDetails', 'maxResults' => 50, 'playlistId' => $list] + ($page === '' ? [] : ['pageToken' => $page]), '', '&', PHP_QUERY_RFC3986);
            [$code, $raw] = $this->fetcher ? ($this->fetcher)($url) : $this->get($url, ['X-Goog-Api-Key: ' . $this->key]); $d = is_string($raw) ? json_decode($raw, true) : $raw;
            if ($code !== 200 || !is_array($d['items'] ?? null)) return null;
            foreach ($d['items'] as $i) if (is_string($v = $i['contentDetails']['videoId'] ?? null) && preg_match('/^[\w-]{11}$/D', $v)) $ids[] = $v;
            $page = is_string($d['nextPageToken'] ?? null) ? $d['nextPageToken'] : '';
        } while ($page !== '' && count($ids) < self::MAX);
        return array_slice(array_values(array_unique($ids)), 0, self::MAX);
    }
    /** @return array{0:int,1:string} */
    private function get(string $url, array $head = []): array
    {
        $c = curl_init($url);
        curl_setopt_array($c, [CURLOPT_HTTPHEADER => $head, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 6, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_MAXFILESIZE => 1000000]);
        $raw = curl_exec($c); return [(int) curl_getinfo($c, CURLINFO_RESPONSE_CODE), (string) $raw];
    }

    /* ── 회원이 더하는 곡 ── */
    /** 찾는 노래가 없을 때: 유튜브 주소와 가수·곡명. 바로 보이지 않고 관리자가 확인한 뒤에 모두의 목록에 들어간다 */
    public function suggest(string $uid, array $b): array
    {
        $id = $b['id'] ?? ''; $t = self::clean($b['title'] ?? '', 80); $s = self::clean($b['singer'] ?? '', 60);
        if (!is_string($id) || !preg_match('/^[\w-]{11}$/D', $id)) throw ApiError::badRequest('SING_VIDEO', '유튜브 영상 주소를 확인해 주세요');
        if (self::flat($t) === '' || self::flat($s) === '' || preg_match('#https?:|www\.#i', "$t $s")) throw ApiError::badRequest('SING_NAME', '가수와 노래 이름을 적어 주세요');
        if ((int) $this->db->one('SELECT COUNT(*) n FROM kg_sing_songs WHERE user_id=? AND created_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY', [$uid])['n'] >= 10) throw ApiError::conflict('SING_MANY', '하루에 10곡까지 신청할 수 있어요');
        $was = $this->db->one('SELECT state FROM kg_sing_songs WHERE video_id=?', [$id])['state'] ?? '';
        if ($was !== '' && $was !== 'gone') throw ApiError::conflict('SING_DUP', ['wait' => '이미 신청되어 확인을 기다리는 곡이에요', 'ok' => '이미 노래 목록에 있는 곡이에요', 'no' => '확인했지만 목록에 넣지 않기로 한 영상이에요'][$was]);
        if ($this->has($id, $t, $s)) throw ApiError::conflict('SING_DUP', '이미 노래 목록에 있는 곡이에요');
        [$code, $d] = $this->ask([$id])[$id];
        if ($code !== 200) throw in_array($code, [400, 401, 403, 404], true) ? ApiError::badRequest('SING_BLOCKED', '앱 안에서 틀 수 없는 영상이에요. 다른 반주를 골라 주세요') : new ApiError(503, 'SING_LATER', '유튜브가 잠깐 답하지 않아요. 조금 뒤에 다시 해 주세요');
        $co = self::coOf($d); if (in_array($co, self::BLOCKED, true)) throw ApiError::badRequest('SING_BLOCKED', '태진 노래방 영상은 다른 앱에서 나오지 않게 막혀 있어요. 다른 회사 반주를 골라 주세요');
        $this->db->run("INSERT INTO kg_sing_songs(video_id,user_id,title,singer,co) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE title=IF(state='gone',VALUES(title),title), singer=IF(state='gone',VALUES(singer),singer), user_id=IF(state='gone',VALUES(user_id),user_id), state=IF(state='gone','wait',state)", [$id, $uid, $t, $s, $co]);
        return ['ok' => true];
    }
    /** 관리자 화면: 기다리는 곡과 넣은 곡, 회사별 곡 수와 마지막 갱신 */
    public function admin(): array
    {
        $lists = [];
        foreach (self::LISTS as $id => [$co, $kind]) { $r = $this->read("sing.l.$id"); $lists[] = ['co' => $co, 'kind' => $kind, 'n' => ($r['until'] ?? 0) > time() ? count(array_filter($r['items'] ?? [])) : 0, 'at' => (int) ($r['at'] ?? 0)]; }
        $of = fn (string $w, string $o, int $n) => $this->db->all("SELECT video_id id, title, singer, co, state, DATE_FORMAT(created_at,'%Y-%m-%d %H:%i:%s') createdAt FROM kg_sing_songs WHERE $w ORDER BY $o LIMIT $n");
        return ['wait' => $of("state='wait'", 'created_at', 100), 'done' => $of("state<>'wait'", 'checked_at DESC', 100), 'lists' => $lists, 'key' => $this->key !== ''];
    }
    /** 관리자가 넣기(ok)·넣지 않기·빼기. 가수와 곡명은 고쳐서 넣을 수 있다 */
    public function decide(array $b): array
    {
        $id = is_string($b['id'] ?? null) ? $b['id'] : ''; $ok = $b['ok'] ?? null; $x = $this->db->one('SELECT * FROM kg_sing_songs WHERE video_id=? FOR UPDATE', [$id]);
        if (!$x || !is_bool($ok)) throw ApiError::notFound('없는 신청이에요');
        $t = self::clean($b['title'] ?? $x['title'], 80); $s = self::clean($b['singer'] ?? $x['singer'], 60);
        if ($t === '' || $s === '') throw ApiError::badRequest('SING_NAME', '가수와 노래 이름을 적어 주세요');
        if ($ok && $this->has($id, $t, $s)) throw ApiError::conflict('SING_DUP', '이미 노래 목록에 있는 곡이에요');
        $this->db->run('UPDATE kg_sing_songs SET state=?, title=?, singer=?, checked_at=UTC_TIMESTAMP(3) WHERE video_id=?', [$ok ? 'ok' : 'no', $t, $s, $id]);
        return ['ok' => true, 'id' => $id, 'state' => $ok ? 'ok' : 'no'];
    }
    /** 같은 영상이나 같은 가수·곡명이 앱에서 틀 수 있는 목록에 이미 있는지 */
    private function has(string $id, string $t, string $s): bool
    {
        $me = [self::flat($t), self::flat($s)]; sort($me);
        foreach (self::LISTS as $l => [$co]) {
            if (in_array($co, self::BLOCKED, true)) continue; $r = $this->read("sing.l.$l"); if (($r['until'] ?? 0) <= time()) continue;
            foreach ($r['items'] ?? [] as $v => $name) if ($name !== '' && ((string) $v === $id || self::pair($name) === $me)) return true;
        }
        foreach ($this->db->all("SELECT title, singer FROM kg_sing_songs WHERE state='ok' AND video_id<>?", [$id]) as $x) { $p = [self::flat($x['title']), self::flat($x['singer'])]; sort($p); if ($p === $me) return true; }
        return false;
    }
    /** 회사마다 '제목 - 가수'와 '가수 - 제목'이 섞여 있어 순서 없이 견준다 @return list<string> */
    private static function pair(string $name): array
    {
        $n = preg_replace(['/^\s*(\[[^\]]*\]\s*)+/u', '#\s*(\(KY\.?\s*\d+\)|\s/\s|노래방\(|\bkaraoke\b|\[?악보 ?버전).*$#iu'], '', $name) ?? '';
        $p = array_map([self::class, 'flat'], preg_split('/\s+-\s+/u', $n, 2) ?: []); sort($p); return $p;
    }
    private static function flat(string $v): string { return mb_strtolower(preg_replace('/\([^)]*\)|[^\p{L}\p{N}]+/u', '', $v) ?? ''); }
    private static function coOf(mixed $d): string { $a = is_array($d) ? rawurldecode(basename((string) ($d['author_url'] ?? ''))) : ''; foreach (self::COS as $co => $h) if (strcasecmp($a, $h) === 0) return $co; return ''; }

    /** @param list<string> $ids @return array<string,array{0:int,1:mixed}> 영상 번호 => [답, 제목과 채널] (유튜브 oEmbed, 열쇠가 필요 없다) */
    private function ask(array $ids): array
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
        return $ans;
    }
    /** @return array<string,?string> 영상 번호 => 제목. 그 회사 공식 영상이 아니거나 앱에서 못 틀면 '', 유튜브가 답하지 않으면 null */
    private function titles(string $co, array $ids): array
    {
        $out = [];
        foreach ($this->ask($ids) as $id => [$code, $d]) { $t = $code === 200 && self::coOf($d) === $co ? self::clean($d['title'] ?? '', 200) : ''; $out[$id] = in_array($code, [200, 400, 401, 403, 404], true) ? (preg_match(self::SKIP, $t) ? '' : $t) : null; }
        return $out;
    }
    /** 한 줄을 잠그고 고친다 */
    private function change(string $row, callable $fn): void
    {
        $this->db->tx(function () use ($row, $fn) {
            $this->db->run("INSERT IGNORE INTO kg_app_config(config_key,config_value,policy_version) VALUES(?,'{}','sing')", [$row]);
            $r = json_decode((string) ($this->db->one('SELECT config_value FROM kg_app_config WHERE config_key=? FOR UPDATE', [$row])['config_value'] ?? '{}'), true) ?: [];
            $n = $fn($r); if ($n !== $r) $this->write($row, $n);
        });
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
