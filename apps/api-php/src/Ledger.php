<?php
declare(strict_types=1);

namespace Kkb;

use Kkb\Http\ApiError;

/** 리워드 포인트 append-only 원장. 지갑 행 잠금 + (user_id, source_key) unique로 중복 지급을 막는다. */
final class Ledger
{
    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    /** 탈퇴한 계정인지 (token_version 0). 탈퇴와 엇갈리지 않게 계정 행을 먼저 잠근다: 잠금 순서는 늘 계정 → 지갑 */
    private function left(string $userId): bool
    {
        $a = $this->db->one('SELECT token_version FROM kg_accounts WHERE user_id = ? LOCK IN SHARE MODE', [$userId]);
        return $a && (int) $a['token_version'] === 0;
    }

    /** 지갑 행을 만들고 잠근다. 트랜잭션 안에서 호출. */
    public function lockWallet(string $userId): array
    {
        if ($this->left($userId)) throw new ApiError(401, 'UNAUTHORIZED', '탈퇴한 계정이에요');
        $this->db->run('INSERT IGNORE INTO kg_reward_wallets (user_id) VALUES (?)', [$userId]);
        return $this->db->one('SELECT * FROM kg_reward_wallets WHERE user_id = ? FOR UPDATE', [$userId]);
    }

    /** source_key 앞부분 → 하루 상한 분류. 목록에 없는 적립은 'etc'. */
    private const CATEGORY = ['activity'=>'activity', 'talkmsg'=>'activity', 'evt'=>'activity', 'ctxad'=>'ctxad', 'goals'=>'goals', 'lounge'=>'lounge', 'attendance' => 'attendance', 'timer' => 'timer', 'reserve' => 'etc', 'video' => 'video', 'mini' => 'mini', 'quiz' => 'quiz',
        'bid' => 'auction', 'auction2' => 'auction', 'game' => 'auction', 'live' => 'auction', 'gift' => 'gift', 'roulette' => 'roulette', 'fortune' => 'fortune', 'jackpot' => 'jackpot', 'farm' => 'farm',
        'mission3' => 'mission', 'invite' => 'invite', 'invited' => 'invite', 'referral' => 'invite', 'referred' => 'invite', 'stamp' => 'stamp', 'shopstamp' => 'stamp', 'health' => 'health', 'perk' => 'perk', 'bonuscode' => 'code', 'cashback' => 'cashback'];
    /** 하루 상한에서 빼는 적립 (출석 7일 보너스, 기기 합치기, 관리자 조정) */
    private const EXEMPT = ['welcome', 'invite', 'invited', 'referral', 'referred', 'attendance', 'attendance-week', 'merge', 'admin', 'raffle', 'rankbonus', 'pgift', 'appret', 'promo']; // appret: 까까바로 보내지 못해 돌려받은 포인트 // pgift: 포인트 선물(별도 한도)

    /**
     * 포인트 기록. 적립(+)은 분류별 하루 상한과 전체 하루 상한(daily.total, 기본 50,000P)으로 잘라서 넣는다.
     * @return int 실제로 기록된 포인트 (같은 source_key거나 상한에 걸리면 0)
     */
    public function credit(string $userId, int $amount, string $reason, string $sourceKey, ?int $atMs = null): int
    {
        if ($amount > 0 && $this->left($userId)) return 0; // 봉투 환불·낙찰 보상처럼 탈퇴 뒤에 오는 적립은 버린다
        $this->lockWallet($userId);
        $day = null; $cat = null;
        $prefix = explode(':', $sourceKey, 2)[0];
        if ($amount > 0 && !in_array($prefix, self::EXEMPT, true)) {
            if ($this->db->one('SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key = ?', [$userId, $sourceKey])) return 0;
            // 회차 정산은 DB에서 얻은 판정 시각을 넘겨 자정에도 보상 횟수와 적립 상한의 날짜를 맞춘다.
            $day = Db::kstDay($atMs ?? $this->db->nowMs());
            $cat = self::CATEGORY[$prefix] ?? 'etc';
            $caps = $this->cfg->get('daily.caps');
            if ($cat === 'activity') {
                // 활동은 별도 한도로 관리하고 일부만 지급해 일회용 키를 소진하지 않는다.
                $cap = (int) $caps['activity'];
                if ($cap > 0 && $amount + $this->counter($userId, $day, 'earn_activity') > $cap) return 0;
            } else {
                $room = (int) $this->cfg->get('daily.total') - $this->counter($userId, $day, 'earn_total');
                if (isset($caps[$cat])) $room = min($room, (int) $caps[$cat] - $this->counter($userId, $day, "earn_$cat"));
                $amount = min($amount, max(0, $room));
            }
            if ($amount === 0) return 0;
        }
        $w = $this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ? FOR UPDATE', [$userId]);
        $balance = (int) $w['balance'] + $amount;
        if ($balance < 0) throw ApiError::badRequest('INSUFFICIENT_POINTS', '포인트가 부족해요');
        $ins = $this->db->run(
            'INSERT IGNORE INTO kg_reward_ledger (user_id, amount, reason, source_key, policy_version, balance_after) VALUES (?, ?, ?, ?, ?, ?)',
            [$userId, $amount, $reason, $sourceKey, $this->cfg->get('version'), $balance],
        );
        if ($ins->rowCount() === 0) return 0;
        $this->db->run('UPDATE kg_reward_wallets SET balance = ? WHERE user_id = ?', [$balance, $userId]);
        if ($day !== null) {
            if ($cat !== 'activity') $this->bump($userId, $day, 'earn_total', $amount);
            $this->bump($userId, $day, "earn_$cat", $amount);
        }
        return $amount;
    }

    /** 오늘 적립 현황: 전체·분류별 [받은 양, 상한] */
    public function today(string $userId): array
    {
        $day = Db::kstDay($this->db->nowMs());
        $rows = $this->db->all("SELECT counter, value FROM kg_daily_reward_counters WHERE user_id = ? AND kst_date = ? AND counter LIKE 'earn\\_%'", [$userId, $day]);
        $got = array_column($rows, 'value', 'counter');
        $by = [];
        foreach ($this->cfg->get('daily.caps') as $k => $cap) $by[$k] = ['earned' => (int) ($got["earn_$k"] ?? 0), 'cap' => (int) $cap];
        return ['earned' => (int) ($got['earn_total'] ?? 0), 'cap' => (int) $this->cfg->get('daily.total'), 'byCategory' => $by];
    }

    public function counter(string $userId, string $day, string $name): int
    {
        $r = $this->db->one('SELECT value FROM kg_daily_reward_counters WHERE user_id = ? AND kst_date = ? AND counter = ? FOR UPDATE', [$userId, $day, $name]);
        return $r ? (int) $r['value'] : 0;
    }

    public function bump(string $userId, string $day, string $name, int $by = 1): int
    {
        $this->db->run('INSERT INTO kg_daily_reward_counters (user_id, kst_date, counter, value) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE value = value + VALUES(value)', [$userId, $day, $name, $by]);
        return $this->counter($userId, $day, $name);
    }
}
