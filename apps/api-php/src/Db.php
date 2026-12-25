<?php
declare(strict_types=1);

namespace Kkb;

use PDO;

/** PDO 래퍼. 세션 시간대는 UTC, 실제 prepared statement 사용 (SQL injection 방지). */
final class Db
{
    public readonly PDO $pdo;
    private ?PDO $side = null;
    /** @var array{string,string,string} */
    private readonly array $conn;

    public function __construct(string $dsn, string $user, string $pass)
    {
        $this->conn = [$dsn, $user, $pass];
        $this->pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_STRINGIFY_FETCHES => false,
        ]);
        $this->pdo->exec("SET time_zone = '+00:00', SESSION tx_isolation = 'READ-COMMITTED'");
    }

    /** @param array<int|string,mixed> $params */
    public function run(string $sql, array $params = []): \PDOStatement
    {
        for ($attempt = 1; ; $attempt++) {
            try {
                $st = $this->pdo->prepare($sql);
                $st->execute($params);
                return $st;
            } catch (\PDOException $e) {
                // 트랜잭션 밖의 한 문장은 교착 때 서버가 되돌렸으니 다시 해도 두 번 들어가지 않는다. 트랜잭션 안이면 tx()가 통째로 다시 한다
                if (self::busy($e) && $attempt < 8 && !$this->pdo->inTransaction()) { self::pause($attempt); continue; }
                throw $e;
            }
        }
    }

    /** 교착(1213)·잠금 대기 초과(1205) */
    public static function busy(\Throwable $e): bool { return $e instanceof \PDOException && in_array((int) ($e->errorInfo[1] ?? 0), [1213, 1205], true); }
    private static function pause(int $attempt): void { usleep(random_int(10_000, 40_000) * $attempt); } // 몰린 요청이 같은 때 다시 부딪치지 않게 흩는다

    public function one(string $sql, array $params = []): ?array
    {
        $row = $this->run($sql, $params)->fetch();
        return $row === false ? null : $row;
    }

    public function all(string $sql, array $params = []): array { return $this->run($sql, $params)->fetchAll(); }
    public function inTx(): bool { return $this->pdo->inTransaction(); }
    /**
     * 한도 세기는 요청의 거래 밖(따로 연 연결, 자동 커밋)에서 한다. 거절로 거래가 되돌아가도 센 횟수는 남는다.
     * $window가 null이면 오늘(UTC_DATE). 이번까지 센 수를 돌려준다
     */
    public function hit(string $key, ?string $window = null): int
    {
        $w = $window === null ? 'UTC_DATE()' : '?'; $a = $window === null ? [$key] : [$key, $window];
        $this->outside("INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES (?, $w, 1) ON DUPLICATE KEY UPDATE hits = hits + 1", $a);
        $st = $this->side->prepare("SELECT hits FROM kg_rate_limits WHERE user_id = ? AND window_start = $w"); $st->execute($a);
        return (int) $st->fetchColumn();
    }
    /** 거래가 되돌아가도 남아야 하는 한 줄(한도·그날 센 값)을 따로 연 연결로 적는다 */
    public function outside(string $sql, array $params = []): void
    {
        $this->side ??= (function () { $p = new PDO(...[...$this->conn, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES => false]]); $p->exec("SET time_zone = '+00:00', SESSION tx_isolation = 'READ-COMMITTED'"); return $p; })();
        $this->side->prepare($sql)->execute($params);
    }

    /**
     * 트랜잭션. 교착(1213)·잠금 대기 초과(1205)는 거래 전체를 최대 8번까지 다시 한다(안의 포인트·할인도 함께 되돌려지므로 두 번 처리되지 않는다).
     * @template T
     * @param callable():T $fn
     * @return T
     */
    public function tx(callable $fn): mixed
    {
        for ($attempt = 1; ; $attempt++) {
            $this->pdo->beginTransaction();
            try {
                $result = $fn();
                $this->pdo->commit();
                return $result;
            } catch (\Throwable $e) {
                if ($this->pdo->inTransaction()) $this->pdo->rollBack();
                if (self::busy($e) && $attempt < 8) { self::pause($attempt); continue; }
                throw $e;
            }
        }
    }

    /** DB 서버의 UTC 현재 시각 (ms). 서버 시간 권위: PHP 워커 시계 대신 DB 시계를 쓴다. */
    public function nowMs(): int
    {
        $v = $this->pdo->query("SELECT UNIX_TIMESTAMP(UTC_TIMESTAMP(3)) * 1000")->fetchColumn();
        return (int) round((float) $v);
    }

    public static function msToDt(int $ms): string
    {
        return gmdate('Y-m-d H:i:s', intdiv($ms, 1000)) . sprintf('.%03d', $ms % 1000);
    }

    public static function dtToMs(?string $dt): ?int
    {
        if ($dt === null) return null;
        $d = \DateTimeImmutable::createFromFormat('Y-m-d H:i:s.v', strlen($dt) > 19 ? substr($dt, 0, 23) : $dt . '.000', new \DateTimeZone('UTC'));
        return $d ? (int) $d->format('Uv') : null;
    }

    public static function iso(?int $ms): ?string
    {
        return $ms === null ? null : gmdate('Y-m-d\TH:i:s', intdiv($ms, 1000)) . sprintf('.%03dZ', $ms % 1000);
    }

    /** Asia/Seoul 날짜 (YYYY-MM-DD) */
    public static function kstDay(int $ms): string
    {
        return gmdate('Y-m-d', intdiv($ms, 1000) + 9 * 3600);
    }
}
