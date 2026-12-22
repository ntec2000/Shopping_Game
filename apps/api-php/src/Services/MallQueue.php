<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 가게 줄서기(1:1). 공개 방에 올리지 않고 서버에만 둔다: 손님은 내 번호와 앞에 몇 팀인지만, 가게 주인은 번호·인원·상태만 본다.
 * 한 가게에 한 사람은 한 줄, 여러 가게 합쳐 3줄까지. 번호는 가게마다 한국 날짜로 1부터. 스위치 mallqueue, 가게가 queue를 켠 때만.
 */
final class MallQueue
{
    private const STATUS = ['call' => 'called', 'seat' => 'seated', 'skip' => 'skipped'];

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    public function join(string $uid, string $shop, array $b): array
    {
        $this->on(); $party = $b['party'] ?? null;
        if (!is_int($party) || $party < 1 || $party > 20) throw ApiError::badRequest('BAD_PARTY', '인원은 1~20명으로 적어 주세요');
        return $this->db->tx(function () use ($uid, $shop, $party) {
            $s = $this->shop($shop, true); $now = $this->db->nowMs(); $this->expire($now, $uid, $shop);
            if (($s['data']['queue'] ?? false) !== true || !MallRules::openAt($s['data'], $now)) throw ApiError::conflict('QUEUE_CLOSED', '지금은 줄을 받지 않아요');
            if ($this->db->one("SELECT 1 FROM kg_mall_queue WHERE shop_id = ? AND active_user = ?", [$shop, $uid])) throw ApiError::conflict('IN_QUEUE', '이미 줄을 서 있어요');
            // 같은 사람이 여러 가게에 동시에 보내도 세 곳까지: 그 사람의 줄을 잠그고 센다(동시에 넣으면 한쪽이 교착으로 다시 돈다)
            if ((int) $this->db->one("SELECT COUNT(*) n FROM kg_mall_queue WHERE user_id = ? AND status IN ('waiting','called') FOR UPDATE", [$uid])['n'] >= 3) throw ApiError::conflict('TOO_MANY', '줄은 세 곳까지 설 수 있어요');
            $day = self::day($now); $no = (int) $this->db->one('SELECT COALESCE(MAX(no), 0) + 1 n FROM kg_mall_queue WHERE shop_id = ? AND day = ?', [$shop, $day])['n'];
            $this->db->run('INSERT INTO kg_mall_queue (shop_id, user_id, day, no, party, created_at) VALUES (?, ?, ?, ?, ?, FROM_UNIXTIME(? / 1000))', [$shop, $uid, $day, $no, $party, $now]);
            return $this->ticket($uid, $shop);
        });
    }

    /** 내 번호와 앞에 기다리는 팀 수. 없으면 ticket=null */
    public function mine(string $uid, string $shop): array { $this->on(); $this->expire($this->db->nowMs(), $uid, $shop); return ['ticket' => $this->ticket($uid, $shop)['ticket']]; }

    public function leave(string $uid, string $shop): array
    {
        $this->on();
        $this->db->run("UPDATE kg_mall_queue SET status = 'left' WHERE shop_id = ? AND active_user = ?", [$shop, $uid]);
        return ['ok' => true];
    }

    /** 가게 주인: 오늘 기다리는·부른 줄 */
    public function list(string $uid): array
    {
        $this->on(); $s = $this->mineShop($uid); $this->expire($this->db->nowMs(), '', $s['id']);
        $rows = $this->db->all("SELECT id, no, party, status, UNIX_TIMESTAMP(created_at) * 1000 at FROM kg_mall_queue WHERE shop_id = ? AND day = ? AND status IN ('waiting','called') ORDER BY id", [$s['id'], self::day($this->db->nowMs())]);
        return ['open' => ($s['data']['queue'] ?? false) === true, 'rows' => array_map(fn ($r) => ['id' => (int) $r['id'], 'no' => (int) $r['no'], 'party' => (int) $r['party'], 'status' => $r['status'], 'at' => (int) $r['at']], $rows)];
    }

    /** 가게 주인: 부르기(call)·앉힘(seat)·건너뜀(skip) */
    public function act(string $uid, int $id, array $b): array
    {
        $this->on(); $to = self::STATUS[$b['action'] ?? ''] ?? throw ApiError::badRequest('BAD_ACTION', '할 일을 골라 주세요');
        $s = $this->mineShop($uid);
        $n = $this->db->run("UPDATE kg_mall_queue SET status = ?, called_at = IF(? = 'called', NOW(3), called_at) WHERE id = ? AND shop_id = ? AND status IN ('waiting','called')", [$to, $to, $id, $s['id']])->rowCount();
        if ($n === 0) throw ApiError::notFound('줄을 찾지 못했어요');
        return ['ok' => true];
    }

    /** 지난날 끝나지 않은 줄은 그날로 끝낸다(다음 날 '이미 줄을 서 있어요'로 막히지 않게) */
    private function expire(int $now, string $uid, string $shop): void
    {
        $this->db->run("UPDATE kg_mall_queue SET status = 'left' WHERE status IN ('waiting','called') AND day < ? AND (user_id = ? OR shop_id = ?)", [self::day($now), $uid, $shop]);
    }
    private function ticket(string $uid, string $shop): array
    {
        $t = $this->db->one("SELECT id, no, party, status, day FROM kg_mall_queue WHERE shop_id = ? AND active_user = ?", [$shop, $uid]);
        if (!$t) return ['ticket' => null];
        $ahead = (int) $this->db->one("SELECT COUNT(*) n FROM kg_mall_queue WHERE shop_id = ? AND day = ? AND status = 'waiting' AND id < ?", [$shop, $t['day'], $t['id']])['n'];
        return ['ticket' => ['no' => (int) $t['no'], 'party' => (int) $t['party'], 'status' => $t['status'], 'ahead' => $t['status'] === 'called' ? 0 : $ahead]];
    }
    private function on(): void { if (!$this->cfg->get('features.mallqueue')) throw new ApiError(403, 'FEATURE_OFF', '아직 준비 중이에요'); }
    private function shop(string $id, bool $lock = false): array
    {
        if (!preg_match('/^s[a-f0-9]{15}$/D', $id)) throw ApiError::badRequest('BAD_SHOP', '가게를 골라 주세요');
        $r = $this->db->one("SELECT id, data FROM kg_mall_shops WHERE id = ? AND status = 'APPROVED'" . ($lock ? ' FOR UPDATE' : ''), [$id]) ?? throw ApiError::notFound('가게를 찾지 못했어요');
        return ['id' => $r['id'], 'data' => json_decode($r['data'], true, 16, JSON_THROW_ON_ERROR)];
    }
    private function mineShop(string $uid): array
    {
        $r = $this->db->one('SELECT id, data FROM kg_mall_shops WHERE owner_id = ?', [$uid]) ?? throw ApiError::notFound('가게가 없어요');
        return ['id' => $r['id'], 'data' => json_decode($r['data'], true, 16, JSON_THROW_ON_ERROR)];
    }
    private static function day(int $ms): string { return gmdate('Y-m-d', intdiv($ms, 1000) + 9 * 3600); }
}
