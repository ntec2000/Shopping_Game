<?php
declare(strict_types=1);

namespace Kkb;

use Kkb\Http\ApiError;

/** 리워드 포인트 append-only 원장. 지갑 행 잠금 + (user_id, source_key) unique로 중복 지급을 막는다. */
final class Ledger
{
    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    /** 지갑 행을 만들고 잠근다. 트랜잭션 안에서 호출. */
    public function lockWallet(string $userId): array
    {
        $this->db->run('INSERT IGNORE INTO kg_reward_wallets (user_id) VALUES (?)', [$userId]);
        return $this->db->one('SELECT * FROM kg_reward_wallets WHERE user_id = ? FOR UPDATE', [$userId]);
    }

    /** @return bool 실제로 기록됐는지 (같은 source_key면 false) */
    public function credit(string $userId, int $amount, string $reason, string $sourceKey): bool
    {
        $w = $this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ? FOR UPDATE', [$userId]);
        $balance = (int) $w['balance'] + $amount;
        if ($balance < 0) throw ApiError::badRequest('INSUFFICIENT_POINTS', '포인트가 부족해요');
        $ins = $this->db->run(
            'INSERT IGNORE INTO kg_reward_ledger (user_id, amount, reason, source_key, policy_version, balance_after) VALUES (?, ?, ?, ?, ?, ?)',
            [$userId, $amount, $reason, $sourceKey, $this->cfg->get('version'), $balance],
        );
        if ($ins->rowCount() === 0) return false;
        $this->db->run('UPDATE kg_reward_wallets SET balance = ? WHERE user_id = ?', [$balance, $userId]);
        return true;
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
