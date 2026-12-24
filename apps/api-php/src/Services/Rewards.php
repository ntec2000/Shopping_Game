<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Coupons\CouponClient;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/** 출석·20분 타이머·예약·초대·교환. 모든 시간 판정은 DB 서버 시간, 날짜는 KST. */
final class Rewards
{
    public function __construct(
        private readonly Db $db,
        private readonly Config $cfg,
        private readonly Ledger $ledger,
        private readonly CouponClient $coupons,
        private readonly bool $mockCoupons,
    ) {}

    public function summary(string $userId): array
    {
        $now = $this->db->nowMs();
        $day = Db::kstDay($now);
        $this->db->run('INSERT IGNORE INTO kg_reward_wallets (user_id) VALUES (?)', [$userId]);
        $w = $this->db->one('SELECT * FROM kg_reward_wallets WHERE user_id = ?', [$userId]);
        $cnt = fn (string $n) => (int) ($this->db->one('SELECT value FROM kg_daily_reward_counters WHERE user_id = ? AND kst_date = ? AND counter = ?', [$userId, $day, $n])['value'] ?? 0);

        $yesterday = Db::kstDay($now - 86_400_000);
        $last = $w['attendance_last_day'];
        $alive = $last === $day || $last === $yesterday;
        $timerClaimed = $cnt('timer_claims');
        $next = Db::dtToMs($w['timer_next_claim_at']);
        $timerState = $timerClaimed >= $this->cfg->get('timer.dailyLimit') ? 'limit' : ($next === null ? 'idle' : ($now >= $next ? 'claimable' : 'running'));
        $reserveFor = $w['reserve_for'];
        $videos = $cnt('video_done');

        return [
            'points' => (int) $w['balance'],
            'coupons' => $this->coupons->available($userId),
            'payoutEnabled' => (bool) $this->cfg->get('payoutEnabled'),
            'policyVersion' => (string) $this->cfg->get('version'),
            'attendance' => [
                'streak' => $alive ? (int) $w['attendance_streak'] : 0,
                'todayClaimed' => $last === $day,
                'rewards' => $this->cfg->get('attendanceRewards'),
                'periodLabel' => '하루라도 빠지면 1일차부터 다시 시작해요',
                'weekBonus' => (int) $this->cfg->get('attendanceWeekBonus'),
            ],
            'timer' => [
                'state' => $timerState, 'nextClaimAt' => Db::iso($next), 'claimedToday' => $timerClaimed,
                'dailyLimit' => $this->cfg->get('timer.dailyLimit'), 'reward' => $this->cfg->get('timer.reward'), 'intervalSec' => $this->cfg->get('timer.intervalSec'),
            ],
            'video' => ['todayVideos' => $videos, 'dailyLimit' => (int) $this->cfg->get('video.dailyLimit'), 'points' => (int) $this->cfg->get('video.points'), 'adPoints' => (int) $this->cfg->get('video.adPoints')],
            'today' => $this->ledger->today($userId),
            'linked' => ($this->db->one('SELECT linked_member_id FROM kg_accounts WHERE user_id = ?', [$userId])['linked_member_id'] ?? null) !== null,
            'reserve' => ['state' => $reserveFor === null ? 'none' : ($reserveFor <= $day ? 'claimable' : 'reserved'), 'reward' => $this->cfg->get('reserveReward')],
            'game' => ['todayWins' => $cnt('game_wins'), 'winReward' => $this->cfg->get('game.winReward'), 'dailyWinRewardLimit' => $this->cfg->get('game.dailyWinRewardLimit')],
        ];
    }

    /**
     * 포인트 누적 현황 (그래프용): 최근 7·30·90일의 날짜별(KST) 적립·사용과 그날 끝 잔액.
     * 기기 합치기(merge:)는 적립·사용에서 빼고 잔액에만 반영한다.
     */
    public function stats(string $userId, int $days): array
    {
        if (!in_array($days, [7, 30, 90], true)) $days = 7;
        $now = $this->db->nowMs();
        $today = Db::kstDay($now);
        $first = gmdate('Y-m-d', strtotime("$today -" . ($days - 1) . ' day'));
        $since = Db::msToDt(strtotime("$first 00:00:00 UTC") * 1000 - 9 * 3_600_000); // KST 0시
        $rows = $this->db->all("SELECT DATE(created_at + INTERVAL 9 HOUR) d,
                SUM(CASE WHEN amount > 0 AND source_key NOT LIKE 'merge:%' AND source_key NOT LIKE 'pgift:%' THEN amount ELSE 0 END) earned,
                SUM(CASE WHEN amount < 0 AND source_key NOT LIKE 'merge:%' THEN -amount ELSE 0 END) spent,
                SUM(amount) net
            FROM kg_reward_ledger WHERE user_id = ? AND created_at >= ? GROUP BY d", [$userId, $since]);
        $by = [];
        foreach ($rows as $r) $by[(string) $r['d']] = $r;
        $balance = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$userId])['balance'] ?? 0);
        $out = []; $run = $balance; $total = 0; $best = null;
        for ($i = 0; $i < $days; $i++) { // 오늘부터 거꾸로: 그날 끝 잔액 = 다음 날 끝 잔액 - 다음 날 변화
            $d = gmdate('Y-m-d', strtotime("$today -$i day"));
            $r = $by[$d] ?? null;
            $e = (int) ($r['earned'] ?? 0);
            $out[] = ['date' => $d, 'earned' => $e, 'spent' => (int) ($r['spent'] ?? 0), 'balance' => $run];
            $run -= (int) ($r['net'] ?? 0);
            $total += $e;
            if ($e > 0 && ($best === null || $e > $best['earned'])) $best = ['date' => $d, 'earned' => $e];
        }
        // 기간 동안 쓴 포인트: 할인권 교환 / 아이템 구매(게임 아이템 할인권·프로필 꾸미기) / 그 밖
        $use = $this->db->all("SELECT CASE WHEN o.item_id LIKE 'item-%' OR l.source_key LIKE 'decor:%' THEN 'item' WHEN l.source_key LIKE 'exchange:%' THEN 'coupon' ELSE 'other' END k, SUM(-l.amount) s
            FROM kg_reward_ledger l LEFT JOIN kg_coupon_exchange_orders o ON o.id = SUBSTRING(l.source_key, 10) AND l.source_key LIKE 'exchange:%'
            WHERE l.user_id = ? AND l.created_at >= ? AND l.amount < 0 AND l.source_key NOT LIKE 'merge:%' GROUP BY k", [$userId, $since]);
        $spentBy = ['coupon' => 0, 'item' => 0, 'other' => 0];
        foreach ($use as $u) $spentBy[$u['k']] = (int) $u['s'];
        $life = (int) ($this->db->one("SELECT COALESCE(SUM(amount),0) s FROM kg_reward_ledger WHERE user_id = ? AND amount > 0 AND source_key NOT LIKE 'merge:%' AND source_key NOT LIKE 'pgift:%'", [$userId])['s'] ?? 0);
        return ['range' => ['from' => $first, 'to' => $today, 'days' => $days], 'days' => array_reverse($out), 'balance' => $balance,
            'periodEarned' => $total, 'todayEarned' => $out[0]['earned'], 'avgEarned' => intdiv($total, $days), 'best' => $best, 'lifetimeEarned' => $life,
            'periodSpent' => array_sum($spentBy), 'spentBy' => $spentBy];
    }

    /** 활동 묶음: 원장 열쇠의 앞부분(활동은 종류) → 그래프에서 한 색으로 보일 이름. 없는 것은 etc */
    private const EARN_GROUP = [
        'talk' => ['talkmsg', 'friend', 'chon', 'chonAsk', 'visit', 'invite', 'invited', 'referral', 'referred', 'talk', 'card', 'ai', 'call', 'greet', 'join'],
        'post' => ['like', 'comment', 'share', 'post', 'blog', 'media', 'browse', 'profile', 'gotLike', 'gotComment', 'gotShare', 'likes10', 'likes50', 'likes100', 'answer', 'market', 'work', 'news', 'photo', 'air'],
        'game' => ['game', 'mini', 'live', 'bid', 'auction2', 'haggle', 'jackpot', 'roulette', 'lounge', 'quiz', 'farm', 'play', 'pet', 'perk', 'rankbonus'],
        'video' => ['video', 'ad', 'ctxad'],
        'daily' => ['gift', 'fortune', 'attendance', 'attendance-week', 'timer', 'mission3', 'goals', 'reserve', 'raffle', 'health', 'walk', 'sleep', 'sing', 'plan', 'test', 'welcome', 'money', 'promo'],
    ];

    /** GET /v1/rewards/earned 내가 활동해서 받은 포인트(본인 것만): 이번 달과 앞선 다섯 달을 날짜·묶음별로 합친다. 합치기, 주고받은 선물, 돌려받은 포인트, 관리자 조정은 활동이 아니라서 뺀다 */
    public function earned(string $userId): array
    {
        $today = Db::kstDay($this->db->nowMs()); $from = gmdate('Y-m-d', strtotime(substr($today, 0, 7) . '-01 -5 month'));
        $since = Db::msToDt(strtotime("$from 00:00:00 UTC") * 1000 - 9 * 3_600_000);
        $rows = $this->db->all("SELECT DATE(created_at + INTERVAL 9 HOUR) d, SUBSTRING_INDEX(source_key, ':', 1) p, IF(source_key LIKE 'evt:%' OR source_key LIKE 'activity:%', SUBSTRING_INDEX(SUBSTRING_INDEX(source_key, ':', 3), ':', -1), '') k, SUM(amount) s
            FROM kg_reward_ledger WHERE user_id = ? AND created_at >= ? AND amount > 0 GROUP BY d, p, k", [$userId, $since]);
        $of = []; foreach (self::EARN_GROUP as $g => $names) foreach ($names as $n) $of[$n] = $g;
        $sum = [];
        foreach ($rows as $r) {
            if (in_array($r['p'], ['merge', 'pgift', 'appret', 'admin'], true)) continue;
            $g = $of[$r['k'] !== '' ? $r['k'] : $r['p']] ?? 'etc'; $sum[$r['d']][$g] = ($sum[$r['d']][$g] ?? 0) + (int) $r['s'];
        }
        ksort($sum); $out = [];
        foreach ($sum as $d => $by) foreach ($by as $g => $n) $out[] = ['date' => (string) $d, 'group' => $g, 'points' => $n];
        $months = $this->db->all("SELECT DATE_FORMAT(created_at + INTERVAL 9 HOUR, '%Y-%m') m, SUM(GREATEST(amount, 0)) plus, SUM(LEAST(amount, 0)) minus FROM kg_reward_ledger WHERE user_id = ? AND created_at >= ? AND amount <> 0 GROUP BY m ORDER BY m DESC", [$userId, $since]);
        return ['today' => $today, 'from' => $from, 'rows' => $out, 'months' => array_map(fn ($r) => ['month' => $r['m'], 'plus' => (int) $r['plus'], 'minus' => (int) $r['minus']], $months)];
    }

    public function ledgerList(string $userId): array
    {
        $rows = $this->db->all('SELECT id, amount, reason, balance_after, created_at FROM kg_reward_ledger WHERE user_id = ? AND amount <> 0 AND created_at >= UTC_TIMESTAMP() - INTERVAL 90 DAY ORDER BY id DESC LIMIT 500', [$userId]);
        return array_map(fn ($r) => [
            'id' => (string) $r['id'], 'at' => Db::iso(Db::dtToMs($r['created_at'])), 'amount' => (int) $r['amount'],
            'reason' => $r['reason'], 'balanceAfter' => (int) $r['balance_after'],
        ], $rows);
    }

    public function claimAttendance(string $userId): array
    {
        $this->db->tx(function () use ($userId) {
            $now = $this->db->nowMs();
            $day = Db::kstDay($now);
            $w = $this->ledger->lockWallet($userId);
            if ($w['attendance_last_day'] === $day) throw ApiError::conflict('ALREADY_CLAIMED', '오늘 출석은 이미 받았어요');
            $continued = $w['attendance_last_day'] === Db::kstDay($now - 86_400_000);
            $streak = $continued ? ((int) $w['attendance_streak'] % 7) + 1 : 1;
            $this->db->run('UPDATE kg_reward_wallets SET attendance_streak = ?, attendance_last_day = ? WHERE user_id = ?', [$streak, $day, $userId]);
            $this->db->run('INSERT INTO kg_mission_claims (user_id, mission_id, period_key) VALUES (?, ?, ?)', [$userId, 'attendance', $day]);
            $this->ledger->credit($userId, (int) $this->cfg->get('attendanceRewards')[$streak - 1], "출석 {$streak}일차", "attendance:$day");
            if ($streak === 7) $this->ledger->credit($userId, (int) $this->cfg->get('attendanceWeekBonus'), '출석 7일 완성 보너스', "attendance-week:$day");
        });
        return $this->summary($userId);
    }

    public function startTimer(string $userId): array
    {
        $this->db->tx(function () use ($userId) {
            $now = $this->db->nowMs();
            $w = $this->ledger->lockWallet($userId);
            if ($w['timer_next_claim_at'] !== null) throw ApiError::conflict('TIMER_RUNNING', '타이머가 이미 돌고 있어요');
            if ($this->ledger->counter($userId, Db::kstDay($now), 'timer_claims') >= $this->cfg->get('timer.dailyLimit')) {
                throw ApiError::conflict('DAILY_LIMIT', '오늘 받을 수 있는 횟수를 다 썼어요');
            }
            $this->db->run('UPDATE kg_reward_wallets SET timer_next_claim_at = ? WHERE user_id = ?', [Db::msToDt($now + $this->cfg->get('timer.intervalSec') * 1000), $userId]);
        });
        return $this->summary($userId);
    }

    public function claimTimer(string $userId): array
    {
        $this->db->tx(function () use ($userId) {
            $now = $this->db->nowMs();
            $day = Db::kstDay($now);
            $w = $this->ledger->lockWallet($userId);
            $limit = (int) $this->cfg->get('timer.dailyLimit');
            $claimed = $this->ledger->counter($userId, $day, 'timer_claims');
            if ($claimed >= $limit) throw ApiError::conflict('DAILY_LIMIT', '오늘 받을 수 있는 횟수를 다 썼어요');
            $next = Db::dtToMs($w['timer_next_claim_at']);
            if ($next === null) throw ApiError::conflict('TIMER_NOT_STARTED', '먼저 타이머를 시작하세요');
            if ($now < $next) throw ApiError::conflict('TOO_EARLY', '아직 받을 수 없어요', $next - $now);
            $claimed = $this->ledger->bump($userId, $day, 'timer_claims');
            $this->ledger->credit($userId, (int) $this->cfg->get('timer.reward'), '20분 타임 혜택', "timer:$day:$claimed");
            // 수령 성공 시 다음 1200초 시작, 미수령 중첩 없음
            $nextAt = $claimed >= $limit ? null : Db::msToDt($now + $this->cfg->get('timer.intervalSec') * 1000);
            $this->db->run('UPDATE kg_reward_wallets SET timer_next_claim_at = ? WHERE user_id = ?', [$nextAt, $userId]);
        });
        return $this->summary($userId);
    }

    public function reserveTomorrow(string $userId): array
    {
        $this->db->tx(function () use ($userId) {
            $w = $this->ledger->lockWallet($userId);
            if ($w['reserve_for'] !== null) throw ApiError::conflict('ALREADY_RESERVED', '이미 예약했어요');
            $this->db->run('UPDATE kg_reward_wallets SET reserve_for = ? WHERE user_id = ?', [Db::kstDay($this->db->nowMs() + 86_400_000), $userId]);
        });
        return $this->summary($userId);
    }

    public function claimReserve(string $userId): array
    {
        $this->db->tx(function () use ($userId) {
            $day = Db::kstDay($this->db->nowMs());
            $w = $this->ledger->lockWallet($userId);
            if ($w['reserve_for'] === null || $w['reserve_for'] > $day) throw ApiError::conflict('NOT_YET', '예약한 날에 받을 수 있어요');
            $this->ledger->credit($userId, (int) $this->cfg->get('reserveReward'), '내일 받기 예약 보상', 'reserve:' . $w['reserve_for']);
            $this->db->run('UPDATE kg_reward_wallets SET reserve_for = NULL WHERE user_id = ?', [$userId]);
        });
        return $this->summary($userId);
    }

    public function lounge(string $uid, array $body, string $key): array
    {
        return $this->db->tx(function () use ($uid,$body,$key) {
            $wallet = $this->ledger->lockWallet($uid);
            $day = Db::kstDay($this->db->nowMs());
            $left = max(0, (int)$this->cfg->get('lounge.dailyLimit') - $this->ledger->counter($uid,$day,'lounge_done'));
            $credit = 0;
            if ($left && ($body['game']??null)==='breakout' && is_int($body['level']??null) && $body['level']>0
                && is_int($body['ms']??null) && $body['ms']>=20000) {
                $credit = $this->ledger->credit($uid,(int)$this->cfg->get('lounge.breakout'),'라운지 벽돌 깨기',"lounge:$key");
                if ($credit) {
                    $this->ledger->bump($uid,$day,'lounge_done');
                    $left--;
                }
            }
            return ['credited'=>$credit,'points'=>(int)$wallet['balance']+$credit,'left'=>$left];
        });
    }

    /** 원 금액이 있는 할인권은 여기서 바꾸지 않는다: 게임으로 받은 포인트가 섞이기 때문. 까까바 앱으로 보내기(AppSend)만 쓴다. 저장된 옛 정책에 cp-1000이 남아 있어도 뺀다 */
    public function catalog(): array { return array_values(array_filter($this->cfg->get('exchange'), fn ($e) => (int) $e['faceValueWon'] === 0)); }

    /**
     * 포인트 → 게임 아이템 할인권. 같은 트랜잭션에서 차감·지급 (SETTLED).
     */
    public function exchange(string $userId, mixed $itemId, string $idemKey): array
    {
        $item = null;
        foreach ($this->catalog() as $e) if ($e['id'] === $itemId) $item = $e;
        if (!$item) throw ApiError::badRequest('UNKNOWN_ITEM', '없는 교환 상품입니다');
        return $this->db->tx(function () use ($userId, $item, $idemKey) {
            $this->ledger->lockWallet($userId);
            $done = $this->db->one('SELECT id, item_id, status, coupon_code FROM kg_coupon_exchange_orders WHERE user_id = ? AND idempotency_key = ?', [$userId, $idemKey]);
            if ($done) return ['id' => $done['id'], 'itemId' => $done['item_id'], 'status' => $done['status'], 'couponCode' => $done['coupon_code']];
            $id = bin2hex(random_bytes(16));
            $this->ledger->credit($userId, -(int) $item['costPoints'], '교환: ' . $item['title'], "exchange:$id");
            $this->db->run("INSERT INTO kg_coupon_exchange_orders (id, user_id, item_id, cost_points, idempotency_key, status) VALUES (?, ?, ?, ?, ?, 'SETTLED')", [$id, $userId, $item['id'], $item['costPoints'], $idemKey]);
            $this->coupons->grant($userId, 1, $idemKey);
            return ['id' => $id, 'itemId' => $item['id'], 'status' => 'SETTLED', 'couponCode' => null];
        });
    }

    /** 내 할인권 (보관·발급) */
    public function coupons(string $userId): array
    {
        return array_map(fn ($r) => ['id' => $r['id'], 'title' => $r['item_id'] === 'cp-1000' ? '까까바 1,000원 할인권' : $r['item_id'], 'faceValueWon' => (int) $r['face_value_won'],
            'code' => $r['coupon_code'], 'status' => $r['status'], 'at' => Db::iso(Db::dtToMs($r['created_at']))],
            $this->db->all("SELECT id, item_id, face_value_won, coupon_code, status, created_at FROM kg_coupon_exchange_orders WHERE user_id = ? AND coupon_code IS NOT NULL ORDER BY created_at DESC LIMIT 50", [$userId]));
    }

}
