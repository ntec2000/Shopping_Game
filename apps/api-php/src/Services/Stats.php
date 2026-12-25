<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 통계(스위치 stats). 앱이 '봤음·눌렀음'을 알리면 하루에 한 사람 한 번만 세고 합계만 남긴다.
 * - 누가 봤는지는 저장하지 않는다. 중복 확인 값은 날(성별 등은 달)마다 바뀌는 소금으로 만들고, 소금과 함께 지운다.
 * - 주인과 직원이 본 것은 세지 않는다. 보기 권한은 언제나 여기서 확인한다.
 * - 성별·나이대·지역은 동의한 회원 것만, 끝난 달만 보인다. 날마다 달라지는 수를 보이면 새로 온 한 사람의 정보가 드러난다. 10명 미만 칸은 숨긴다.
 * - 톡방 대화는 받지 않는다. 단톡방 통계는 방장 기기에서만 계산한다.
 */
final class Stats
{
    public const MIN = 10;
    private const PER_DAY = 400, PER_SCOPE = 30; // 한 사람이 하루에 남길 수 있는 기록: 모두 합쳐, 한 가게(광고·스토리·게시판)에서
    private const DAY = 86_400_000, YEAR = 365 * self::DAY;
    /** 앱이 보낼 수 있는 것: 종류 => 한 일 */
    private const SEEN = ['app' => ['view'], 'shop' => ['view', 'item', 'talk'], 'tshop' => ['view', 'item', 'talk'], 'ad' => ['show', 'click'], 'story' => ['view', 'read', 'share'], 'board' => ['view', 'read']];
    private const MAIN = ['app' => 'view', 'shop' => 'view', 'tshop' => 'view', 'ad' => 'show', 'story' => 'view', 'board' => 'view'];
    private const SRC = ['home', 'search', 'chat', 'feed', 'story', 'map', 'qr', 'share', 'ad', 'board', 'mall'];
    /** 맞춤 광고 관심사(고정 목록). 민감한 정보는 넣지 않는다 */
    public const INTERESTS = ['food', 'style', 'sports', 'travel', 'tech', 'home', 'pets', 'money'];
    public const REGIONS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주', '해외'];

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Mall $mall, private readonly ?TalkRelay $relay = null) {}

    private static function sc(string $kind, string $scope): string { return substr(hash('sha256', "$kind|$scope", true), 0, 16); }

    /** 운영자 배너의 노출·누름 합계(관리자 목록과 전체 노출 제한에만 쓴다) @return array{show:int,click:int} */
    public static function adCount(Db $db, string $id): array
    {
        $n = array_column($db->all("SELECT what, SUM(n) n FROM kg_stat_n WHERE sc = ? AND what IN ('show','click') GROUP BY what", [self::sc('ad', "b-$id")]), 'n', 'what');
        return ['show' => (int) ($n['show'] ?? 0), 'click' => (int) ($n['click'] ?? 0)];
    }

    /* ── 세기 ── */

    /** POST /v1/stats/seen {items:[{k,s,w,t?,f?}]} */
    public function seen(string $uid, array $b): array
    {
        ContextCards::only($b, ['items']);
        $items = $b['items'] ?? null;
        if (!is_array($items) || !array_is_list($items) || !$items || count($items) > 30) throw self::bad();
        $todo = [];
        foreach ($items as $i) {
            if (!is_array($i)) throw self::bad();
            ContextCards::only($i, ['k', 's', 'w', 't', 'f']);
            $k = $i['k'] ?? null; $s = $i['s'] ?? null; $w = $i['w'] ?? null; $t = $i['t'] ?? ''; $f = $i['f'] ?? '';
            if (!is_string($k) || !isset(self::SEEN[$k]) || !in_array($w, self::SEEN[$k], true) || !is_string($s) || strlen($s) > 255 || ($k === 'app') !== ($s === '')
                || !is_string($t) || !preg_match('~^[A-Za-z0-9$_:./+=-]{0,64}$~D', $t) || in_array($w, ['item', 'read'], true) !== ($t !== '') || ($w === 'read' && $t[0] !== '$') || !in_array($f, ['', ...self::SRC], true)) throw self::bad();
            $todo[] = [$k, $s, $w, $t, $f];
        }
        usort($todo, fn ($a, $b) => [$a[0], $a[1], $a[2] !== 'view', $a[2], $a[3], $a[4]] <=> [$b[0], $b[1], $b[2] !== 'view', $b[2], $b[3], $b[4]]); // 여러 기기가 같은 순서로 잠그게. 같은 곳은 보기를 먼저 세야 '들어온 길'이 보기의 것으로 남는다
        return $this->db->tx(function () use ($uid, $todo) {
            $day = Db::kstDay($this->db->nowMs());
            $who = $this->who($day, $uid);
            foreach ($todo as [$k, $s, $w, $t, $f]) {
                if (!$this->countable($uid, $k, $s)) continue;
                if ($k === 'shop' && $w === 'item' && !$this->db->one("SELECT 1 FROM kg_mall_items WHERE id = ? AND shop_id = ? AND status = 'open'", [$t, $s])) continue; // 없는 상품은 세지 않는다
                // 부풀리기 막기: 톡 가게 상품과 글은 톡 서버에만 있어 여기서 확인할 수 없으므로 수로도 막는다
                $n = $this->db->one('SELECT COUNT(*) n, COALESCE(SUM(LEFT(k, 8) = ?), 0) here FROM kg_stat_seen WHERE span = ? AND who = ?', [self::scopeKey($k, $s), $day, $who]);
                if ((int) $n['n'] >= self::PER_DAY || (int) $n['here'] >= self::PER_SCOPE) continue;
                if (in_array($w, ['item', 'read'], true)) $this->hit($uid, $k, $s, 'view', '', $f);
                $this->hit($uid, $k, $s, $w, $t, $f);
                if ($w === 'talk') $this->convert($uid, $k, $s, 'talk');
            }
            return ['ok' => true];
        });
    }

    private static function bad(): ApiError { return ApiError::badRequest('BAD_STATS', '통계 값을 확인해 주세요'); }

    /** 있는 가게·광고·스토리·게시판인지, 내 것이 아닌지 */
    private function countable(string $uid, string $kind, string $scope): bool
    {
        if ($kind === 'app') return true;
        if ($kind === 'shop') return $this->guest($uid, $this->db->one("SELECT owner_id, data FROM kg_mall_shops WHERE id = ? AND status = 'APPROVED'", [$scope]));
        if ($kind === 'ad' && preg_match('/^b-([\w-]{1,40})$/D', $scope, $m)) return (bool) $this->db->one('SELECT 1 FROM kg_ads WHERE id = ? AND active = 1 AND (starts_at IS NULL OR starts_at <= NOW()) AND (ends_at IS NULL OR ends_at > NOW())', [$m[1]]); // 운영자 배너: 지금 나가는 것만
        if ($kind === 'ad') return $this->guest($uid, $this->adShop($scope, true)); // 끝난 광고는 세지 않는다
        $owner = match ($kind) {
            'tshop' => $this->db->one("SELECT owner_id o FROM kg_talk_shops WHERE id = ? AND room <> CONCAT('closed-', id)", [$scope]),
            'story' => $this->db->one('SELECT user_id o FROM kg_matrix_accounts WHERE matrix_user_id = ?', [$scope]),
            default => $this->db->one('SELECT owner_id o FROM kg_stat_rooms WHERE room = ?', [$scope]),
        };
        return $owner !== null && $owner['o'] !== $uid;
    }
    private function guest(string $uid, ?array $shop): bool
    {
        if (!$shop || $shop['owner_id'] === $uid) return false;
        $staff = json_decode((string) $shop['data'], true)['staff'] ?? [];
        return !$staff || !in_array($this->mx($uid), $staff, true);
    }
    private function mx(string $uid): string { return $this->db->one('SELECT matrix_user_id m FROM kg_matrix_accounts WHERE user_id = ?', [$uid])['m'] ?? throw new ApiError(401, 'MATRIX_LINK_REQUIRED', '톡 계정으로 로그인해 주세요'); }

    private function hit(string $uid, string $kind, string $scope, string $what, string $target = '', string $src = ''): bool
    {
        $now = $this->db->nowMs(); $day = Db::kstDay($now); $sc = self::sc($kind, $scope);
        if (!$this->first($day, $uid, self::key($kind, $scope, "$what|$target"))) return false;
        $this->db->run('INSERT INTO kg_stat_n (sc, what, day, hour, target, src, kind, n) VALUES (?, ?, ?, ?, ?, ?, ?, 1) ON DUPLICATE KEY UPDATE n = n + 1',
            [$sc, $what, $day, intdiv($now + 32_400_000, 3_600_000) % 24, $target, $src, $kind]);
        if ($target === '' && in_array($what, ['view', 'show', 'click'], true) && $kind !== 'app') $this->people($uid, $kind, $scope, $what, $day);
        return true;
    }

    private function people(string $uid, string $kind, string $scope, string $what, string $day): void
    {
        $p = $this->db->one('SELECT sex, born, region FROM kg_people WHERE uid = ? AND agreed_ms IS NOT NULL', [$uid]);
        if (!$p || !$this->first(substr($day, 0, 7), $uid, self::key($kind, $scope, $what))) return;
        foreach (['sex' => $p['sex'], 'age' => $p['born'] === null ? null : self::age((int) substr($day, 0, 4) - (int) $p['born']), 'region' => $p['region']] as $dim => $cell) {
            if ($cell !== null) $this->db->run('INSERT INTO kg_stat_who (sc, what, day, dim, cell, n) VALUES (?, ?, ?, ?, ?, 1) ON DUPLICATE KEY UPDATE n = n + 1', [self::sc($kind, $scope), $what, $day, $dim, $cell]);
        }
    }
    public static function age(int $years): string { return $years >= 60 ? '60+' : ($years < 20 ? '10' : (string) (intdiv($years, 10) * 10)); }

    /** 오늘 처음이면 참(광고 대상 사람 수 세기). 날마다 바뀌는 소금 값만 남고 이틀 안에 지워진다 */
    public function firstToday(string $uid, string $what): bool { return $this->first(Db::kstDay($this->db->nowMs()), $uid, self::adt($what)); }
    private static function adt(string $what): string { return substr(hash('sha256', "adt|$what", true), 0, 16); }
    private function first(string $span, string $uid, string $key): bool
    {
        return $this->db->run('INSERT IGNORE INTO kg_stat_seen (span, who, k) VALUES (?, ?, ?)', [$span, $this->who($span, $uid), $key])->rowCount() === 1;
    }
    /** 앞 8바이트는 자리, 뒤 8바이트는 한 일. 한 자리에서 한 일의 수를 셀 수 있게 나눈다 */
    private static function key(string $kind, string $scope, string $did): string { return self::scopeKey($kind, $scope) . substr(hash('sha256', "$kind|$scope|$did", true), 0, 8); }
    private static function scopeKey(string $kind, string $scope): string { return substr(self::sc($kind, $scope), 0, 8); }
    private function who(string $span, string $uid): string { return substr(hash_hmac('sha256', $uid, $this->salt($span) ?? $this->newSalt($span), true), 0, 16); }
    /** @var array<string,string> */
    private array $salts = [];
    private function salt(string $span): ?string { return $this->salts[$span] ??= $this->db->one('SELECT salt FROM kg_stat_salt WHERE span = ?', [$span])['salt'] ?? null; }
    private function newSalt(string $span): string
    {
        $this->db->run('INSERT IGNORE INTO kg_stat_salt (span, salt) VALUES (?, ?)', [$span, random_bytes(32)]);
        return $this->salts[$span] = $this->db->one('SELECT salt FROM kg_stat_salt WHERE span = ? LOCK IN SHARE MODE', [$span])['salt'];
    }
    /** 하루 한 번, 스위치와 상관없이(App이 요청마다 부른다): 어제보다 오래된 날 소금과 확인 값, 지난달 것, 400일 넘은 합계, 1년 지난 생일 바꾼 때를 지운다 */
    public static function sweep(Db $db): bool
    {
        $now = $db->nowMs(); $today = Db::kstDay($now);
        if (($db->one('SELECT day FROM kg_stat_sweep WHERE id = 1')['day'] ?? $today) >= $today) return false;
        return $db->tx(function () use ($db, $now, $today) {
            if (!$db->run('UPDATE kg_stat_sweep SET day = ? WHERE id = 1 AND day < ?', [$today, $today])->rowCount()) return false; // 다른 요청이 먼저 했다
            foreach (['kg_stat_seen', 'kg_stat_salt'] as $t) $db->run("DELETE FROM $t WHERE (LENGTH(span) = 7 AND span < ?) OR (LENGTH(span) = 10 AND span < ?)", [substr($today, 0, 7), Db::kstDay($now - self::DAY)]);
            foreach (['kg_stat_n', 'kg_stat_who'] as $t) $db->run("DELETE FROM $t WHERE day < ?", [Db::kstDay($now - 400 * self::DAY)]);
            $db->run('UPDATE kg_people SET bday_set_ms = NULL WHERE bday IS NULL AND bday_set_ms < ?', [$now - self::YEAR]);
            $db->run('DELETE FROM kg_people WHERE agreed_ms IS NULL AND bday_ms IS NULL AND bday_set_ms IS NULL');
            return true;
        });
    }

    /** 서버가 확인한 문의·주문·할인권 받기. 통계 때문에 본래 일이 실패하지 않게 한다 */
    public function did(string $uid, string $kind, string $scope, string $what): void
    {
        if (!$this->cfg->get('features.stats')) return;
        try {
            if ($what === 'coupon' && $this->countable($uid, $kind, $scope)) $this->hit($uid, $kind, $scope, 'coupon');
            $this->convert($uid, $kind, $scope, $what);
        } catch (\Throwable $e) {
            if (Db::busy($e)) throw $e; // 거래가 이미 되돌려졌으니 통째로 다시 한다
            error_log('[kg-api] stats ' . get_class($e));
        }
    }

    /** 광고를 누른 날과 다음 날 안에 그 가게에서 한 일은 광고 결과로도 센다 */
    private function convert(string $uid, string $kind, string $scope, string $what): void
    {
        $owner = $this->db->one($kind === 'tshop' ? 'SELECT owner_id o FROM kg_talk_shops WHERE id = ?' : 'SELECT owner_id o FROM kg_mall_shops WHERE id = ?', [$scope])['o'] ?? null;
        if ($owner === null || $owner === $uid) return;
        $now = $this->db->nowMs(); $spans = array_filter([Db::kstDay($now), Db::kstDay($now - self::DAY)], fn ($s) => $this->salt($s) !== null);
        foreach ($this->ads($owner) as $ad) {
            if ($ad['targeted']) continue; // 대상 광고는 문의·주문을 이어 세지 않는다(맞춰 보면 손님의 성별·나이대·지역이 드러난다)
            foreach ($spans as $s) {
                if (!$this->db->one('SELECT 1 FROM kg_stat_seen WHERE span = ? AND who = ? AND k = ?', [$s, $this->who($s, $uid), self::key('ad', $ad['id'], 'click|')])) continue;
                $this->hit($uid, 'ad', $ad['id'], $what);
                break;
            }
        }
    }

    /* ── 광고: 새 광고 표가 생기면 이 두 곳에만 더한다 ── */

    /** 이 사장님의 광고 @return list<array{id:string,title:string,state:string}> */
    private function ads(string $owner): array
    {
        $shop = $this->db->one('SELECT id FROM kg_mall_shops WHERE owner_id = ?', [$owner])['id'] ?? null;
        if ($shop === null) return [];
        return [
            ...array_map(fn ($r) => ['id' => 'c-' . substr($r['id'], 0, 30), 'title' => $r['title'], 'state' => $r['state'], 'targeted' => false], $this->db->all("SELECT id, title, state FROM kg_campaigns WHERE shop = ? AND state IN ('active','paused') ORDER BY id LIMIT 100", [$shop])),
            ...array_map(fn ($r) => ['id' => 'slot-' . $r['id'], 'title' => $r['title'], 'state' => $r['day'], 'targeted' => $r['state'] === 'targeted'], $this->db->all("SELECT id, title, day, state FROM kg_ad_slots WHERE shop_id = ? AND state IN ('approved','targeted') ORDER BY day DESC LIMIT 60", [$shop])),
        ];
    }
    /** 광고 번호로 그 가게(owner_id, data). $live면 지금 나가는 광고만 */
    private function adShop(string $ad, bool $live = false): ?array
    {
        if (preg_match('/^c-([a-f0-9]{30})$/D', $ad, $m)) return $this->db->one("SELECT s.owner_id, s.data FROM kg_campaigns c JOIN kg_mall_shops s ON s.id = c.shop AND s.status = 'APPROVED' WHERE c.id LIKE ?" . ($live ? " AND c.state = 'active'" : '') . ' LIMIT 1', [$m[1] . '%']);
        if (preg_match('/^slot-([a-f0-9]{32})$/D', $ad, $m)) return $this->db->one("SELECT s.owner_id, s.data FROM kg_ad_slots a JOIN kg_mall_shops s ON s.id = a.shop_id AND s.status = 'APPROVED' WHERE a.id = ? AND a.state IN ('approved','targeted')" . ($live ? ' AND a.day = ?' : ''), $live ? [$m[1], Db::kstDay($this->db->nowMs())] : [$m[1]]);
        return null;
    }

    /* ── 보기 ── */

    /** GET /v1/stats/board-reads?room= 게시판 글마다 읽은 수의 합계(누가 읽었는지는 없다). 통계를 켜지 않은 게시판은 빈 값 */
    public function boardReads(array $q): array
    {
        $room = $q['room'] ?? ''; if (!is_string($room) || !preg_match('/^![^\s]{1,250}$/D', $room)) throw self::bad();
        $rows = $this->db->all("SELECT target, SUM(n) n FROM kg_stat_n WHERE sc = ? AND what = 'read' AND target <> '' GROUP BY target ORDER BY MAX(day) DESC, target LIMIT 500", [self::sc('board', $room)]);
        return ['reads' => (object) array_map('intval', array_column($rows, 'n', 'target'))];
    }

    /** GET /v1/stats?kind=&scope=&days= */
    public function report(string $uid, array $q): array
    {
        $kind = $q['kind'] ?? ''; $scope = $q['scope'] ?? ''; $days = (int) ($q['days'] ?? 28);
        if (!is_string($kind) || !is_string($scope) || strlen($scope) > 255 || !in_array($days, [7, 28, 90], true)) throw self::bad();
        $scope = $this->allow($uid, $kind, $scope);
        $now = $this->db->nowMs(); $to = Db::kstDay($now); $mid = self::back($to, $days); $from = self::back($to, $days * 2);
        $rows = $kind === 'admin' ? $this->adminRows($from, $to) : $this->rows($kind, $scope, $from, $to);
        $dates = []; for ($d = $mid; $d < $to; $d = self::back($d, -1)) $dates[] = $d;
        $out = ['kind' => $kind, 'scope' => $scope, 'days' => $days, 'from' => $mid, 'to' => self::back($to, 1), 'now' => $now];
        foreach ($rows as $key => $byDay) {
            $daily = array_map(fn ($d) => (int) ($byDay[$d] ?? 0), $dates);
            $out['metrics'][] = ['key' => $key, 'total' => array_sum($daily), 'before' => array_sum(array_filter($byDay, fn ($d) => $d < $mid, ARRAY_FILTER_USE_KEY)), 'daily' => $daily];
        }
        [$where, $args, $main] = $kind === 'admin' ? ["kind = 'app'", [], 'view'] : ['sc = ?', [self::sc($kind, $scope)], self::MAIN[$kind]];
        $out['hours'] = $this->hours($where, $args, $main, $now);
        $out['busy'] = $this->busy($where, $args, $main, $to);
        $out['src'] = array_map(fn ($r) => ['src' => $r['src'], 'n' => (int) $r['n']], $this->db->all("SELECT src, SUM(n) n FROM kg_stat_n WHERE $where AND what = ? AND day >= ? AND day < ? GROUP BY src ORDER BY n DESC", [...$args, $main, $mid, $to]));
        if ($kind === 'admin') return $out + ['ads' => [], 'top' => [], 'people' => null];
        $top = $this->db->all("SELECT target, SUM(n) n FROM kg_stat_n WHERE $where AND what IN ('item','read') AND day >= ? AND day < ? GROUP BY target ORDER BY n DESC, target LIMIT 10", [...$args, $mid, $to]);
        $names = $kind === 'shop' && $top ? array_column($this->db->all("SELECT id, JSON_UNQUOTE(JSON_EXTRACT(data, '$.name')) name FROM kg_mall_items WHERE shop_id = ? AND id IN (" . implode(',', array_fill(0, count($top), '?')) . ')', [$scope, ...array_column($top, 'target')]), 'name', 'id') : [];
        $out['top'] = array_map(fn ($r) => ['id' => $r['target'], 'title' => $names[$r['target']] ?? null, 'n' => (int) $r['n']], $top);
        $out['people'] = $this->demo($kind, $scope, $to);
        if ($kind === 'shop') $out += ['ads' => $this->adList($uid, $mid, $to), 'regular' => $this->regular($scope, $now)];
        return $out;
    }

    private static function back(string $day, int $n): string { return gmdate('Y-m-d', strtotime("$day 00:00:00 UTC") - $n * 86400); }

    /** 권한 확인. 돌려주는 값이 실제로 읽을 자리다 */
    private function allow(string $uid, string $kind, string $scope): string
    {
        $me = $this->mx($uid);
        switch ($kind) {
            case 'admin': $this->mall->admin($uid); return '';
            case 'story': return $me; // 언제나 내 스토리만
            case 'shop': return $this->db->one("SELECT id FROM kg_mall_shops WHERE owner_id = ? AND status <> 'REJECTED'", [$uid])['id'] ?? throw ApiError::notFound('내 가게가 아직 없어요');
            case 'tshop': if (!$this->db->one("SELECT 1 FROM kg_talk_shops WHERE id = ? AND owner_id = ? AND room <> CONCAT('closed-', id)", [$scope, $uid])) throw ApiError::notFound(); return $scope;
            case 'ad': if (($this->adShop($scope)['owner_id'] ?? null) !== $uid) throw ApiError::notFound();
                if (preg_match('/^slot-([a-f0-9]{32})$/D', $scope, $m) && $this->db->one("SELECT 1 FROM kg_ad_slots WHERE id = ? AND state = 'targeted'", [$m[1]])) throw ApiError::notFound('대상을 고른 광고는 끝난 뒤 내 광고 목록에서 어림수로 보여요');
                return $scope;
            case 'board': $this->board($uid, $me, $scope); return $scope;
        }
        throw self::bad();
    }

    /** 지금 방장인지 열 때마다 톡 서버에 묻는다(방장이 바뀔 수 있다). 처음 연 때부터 센다 */
    private function board(string $uid, string $me, string $room): void
    {
        if (!($this->relay ?? new TalkRelay('', ''))->boardOwner($room, $me)) throw ApiError::notFound();
        $this->db->run('INSERT INTO kg_stat_rooms (room, owner_id, since_ms) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE owner_id = VALUES(owner_id)', [$room, $uid, $this->db->nowMs()]);
    }

    /** @return array<string,array<string,int>> 이름 => 날 => 수 */
    private function rows(string $kind, string $scope, string $from, string $to): array
    {
        $keys = ['shop' => ['view', 'item', 'talk', 'coupon'], 'tshop' => ['view', 'item', 'talk', 'coupon'], 'ad' => ['show', 'click', 'talk', 'ask', 'order', 'book', 'coupon'], 'story' => ['view', 'read', 'share'], 'board' => ['view', 'read']][$kind];
        $out = array_fill_keys($keys, []);
        foreach ($this->db->all('SELECT what, day, SUM(n) n FROM kg_stat_n WHERE sc = ? AND day >= ? AND day < ? GROUP BY what, day', [self::sc($kind, $scope), $from, $to]) as $r) if (isset($out[$r['what']])) $out[$r['what']][$r['day']] = (int) $r['n'];
        $a = Db::msToDt((strtotime("$from UTC") - 32400) * 1000); $z = Db::msToDt((strtotime("$to UTC") - 32400) * 1000);
        if ($kind === 'shop') {
            $out['ask'] = $this->byDay('SELECT DATE(a.created_at + INTERVAL 9 HOUR) d, COUNT(*) n FROM kg_mall_asks a JOIN kg_mall_items i ON i.id = a.item_id WHERE i.shop_id = ? AND a.created_at >= ? AND a.created_at < ? GROUP BY d', [$scope, $a, $z]);
            $sql = "FROM kg_mall_orders WHERE shop_id = ? AND status <> 'canceled' AND created_at >= ? AND created_at < ?";
            $out['order'] = $this->byDay("SELECT DATE(created_at + INTERVAL 9 HOUR) d, COUNT(*) n $sql GROUP BY d", [$scope, $a, $z]);
            $out['used'] = $this->byDay("SELECT DATE(created_at + INTERVAL 9 HOUR) d, COUNT(*) n $sql AND off > 0 GROUP BY d", [$scope, $a, $z]);
        }
        if ($kind === 'tshop') foreach (['order' => "NOT IN ('visit','trip')", 'book' => "IN ('visit','trip')"] as $k => $in) {
            $out[$k] = [];
            foreach ($this->db->all("SELECT FLOOR((created_ms + 32400000) / 86400000) d, COUNT(*) n FROM kg_shop_orders WHERE shop_id = ? AND channel $in AND state NOT IN ('canceled','rejected') AND created_ms >= ? AND created_ms < ? GROUP BY d", [$scope, Db::dtToMs($a), Db::dtToMs($z)]) as $r) $out[$k][gmdate('Y-m-d', (int) $r['d'] * 86400)] = (int) $r['n'];
        }
        return $out;
    }
    private function byDay(string $sql, array $args): array { return array_map('intval', array_column($this->db->all($sql, $args), 'n', 'd')); }

    private function adminRows(string $from, string $to): array
    {
        $a = Db::msToDt((strtotime("$from UTC") - 32400) * 1000); $z = Db::msToDt((strtotime("$to UTC") - 32400) * 1000);
        $n = fn (string $kind, string $what) => $this->byDay('SELECT day d, SUM(n) n FROM kg_stat_n WHERE kind = ? AND what = ? AND day >= ? AND day < ? GROUP BY day', [$kind, $what, $from, $to]);
        $p = fn (string $sum, string $cond) => $this->byDay("SELECT DATE(created_at + INTERVAL 9 HOUR) d, SUM($sum) n FROM kg_reward_ledger WHERE created_at >= ? AND created_at < ? AND $cond AND source_key NOT LIKE 'merge:%' GROUP BY d", [$a, $z]);
        $out = ['join' => $this->byDay('SELECT DATE(a.created_at + INTERVAL 9 HOUR) d, COUNT(*) n FROM kg_accounts a WHERE a.token_version > 0 AND a.created_at >= ? AND a.created_at < ? AND EXISTS (SELECT 1 FROM kg_matrix_accounts x WHERE x.user_id = a.user_id) GROUP BY d', [$a, $z]),
            'active' => $n('app', 'view'), 'show' => $n('ad', 'show'), 'click' => $n('ad', 'click'), 'earned' => $p('amount', 'amount > 0'), 'spent' => $p('-amount', 'amount < 0'),
            'order' => $this->byDay("SELECT DATE(created_at + INTERVAL 9 HOUR) d, COUNT(*) n FROM kg_mall_orders WHERE status <> 'canceled' AND created_at >= ? AND created_at < ? GROUP BY d", [$a, $z]), 'member' => []];
        foreach ($this->db->all("SELECT FLOOR((paid_ms + 32400000) / 86400000) d, COUNT(*) n FROM kg_pay_orders WHERE kind = 'membership' AND paid_ms >= ? AND paid_ms < ? GROUP BY d", [Db::dtToMs($a), Db::dtToMs($z)]) as $r) $out['member'][gmdate('Y-m-d', (int) $r['d'] * 86400)] = (int) $r['n'];
        return $out;
    }

    /** 지금부터 48시간 전까지 한 시간씩 */
    private function hours(string $where, array $args, string $what, int $now): array
    {
        $h = intdiv($now + 32_400_000, 3_600_000); $out = array_fill(0, 48, 0);
        foreach ($this->db->all("SELECT day, hour, SUM(n) n FROM kg_stat_n WHERE $where AND what = ? AND day >= ? GROUP BY day, hour", [...$args, $what, Db::kstDay($now - 2 * self::DAY)]) as $r) {
            $i = intdiv(strtotime($r['day'] . ' UTC'), 3600) + (int) $r['hour'] - $h + 47;
            if ($i >= 0 && $i < 48) $out[$i] = (int) $r['n'];
        }
        return $out;
    }
    /** 지난 28일의 요일(월=0)·시간별 합계 */
    private function busy(string $where, array $args, string $what, string $to): array
    {
        $grid = array_fill(0, 7, array_fill(0, 24, 0)); $days = [];
        foreach ($this->db->all("SELECT day, hour, SUM(n) n FROM kg_stat_n WHERE $where AND what = ? AND day >= ? AND day < ? GROUP BY day, hour", [...$args, $what, self::back($to, 28), $to]) as $r) {
            $grid[(int) gmdate('N', strtotime($r['day'] . ' UTC')) - 1][(int) $r['hour']] += (int) $r['n']; $days[$r['day']] = 1;
        }
        return ['grid' => $grid, 'days' => count($days), 'total' => array_sum(array_map('array_sum', $grid))];
    }

    /** 끝난 지난달만. 이번 달 수를 보이면 하루 사이 늘어난 칸을 견줘 새로 온 사람을 알아낼 수 있다 */
    private function demo(string $kind, string $scope, string $to): array
    {
        $first = substr($to, 0, 7) . '-01'; $last = substr(self::back($first, 1), 0, 7) . '-01';
        $out = ['month' => substr($last, 0, 7), 'min' => self::MIN, 'groups' => []];
        foreach ($kind === 'ad' ? ['show', 'click'] : ['view'] as $w) {
            $n = ['sex' => [], 'age' => [], 'region' => []];
            foreach ($this->db->all('SELECT dim, cell, SUM(n) n FROM kg_stat_who WHERE sc = ? AND what = ? AND day >= ? AND day < ? GROUP BY dim, cell ORDER BY dim, cell', [self::sc($kind, $scope), $w, $last, $first]) as $r) $n[$r['dim']][$r['cell']] = (int) $r['n'];
            foreach ($n as $dim => $cells) $out['groups'][$w][$dim] = self::hide($cells);
        }
        return $out;
    }
    /** 10명 미만 칸을 숨긴다. 숨긴 칸이 하나뿐이거나 합이 10명 미만이면 다음으로 작은 칸도 숨겨 빼기로 알 수 없게 한다. 보이는 수도 5명 단위로 내린다 */
    public static function hide(array $cells): array
    {
        asort($cells); $hidden = array_filter($cells, fn ($n) => $n > 0 && $n < self::MIN); $show = array_filter($cells, fn ($n) => $n >= self::MIN);
        while ($hidden && $show && (count($hidden) < 2 || array_sum($hidden) < self::MIN)) { $k = array_key_first($show); $hidden[$k] = $show[$k]; unset($show[$k]); }
        ksort($show);
        return ['cells' => array_map(fn ($k, $n) => ['cell' => (string) $k, 'n' => intdiv($n, 5) * 5], array_keys($show), $show), 'hidden' => $hidden !== []];
    }

    /** 내 광고마다 보인 수·누른 수 */
    private function adList(string $uid, string $from, string $to): array
    {
        return array_map(function ($ad) use ($from, $to) {
            $n = array_column($this->db->all("SELECT what, SUM(n) n FROM kg_stat_n WHERE sc = ? AND what IN ('show','click') AND day >= ? AND day < ? GROUP BY what", [self::sc('ad', $ad['id']), $from, $to]), 'n', 'what');
            if (!$ad['targeted']) return $ad + ['show' => (int) ($n['show'] ?? 0), 'click' => (int) ($n['click'] ?? 0)];
            $end = $ad['state'] < $to; // 대상 광고: 끝난 뒤 어림수로만, 50 아래는 null(적음)
            return $ad + ['show' => $end ? AdSlots::rough((int) ($n['show'] ?? 0)) : null, 'click' => $end ? AdSlots::rough((int) ($n['click'] ?? 0)) : null, 'ended' => $end];
        }, $this->ads($uid));
    }

    /** 최근 90일에 물건을 받은 손님 수와 그중 두 번 이상 온 손님 수(합계만) */
    private function regular(string $shop, int $now): array
    {
        $r = $this->db->one("SELECT COUNT(*) n, COALESCE(SUM(c >= 2), 0) again FROM (SELECT COUNT(*) c FROM kg_mall_orders WHERE shop_id = ? AND status IN ('picked','delivered') AND created_at >= ? GROUP BY user_id) t", [$shop, Db::msToDt($now - 90 * self::DAY)]);
        return ['all' => (int) $r['n'], 'again' => (int) $r['again']];
    }

    /* ── 주간 성적표(지난주 월~일). 앱 알림함이 읽는다 ── */

    public function weekly(string $uid, ?array $b = null): array
    {
        $this->mx($uid);
        if ($b !== null) {
            ContextCards::only($b, ['on']);
            if (!is_bool($b['on'] ?? null)) throw self::bad();
            $this->db->run('INSERT INTO kg_stat_prefs (uid, weekly) VALUES (?, ?) ON DUPLICATE KEY UPDATE weekly = VALUES(weekly)', [$uid, (int) $b['on']]);
        }
        $on = (int) ($this->db->one('SELECT weekly FROM kg_stat_prefs WHERE uid = ?', [$uid])['weekly'] ?? 1) === 1;
        $today = Db::kstDay($this->db->nowMs()); $mon = self::back($today, (int) gmdate('N', strtotime("$today UTC")) - 1);
        $from = self::back($mon, 7); $before = self::back($mon, 14); $sum = [];
        if ($on) {
            $shops = array_filter([['shop', $this->db->one("SELECT id FROM kg_mall_shops WHERE owner_id = ? AND status = 'APPROVED'", [$uid])['id'] ?? null], ...array_map(fn ($r) => ['tshop', $r['id']], $this->db->all("SELECT id FROM kg_talk_shops WHERE owner_id = ? AND room <> CONCAT('closed-', id) LIMIT 20", [$uid]))], fn ($x) => $x[1] !== null);
            foreach ($shops as [$kind, $id]) foreach ($this->rows($kind, $id, $before, $mon) as $key => $days) {
                $key = ['view' => 'view', 'talk' => 'ask', 'ask' => 'ask', 'order' => 'order', 'book' => 'order'][$key] ?? null;
                if ($key === null) continue;
                $sum[$key] ??= ['n' => 0, 'before' => 0];
                foreach ($days as $d => $n) $sum[$key][$d >= $from ? 'n' : 'before'] += $n;
            }
        }
        return ['on' => $on, 'from' => $from, 'to' => self::back($mon, 1), 'report' => $sum ?: null];
    }

    /* ── 광고 두 개 비교 ── */

    public function pairs(string $uid): array
    {
        $shop = $this->shop($uid); $today = Db::kstDay($this->db->nowMs());
        return ['ads' => array_values(array_filter($this->campaigns($shop), fn ($c) => $c['state'] === 'active')), 'pairs' => array_map(function ($p) use ($today) {
            $from = self::back(Db::kstDay((int) $p['started_ms']), -1); $to = $p['ended_ms'] === null ? $today : Db::kstDay((int) $p['ended_ms']);
            $side = function (string $id) use ($from, $to) {
                $n = array_column($this->db->all("SELECT what, SUM(n) n FROM kg_stat_n WHERE sc = ? AND what IN ('show','click') AND day >= ? AND day < ? GROUP BY what", [self::sc('ad', 'c-' . substr($id, 0, 30)), $from, $to]), 'n', 'what');
                return ['title' => $this->db->one('SELECT title FROM kg_campaigns WHERE id = ?', [$id])['title'] ?? '', 'show' => (int) ($n['show'] ?? 0), 'click' => (int) ($n['click'] ?? 0)];
            };
            $a = $side($p['a']); $b = $side($p['b']); $days = max(0, intdiv(strtotime("$to UTC") - strtotime("$from UTC"), 86400));
            return ['id' => $p['id'], 'from' => $from, 'days' => $days, 'ended' => $p['ended_ms'] !== null, 'a' => $a, 'b' => $b, 'verdict' => self::verdict($a, $b, $days)];
        }, $this->db->all('SELECT * FROM kg_ad_pairs WHERE shop_id = ? ORDER BY started_ms DESC LIMIT 20', [$shop]))];
    }
    /**
     * early: 아직 모름, same: 뚜렷한 차이 없음, a·b: 더 잘됨.
     * 매일 들여다보면 우연한 차이가 자주 커 보이므로 흔히 쓰는 95%(1.96)보다 엄한 99%(2.58)를 쓰고, 7일과 각 200번을 채워야 말한다.
     */
    public static function verdict(array $a, array $b, int $days): string
    {
        if ($days < 7 || min($a['show'], $b['show']) < 200) return 'early';
        $p = ($a['click'] + $b['click']) / ($a['show'] + $b['show']);
        if ($p <= 0 || $p >= 1) return $days >= 14 ? 'same' : 'early';
        $z = ($a['click'] / $a['show'] - $b['click'] / $b['show']) / sqrt($p * (1 - $p) * (1 / $a['show'] + 1 / $b['show']));
        return abs($z) >= 2.58 ? ($z > 0 ? 'a' : 'b') : ($days >= 14 ? 'same' : 'early');
    }
    private function shop(string $uid): string { return $this->db->one("SELECT id FROM kg_mall_shops WHERE owner_id = ? AND status = 'APPROVED'", [$uid])['id'] ?? throw ApiError::notFound('내 가게가 아직 없어요'); }
    private function campaigns(string $shop): array
    {
        return array_map(fn ($r) => ['id' => $r['id'], 'title' => $r['title'], 'state' => $r['state'], 'keywords' => json_decode($r['keywords'], true)], $this->db->all('SELECT id, title, state, keywords FROM kg_campaigns WHERE shop = ? ORDER BY id', [$shop]));
    }
    public function startPair(string $uid, array $b): array
    {
        ContextCards::only($b, ['a', 'b']); $shop = $this->shop($uid);
        $ads = array_column($this->campaigns($shop), null, 'id'); $a = is_string($b['a'] ?? null) ? $ads[$b['a']] ?? null : null; $c = is_string($b['b'] ?? null) ? $ads[$b['b']] ?? null : null;
        if (!$a || !$c || $a === $c || $a['state'] !== 'active' || $c['state'] !== 'active') throw ApiError::badRequest('BAD_PAIR', '광고 중인 내 광고 두 개를 골라 주세요');
        $w = fn ($x) => (function (array $k) { $k = array_map('mb_strtolower', $k); sort($k); return $k; })($x['keywords']);
        if ($w($a) !== $w($c)) throw ApiError::badRequest('PAIR_KEYWORDS', '키워드가 같은 광고끼리 비교할 수 있어요');
        return $this->db->tx(function () use ($shop, $a, $c) {
            $this->db->one('SELECT id FROM kg_mall_shops WHERE id = ? FOR UPDATE', [$shop]);
            if ($this->db->one('SELECT 1 FROM kg_ad_pairs WHERE shop_id = ? AND ended_ms IS NULL', [$shop])) throw ApiError::conflict('PAIR_RUNNING', '지금 하는 비교를 끝낸 뒤 새로 시작해 주세요');
            $this->db->run('INSERT INTO kg_ad_pairs (id, shop_id, a, b, started_ms) VALUES (?, ?, ?, ?, ?)', [bin2hex(random_bytes(16)), $shop, $a['id'], $c['id'], $this->db->nowMs()]);
            return ['ok' => true];
        });
    }
    public function endPair(string $uid, string $id): array
    {
        if (!$this->db->run('UPDATE kg_ad_pairs SET ended_ms = ? WHERE id = ? AND shop_id = ? AND ended_ms IS NULL', [$this->db->nowMs(), $id, $this->shop($uid)])->rowCount()) throw ApiError::notFound();
        return ['ok' => true];
    }
    /** 대화 속 광고 목록에 붙일 표시: 광고 번호 => [비교 번호, 0|1]. 두 광고가 모두 켜져 있을 때만. 나누기는 사람마다 기기에서 한쪽으로 정한다 */
    public static function split(Db $db, Config $cfg): array
    {
        if (!$cfg->get('features.stats')) return [];
        $out = [];
        foreach ($db->all("SELECT p.id, p.a, p.b FROM kg_ad_pairs p JOIN kg_campaigns x ON x.id = p.a AND x.state = 'active' JOIN kg_campaigns y ON y.id = p.b AND y.state = 'active' WHERE p.ended_ms IS NULL") as $p) { $out[$p['a']] = [$p['id'], 0]; $out[$p['b']] = [$p['id'], 1]; }
        return $out;
    }

    /* ── 회원이 스스로 넣는 정보 ── */

    public function about(string $uid, ?array $b = null): array
    {
        $this->mx($uid);
        if ($b === null) {
            $p = $this->db->one('SELECT * FROM kg_people WHERE uid = ?', [$uid]);
            return ['agreed' => isset($p['agreed_ms']), 'sex' => $p['sex'] ?? null, 'born' => $p['born'] ?? null, 'region' => $p['region'] ?? null, 'birthday' => $p['bday'] ?? null,
                'interests' => isset($p['interests']) ? explode(',', $p['interests']) : [], 'interestList' => self::INTERESTS,
                'birthdayFrom' => isset($p['bday_set_ms']) && $p['bday_set_ms'] + self::YEAR > $this->db->nowMs() ? $p['bday_set_ms'] + self::YEAR : null, 'regions' => self::REGIONS];
        }
        ContextCards::only($b, ['agree', 'sex', 'born', 'region', 'birthday', 'interests', 'interestsAgree']);
        $set = []; $now = $this->db->nowMs(); $year = (int) gmdate('Y', intdiv($now + 32_400_000, 1000));
        $bad = ApiError::badRequest('BAD_ABOUT', '넣은 정보를 확인해 주세요');
        if (array_key_exists('agree', $b)) {
            if (!is_bool($b['agree'])) throw $bad;
            $sex = $b['sex'] ?? null; $born = $b['born'] ?? null; $region = $b['region'] ?? null;
            if (!in_array($sex, [null, 'f', 'm'], true) || ($born !== null && (!is_int($born) || $born < $year - 110 || $born > $year)) || !in_array($region, [null, ...self::REGIONS], true)) throw $bad;
            if ($born !== null && $born > $year - 15) throw ApiError::badRequest('TOO_YOUNG', '만 14세가 지난 회원만 넣을 수 있어요'); // 태어난 해만 받으므로 생일이 안 지난 사람까지 막는다
            if (!$b['agree']) $sex = $born = $region = null; // 거두면 값을 바로 지운다
            $set = ['agreed_ms' => $sex === null && $born === null && $region === null ? null : $now];
            foreach (compact('sex', 'born', 'region') as $k => $v) $set += [$k => $v, "{$k}_ms" => $v === null ? null : $now];
            if ($set['agreed_ms'] === null) $set += ['interests' => null, 'interests_ms' => null]; // 동의를 거두면 관심사도 지운다
        }
        if (array_key_exists('birthday', $b)) {
            $d = $b['birthday'];
            if ($d !== null && (!is_string($d) || !preg_match('/^(\d\d)-(\d\d)$/D', $d, $m) || !checkdate((int) $m[1], (int) $m[2], 2024))) throw $bad;
            $set += ['bday' => $d, 'bday_ms' => $d === null ? null : $now];
            $old = $this->db->one('SELECT bday, bday_set_ms FROM kg_people WHERE uid = ?', [$uid]);
            if ($d !== null && $d !== ($old['bday'] ?? null)) {
                // 거뒀다가 다시 넣어도 바꾼 것으로 본다. 그래서 바꾼 때만은 1년 동안 남긴다
                if (isset($old['bday_set_ms']) && $old['bday_set_ms'] + self::YEAR > $now) throw ApiError::conflict('BIRTHDAY_LOCKED', '생일은 1년에 한 번만 바꿀 수 있어요');
                $set += ['bday_set_ms' => $now];
            }
        }
        if (array_key_exists('interests', $b)) { // 맞춤 광고에 동의한 회원만, 고정 목록에서 직접 고른 것만
            $i = $b['interests'];
            if (!is_array($i) || !array_is_list($i) || count($i) > count(self::INTERESTS) || array_diff($i, self::INTERESTS) !== [] || count(array_unique($i)) !== count($i)) throw $bad;
            $agreed = array_key_exists('agreed_ms', $set) ? $set['agreed_ms'] !== null : (bool) $this->db->one('SELECT 1 x FROM kg_people WHERE uid = ? AND agreed_ms IS NOT NULL', [$uid]);
            if ($i && !$agreed) throw ApiError::badRequest('AGREE_FIRST', '맞춤 광고에 먼저 동의해 주세요');
            if ($i && ($b['interestsAgree'] ?? null) !== true) throw ApiError::badRequest('AGREE_INTERESTS', '관심사를 광고에 쓰는 데 따로 동의해 주세요'); // 관심사 동의는 따로 받는다(interests_ms가 그 시각)
            if (!isset($set['interests_ms'])) $set += ['interests' => $i ? implode(',', $i) : null, 'interests_ms' => $i ? $now : null];
        }
        if (!$set) throw $bad;
        if (array_filter($set) && !$this->cfg->get('features.stats') && !$this->cfg->get('features.regulars')) throw new ApiError(403, 'FEATURE_OFF', '준비 중입니다.');
        $c = array_keys($set);
        $this->db->run('INSERT INTO kg_people (uid, ' . implode(', ', $c) . ') VALUES (?' . str_repeat(', ?', count($c)) . ') ON DUPLICATE KEY UPDATE ' . implode(', ', array_map(fn ($k) => "$k = VALUES($k)", $c)), [$uid, ...array_values($set)]);
        $this->db->run('DELETE FROM kg_people WHERE uid = ? AND agreed_ms IS NULL AND bday_ms IS NULL AND bday_set_ms IS NULL', [$uid]);
        return ['ok' => true];
    }

    /** 맞춤 광고 대상으로 고를 수 있는 회원(kg_people p): 태어난 해로 어른임이 확실한 사람만. 나이를 안 넣은 회원과 미성년자는 뺀다 */
    public static function targetable(int $year): string { return 'p.agreed_ms IS NOT NULL AND p.born IS NOT NULL AND p.born <= ' . ($year - 20); }

    /** 탈퇴·가게 닫기: 이 회원 자리의 합계도 지운다 */
    public static function forget(Db $db, string $uid): void
    {
        $sc = [];
        foreach ($db->all('SELECT matrix_user_id v FROM kg_matrix_accounts WHERE user_id = ?', [$uid]) as $r) $sc[] = self::sc('story', $r['v']);
        foreach ($db->all('SELECT room v FROM kg_stat_rooms WHERE owner_id = ?', [$uid]) as $r) $sc[] = self::sc('board', $r['v']);
        foreach ($db->all('SELECT id v FROM kg_talk_shops WHERE owner_id = ?', [$uid]) as $r) $sc[] = self::sc('tshop', $r['v']);
        foreach ($db->all('SELECT id v FROM kg_mall_shops WHERE owner_id = ?', [$uid]) as $r) {
            $sc[] = self::sc('shop', $r['v']);
            foreach ($db->all('SELECT id FROM kg_campaigns WHERE shop = ?', [$r['v']]) as $c) $sc[] = self::sc('ad', 'c-' . substr($c['id'], 0, 30));
            foreach ($db->all('SELECT id FROM kg_ad_slots WHERE shop_id = ?', [$r['v']]) as $c) $sc[] = self::sc('ad', 'slot-' . $c['id']);
            $db->run('DELETE FROM kg_ad_pairs WHERE shop_id = ?', [$r['v']]);
        }
        foreach ($sc as $x) foreach (['kg_stat_n', 'kg_stat_who'] as $t) $db->run("DELETE FROM $t WHERE sc = ?", [$x]);
    }
}
