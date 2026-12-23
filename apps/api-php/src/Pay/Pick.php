<?php
declare(strict_types=1);
namespace Kkb\Pay;

/** 결제사 고르기. 화면(public/index.php)과 예약 작업(bin/pay-sweep.php)이 같은 함수를 쓴다 */
final class Pick
{
    /** @param callable(string,string=):string $conf */
    public static function gateway(callable $conf, array $server): Gateway
    {
        if (PHP_SAPI === 'cli') $server = ['REMOTE_ADDR' => '127.0.0.1', 'HTTP_HOST' => 'localhost']; // 예약 작업: 시험 결제사는 KG_ENV=dev·KG_PAY_TEST=1일 때만 열린다
        return TestGateway::select($conf('KG_ENV', 'production'), $conf('KG_PAY_PROVIDER'), $conf('KG_PAY_TEST') === '1', $conf('KG_PAY_TEST_SECRET'), $server);
    }
}
