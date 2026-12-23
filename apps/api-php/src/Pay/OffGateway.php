<?php
declare(strict_types=1);
namespace Kkb\Pay;

final class OffGateway implements Gateway
{
    public function name(): string { return ''; }
    public static function stop(): never { throw new \Kkb\Http\ApiError(503,'PAY_OFF','결제 준비 중입니다.'); }
    public function client(array $order): array { self::stop(); }
    public function approve(string $token,array $order): array { self::stop(); }
    public function lookup(array $order): array { self::stop(); }
    public function cancel(array $order,int $amount,string $key): bool { self::stop(); }
    public function refundState(array $order,string $key): ?string { self::stop(); }
    public function webhook(array $headers,string $body): string { self::stop(); }
}
