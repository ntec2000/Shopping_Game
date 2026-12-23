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
    /** 조회. 돌려줌: approve와 같고, 결제가 취소되어 돈이 돌아갔으면 state 'canceled' */
    public function lookup(array $order): array;
    public function cancel(array $order,int $amount,string $key): bool;
    /** 그 번호($key)의 돌려주기를 결제사에서 조회. 'done' 돌려줌 | 'none' 돌려주지 않음(다시 부탁해도 됨) | null 모름 */
    public function refundState(array $order,string $key): ?string;
    public function webhook(array $headers,string $body): string;
}
