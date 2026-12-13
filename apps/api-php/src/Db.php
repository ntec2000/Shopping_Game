<?php
declare(strict_types=1);

namespace Kkb;

use PDO;

/** PDO 래퍼. 세션 시간대는 UTC, 실제 prepared statement 사용 (SQL injection 방지). */
final class Db
{
    public readonly PDO $pdo;

    public function __construct(string $dsn, string $user, string $pass)
    {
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
        $st = $this->pdo->prepare($sql);
        $st->execute($params);
        return $st;
    }

    public function one(string $sql, array $params = []): ?array
    {
        $row = $this->run($sql, $params)->fetch();
        return $row === false ? null : $row;
    }

    public function all(string $sql, array $params = []): array { return $this->run($sql, $params)->fetchAll(); }

    /**
     * 트랜잭션. 교착(1213)·잠금 대기 초과(1205)는 최대 3번 재시도.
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
                $errno = $e instanceof \PDOException ? (int) ($e->errorInfo[1] ?? 0) : 0;
                if (in_array($errno, [1213, 1205], true) && $attempt < 3) { usleep(20000 * $attempt); continue; }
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
