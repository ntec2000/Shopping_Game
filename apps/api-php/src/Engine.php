<?php
declare(strict_types=1);

namespace Kkb;

/**
 * 경매 할인 게임 규칙 엔진 (packages/engine의 PHP 이식).
 * 순수 함수: DB·시간·난수 생성기를 직접 쓰지 않는다. 금액은 원 단위 int(64비트), 비율은 permille int.
 * 두 구현의 일치는 tests/vectors.json(TS 엔진이 생성)으로 검증한다.
 */
final class Engine
{
    public const MIN_RATE = 1;   // 0.1%
    public const MAX_RATE = 100; // 10.0%

    /** P × permille / 1000, 내림 (ASSUMPTION A-11) */
    public static function permilleOf(int $amount, int $permille): int
    {
        if ($permille < 0) throw new EngineError('INVALID_PERMILLE', 'permille은 0 이상이어야 합니다');
        return intdiv($amount * $permille, 1000);
    }

    /** |C − B| ≤ T → WON (우선), C < B − T → BUSTED, 아니면 ACTIVE */
    public static function judge(int $current, int $bid, int $tolerance): string
    {
        if (abs($current - $bid) <= $tolerance) return 'WON';
        if ($current < $bid - $tolerance) return 'BUSTED';
        return 'ACTIVE';
    }

    /** @return array{startPrice:int,bidPrice:int,currentPrice:int,tolerance:int,status:string,requestCount:int} */
    public static function createRound(int $startPrice, int $bidPrice, int $tolerancePermille = 0): array
    {
        if ($startPrice <= 0) throw new EngineError('INVALID_PRICE', '시작가는 0보다 커야 합니다');
        if ($bidPrice <= 0 || $bidPrice >= $startPrice) throw new EngineError('INVALID_BID', '입찰가는 0보다 크고 시작가보다 작아야 합니다');
        return [
            'startPrice' => $startPrice, 'bidPrice' => $bidPrice, 'currentPrice' => $startPrice,
            'tolerance' => self::permilleOf($startPrice, $tolerancePermille), 'status' => 'ACTIVE', 'requestCount' => 0,
        ];
    }

    /**
     * @param array{startPrice:int,bidPrice:int,currentPrice:int,tolerance:int,status:string,requestCount:int} $round
     * @param callable():int $pickRate 1~100 permille 정수를 돌려주는 함수 (운영: random_int CSPRNG)
     * @return array{round:array, ratePermille:int, decrease:int}
     */
    public static function applyDiscount(array $round, callable $pickRate): array
    {
        if ($round['status'] !== 'ACTIVE') throw new EngineError('ROUND_FINISHED', '이미 끝난 라운드입니다');
        $rate = $pickRate();
        if (!is_int($rate) || $rate < self::MIN_RATE || $rate > self::MAX_RATE) {
            throw new EngineError('INVALID_RATE', '할인율은 1~100 permille 정수여야 합니다');
        }
        $decrease = self::permilleOf($round['startPrice'], $rate);
        $current = $round['currentPrice'] - $decrease;
        $round['currentPrice'] = $current;
        $round['status'] = self::judge($current, $round['bidPrice'], $round['tolerance']);
        $round['requestCount']++;
        return ['round' => $round, 'ratePermille' => $rate, 'decrease' => $decrease];
    }

    /** '범위 확장': T = P × permille / 1000, 즉시 재판정 (ASSUMPTION A-27) */
    public static function applyTolerance(array $round, int $permille): array
    {
        if ($round['status'] !== 'ACTIVE') throw new EngineError('ROUND_FINISHED', '이미 끝난 라운드입니다');
        $round['tolerance'] = self::permilleOf($round['startPrice'], $permille);
        $round['status'] = self::judge($round['currentPrice'], $round['bidPrice'], $round['tolerance']);
        return $round;
    }

    public static function cryptoRate(): int
    {
        return random_int(self::MIN_RATE, self::MAX_RATE);
    }
}
