<?php
declare(strict_types=1);
namespace Kkb\Pay;

interface Gateway
{
    public function name(): string;
    public function client(array $order): array;
    /**
     * 승인. 결제 번호($order['id'])를 결제사 멱등 키로 보낸다. 결제사가 '이미 처리됨'이라 하면 ['state'=>'already']를 돌려준다(실패 아님, 조회로 확인).
     * 돌려줌: state paid(id·amount·txn·method와 함께) | failed | checking | already
     */
    public function approve(string $token,array $order): array;
    public function lookup(array $order): array;
    public function cancel(array $order,int $amount,string $key): bool;
    public function webhook(array $headers,string $body): string;
}
