<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 광고 대행 신청(스위치 adagency): 가게가 목표와 바라는 점을 적어 신청하고, 관리자가 확인·진행·끝으로 상태를 바꾼다.
 * 돈·포인트는 받지 않는다. 가게마다 끝나지 않은 신청은 하나.
 */
final class AdAgency
{
    private const GOALS = ['visit', 'order', 'new', 'event'];
    /** 관리자가 바꿀 수 있는 다음 상태 */
    private const NEXT = ['received' => ['reviewing', 'rejected'], 'reviewing' => ['working', 'rejected'], 'working' => ['done', 'rejected']];

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Mall $mall) {}

    public function mine(string $uid): array
    {
        $shop = $this->shop($uid);
        return ['requests' => array_map(self::view(...), $this->db->all('SELECT * FROM kg_ad_agency WHERE shop_id = ? ORDER BY created_at DESC LIMIT 10', [$shop]))];
    }
    public function apply(string $uid, array $b): array
    {
        $shop = $this->shop($uid);
        $goal = in_array($b['goal'] ?? null, self::GOALS, true) ? $b['goal'] : throw ApiError::badRequest('BAD_GOAL', '바라는 것을 골라 주세요');
        $memo = is_string($b['memo'] ?? null) ? mb_substr(trim($b['memo']), 0, 500) : '';
        if (Campaigns::sensitive($memo)) throw ApiError::badRequest('SENSITIVE', '광고할 수 없는 말이 들어 있어요. 도박, 대출, 성인, 약물 같은 말은 쓸 수 없어요.');
        $this->db->one('SELECT id FROM kg_mall_shops WHERE id = ? FOR UPDATE', [$shop]);
        if ($this->db->one("SELECT 1 FROM kg_ad_agency WHERE shop_id = ? AND state IN ('received','reviewing','working')", [$shop])) throw ApiError::conflict('OPEN_REQUEST', '진행 중인 신청이 끝난 뒤에 다시 신청해 주세요');
        $id = bin2hex(random_bytes(16));
        $this->db->run("INSERT INTO kg_ad_agency (id, shop_id, goal, memo, state, created_at, updated_at) VALUES (?, ?, ?, ?, 'received', NOW(3), NOW(3))", [$id, $shop, $goal, $memo]);
        return self::view($this->db->one('SELECT * FROM kg_ad_agency WHERE id = ?', [$id]));
    }
    /** 가게: 진행이 시작되기 전에만 취소 */
    public function cancel(string $uid, string $id): array
    {
        $shop = $this->shop($uid);
        if (!$this->db->run("UPDATE kg_ad_agency SET state = 'canceled', updated_at = NOW(3) WHERE id = ? AND shop_id = ? AND state IN ('received','reviewing')", [$id, $shop])->rowCount()) throw ApiError::notFound();
        return ['ok' => true];
    }
    public function open(string $uid): array
    {
        $this->on(); $this->mall->admin($uid);
        return ['requests' => array_map(fn ($r) => self::view($r) + ['shopName' => (string) $r['name']], $this->db->all("SELECT a.*, JSON_UNQUOTE(JSON_EXTRACT(s.data, '$.name')) name FROM kg_ad_agency a JOIN kg_mall_shops s ON s.id = a.shop_id WHERE a.state IN ('received','reviewing','working') ORDER BY a.created_at LIMIT 100"))];
    }
    public function move(string $uid, string $id, array $b): array
    {
        $this->on(); $this->mall->admin($uid);
        $r = $this->db->one('SELECT state FROM kg_ad_agency WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::notFound();
        $to = $b['state'] ?? null;
        if (!in_array($to, self::NEXT[$r['state']] ?? [], true)) throw ApiError::conflict('BAD_STATE', '이 상태에서는 바꿀 수 없어요');
        $note = is_string($b['note'] ?? null) ? mb_substr(trim($b['note']), 0, 200) : '';
        if ($to === 'rejected' && $note === '') throw ApiError::badRequest('NOTE_REQUIRED', '거절하는 까닭을 적어 주세요');
        $this->db->run('UPDATE kg_ad_agency SET state = ?, note = ?, updated_at = NOW(3) WHERE id = ?', [$to, $note, $id]);
        return $this->open($uid);
    }

    private function on(): void { if (!$this->cfg->get('features.adagency')) throw ApiError::notFound(); }
    private function shop(string $uid): string { $this->on(); return $this->db->one("SELECT id FROM kg_mall_shops WHERE owner_id = ? AND status = 'APPROVED'", [$uid])['id'] ?? throw ApiError::notFound('가게가 없어요'); }
    private static function view(array $r): array { return ['id' => $r['id'], 'goal' => $r['goal'], 'memo' => $r['memo'], 'state' => $r['state'], 'note' => $r['note'], 'at' => (string) $r['created_at'], 'updated' => (string) $r['updated_at']]; }
}
