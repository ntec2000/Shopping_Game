<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 주간 경품 응모: 하루 1장(주 최대 7장), 매주 일요일 21시(KST) 추첨.
 * - 응모권은 활동(하루 방문)으로만 받는다. 포인트·돈으로 살 수 없다 (사행성 방지).
 * - 일요일 21시 이후 받은 응모권은 다음 주로 넘어간다 (주 번호 = KST+3시간 기준 ISO 주).
 * - 추첨은 그 주가 끝난 뒤 첫 요청 때 한 번만 한다(별도 cron 없음). 시드는 추첨 뒤 공개.
 * - 응모권 수에 비례한 확률, 한 사람 한 번만 당첨, 높은 등수부터.
 */
final class Raffle
{
    public const PRIZES = [[1, 5000, 1], [2, 1000, 5], [3, 500, 20]]; // [등수, 포인트, 인원]
    public const CAP = 7;

    /** 시드용 비밀값 (KG_SECRET). 추첨 뒤 시드만 공개되고 비밀값은 드러나지 않는다 */
    public string $secret = '';

    public function __construct(private readonly Db $db, private readonly Ledger $ledger) {}

    /** 응모권이 들어가는 주 (일요일 21시에 다음 주로 넘어감) */
    public static function week(int $ms): string { return gmdate('o-\WW', intdiv($ms, 1000) + 12 * 3600); }
    /** 그 주의 추첨 시각 (ms, 일요일 21:00 KST = 12:00 UTC) */
    public static function drawAt(string $week): int
    {
        $d = new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
        [$y, $w] = [(int) substr($week, 0, 4), (int) substr($week, 6, 2)];
        return ($d->setISODate($y, $w, 7)->setTime(12, 0)->getTimestamp()) * 1000;
    }

    /** 끝난 주를 추첨한다 (여럿이 동시에 와도 한 번만) */
    private function drawPending(int $now): void
    {
        $cur = self::week($now);
        foreach ($this->db->all('SELECT DISTINCT t.week FROM kg_raffle_tickets t LEFT JOIN kg_raffle_draws d ON d.week = t.week WHERE d.week IS NULL AND t.week < ? LIMIT 4', [$cur]) as $w) {
            $week = $w['week'];
            $this->db->tx(function () use ($week) {
                $seed = substr(hash('sha256', "raffle|$week|" . $this->secret), 0, 32);
                if ($this->db->run("INSERT IGNORE INTO kg_raffle_draws (week, seed, result_json) VALUES (?, ?, '[]')", [$week, $seed])->rowCount() === 0) return;
                $pool = [];
                foreach ($this->db->all('SELECT user_id, LEAST(COUNT(*), ?) AS n FROM kg_raffle_tickets WHERE week = ? GROUP BY user_id ORDER BY user_id', [self::CAP, $week]) as $r) $pool[] = [$r['user_id'], (int) $r['n']];
                $wins = self::pick($seed, $pool);
                foreach ($wins as $i => $win) $wins[$i]['credited'] = $this->ledger->credit($win['user'], $win['points'], "주간 경품 {$win['rank']}등", "raffle:$week:{$win['rank']}:$i");
                $this->db->run('UPDATE kg_raffle_draws SET entrants = ?, result_json = ? WHERE week = ?', [count($pool), json_encode($wins), $week]);
            });
        }
    }

    /** 시드로 뽑기 (같은 시드·같은 명단 → 같은 결과). @param list<array{0:string,1:int}> $pool */
    public static function pick(string $seed, array $pool): array
    {
        $wins = []; $k = 0;
        foreach (self::PRIZES as [$rank, $pts, $count]) {
            for ($c = 0; $c < $count && $pool; $c++) {
                $total = array_sum(array_column($pool, 1));
                $x = hexdec(substr(hash('sha256', "$seed:" . $k++), 0, 12)) / 281474976710656 * $total;
                $i = 0;
                while ($x >= $pool[$i][1]) { $x -= $pool[$i][1]; $i++; }
                $wins[] = ['rank' => $rank, 'points' => $pts, 'user' => $pool[$i][0]];
                array_splice($pool, $i, 1);
            }
        }
        return $wins;
    }

    public function status(string $uid): array
    {
        $now = $this->db->nowMs();
        $this->drawPending($now);
        $week = self::week($now); $day = Db::kstDay($now);
        $mine = $this->db->all('SELECT day FROM kg_raffle_tickets WHERE user_id = ? AND week = ?', [$uid, $week]);
        $last = $this->db->one('SELECT week, seed, entrants, result_json FROM kg_raffle_draws WHERE week < ? ORDER BY week DESC LIMIT 1', [$week]);
        $lastView = null;
        if ($last) {
            $wins = json_decode((string) $last['result_json'], true) ?: [];
            $me = array_values(array_filter($wins, fn ($w) => $w['user'] === $uid));
            $lastView = ['week' => $last['week'], 'seed' => $last['seed'], 'entrants' => (int) $last['entrants'],
                'winners' => array_map(fn ($w) => ['rank' => (int) $w['rank'], 'points' => (int) $w['points'], 'name' => '회원 ' . strtoupper(substr(hash('sha256', $w['user']), 0, 4))], array_slice($wins, 0, 6)),
                'myRank' => $me ? (int) $me[0]['rank'] : null, 'myPoints' => $me ? (int) $me[0]['points'] : 0];
        }
        return ['week' => $week, 'drawAt' => Db::iso(self::drawAt($week)), 'tickets' => count($mine), 'cap' => self::CAP,
            'claimedToday' => in_array($day, array_column($mine, 'day'), true),
            'prizes' => array_map(fn ($p) => ['rank' => $p[0], 'points' => $p[1], 'count' => $p[2]], self::PRIZES), 'last' => $lastView];
    }

    public function claim(string $uid): array
    {
        $now = $this->db->nowMs();
        $week = self::week($now); $day = Db::kstDay($now);
        $ok = $this->db->tx(function () use ($uid, $week, $day) {
            $this->ledger->lockWallet($uid);
            $n = (int) ($this->db->one('SELECT COUNT(*) AS n FROM kg_raffle_tickets WHERE user_id = ? AND week = ?', [$uid, $week])['n'] ?? 0);
            if ($n >= self::CAP) return false;
            return $this->db->run('INSERT IGNORE INTO kg_raffle_tickets (user_id, day, week) VALUES (?, ?, ?)', [$uid, $day, $week])->rowCount() === 1;
        });
        if (!$ok) throw ApiError::conflict('ALREADY_CLAIMED', '오늘 응모권은 이미 받았어요');
        return $this->status($uid);
    }
}
