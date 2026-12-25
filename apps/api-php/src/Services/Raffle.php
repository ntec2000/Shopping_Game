<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 매일 포인트: 하루 한 번 누르면 누구나 같은 포인트를 받는다. 추첨과 등수는 없앴다(확률로 정하는 보상 없음).
 * 주소와 표 이름(raffle)은 옛 앱을 위해 그대로 둔다. 주는 일요일 21시(KST)에 바뀐다.
 */
final class Raffle
{
    public const POINTS = 100;
    private const CAP = 7;

    public function __construct(private readonly Db $db, private readonly Ledger $ledger, private readonly ?Config $cfg = null) {}

    public static function week(int $ms): string { return gmdate('o-\WW', intdiv($ms, 1000) + 12 * 3600); }
    /** 이번 주가 끝나는 시각 (ms, 일요일 21:00 KST = 12:00 UTC) */
    public static function drawAt(string $week): int
    {
        $d = new \DateTimeImmutable('now', new \DateTimeZone('UTC'));
        [$y, $w] = [(int) substr($week, 0, 4), (int) substr($week, 6, 2)];
        return ($d->setISODate($y, $w, 7)->setTime(12, 0)->getTimestamp()) * 1000;
    }

    private function points(): int { return ($this->cfg ?? Config::defaults())->rule('dailyPoints'); }
    public function status(string $uid): array
    {
        $now = $this->db->nowMs();
        $week = self::week($now);
        $days = array_column($this->db->all('SELECT day FROM kg_raffle_tickets WHERE user_id = ? AND week = ?', [$uid, $week]), 'day');
        return ['week' => $week, 'drawAt' => Db::iso(self::drawAt($week)), 'tickets' => count($days), 'cap' => self::CAP, 'dayPoints' => $this->points(),
            'claimedToday' => $this->db->one('SELECT 1 FROM kg_raffle_tickets WHERE user_id = ? AND day = ?', [$uid, Db::kstDay($now)]) !== null,
            'prizes' => [], 'last' => null]; // 옛 앱은 이 두 칸을 읽는다
    }

    public function claim(string $uid): array
    {
        $now = $this->db->nowMs();
        $credited = $this->db->tx(function () use ($uid, $now) {
            $this->ledger->lockWallet($uid);
            if ($this->db->run('INSERT IGNORE INTO kg_raffle_tickets (user_id, day, week) VALUES (?, ?, ?)', [$uid, Db::kstDay($now), self::week($now)])->rowCount() !== 1) return null;
            // 추첨을 없애기 전에 받아 두고 아직 추첨하지 않은 응모권도 하루치씩 준다. 같은 날은 원장 열쇠가 한 번만 넣는다
            $sum = 0;
            foreach ($this->db->all('SELECT t.day FROM kg_raffle_tickets t LEFT JOIN kg_raffle_draws d ON d.week = t.week WHERE t.user_id = ? AND d.week IS NULL ORDER BY t.day DESC LIMIT 14', [$uid]) as $t)
                $sum += $this->ledger->credit($uid, $this->points(), '매일 포인트', "raffle:{$t['day']}");
            return $sum;
        });
        if ($credited === null) throw ApiError::conflict('ALREADY_CLAIMED', '오늘은 이미 받았어요');
        return $this->status($uid) + ['credited' => $credited];
    }
}
