<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

/** 무료 연습 경매. 조회가 마감·새 회차를 처리하고, 입찰은 App의 멱등 트랜잭션 안에서 처리한다. */
final class Auction2
{
    public const CLASSIC = ['sealed', 'unique', 'candy'];
    /** 뒤의 둘은 0081을 적용해야 열린다. 없으면 그 방식만 빼고 보여 준다 */
    public const MODES = [...self::CLASSIC, 'reverse', 'japan'];
    /** 마지막 1분 안에서 미리 정한 순간에 끝나고, 끝난 뒤 그 약속을 공개하는 방식 */
    private const HIDDEN = ['candy', 'reverse'];
    /** 버티기 경매: 2분 동안 모이고, 15초마다 한 단계씩 12단계 */
    public const ENTRY_MS = 120000, STAGE_MS = 15000, STAGES = 12;
    public const MAX_AMOUNT = 9007199254740900;

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    public function enabled(): void
    {
        if ((int) $this->cfg->get('features.auction2') !== 1) throw new ApiError(403, 'FEATURE_OFF', '지금은 쉬고 있는 기능이에요');
    }

    /** 모드·자료형·단위·횟수는 비공개인 남의 금액과 무관하게 검사한다. */
    public static function amount(string $mode, mixed $value, int $start, array $mine, ?int $top = null): int
    {
        if ($mode === 'reverse') {
            if ($top !== null && $top <= 100) throw ApiError::conflict('BID_FLOOR', '더 내릴 수 없는 값이에요');
            if (!is_int($value) || $value % 100 || $value < max(100, ($top ?? $start) - self::drop($start)) || $value > ($top === null ? $start : $top - 100)) throw ApiError::badRequest('BAD_AMOUNT', '입찰 금액과 단위를 확인해 주세요');
            return $value;
        }
        $step = $mode === 'unique' ? 10 : 100;
        $min = $mode === 'unique' ? 10 : $start;
        if ($mode === 'candy' && $top !== null) $min = $top + $step;
        if (!in_array($mode, self::CLASSIC, true) || !is_int($value) || $value < $min || $value > self::MAX_AMOUNT || $value % $step) {
            throw ApiError::badRequest('BAD_AMOUNT', '입찰 금액과 단위를 확인해 주세요');
        }
        if (($mode === 'sealed' && count($mine) >= 1) || ($mode === 'unique' && count($mine) >= 5)) {
            throw ApiError::conflict('BID_LIMIT', '이 회차의 입찰 횟수를 다 썼어요');
        }
        if ($mode === 'unique' && in_array($value, $mine, true)) throw ApiError::conflict('BID_DUPLICATE', '이미 쓴 금액이에요');
        return $value;
    }

    /** 역경매에서 한 번에 내릴 수 있는 폭: 시작 금액의 5% */
    public static function drop(int $start): int { return max(100, intdiv($start, 2000) * 100); }
    /** 버티기 단계마다 오르는 폭: 시작 금액의 10% */
    public static function rise(int $start): int { return max(100, intdiv($start, 1000) * 100); }

    /**
     * 버티기 경매의 지금 모습. 0단계(모이기)부터 단계마다 그 값을 눌러야 남는다. 한 단계가 끝났을 때 한 명만 누르면 그 사람,
     * 아무도 누르지 않으면 바로 앞 단계를 가장 먼저 누른 사람이 이긴다. $bids는 접수 번호 차례.
     * @return array{done:bool,stage:int,price:int,endsAt:int,alive:array,winner:?array}
     */
    public static function hold(array $bids, int $start, int $window, int $now): array
    {
        $rise = self::rise($start); $by = [];
        foreach ($bids as $b) { $key = $b['member'] ?? 'left-' . $b['id']; $by[$b['amount']][$key] ??= $b['member']; }
        $alive = $by[$start] ?? [];
        $end = fn (int $at, ?array $w) => ['done' => true, 'stage' => 0, 'price' => $w['price'] ?? $start, 'endsAt' => $at, 'alive' => [], 'winner' => $w];
        if ($now < $window) return ['done' => false, 'stage' => 0, 'price' => $start, 'endsAt' => $window, 'alive' => $alive, 'winner' => null];
        if (count($alive) < 2) return $end($window, $alive ? ['member' => reset($alive), 'price' => $start] : null);
        for ($i = 1; $i <= self::STAGES; $i++) {
            $price = $start + $i * $rise; $at = $window + $i * self::STAGE_MS;
            if ($now < $at) return ['done' => false, 'stage' => $i, 'price' => $price, 'endsAt' => $at, 'alive' => $alive, 'winner' => null];
            $next = array_intersect_key($by[$price] ?? [], $alive);
            if (!$next) return $end($at, ['member' => reset($alive), 'price' => $price - $rise]);
            if (count($next) === 1) return $end($at, ['member' => reset($next), 'price' => $price]);
            $alive = $next;
        }
        return $end($window + self::STAGES * self::STAGE_MS, ['member' => reset($alive), 'price' => $start + self::STAGES * $rise]);
    }

    /** 같은 금액·시각이면 DB 접수 번호가 앞선 사람이 이긴다. 탈퇴 입찰도 가격 판정에는 남긴다. */
    public static function winner(string $mode, array $bids, int $start, int $end): ?array
    {
        $bids = array_values(array_filter($bids, fn ($b) => $b['at'] < $end));
        usort($bids, fn ($a, $b) => $a['at'] <=> $b['at'] ?: $a['id'] <=> $b['id']);
        if ($mode === 'unique') {
            $counts = array_count_values(array_column($bids, 'amount'));
            $bids = array_values(array_filter($bids, fn ($b) => $counts[$b['amount']] === 1));
            usort($bids, fn ($a, $b) => $a['amount'] <=> $b['amount'] ?: $a['id'] <=> $b['id']);
        } elseif ($mode === 'reverse') {
            usort($bids, fn ($a, $b) => $a['amount'] <=> $b['amount'] ?: $a['id'] <=> $b['id']);
        } else {
            usort($bids, fn ($a, $b) => $b['amount'] <=> $a['amount'] ?: $a['at'] <=> $b['at'] ?: $a['id'] <=> $b['id']);
            // 계정 합치기로 같은 회원의 봉인이 여러 개 남아도 두 번째 가격은 다른 참가자의 금액이다.
            if ($mode === 'sealed') {
                $seen = []; $distinct = [];
                foreach ($bids as $b) {
                    $key = $b['member'] ?? 'left-' . $b['id'];
                    if (isset($seen[$key])) continue;
                    $seen[$key] = true; $distinct[] = $b;
                }
                $bids = $distinct;
            }
        }
        if (!$bids) return null;
        return ['member' => $bids[0]['member'], 'price' => $mode === 'sealed' ? ($bids[1]['amount'] ?? $start) : $bids[0]['amount']];
    }

    /** 공개 형식: SHA-256(회차번호:UTC Unix 밀리초:무작위 nonce), UTF-8. */
    public static function commitment(string $id, int $end, string $nonce): string
    {
        return hash('sha256', "$id:$end:$nonce");
    }

    public function rooms(string $uid): array
    {
        $this->enabled();
        $rooms = []; $history = [];
        foreach (self::MODES as $mode) {
            $got = $this->db->tx(function () use ($uid, $mode) {
                $slot = $this->db->one('SELECT round_id FROM kg_auction2_slots WHERE mode=? FOR UPDATE', [$mode]);
                if (!$slot && !in_array($mode, self::CLASSIC, true)) return null;
                if (!$slot) throw new ApiError(503, 'AUCTION2_SETUP', '경매를 준비하고 있어요');
                $r = $slot['round_id'] ? $this->lock($slot['round_id']) : null;
                $now = $this->db->nowMs();
                if ($r && $r['status'] === 'live' && (Db::dtToMs($r['ends_at']) <= $now || ($r['mode'] === 'japan' && $this->standing($r, $now)['done']))) $this->settle($r);
                if (!$r || $r['status'] === 'ended') $r = $this->create($mode, $this->db->nowMs());
                $past = $this->db->all("SELECT * FROM kg_auction2_rounds WHERE mode=? AND status='ended' ORDER BY ends_at DESC,id DESC LIMIT 5", [$mode]);
                return [$r ? $this->view($r, $uid) : null, array_map(fn ($p) => $this->view($p, $uid), $past)];
            });
            if ($got === null) continue;
            [$room, $past] = $got;
            if ($room) $rooms[] = $room;
            $history[$mode] = $past;
        }
        return ['now' => Db::iso($this->db->nowMs()), 'nickname' => $this->db->one('SELECT nickname FROM kg_reward_wallets WHERE user_id=?', [$uid])['nickname'] ?? null, 'rooms' => $rooms, 'history' => $history];
    }

    private function lock(string $id): ?array
    {
        return $this->db->one('SELECT * FROM kg_auction2_rounds WHERE id=? FOR UPDATE', [$id]);
    }

    private function bids(string $id): array
    {
        return array_map(fn ($b) => ['id' => (int) $b['id'], 'member' => $b['member_id'], 'amount' => (int) $b['amount'], 'at' => Db::dtToMs($b['created_at'])],
            $this->db->all('SELECT id,member_id,amount,created_at FROM kg_auction2_bids WHERE round_id=? ORDER BY id', [$id]));
    }
    private function standing(array $r, int $now): array
    {
        return self::hold($this->bids($r['id']), (int) $r['start_price'], Db::dtToMs($r['window_at']), $now);
    }

    private function create(string $mode, int $now): ?array
    {
        $items = $this->db->all("SELECT id,start_price FROM kg_auction_items WHERE status='OPEN' ORDER BY id");
        if (!$items) return null;
        $item = $items[(intdiv($now, 300000) * 3 + array_search($mode, self::MODES, true)) % count($items)];
        $start = max(100, intdiv((int) $item['start_price'] + 99, 100) * 100);
        $id = bin2hex(random_bytes(16)); $latest = $now + 300000;
        $hidden = in_array($mode, self::HIDDEN, true);
        $window = $hidden ? $latest - 60000 : ($mode === 'japan' ? $now + self::ENTRY_MS : $latest);
        $end = $hidden ? random_int($window, $latest - 1) : $latest;
        $nonce = $hidden ? bin2hex(random_bytes(32)) : null;
        $commit = $nonce !== null ? self::commitment($id, $end, $nonce) : null;
        $this->db->run('INSERT INTO kg_auction2_rounds (id,mode,item_id,start_price,win_points,starts_at,window_at,ends_at,latest_at,nonce,commitment) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
            [$id, $mode, $item['id'], $start, max(0, (int) $this->cfg->get('bid.winPoints')), Db::msToDt($now), Db::msToDt($window), Db::msToDt($end), Db::msToDt($latest), $nonce, $commit]);
        $this->db->run('UPDATE kg_auction2_slots SET round_id=? WHERE mode=?', [$id, $mode]);
        return $this->lock($id);
    }

    public function bid(string $uid, string $id, array $body): array
    {
        $this->enabled();
        ContextCards::only($body, ['amount']);
        $wallet = $this->ledger->lockWallet($uid);
        $r = $this->lock($id);
        $now = $this->db->nowMs();
        if (!$r || $r['status'] !== 'live' || $now >= Db::dtToMs($r['ends_at'])) throw ApiError::conflict('BID_ENDED', '이미 끝난 경매예요. 새로고침해 주세요');
        if (!$wallet['nickname']) throw new ApiError(403, 'NICK_REQUIRED', '닉네임을 먼저 정해 주세요');
        $mine = array_map('intval', array_column($this->db->all('SELECT amount FROM kg_auction2_bids WHERE round_id=? AND member_id=? ORDER BY id', [$id, $uid]), 'amount'));
        if ($r['mode'] === 'japan') {
            $s = $this->standing($r, $now); $value = $body['amount'] ?? null;
            if ($s['done']) throw ApiError::conflict('BID_ENDED', '이미 끝난 경매예요. 새로고침해 주세요');
            if (!is_int($value)) throw ApiError::badRequest('BAD_AMOUNT', '입찰 금액과 단위를 확인해 주세요');
            if ($value !== $s['price']) throw ApiError::conflict('BID_STAGE', '그 단계는 지나갔어요. 지금 값을 확인해 주세요');
            if ($s['stage'] > 0 && !in_array($uid, $s['alive'], true)) throw ApiError::conflict('BID_OUT', '이번 회차에서는 빠졌어요. 다음 회차에 들어와 주세요');
            if (in_array($value, $mine, true)) throw ApiError::conflict('BID_DUPLICATE', '이 단계는 이미 눌렀어요');
            $this->db->run('INSERT INTO kg_auction2_bids (round_id,member_id,amount,created_at) VALUES (?,?,?,?)', [$id, $uid, $value, Db::msToDt($now)]);
            return $this->view($r, $uid);
        }
        $lead = in_array($r['mode'], self::HIDDEN, true) ? $this->db->one('SELECT member_id,amount FROM kg_auction2_bids WHERE round_id=? ORDER BY id DESC LIMIT 1', [$id]) : null;
        $value = self::amount($r['mode'], $body['amount'] ?? null, (int) $r['start_price'], $mine, $lead ? (int) $lead['amount'] : null);
        if ($lead && $lead['member_id'] === $uid) throw ApiError::conflict('BID_LEADING', $r['mode'] === 'reverse' ? '이미 가장 낮은 값을 불렀어요' : '이미 최고 입찰자예요');
        if ($this->db->one('SELECT id FROM kg_auction2_bids WHERE member_id=? AND created_at>? LIMIT 1 OFFSET 1', [$uid, Db::msToDt($now - 1000)])) {
            throw new ApiError(429, 'BID_RATE', '초당 두 번까지 입찰할 수 있어요');
        }
        $this->db->run('INSERT INTO kg_auction2_bids (round_id,member_id,amount,created_at) VALUES (?,?,?,?)', [$id, $uid, $value, Db::msToDt($now)]);
        return $this->view($r, $uid);
    }

    private function settle(array &$r): void
    {
        if ($r['mode'] === 'japan') {
            $s = $this->standing($r, Db::dtToMs($r['latest_at'])); $win = $s['winner']; $r['ends_at'] = Db::msToDt($s['endsAt']);
        } else $win = self::winner($r['mode'], $this->bids($r['id']), (int) $r['start_price'], Db::dtToMs($r['ends_at']));
        $awarded = 0;
        if (($win['member'] ?? null) !== null) {
            $uid = $win['member'];
            // 탈퇴와 경합하면 새 계정/지갑을 만들지 않는다. 지갑 잠금으로 모든 방의 일일 보상을 직렬화한다.
            $account = $this->db->one('SELECT token_version FROM kg_accounts WHERE user_id=? LOCK IN SHARE MODE', [$uid]);
            if (!$account || (int) $account['token_version'] !== 0) {
                $this->ledger->lockWallet($uid);
                $at = $this->db->nowMs(); $day = Db::kstDay($at);
                $inserted = $this->db->run('INSERT IGNORE INTO kg_auction2_awards (user_id,kst_date,round_id) VALUES (?,?,?)', [$uid, $day, $r['id']])->rowCount();
                if ($inserted) $awarded = $this->ledger->credit($uid, (int) $r['win_points'], '이색 경매 낙찰', 'auction2:' . $r['id'], $at);
            }
        }
        $this->db->run("UPDATE kg_auction2_rounds SET status='ended',ends_at=?,winner_member_id=?,win_price=?,awarded_points=? WHERE id=?", [$r['ends_at'], $win['member'] ?? null, $win['price'] ?? null, $awarded, $r['id']]);
        $r['status'] = 'ended';
    }

    /** 허용한 필드만 응답. 봉인·유일가는 남의 금액/유일 여부/순위·선두를 내보내지 않는다. */
    private function view(array $r, string $uid): array
    {
        $ended = $r['status'] === 'ended'; $id = $r['id'];
        $item = $this->db->one('SELECT name FROM kg_auction_items WHERE id=?', [$r['item_id']]);
        $mine = array_map('intval', array_column($this->db->all('SELECT amount FROM kg_auction2_bids WHERE round_id=? AND member_id=? ORDER BY id', [$id, $uid]), 'amount'));
        $count = $this->db->one('SELECT COUNT(DISTINCT member_id) n FROM kg_auction2_bids WHERE round_id=?', [$id]);
        $out = ['id' => $id, 'mode' => $r['mode'], 'item' => ['name' => $item['name'] ?? '경매 상품', 'emoji' => '🎁'],
            'status' => $r['status'], 'startPrice' => $r['mode'] === 'unique' ? 10 : (int) $r['start_price'], 'step' => $r['mode'] === 'unique' ? 10 : 100,
            'maxAmount' => self::MAX_AMOUNT, 'winPoints' => (int) $r['win_points'], 'startsAt' => Db::iso(Db::dtToMs($r['starts_at'])),
            'windowAt' => Db::iso(Db::dtToMs($r['window_at'])), 'latestAt' => Db::iso(Db::dtToMs($r['latest_at'])),
            'participantCount' => (int) $count['n'], 'myAmounts' => $mine];
        if ($r['mode'] === 'japan') {
            $out['step'] = self::rise((int) $r['start_price']);
            if (!$ended) {
                $now = $this->db->nowMs(); $s = $this->standing($r, $now);
                $out += ['stage' => $s['stage'], 'stages' => self::STAGES, 'stagePrice' => $s['price'], 'stageEndsAt' => Db::iso($s['endsAt']), 'alive' => count($s['alive']),
                    'meIn' => in_array($uid, $s['alive'], true), 'pressed' => in_array($s['price'], $mine, true)];
            }
        }
        if ($r['mode'] === 'reverse') $out['drop'] = self::drop((int) $r['start_price']);
        if (in_array($r['mode'], self::HIDDEN, true)) {
            $lead = $this->db->one('SELECT b.amount,b.member_id,w.nickname FROM kg_auction2_bids b LEFT JOIN kg_reward_wallets w ON w.user_id=b.member_id WHERE b.round_id=? ORDER BY b.id DESC LIMIT 1', [$id]);
            $out += ['commitment' => $r['commitment'], 'top' => $lead ? (int) $lead['amount'] : null, 'leader' => $lead ? ($lead['nickname'] ?? '탈퇴한 회원') : null, 'leaderMe' => $lead && $lead['member_id'] === $uid];
        }
        if ($ended) {
            $nick = $r['winner_member_id'] ? $this->db->one('SELECT nickname FROM kg_reward_wallets WHERE user_id=?', [$r['winner_member_id']]) : null;
            $out += ['endsAt' => Db::iso(Db::dtToMs($r['ends_at'])), 'winner' => $r['win_price'] === null ? null : ($nick['nickname'] ?? '탈퇴한 회원'),
                'winnerMe' => $r['winner_member_id'] === $uid, 'price' => $r['win_price'] === null ? null : (int) $r['win_price'], 'awardedPoints' => (int) $r['awarded_points']];
            if (in_array($r['mode'], self::HIDDEN, true)) $out['reveal'] = ['endMs' => Db::dtToMs($r['ends_at']), 'nonce' => $r['nonce']];
        }
        return $out;
    }
}
