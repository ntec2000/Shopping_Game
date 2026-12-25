<?php
declare(strict_types=1);
// 한순간에 몰린 요청: 교착(1213)이 나도 500 없이 끝나고, 포인트·할인이 두 번 처리되지 않는지. kg_test_ 일회용 DB에서만.
// KG_DB_DSN=... php tests/DeadlockTest.php
require __DIR__ . '/../src/autoload.php';

use Kkb\Db;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/(?:^|_)test(?:_|$)/i', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('Use an isolated test database');
$N = 24; $ROUNDS = 15;

if (($argv[1] ?? '') === '--worker') {
    $i = (int) $argv[2]; $bad = [];
    for ($r = 0; $r < $ROUNDS; $r++) {
        try { $db->run('INSERT INTO kg_dl_rate (k, hits) VALUES (?, 1) ON DUPLICATE KEY UPDATE hits = hits + 1', ['same']); } // 요청마다 하는 횟수 세기(트랜잭션 밖)
        catch (Throwable $e) { $bad[] = 'rate:' . ($e->errorInfo[1] ?? get_class($e)); }
        try {
            $db->tx(function () use ($db, $i, $r): void { // 두 지갑을 엇갈린 순서로 잠근다: 교착이 나기 쉬운 모양
                [$x, $y] = $i % 2 ? ['a', 'b'] : ['b', 'a'];
                $db->run('UPDATE kg_dl_wallet SET touched = touched + 1 WHERE id = ?', [$x]);
                $db->run('UPDATE kg_dl_wallet SET touched = touched + 1 WHERE id = ?', [$y]);
                try { $db->run('INSERT INTO kg_dl_ledger (source_key, amount) VALUES (?, 10)', ['grant:' . (($i + $r) % 7)]); } // 같은 지급은 한 번만(고유 키)
                catch (PDOException $e) { if ((int) ($e->errorInfo[1] ?? 0) === 1062) return; throw $e; }
                $db->run('UPDATE kg_dl_wallet SET balance = balance + 10 WHERE id = ?', ['a']);
            });
        } catch (Throwable $e) { $bad[] = 'tx:' . ($e->errorInfo[1] ?? get_class($e)); }
    }
    echo json_encode($bad), "\n"; exit(0);
}

$db->pdo->exec('DROP TABLE IF EXISTS kg_dl_rate, kg_dl_wallet, kg_dl_ledger');
$db->pdo->exec('CREATE TABLE kg_dl_rate (k VARCHAR(20) PRIMARY KEY, hits INT NOT NULL) ENGINE=InnoDB');
$db->pdo->exec('CREATE TABLE kg_dl_wallet (id CHAR(1) PRIMARY KEY, balance INT NOT NULL DEFAULT 0, touched INT NOT NULL DEFAULT 0) ENGINE=InnoDB');
$db->pdo->exec('CREATE TABLE kg_dl_ledger (id INT AUTO_INCREMENT PRIMARY KEY, source_key VARCHAR(40) NOT NULL UNIQUE, amount INT NOT NULL) ENGINE=InnoDB');
$db->pdo->exec("INSERT INTO kg_dl_wallet (id) VALUES ('a'), ('b')");
$ps = [];
for ($i = 0; $i < $N; $i++) { $p = proc_open([PHP_BINARY, __FILE__, '--worker', (string) $i], [1 => ['pipe', 'w']], $io); if (!$p) throw new RuntimeException('worker'); $ps[] = [$io, $p]; } // 프로세스 손잡이를 쥐고 있어야 출력이 살아 있다
$bad = [];
foreach ($ps as [$io, $p]) { $bad = [...$bad, ...(json_decode((string) stream_get_contents($io[1]), true) ?? ['no-output'])]; proc_close($p); }
$fail = 0; $check = function (bool $ok, string $label) use (&$fail): void { echo ($ok ? 'ok   ' : 'FAIL ') . $label . "\n"; if (!$ok) $fail++; };
$check($bad === [], '몰린 요청이 모두 끝남(교착 오류 없음) ' . json_encode(array_count_values($bad)));
$check((int) $db->one("SELECT hits FROM kg_dl_rate WHERE k = 'same'")['hits'] === $N * $ROUNDS, '횟수 세기가 빠짐없이 한 번씩');
$n = (int) $db->one('SELECT COUNT(*) n FROM kg_dl_ledger')['n'];
$check($n === 7, '같은 지급은 한 번만 (7건)');
$check((int) $db->one("SELECT balance FROM kg_dl_wallet WHERE id = 'a'")['balance'] === $n * 10, '지갑 금액 = 지급 기록 합(두 번 더해지지 않음)');
$check((int) $db->one("SELECT touched FROM kg_dl_wallet WHERE id = 'b'")['touched'] <= $N * $ROUNDS, '다시 한 거래는 앞의 시도가 되돌려진 뒤에만 반영');
$db->pdo->exec('DROP TABLE IF EXISTS kg_dl_rate, kg_dl_wallet, kg_dl_ledger');
echo "deadlock: " . ($fail ? "$fail failed" : 'all passed') . "\n";
exit($fail ? 1 : 0);
