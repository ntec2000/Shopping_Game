<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * v10 손님 쪽: 팝업 광고 보기, 매장 경품(무료 선착순·무료 응모) 받기, 찜, 후기, 타임세일, 시즌 이벤트, 레벨, 운영사 정보, 후기 신고.
 * 법적 확인이 필요한 기능(실물 경매·보증금·구독 입찰·구인·커뮤니티)은 넣지 않는다. 앱은 손님 돈을 받지 않는다.
 */
final class Market
{
    public const KEYWORDS = ['친절해요', '맛있어요', '양이 많아요', '깨끗해요', '가성비 좋아요', '빨리 나와요', '포장이 꼼꼼해요', '또 올게요'];
    /** 시·도 (동네 매장 고르기, GPS 안 씀) */
    public const AREAS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
    public const REPORT_REASONS = ['spam', 'abuse', 'privacy', 'fraud', 'etc'];
    /** @var array<string,string> 운영사 정보 (config.php KG_COMPANY_*) */
    public array $company = [];

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    private function v(string $k): int { return (int) $this->cfg->get("v10.$k"); }
    private function now(): int { return $this->db->nowMs(); }
    private function nowDt(): string { return Db::msToDt($this->now()); }
    public static function clean(mixed $v, int $max, string $name, bool $required = true): ?string
    {
        $t = trim(preg_replace('/[\x00-\x09\x0b-\x1f\x7f]/u', '', is_string($v) ? $v : '') ?? '');
        if ($required && $t === '') throw ApiError::badRequest('BAD_TEXT', "$name 을(를) 적어 주세요");
        if (mb_strlen($t) > $max) throw ApiError::badRequest('BAD_TEXT', "$name 은(는) {$max}자까지예요");
        return $t === '' ? null : $t;
    }
    /** 전화번호·계좌번호처럼 보이는 숫자를 가림 */
    public static function maskPrivate(string $t): string
    {
        $t = preg_replace('/(?<!\d)(0\d{1,2})[-.\s]?(\d{3,4})[-.\s]?(\d{4})(?!\d)/u', '$1-****-****', $t) ?? $t;
        return preg_replace('/(?<!\d)\d{2,6}-\d{2,6}-\d{2,8}(?!\d)/u', '***-***-****', $t) ?? $t;
    }
    public static function monday(string $day): string { return gmdate('Y-m-d', strtotime("$day -" . ((int) gmdate('N', strtotime($day)) - 1) . ' day')); }

    // ───────── 팝업 광고 (하루 1번, "광고" 표시) ─────────
    public function popup(string $uid): array
    {
        $week = self::monday(Db::kstDay($this->now()));
        $rows = $this->db->all("SELECT p.id, p.store_id, p.title, p.body, s.name AS store_name FROM kg_popup_ads p JOIN kg_stores s ON s.id = p.store_id
            WHERE p.week_start = ? AND p.status = 'SCHEDULED' ORDER BY p.id LIMIT 100", [$week]);
        if (!$rows) return ['ad' => null];
        $r = $rows[(crc32($uid . Db::kstDay($this->now())) % count($rows))];
        return ['ad' => ['id' => (int) $r['id'], 'storeId' => $r['store_id'], 'storeName' => $r['store_name'], 'title' => $r['title'], 'body' => $r['body'], 'label' => '광고']];
    }
    public function popupHit(string $uid, int $id, string $what): array
    {
        $col = $what === 'click' ? 'clicks' : 'views';
        $key = ($what === 'click' ? 'pc:' : 'pv:') . $id;
        if ($this->db->run('INSERT IGNORE INTO kg_mission_claims (user_id, mission_id, period_key) VALUES (?, ?, ?)', [$uid, $key, Db::kstDay($this->now())])->rowCount())
            $this->db->run("UPDATE kg_popup_ads SET $col = $col + 1 WHERE id = ? AND status = 'SCHEDULED'", [$id]);
        return ['ok' => true];
    }

    // ───────── 매장 화면 묶음: 신원정보·경품·구인·후기·타임세일·찜 ─────────
    public function seller(string $storeId): ?array
    {
        $s = $this->db->one('SELECT id, name, ceo_name, biz_no, address, contact, closed_days, parking, map_url, area FROM kg_stores WHERE id = ?', [$storeId]);
        if (!$s) return null;
        return ['name' => $s['name'], 'ceo' => $s['ceo_name'], 'bizNo' => $s['biz_no'], 'address' => $s['address'], 'contact' => $s['contact'],
            'closedDays' => $s['closed_days'], 'parking' => $s['parking'], 'mapUrl' => $s['map_url'], 'area' => $s['area']];
    }
    public function storeExtras(string $uid, string $storeId): array
    {
        $today = Db::kstDay($this->now());
        $prizes = $this->db->all("SELECT p.*, (SELECT COUNT(*) FROM kg_prize_claims c WHERE c.prize_id = p.id AND (p.mode = 'RAFFLE' OR c.code IS NOT NULL)) AS taken,
            (SELECT code FROM kg_prize_claims c WHERE c.prize_id = p.id AND c.user_id = ?) AS my_code, (SELECT 1 FROM kg_prize_claims c WHERE c.prize_id = p.id AND c.user_id = ?) AS mine
            FROM kg_store_prizes p WHERE p.store_id = ? AND p.status IN ('OPEN','DRAWN') AND p.valid_until >= ? ORDER BY p.id DESC LIMIT 10", [$uid, $uid, $storeId, $today]);
        $nowDt = $this->nowDt();
        $sales = $this->db->all("SELECT id, title, normal_price, sale_price, starts_at, ends_at FROM kg_timesales WHERE store_id = ? AND status = 'OPEN' AND ends_at > ? ORDER BY starts_at LIMIT 5", [$storeId, $nowDt]);
        return [
            'seller' => $this->seller($storeId),
            'notParty' => self::NOT_PARTY,
            'favorite' => (bool) $this->db->one("SELECT 1 FROM kg_favorites WHERE user_id = ? AND kind = 'store' AND ref = ?", [$uid, $storeId]),
            'prizes' => array_map(fn ($p) => ['id' => (int) $p['id'], 'title' => $p['title'], 'terms' => $p['terms'], 'valueWon' => (int) $p['value_won'], 'qty' => (int) $p['qty'],
                'left' => $p['mode'] === 'FIRST_COME' ? max(0, (int) $p['qty'] - (int) $p['taken']) : null, 'entries' => $p['mode'] === 'RAFFLE' ? (int) $p['taken'] : null,
                'mode' => $p['mode'], 'status' => $p['status'], 'validUntil' => $p['valid_until'], 'mine' => (bool) $p['mine'], 'code' => $p['my_code']], $prizes),
            'timesales' => array_map(fn ($t) => self::saleView($t), $sales),
            'reviews' => $this->reviews($storeId, $uid),
        ];
    }
    private static function saleView(array $t): array
    {
        return ['id' => (int) $t['id'], 'storeId' => $t['store_id'] ?? null, 'storeName' => $t['store_name'] ?? null, 'title' => $t['title'], 'normalPrice' => (int) $t['normal_price'], 'salePrice' => (int) $t['sale_price'],
            'pct' => (int) round((1 - (int) $t['sale_price'] / max(1, (int) $t['normal_price'])) * 100), 'startsAt' => Db::iso(Db::dtToMs($t['starts_at'])), 'endsAt' => Db::iso(Db::dtToMs($t['ends_at']))];
    }
    /** 홈 배너용: 지금 진행 중인 타임세일 */
    public function timesales(): array
    {
        $now = $this->nowDt();
        return ['sales' => array_map(fn ($t) => self::saleView($t), $this->db->all("SELECT t.*, s.name AS store_name FROM kg_timesales t JOIN kg_stores s ON s.id = t.store_id
            WHERE t.status = 'OPEN' AND t.starts_at <= ? AND t.ends_at > ? ORDER BY t.ends_at LIMIT 10", [$now, $now]))];
    }

    // 경품: 게임 결과와 무관. 선착순 받기 또는 무료 응모(돈·포인트로 못 삼)
    public function claimPrize(string $uid, int $id): array
    {
        return $this->db->tx(function () use ($uid, $id) {
            $p = $this->db->one("SELECT * FROM kg_store_prizes WHERE id = ? FOR UPDATE", [$id]);
            if (!$p || $p['status'] !== 'OPEN' || $p['valid_until'] < Db::kstDay($this->now())) throw ApiError::conflict('PRIZE_CLOSED', '지금은 받을 수 없는 경품이에요');
            if ($this->db->one('SELECT 1 FROM kg_prize_claims WHERE prize_id = ? AND user_id = ?', [$id, $uid])) throw ApiError::conflict('ALREADY_CLAIMED', '이미 받았거나 응모했어요');
            if ($p['mode'] === 'FIRST_COME') {
                $taken = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_prize_claims WHERE prize_id = ?', [$id])['n'] ?? 0);
                if ($taken >= (int) $p['qty']) throw ApiError::conflict('SOLD_OUT', '선착순 수량이 다 나갔어요');
                $code = self::code();
                $this->db->run('INSERT INTO kg_prize_claims (prize_id, user_id, code, won) VALUES (?, ?, ?, 1)', [$id, $uid, $code]);
                return ['ok' => true, 'mode' => 'FIRST_COME', 'code' => $code];
            }
            $this->db->run('INSERT INTO kg_prize_claims (prize_id, user_id) VALUES (?, ?)', [$id, $uid]);
            return ['ok' => true, 'mode' => 'RAFFLE', 'code' => null];
        });
    }
    public static function code(): string
    {
        $abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; $c = '';
        foreach (str_split(random_bytes(10)) as $b) $c .= $abc[ord($b) % 32];
        return $c;
    }
    public function myPrizes(string $uid): array
    {
        return ['prizes' => array_map(fn ($r) => ['prizeId' => (int) $r['prize_id'], 'title' => $r['title'], 'storeId' => $r['store_id'], 'storeName' => $r['store_name'], 'code' => $r['code'],
            'status' => $r['used_at'] ? 'USED' : ($r['code'] ? 'READY' : ($r['pstatus'] === 'DRAWN' ? 'LOST' : 'WAITING')), 'validUntil' => $r['valid_until'], 'terms' => $r['terms']],
            $this->db->all('SELECT c.prize_id, c.code, c.used_at, p.title, p.store_id, p.valid_until, p.terms, p.status AS pstatus, s.name AS store_name FROM kg_prize_claims c JOIN kg_store_prizes p ON p.id = c.prize_id
                LEFT JOIN kg_stores s ON s.id = p.store_id WHERE c.user_id = ? ORDER BY c.created_at DESC LIMIT 50', [$uid]))];
    }

    // ───────── 찜 ─────────
    public function favorite(string $uid, mixed $kind, mixed $ref, bool $on): array
    {
        if (!in_array($kind,['store','item'],true) || !is_string($ref) || !preg_match('/^[\w-]{1,24}$/', $ref)) throw ApiError::badRequest('BAD_FAV', '찜할 대상을 확인해 주세요');
        if ($on) {
            if ($kind==='item' && !$this->db->one("SELECT i.id FROM kg_mall_items i JOIN kg_mall_shops s ON i.shop_id=s.id WHERE i.id=? AND i.status='open' AND s.status='APPROVED'",[$ref])) throw ApiError::notFound();
            if ((int) ($this->db->one('SELECT COUNT(*) n FROM kg_favorites WHERE user_id = ?', [$uid])['n'] ?? 0) >= 200) throw ApiError::conflict('FAV_FULL', '찜은 200개까지예요');
            $this->db->run('INSERT IGNORE INTO kg_favorites (user_id, kind, ref) VALUES (?, ?, ?)', [$uid, $kind, $ref]);
        } else $this->db->run('DELETE FROM kg_favorites WHERE user_id = ? AND kind = ? AND ref = ?', [$uid, $kind, $ref]);
        return ['ok' => true, 'on' => $on];
    }
    /** 찜 목록 + 알림거리(찜한 경매가 열렸거나 값이 내려감, 찜한 매장의 경품·타임세일) */
    public function favorites(string $uid): array
    {
        $f = $this->db->all('SELECT kind, ref FROM kg_favorites WHERE user_id = ? ORDER BY created_at DESC', [$uid]);
        $stores = array_column(array_filter($f, fn ($x) => $x['kind'] === 'store'), 'ref');
        $alerts = [];
        if ($stores) {
            $in = implode(',', array_fill(0, count($stores), '?'));
            foreach ($this->db->all("SELECT p.id, p.title, s.name, p.store_id FROM kg_store_prizes p JOIN kg_stores s ON s.id = p.store_id WHERE p.status = 'OPEN' AND p.store_id IN ($in) LIMIT 10", $stores) as $p)
                $alerts[] = ['kind' => 'store', 'ref' => $p['store_id'], 'text' => "단골 {$p['name']}: 경품 「{$p['title']}」"];
            $now = $this->nowDt();
            foreach ($this->db->all("SELECT t.title, s.name, t.store_id FROM kg_timesales t JOIN kg_stores s ON s.id = t.store_id WHERE t.status = 'OPEN' AND t.ends_at > ? AND t.store_id IN ($in) LIMIT 10", [$now, ...$stores]) as $t)
                $alerts[] = ['kind' => 'store', 'ref' => $t['store_id'], 'text' => "단골 {$t['name']}: 타임세일 「{$t['title']}」"];
        }
        return ['stores' => $stores, 'items'=>array_column(array_filter($f,fn($x)=>$x['kind']==='item'),'ref'), 'alerts' => $alerts];
    }

    // ───────── 후기 (경품을 매장에서 사용한 사람만) ─────────
    public function reviews(string $storeId, string $uid): array
    {
        $now = $this->nowDt();
        $rows = $this->db->all('SELECT id, user_id, keywords, body, reply, created_at FROM kg_reviews WHERE store_id = ? AND (hidden_until IS NULL OR hidden_until < ?) ORDER BY id DESC LIMIT 30', [$storeId, $now]);
        $count = array_fill_keys(self::KEYWORDS, 0);
        foreach ($this->db->all('SELECT keywords FROM kg_reviews WHERE store_id = ? AND (hidden_until IS NULL OR hidden_until < ?)', [$storeId, $now]) as $r)
            foreach (explode(',', $r['keywords']) as $k) if (isset($count[$k])) $count[$k]++;
        arsort($count);
        return ['keywords' => array_filter($count), 'canWrite' => $uid !== '' && $this->canReview($uid, $storeId), 'list' => array_map(fn ($r) => ['id' => (int) $r['id'], 'name' => Extras::mask($r['user_id']),
            'keywords' => explode(',', $r['keywords']), 'body' => $r['body'], 'reply' => $r['reply'], 'mine' => $r['user_id'] === $uid, 'at' => Db::iso(Db::dtToMs($r['created_at']))], $rows),
            'badge' => array_sum($count) >= 10];
    }
    private function canReview(string $uid, string $storeId): bool
    {
        if ($this->db->one('SELECT 1 FROM kg_reviews WHERE store_id = ? AND user_id = ?', [$storeId, $uid])) return false;
        return (bool) $this->db->one('SELECT 1 FROM kg_prize_claims c JOIN kg_store_prizes p ON p.id = c.prize_id WHERE p.store_id = ? AND c.user_id = ? AND c.used_at IS NOT NULL', [$storeId, $uid]);
    }
    public function writeReview(string $uid, string $storeId, array $b): array
    {
        if (!$this->canReview($uid, $storeId)) throw ApiError::conflict('NO_REVIEW', '이 매장 경품을 매장에서 사용한 사람만 1번 쓸 수 있어요');
        $kw = array_values(array_unique(array_filter(is_array($b['keywords'] ?? null) ? $b['keywords'] : [], fn ($k) => in_array($k, self::KEYWORDS, true))));
        if (!$kw || count($kw) > 3) throw ApiError::badRequest('BAD_KEYWORDS', '칭찬 키워드를 1~3개 골라 주세요');
        $body = self::clean($b['body'] ?? null, 100, '후기', false);
        $this->db->run('INSERT INTO kg_reviews (store_id, user_id, keywords, body) VALUES (?, ?, ?, ?)', [$storeId, $uid, implode(',', $kw), $body === null ? null : self::maskPrivate($body)]);
        return $this->reviews($storeId, $uid);
    }

    // ───────── 신고 (3명이면 자동 숨김) ─────────
    public function report(string $uid, mixed $kind, mixed $ref, mixed $reason): array
    {
        if ($kind !== 'review' || !is_int($ref) || !in_array($reason, self::REPORT_REASONS, true)) throw ApiError::badRequest('BAD_REPORT', '신고 내용을 확인해 주세요');
        if (!$this->db->one("SELECT 1 FROM kg_reviews WHERE id = ?", [$ref])) throw ApiError::notFound('없는 글이에요');
        $n = $this->db->run('INSERT IGNORE INTO kg_reports (kind, ref, user_id, reason) VALUES (?, ?, ?, ?)', [$kind, $ref, $uid, $reason])->rowCount();
        if (!$n) throw ApiError::conflict('ALREADY_REPORTED', '이미 신고했어요');
        $cnt = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_reports WHERE kind = ? AND ref = ?', [$kind, $ref])['n'] ?? 0);
        $hidden = false;
        if ($cnt >= $this->v('reportHide')) {
            $hidden = true;
            $this->db->run("UPDATE kg_reviews SET hidden_until = ? WHERE id = ? AND hidden_until IS NULL", [Db::msToDt($this->now() + 30 * 86_400_000), $ref]);
        }
        return ['ok' => true, 'hidden' => $hidden];
    }

    // ───────── 시즌·레벨·운영사 ─────────
    public function season(): array
    {
        $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'season'");
        $s = $row ? json_decode((string) $row['config_value'], true) : null;
        $today = Db::kstDay($this->now());
        if (!is_array($s) || ($s['from'] ?? '9') > $today || ($s['to'] ?? '0') < $today) return ['season' => null];
        return ['season' => array_intersect_key($s, array_flip(['title', 'emoji', 'from', 'to', 'tone', 'href', 'body']))];
    }
    public const NOT_PARTY = '까까바 흥정 게임쇼핑은 거래 당사자가 아니며, 매장 상품·서비스와 결제의 책임은 각 매장에 있어요.';
    public const LEVELS = [0, 3, 7, 14, 21, 30, 45, 60, 90, 120];
    public const LEVEL_NAMES = ['새싹', '떡잎', '꽃봉오리', '꽃', '열매', '단골', '알뜰왕', '깎기 장인', '경매 고수', '까까 마스터'];
    /** 레벨: 출석일 + 미션 완료×2 + 건강 체크 (쓴 돈·포인트와 무관 → 과소비 유도 안 함). 혜택은 꾸미기만 */
    public function level(string $uid): array
    {
        $r = $this->db->one("SELECT SUM(source_key LIKE 'attendance:%') a, SUM(source_key LIKE 'mission3:%') m, SUM(source_key LIKE 'health:%') h FROM kg_reward_ledger WHERE user_id = ? AND amount > 0", [$uid]);
        $score = (int) ($r['a'] ?? 0) + 2 * (int) ($r['m'] ?? 0) + (int) ($r['h'] ?? 0);
        $lv = 1;
        foreach (self::LEVELS as $i => $need) if ($score >= $need) $lv = $i + 1;
        return ['level' => $lv, 'name' => self::LEVEL_NAMES[$lv - 1], 'score' => $score, 'next' => self::LEVELS[$lv] ?? null,
            'rule' => '출석 1일 = 1점, 오늘의 미션 완료 = 2점, 건강 체크 보상 = 1점. 레벨 혜택은 배지·테두리 꾸미기뿐이에요.'];
    }
    public function company(): array
    {
        $c = array_intersect_key($this->company, array_flip(['name', 'ceo', 'address', 'phone', 'email', 'bizNo', 'mailOrderNo', 'terms', 'privacy']));
        return ['appName' => '까까바 흥정 게임쇼핑', 'company' => array_filter($c, fn ($v) => $v !== ''), 'notParty' => self::NOT_PARTY];
    }
}
