<?php
declare(strict_types=1);

namespace Kkb\Coupons;

use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 개발용 mock: 같은 DB의 kg_mock_coupon_* 테이블을 쓴다. 실제 까까바 할인권과 무관하다.
 * 호출한 쪽 트랜잭션 안에서 실행되므로 게임 상태와 원자적으로 바뀐다 (실제 외부 API는 outbox 필요).
 */
final class MockCouponClient implements CouponClient
{
    private const START = 5;

    public function __construct(private readonly Db $db) {}

    private function wallet(string $userId): array
    {
        $this->db->run('INSERT IGNORE INTO kg_mock_coupon_wallets (user_id, available, held) VALUES (?, ?, 0)', [$userId, self::START]);
        return $this->db->one('SELECT available, held FROM kg_mock_coupon_wallets WHERE user_id = ? FOR UPDATE', [$userId]);
    }

    public function available(string $userId): int
    {
        $r = $this->db->one('SELECT available FROM kg_mock_coupon_wallets WHERE user_id = ?', [$userId]);
        return $r ? (int) $r['available'] : self::START;
    }

    public function hold(string $userId, int $quantity, string $idempotencyKey): string
    {
        $holdId = 'mock-' . substr(hash('sha256', $userId . ':' . $idempotencyKey), 0, 40);
        $existing = $this->db->one('SELECT hold_id FROM kg_mock_coupon_holds WHERE hold_id = ?', [$holdId]);
        if ($existing) return $holdId; // 멱등
        $w = $this->wallet($userId);
        if ((int) $w['available'] < $quantity) throw ApiError::badRequest('INSUFFICIENT_COUPONS', '할인권이 부족해요');
        $this->db->run('UPDATE kg_mock_coupon_wallets SET available = available - ?, held = held + ? WHERE user_id = ?', [$quantity, $quantity, $userId]);
        $this->db->run("INSERT INTO kg_mock_coupon_holds (hold_id, user_id, quantity, state) VALUES (?, ?, ?, 'HELD')", [$holdId, $userId, $quantity]);
        return $holdId;
    }

    public function settle(string $holdId): void
    {
        $h = $this->db->one("SELECT user_id, quantity, state FROM kg_mock_coupon_holds WHERE hold_id = ? FOR UPDATE", [$holdId]);
        if (!$h || $h['state'] !== 'HELD') return;
        $this->db->run('UPDATE kg_mock_coupon_wallets SET held = held - ? WHERE user_id = ?', [$h['quantity'], $h['user_id']]);
        $this->db->run("UPDATE kg_mock_coupon_holds SET state = 'SETTLED' WHERE hold_id = ?", [$holdId]);
    }

    public function release(string $holdId): void
    {
        $h = $this->db->one("SELECT user_id, quantity, state FROM kg_mock_coupon_holds WHERE hold_id = ? FOR UPDATE", [$holdId]);
        if (!$h || $h['state'] !== 'HELD') return;
        $this->db->run('UPDATE kg_mock_coupon_wallets SET held = held - ?, available = available + ? WHERE user_id = ?', [$h['quantity'], $h['quantity'], $h['user_id']]);
        $this->db->run("UPDATE kg_mock_coupon_holds SET state = 'RELEASED' WHERE hold_id = ?", [$holdId]);
    }

    public function grant(string $userId, int $quantity, string $idempotencyKey): void
    {
        $this->wallet($userId);
        $this->db->run('UPDATE kg_mock_coupon_wallets SET available = available + ? WHERE user_id = ?', [$quantity, $userId]);
    }
}
