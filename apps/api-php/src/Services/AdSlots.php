<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 광고 자리 예약판(스위치 adslots). 가게가 내일부터 60일 안의 날을 골라 맨 위 띠 광고를 신청하고, 관리자가 승인하면 그날 보인다.
 * 하루 3자리, 가게마다 한 달 4번까지, 같은 날 한 번. 돈·포인트는 받지 않는다.
 */
final class AdSlots
{
    public const PER_DAY = 3;

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Mall $mall) {}

    /** 달력: 그 달 날마다 승인된 자리 수와 내 신청 */
    public function board(string $uid, mixed $month): array
    {
        $shop = $this->shop($uid); [$from, $to] = self::month($month);
        $taken = []; foreach ($this->db->all("SELECT day, COUNT(*) n FROM kg_ad_slots WHERE state = 'approved' AND day >= ? AND day < ? GROUP BY day", [$from, $to]) as $r) $taken[$r['day']] = (int) $r['n'];
        return ['month' => substr($from, 0, 7), 'perDay' => self::PER_DAY, 'taken' => $taken, 'mine' => array_map(self::view(...), $this->db->all('SELECT * FROM kg_ad_slots WHERE shop_id = ? AND day >= ? AND day < ? ORDER BY day', [$shop, $from, $to]))];
    }
    public function book(string $uid, array $b): array
    {
        $shop = $this->shop($uid); $today = Db::kstDay($this->db->nowMs());
        $day = is_string($b['day'] ?? null) && preg_match('/^20\d{2}-\d{2}-\d{2}$/D', $b['day']) && checkdate((int) substr($b['day'], 5, 2), (int) substr($b['day'], 8, 2), (int) substr($b['day'], 0, 4)) ? $b['day'] : throw ApiError::badRequest('BAD_DAY', '날짜를 골라 주세요');
        if ($day <= $today || $day > date('Y-m-d', strtotime("$today +60 days"))) throw ApiError::badRequest('BAD_DAY', '내일부터 60일 안의 날을 골라 주세요');
        $title = self::text($b['title'] ?? null, 40); $body = self::text($b['body'] ?? null, 80);
        if ($title === '') throw ApiError::badRequest('BAD_AD', '광고 제목을 적어 주세요');
        if (Campaigns::sensitive("$title $body")) throw ApiError::badRequest('SENSITIVE', '광고할 수 없는 말이 들어 있어요. 도박, 대출, 성인, 약물 같은 말은 쓸 수 없어요.');
        $this->db->one('SELECT id FROM kg_mall_shops WHERE id = ? FOR UPDATE', [$shop]);
        $live = "state IN ('pending','approved')";
        if ($this->db->one("SELECT 1 FROM kg_ad_slots WHERE shop_id = ? AND day = ? AND $live", [$shop, $day])) throw ApiError::conflict('SAME_DAY', '이 날에는 이미 신청했어요');
        $m = substr($day, 0, 7) . '-01';
        if ((int) $this->db->one("SELECT COUNT(*) n FROM kg_ad_slots WHERE shop_id = ? AND day >= ? AND day < ? AND $live", [$shop, $m, date('Y-m-d', strtotime("$m +1 month"))])['n'] >= 4) throw ApiError::conflict('MONTH_LIMIT', '한 달에 4번까지 신청할 수 있어요');
        if ((int) $this->db->one("SELECT COUNT(*) n FROM kg_ad_slots WHERE day = ? AND state = 'approved'", [$day])['n'] >= self::PER_DAY) throw ApiError::conflict('FULL', '이 날은 자리가 다 찼어요');
        $id = bin2hex(random_bytes(16));
        $this->db->run("INSERT INTO kg_ad_slots (id, shop_id, day, title, body, state, created_at) VALUES (?, ?, ?, ?, ?, 'pending', NOW(3))", [$id, $shop, $day, $title, $body]);
        return self::view($this->db->one('SELECT * FROM kg_ad_slots WHERE id = ?', [$id]));
    }
    /** 가게: 그날이 되기 전에 내 신청 취소 */
    public function cancel(string $uid, string $id): array
    {
        $shop = $this->shop($uid);
        if (!$this->db->run("UPDATE kg_ad_slots SET state = 'canceled' WHERE id = ? AND shop_id = ? AND state IN ('pending','approved') AND day > ?", [$id, $shop, Db::kstDay($this->db->nowMs())])->rowCount()) throw ApiError::notFound();
        return ['ok' => true];
    }
    /** 관리자: 기다리는 신청 */
    public function pending(string $uid): array
    {
        $this->on(); $this->mall->admin($uid);
        return ['slots' => array_map(fn ($r) => self::view($r) + ['shopName' => (string) $r['name'], 'taken' => (int) $r['taken']], $this->db->all("SELECT a.*, JSON_UNQUOTE(JSON_EXTRACT(s.data, '$.name')) name,
            (SELECT COUNT(*) FROM kg_ad_slots b WHERE b.day = a.day AND b.state = 'approved') taken FROM kg_ad_slots a JOIN kg_mall_shops s ON s.id = a.shop_id WHERE a.state = 'pending' AND a.day > ? ORDER BY a.day, a.created_at LIMIT 100", [Db::kstDay($this->db->nowMs())]))];
    }
    public function decide(string $uid, string $id, bool $ok): array
    {
        $this->on(); $this->mall->admin($uid);
        $r = $this->db->one("SELECT day FROM kg_ad_slots WHERE id = ? AND state = 'pending' FOR UPDATE", [$id]) ?? throw ApiError::notFound();
        if ($ok && (int) $this->db->one("SELECT COUNT(*) n FROM kg_ad_slots WHERE day = ? AND state = 'approved' FOR UPDATE", [$r['day']])['n'] >= self::PER_DAY) throw ApiError::conflict('FULL', '이 날은 자리가 다 찼어요');
        $this->db->run('UPDATE kg_ad_slots SET state = ? WHERE id = ?', [$ok ? 'approved' : 'rejected', $id]);
        return $this->pending($uid);
    }
    /** 오늘 보일 띠 광고(Ads::list가 맨 위 자리에 섞는다). 스위치가 꺼졌거나 표가 없으면 빈 목록 */
    public static function today(Db $db, Config $cfg): array
    {
        if (!$cfg->get('features.adslots')) return [];
        try { $rows = $db->all("SELECT id, shop_id, title, body FROM kg_ad_slots WHERE day = ? AND state = 'approved' ORDER BY created_at", [Db::kstDay($db->nowMs())]); } catch (\PDOException) { return []; }
        return array_map(fn ($r) => ['id' => 'slot-' . $r['id'], 'slot' => 'top', 'label' => '광고', 'title' => $r['title'], 'body' => $r['body'], 'href' => '#/mall?shop=' . $r['shop_id'], 'cta' => '가게 보기', 'tone' => 'mint'], $rows);
    }

    private function on(): void { if (!$this->cfg->get('features.adslots')) throw ApiError::notFound(); }
    private function shop(string $uid): string { $this->on(); return $this->db->one("SELECT id FROM kg_mall_shops WHERE owner_id = ? AND status = 'APPROVED'", [$uid])['id'] ?? throw ApiError::notFound('가게가 없어요'); }
    private static function month(mixed $m): array
    {
        if (!is_string($m) || !preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/D', $m)) throw ApiError::badRequest('BAD_MONTH', '달을 YYYY-MM으로 적어 주세요');
        return ["$m-01", date('Y-m-d', strtotime("$m-01 +1 month"))];
    }
    private static function text(mixed $v, int $max): string { return is_string($v) ? mb_substr(trim(preg_replace('/\s+/u', ' ', $v) ?? ''), 0, $max) : ''; }
    private static function view(array $r): array { return ['id' => $r['id'], 'day' => $r['day'], 'title' => $r['title'], 'body' => $r['body'], 'state' => $r['state']]; }
}
