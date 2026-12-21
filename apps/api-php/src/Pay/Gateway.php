<?php
declare(strict_types=1);
namespace Kkb\Pay;

interface Gateway
{
    public function name(): string;
    public function client(array $order): array;
    public function approve(string $token,array $order): array;
    public function lookup(array $order): array;
    public function cancel(array $order,int $amount,string $key): bool;
    public function webhook(array $headers,string $body): string;
}
