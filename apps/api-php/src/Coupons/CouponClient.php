<?php
declare(strict_types=1);

namespace Kkb\Coupons;

/**
 * 까까바 할인권 원장 클라이언트. 원장은 까까바가 가진다 (ADR 0003).
 * 게임은 hold → settle / release 로만 호출하고, 모든 호출은 멱등키를 갖는다.
 */
interface CouponClient
{
    public function available(string $userId): int;
    /** @return string holdId. 잔액 부족이면 ApiError 422 */
    public function hold(string $userId, int $quantity, string $idempotencyKey): string;
    public function settle(string $holdId): void;
    public function release(string $holdId): void;
    /** 포인트 교환으로 할인권을 지급 (게임 아이템용 1장) */
    public function grant(string $userId, int $quantity, string $idempotencyKey): void;
}
