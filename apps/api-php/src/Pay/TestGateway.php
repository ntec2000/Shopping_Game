<?php
declare(strict_types=1);
namespace Kkb\Pay;

final class TestGateway implements Gateway
{
    private function __construct(private string $secret) {}
    public static function select(string $env,string $provider,bool $test,string $secret,array $server): Gateway
    {
        if ($env!=='dev' || !$test || $provider!=='test'
            || !in_array($server['REMOTE_ADDR']??'',['127.0.0.1','::1'],true)
            || !preg_match('/^(localhost|127\.0\.0\.1)(:\d+)?$/D',$server['HTTP_HOST']??'')
            || isset($server['HTTP_X_FORWARDED_FOR']) || isset($server['HTTP_FORWARDED'])) return new OffGateway();
        return new self($secret);
    }
    public function name(): string { return 'test'; }
    public function client(array $order): array { return ['id'=>$order['id']]; }
    public function approve(string $token,array $order): array
    {
        return $token==='test-ok' ? ['id'=>$order['id'],'amount'=>$order['amount'],'state'=>'paid','txn'=>'test-'.$order['id'],'method'=>'test'] : ['state'=>'failed'];
    }
    public function lookup(array $order): array
    {
        return $order['txn'] ? $this->approve('test-ok',$order) : ['state'=>'checking'];
    }
    public function cancel(array $order,int $amount,string $key): bool { return true; }
    public function refundState(array $order,string $key): ?string { return 'done'; }
    public function webhook(array $headers,string $body): string
    {
        if (strlen($this->secret)<32 || !hash_equals(hash_hmac('sha256',$body,$this->secret),$headers['x-test-signature']??''))
            throw new \Kkb\Http\ApiError(403,'SIGNATURE','서명 오류');
        return (string)(json_decode($body,true)['id']??'');
    }
}
