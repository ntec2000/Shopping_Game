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
    /**
     * 돌려주기. true: 결제사가 받음. false: 결제사가 분명히 거절함(이때만 장부를 되돌린다).
     * '처리 중'·시간 초과·알 수 없음은 false가 아니라 RuntimeException으로 넘긴다(false+조회 '없음'이면 거절로 닫힌다).
     */
    public function cancel(array $order,int $amount,string $key): bool;
    /** 그 번호($key)의 돌려주기를 결제사에서 조회. 'done' 돌려줌 | 'none' 돌려주지 않음(다시 부탁해도 됨) | null 모름 */
    public function refundState(array $order,string $key): ?string;
    public function webhook(array $headers,string $body): string;
}
