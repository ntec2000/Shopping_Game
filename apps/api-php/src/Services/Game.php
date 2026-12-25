<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Coupons\CouponClient;
use Kkb\Db;
use Kkb\Engine;
use Kkb\EngineError;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 경매 라운드. 할인 요청 순서 (ADR 0004):
 * 트랜잭션 → 라운드 행 FOR UPDATE → 소유권 → 상태 → 쿨다운(DB 시간) → 엔진 → round_events → 라운드 갱신.
 */
final class Game
{
    /** 포인트로 쓰는 아이템 값 */
    private function points(): array { return ['timeCut'=>$this->cfg->rule('timeCutPoints'), 'extend'=>$this->cfg->rule('extendPoints'), 'auto'=>$this->cfg->rule('autoPoints'), 'restart'=>$this->cfg->rule('restartPoints')]; }
    private const ITEMS = ['timeCut' => 'item_time_cut', 'extend' => 'item_extend', 'auto' => 'item_auto', 'cap' => 'item_cap', 'shield' => 'item_shield'];

    /** @param callable():int|null $rate 테스트용 난수 주입. 기본은 random_int CSPRNG */
    public function __construct(
        private readonly Db $db,
        private readonly Config $cfg,
        private readonly Ledger $ledger,
        private readonly CouponClient $coupons,
        private $rate = null,
    ) {
        $this->rate ??= Engine::cryptoRate(...);
    }


    /** 오늘(KST) 진열할 경매: 날짜별로 섞은 6개, 고가(100만원 이상) 1개 이상 포함. 참여자 수는 실제 라운드를 연 사람 수. */
    public function auctions(): array
    {
        $rows = $this->db->all("SELECT id, name, category, start_price, purchase_rate_permille FROM kg_auction_items WHERE status = 'OPEN'");
        $day = Db::kstDay($this->db->nowMs());
        usort($rows, fn ($a, $b) => crc32($a['id'] . $day) <=> crc32($b['id'] . $day));
        $pick = array_slice($rows, 0, (int) $this->cfg->get('game.dailyAuctions'));
        if ($pick && !array_filter($pick, fn ($r) => (int) $r['start_price'] >= 1_000_000)) {
            foreach ($rows as $r) if ((int) $r['start_price'] >= 1_000_000) { $pick[count($pick) - 1] = $r; break; }
        }
        return $this->decorate($pick, $day);
    }

    /** 개별 상품 (오늘 진열에서 빠졌어도 진행 중 라운드는 열 수 있어야 함) */
    public function auction(string $id): array
    {
        $r = $this->db->one("SELECT id, name, category, start_price, purchase_rate_permille FROM kg_auction_items WHERE id = ? AND status = 'OPEN'", [$id]);
        if (!$r) throw ApiError::notFound('끝났거나 없는 경매예요');
        return $this->decorate([$r], Db::kstDay($this->db->nowMs()))[0];
    }

    private function decorate(array $rows, string $day): array
    {
        $ids = array_column($rows, 'id');
        $counts = [];
        if ($ids) {
            $in = implode(',', array_fill(0, count($ids), '?'));
            $since = Db::msToDt((int) Db::dtToMs($day . ' 00:00:00') - 9 * 3_600_000); // KST 0시
            foreach ($this->db->all("SELECT auction_id, COUNT(DISTINCT user_id) AS n, COUNT(DISTINCT CASE WHEN status='ACTIVE' THEN user_id END) AS active_count, COUNT(DISTINCT CASE WHEN created_at >= ? THEN user_id END) AS t FROM kg_rounds WHERE auction_id IN ($in) GROUP BY auction_id",
                array_merge([$since], $ids)) as $c) $counts[$c['auction_id']] = $c;
        }
        return array_map(fn ($r) => [
            'id' => $r['id'], 'name' => $r['name'], 'category' => $r['category'], 'startPrice' => (string) $r['start_price'],
            'purchaseRatePermille' => (int) $r['purchase_rate_permille'], 'thumb' => $r['category'], 'hue' => crc32($r['id']) % 360,
        ] + ($this->meta?->view($r['id']) ?? []) + [
            'activeParticipants'=>(int)($counts[$r['id']]['active_count'] ?? 0), 'participants' => (int) ($counts[$r['id']]['n'] ?? 0), 'todayParticipants' => (int) ($counts[$r['id']]['t'] ?? 0),
        ], $rows);
    }

    /** 상품 상세 (파일 + 관리자 입력). App이 넣어 준다 */
    public ?AuctionMeta $meta = null;

    public function config(): array
    {
        $g = $this->cfg->get('game');
        return ['pointCost'=>$this->points(), 'cooldownSec' => $g['cooldownSec'], 'timeCutCooldownSec' => $g['timeCutCooldownSec'], 'extendPermille' => $g['extendPermille'], 'itemCost' => $g['itemCost'], 'capPermille' => $g['capPermille'], 'minBidPermille' => $g['minBidPermille']];
    }

    public function active(string $userId): ?array
    {
        $r = $this->db->one("SELECT * FROM kg_rounds WHERE user_id = ? AND status = 'ACTIVE' LIMIT 1", [$userId]);
        return $r ? $this->view($r) : null;
    }

    public function get(string $userId, string $id): array
    {
        $r = $this->db->one('SELECT * FROM kg_rounds WHERE id = ? AND user_id = ?', [$id, $userId]);
        if (!$r) throw ApiError::notFound('라운드를 찾을 수 없어요'); // 타인 라운드도 404 (존재 여부 노출 금지)
        return $this->view($r);
    }

    public function create(string $userId, mixed $auctionId, mixed $bidPrice): array
    {
        if (!is_string($auctionId) || !is_string($bidPrice) || preg_match('/^\d{1,12}$/', $bidPrice) !== 1) {
            throw ApiError::badRequest('INVALID_BID', '입찰가는 숫자로 입력하세요');
        }
        return $this->db->tx(function () use ($userId, $auctionId, $bidPrice) {
            $a = $this->db->one("SELECT * FROM kg_auction_items WHERE id = ? AND status = 'OPEN'", [$auctionId]);
            if (!$a) throw ApiError::notFound('없는 경매 상품입니다');
            try {
                $round = Engine::createRound((int) $a['start_price'], (int) $bidPrice);
            } catch (EngineError) {
                throw ApiError::badRequest('INVALID_BID', '입찰가는 0원보다 크고 시작가보다 작아야 해요');
            }
            $floor = Engine::permilleOf((int) $a['start_price'], (int) $this->cfg->get('game.minBidPermille'));
            if ((int) $bidPrice < $floor) throw ApiError::badRequest('BID_TOO_LOW', '입찰가는 시작가의 ' . intdiv((int) $this->cfg->get('game.minBidPermille'), 10) . '% 이상이어야 해요');
            $this->ledger->lockWallet($userId); // 같은 사용자의 동시 생성 직렬화
            if ($this->db->one("SELECT id FROM kg_rounds WHERE user_id = ? AND status = 'ACTIVE'", [$userId])) {
                throw ApiError::conflict('ACTIVE_ROUND_EXISTS', '진행 중인 라운드를 먼저 끝내세요');
            }
            $id = self::uuid();
            $now = $this->db->nowMs();
            $this->db->run(
                'INSERT INTO kg_rounds (id, user_id, auction_id, start_price, bid_price, current_price, tolerance, status, request_count, next_request_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 0, ?)',
                [$id, $userId, $a['id'], $round['startPrice'], $round['bidPrice'], $round['currentPrice'], 'ACTIVE', Db::msToDt($now)],
            );
            return $this->view($this->lock($id, $userId));
        });
    }

    public function discount(string $userId, string $id, string $idemKey): array
    {
        return $this->db->tx(function () use ($userId, $id, $idemKey) {
            $r = $this->lock($id, $userId);
            $this->applyOne($r, $idemKey, false);
            return $this->view($this->lock($id, $userId));
        });
    }

    public function boost(string $userId, string $id, mixed $item, string $idemKey, mixed $expectedPoints=null): array
    {
        if (!is_string($item) || ($item!=='restart' && !isset(self::ITEMS[$item]))) throw ApiError::badRequest('UNKNOWN_ITEM', '없는 아이템이에요');
        return $this->db->tx(function () use ($userId, $id, $item, $expectedPoints) {
            $points=$this->points()[$item] ?? null;
            if ($points!==null) {
                if ($expectedPoints!==$points) throw ApiError::conflict('PRICE_CHANGED','아이템 포인트를 다시 확인하세요');
                $this->ledger->lockWallet($userId);
            }
            $r = $this->lock($id, $userId);
            if ($r['status'] !== 'ACTIVE') throw ApiError::conflict('ROUND_FINISHED', '이미 끝난 라운드예요');
            $col = self::ITEMS[$item] ?? null;
            if ($col && (int)$r[$col]===1) throw ApiError::conflict('ITEM_USED','이번 회차에 이미 사용했어요');
            if ($points!==null) {
                if ($this->ledger->credit($userId,-$points,'맞춤 경매 아이템', "boost:$id:$item")!==-$points)
                    throw ApiError::conflict('ITEM_USED','이미 처리한 요청이에요');
                if ($item==='restart') {
                    $this->db->run("UPDATE kg_rounds SET status='BUSTED', version=version+1 WHERE id=?",[$id]);
                    $this->finishIfDone($this->lock($id,$userId));
                    $next=self::uuid();
                    $this->db->run("INSERT INTO kg_rounds (id,user_id,auction_id,start_price,bid_price,current_price,tolerance,status,request_count,next_request_at)
                        VALUES (?,?,?,?,?,?,0,'ACTIVE',0,UTC_TIMESTAMP(3))",[$next,$userId,$r['auction_id'],$r['start_price'],$r['bid_price'],$r['start_price']]);
                    return $this->view($this->lock($next,$userId));
                }
            } else {
                $cost = (int) $this->cfg->get('game.itemCost')[$item];
                $holdId = $this->coupons->hold($userId, $cost, "boost:$id:$item");
                $this->db->run("INSERT INTO kg_coupon_ledger (id, user_id, round_id, op, quantity, external_hold_id, idempotency_key, result) VALUES (?, ?, ?, 'HOLD', ?, ?, ?, 'OK')", [self::uuid(), $userId, $id, $cost, $holdId, "hold:$id:$item"]);
            }
            $set = "$col = 1, version = version + 1";
            $params = [];
            if ($item === 'timeCut') {
                // 다음 요청 시각을 마지막 요청 + 5초로 앞당김
                $last = $this->db->one('SELECT created_at FROM kg_round_events WHERE round_id = ? ORDER BY seq DESC LIMIT 1', [$id]);
                $base = $last ? Db::dtToMs($last['created_at']) + $this->cfg->get('game.timeCutCooldownSec') * 1000 : $this->db->nowMs();
                $set .= ', next_request_at = LEAST(next_request_at, ?)';
                $params[] = Db::msToDt($base);
            }
            if ($item === 'cap') {
                $set .= ', item_cap = 1'; // 엔진 상한값은 toEngine에서 설정값으로 적용
            }
            if ($item === 'shield') {
                $set .= ', shield_armed = 1';
            }
            if ($item === 'extend') {
                $e = Engine::applyTolerance($this->toEngine($r), (int) $this->cfg->get('game.extendPermille'));
                $set .= ', tolerance = ?, status = ?';
                array_push($params, $e['tolerance'], $e['status']);
            }
            $params[] = $id;
            $this->db->run("UPDATE kg_rounds SET $set WHERE id = ?", $params);
            $r = $this->lock($id, $userId);
            $this->finishIfDone($r);
            return $this->view($this->lock($id, $userId));
        });
    }

    /** '자동' 아이템 작업자: bin/auto-worker.php가 1초마다 호출. */
    public function autoTick(int $limit = 200): int
    {
        $due = $this->db->all("SELECT id, user_id FROM kg_rounds WHERE status = 'ACTIVE' AND item_auto = 1 AND next_request_at <= UTC_TIMESTAMP(3) ORDER BY next_request_at LIMIT $limit");
        $n = 0;
        foreach ($due as $d) {
            try {
                $this->db->tx(function () use ($d) {
                    $r = $this->lock($d['id'], (string) $d['user_id']);
                    $this->applyOne($r, 'auto:' . $d['id'] . ':' . ($r['request_count'] + 1), true);
                });
                $n++;
            } catch (ApiError) { /* 쿨다운 경합 등: 다음 틱에 */ }
        }
        return $n;
    }

    private function applyOne(array $r, string $idemKey, bool $auto): void
    {
        if ($r['status'] !== 'ACTIVE') throw ApiError::conflict('ROUND_FINISHED', '이미 끝난 라운드예요');
        $now = $this->db->nowMs();
        $next = Db::dtToMs($r['next_request_at']);
        if ($now < $next) throw new ApiError(429, 'COOLDOWN', '조금만 기다려 주세요', $next - $now);
        $res = Engine::applyDiscount($this->toEngine($r), $this->rate);
        $e = $res['round'];
        $this->db->run(
            'INSERT INTO kg_round_events (round_id, seq, idempotency_key, request_hash, rate_permille, decrease, price_before, price_after, status_after, is_auto, is_shielded) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$r['id'], $e['requestCount'], $idemKey, hash('sha256', $idemKey), $res['ratePermille'], $res['decrease'], $r['current_price'], $e['currentPrice'], $e['status'], $auto ? 1 : 0, $res['shielded'] ? 1 : 0],
        );
        $cool = (int) ((int) $r['item_time_cut'] === 1 ? $this->cfg->get('game.timeCutCooldownSec') : $this->cfg->get('game.cooldownSec'));
        $this->db->run(
            'UPDATE kg_rounds SET current_price = ?, status = ?, request_count = ?, next_request_at = ?, shield_armed = ?, version = version + 1 WHERE id = ?',
            [$e['currentPrice'], $e['status'], $e['requestCount'], Db::msToDt($now + $cool * 1000), empty($e['shield']) ? 0 : 1, $r['id']],
        );
        $r = array_merge($r, ['status' => $e['status']]);
        $this->finishIfDone($r);
    }

    /** 라운드 종료: 아이템 할인권은 승패와 관계없이 settle (A-25). 낙찰 보상은 하루 한도 안에서만 (A-28). */
    private function finishIfDone(array $r): void
    {
        if ($r['status'] === 'ACTIVE') return;
        $holds = $this->db->all("SELECT external_hold_id FROM kg_coupon_ledger WHERE round_id = ? AND op = 'HOLD' AND result = 'OK'", [$r['id']]);
        foreach ($holds as $h) {
            $this->coupons->settle($h['external_hold_id']);
            $this->db->run("INSERT IGNORE INTO kg_coupon_ledger (id, user_id, round_id, op, quantity, external_hold_id, idempotency_key, result) VALUES (?, ?, ?, 'SETTLE', 0, ?, ?, 'OK')", [self::uuid(), $r['user_id'], $r['id'], $h['external_hold_id'], 'settle:' . $h['external_hold_id']]);
        }
        if ($r['status'] === 'WON') {
            if ($this->cfg->get('features.membership') && !isset($r['member_rate'])) {
                $rate=\Kkb\Pay\Membership::winRate($this->db,$r['user_id'],(int)$this->cfg->get('member.winPermille'));
                $this->db->run('UPDATE kg_rounds SET member_rate=? WHERE id=?',[$rate,$r['id']]);
                if ($rate<100) \Kkb\Pay\MemberCare::record($this->db,(string)$r['user_id'],'win',(string)$r['id'],'경매 낙찰 추가 할인',Engine::permilleOf((int)$r['start_price'],100)-Engine::permilleOf((int)$r['start_price'],$rate));
            }
            $day = Db::kstDay($this->db->nowMs());
            $this->ledger->lockWallet((string) $r['user_id']);
            if ($this->ledger->counter((string) $r['user_id'], $day, 'game_wins') < $this->cfg->get('game.dailyWinRewardLimit')) {
                $n = $this->ledger->bump((string) $r['user_id'], $day, 'game_wins');
                $this->ledger->credit((string) $r['user_id'], (int) $this->cfg->get('game.winReward'), '경매 게임 낙찰 미션', "game:$day:$n");
            }
        }
    }

    private function lock(string $id, string $userId): array
    {
        $r = $this->db->one('SELECT * FROM kg_rounds WHERE id = ? AND user_id = ? FOR UPDATE', [$id, $userId]);
        if (!$r) throw ApiError::notFound('라운드를 찾을 수 없어요');
        return $r;
    }

    private function toEngine(array $r): array
    {
        return [
            'startPrice' => (int) $r['start_price'], 'bidPrice' => (int) $r['bid_price'], 'currentPrice' => (int) $r['current_price'],
            'tolerance' => (int) $r['tolerance'], 'status' => $r['status'], 'requestCount' => (int) $r['request_count'],
            'rateCap' => (int) $r['item_cap'] === 1 ? (int) $this->cfg->get('game.capPermille') : null,
            'shield' => (int) $r['shield_armed'] === 1,
        ];
    }

    private function view(array $r): array
    {
        $events = $this->db->all('SELECT seq, rate_permille, decrease, price_after, created_at, is_auto, is_shielded FROM kg_round_events WHERE round_id = ? ORDER BY seq DESC LIMIT 30', [$r['id']]);
        $a = $this->db->one('SELECT purchase_rate_permille FROM kg_auction_items WHERE id = ?', [$r['auction_id']]);
        return [
            'id' => $r['id'], 'auctionId' => $r['auction_id'],
            'startPrice' => (string) $r['start_price'], 'bidPrice' => (string) $r['bid_price'], 'currentPrice' => (string) $r['current_price'], 'tolerance' => (string) $r['tolerance'],
            'status' => $r['status'], 'requestCount' => (int) $r['request_count'], 'nextRequestAt' => Db::iso(Db::dtToMs($r['next_request_at'])),
            'cooldownSec' => (int) ((int) $r['item_time_cut'] === 1 ? $this->cfg->get('game.timeCutCooldownSec') : $this->cfg->get('game.cooldownSec')),
            'items' => ['timeCut' => (bool) $r['item_time_cut'], 'extend' => (bool) $r['item_extend'], 'auto' => (bool) $r['item_auto'], 'cap' => (bool) $r['item_cap'], 'shield' => (bool) $r['item_shield']],
            'shieldArmed' => (bool) $r['shield_armed'],
            'events' => array_reverse(array_map(fn ($e) => [
                'seq' => (int) $e['seq'], 'ratePermille' => (int) $e['rate_permille'], 'decrease' => (string) $e['decrease'],
                'after' => (string) $e['price_after'], 'at' => Db::iso(Db::dtToMs($e['created_at'])), 'auto' => (bool) $e['is_auto'], 'shielded' => (bool) $e['is_shielded'],
            ], $events)),
            'purchasePrice' => $r['status'] === 'WON' ? (string) Engine::permilleOf((int) $r['start_price'], (int) ($r['member_rate']??$a['purchase_rate_permille'])) : null,
        ];
    }

    public static function uuid(): string
    {
        $b = random_bytes(16);
        $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
        $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
    }
}
