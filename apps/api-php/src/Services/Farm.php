<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 까까 텃밭: 물방울(텃밭 전용, 포인트 아님)로 작물을 키워 수확하면 포인트 적립.
 * 규칙은 apps/game-web/src/farm/farm.ts 와 같다 (숫자를 바꾸면 둘 다 바꾼다).
 */
final class Farm
{
    public const CROPS = ['tomato' => [700, '방울토마토'], 'berry' => [1000, '딸기'], 'potato' => [1400, '고구마'], 'apple' => [2100, '사과']];
    private const GROW = 10;
    /** 적립 기록 앞부분 → [1번당, 하루 최대] */
    private const ACTIVITY = ['attendance' => [5, 5], 'video' => [3, 9], 'quiz' => [1, 10], 'game' => [2, 4], 'live' => [2, 4], 'mini' => [1, 3],
        'roulette' => [1, 1], 'gift' => [1, 1], 'jackpot' => [1, 3], 'fortune' => [1, 1]];

    public function __construct(private readonly Db $db, private readonly Ledger $ledger, private readonly ?Config $cfg = null) {}

    private function row(string $uid, bool $lock = false): array
    {
        $this->db->run('INSERT IGNORE INTO kg_farm (user_id) VALUES (?)', [$uid]);
        return $this->db->one('SELECT * FROM kg_farm WHERE user_id = ?' . ($lock ? ' FOR UPDATE' : ''), [$uid]);
    }

    /** 오늘 활동으로 받을 수 있는 물방울 합계 */
    private function activity(string $uid, string $day): int
    {
        $since = Db::msToDt((int) Db::dtToMs("$day 00:00:00") - 9 * 3_600_000);
        $n = [];
        foreach ($this->db->all("SELECT SUBSTRING_INDEX(source_key, ':', 1) AS p, COUNT(*) AS c FROM kg_reward_ledger WHERE user_id = ? AND created_at >= ? AND amount > 0 GROUP BY p", [$uid, $since]) as $r) $n[$r['p']] = (int) $r['c'];
        $sum = 0;
        foreach (self::ACTIVITY as $p => [$each, $max]) if (isset($n[$p])) $sum += min($max, $n[$p] * $each);
        return $sum;
    }

    private function view(array $r, string $day, string $uid, ?array $extra = []): array
    {
        $act = $this->activity($uid, $day);
        $given = ($r['act_day'] ?? null) === $day ? (int) $r['act_given'] : 0;
        return [
            'crop' => $r['crop'], 'grow' => (int) $r['grow'], 'drops' => (int) $r['drops'], 'lastDay' => (string) ($r['last_day'] ?? ''),
            'streak' => (int) $r['streak'], 'harvests' => (int) $r['harvests'], 'activityReady' => max(0, $act - $given), 'activityToday' => $given,
        ] + ($extra ?? []);
    }

    public function status(string $uid): array
    {
        $day = Db::kstDay($this->db->nowMs());
        return $this->view($this->row($uid), $day, $uid);
    }

    /** 공통: 잠그고 바꾼 뒤 저장 */
    private function mutate(string $uid, callable $fn): array
    {
        $day = Db::kstDay($this->db->nowMs());
        return $this->db->tx(function () use ($uid, $fn, $day) {
            $this->ledger->lockWallet($uid); // 같은 사용자의 요청을 줄 세움
            $r = $this->row($uid, true);
            $extra = $fn($r, $day);
            $this->db->run('UPDATE kg_farm SET crop = ?, grow = ?, drops = ?, last_day = ?, streak = ?, harvests = ?, act_day = ?, act_given = ? WHERE user_id = ?',
                [$r['crop'], $r['grow'], $r['drops'], $r['last_day'] ?: null, $r['streak'], $r['harvests'], $r['act_day'] ?: null, $r['act_given'], $uid]);
            return $this->view($r, $day, $uid, $extra);
        });
    }

    public function plant(string $uid, mixed $crop): array
    {
        if (!is_string($crop) || !isset(self::CROPS[$crop])) throw ApiError::badRequest('BAD_CROP', '없는 작물이에요');
        return $this->mutate($uid, function (array &$r) use ($crop) {
            if ($r['crop']) throw ApiError::conflict('ALREADY_PLANTED', '이미 키우는 작물이 있어요');
            $r['crop'] = $crop; $r['grow'] = 0;
            return [];
        });
    }

    public function daily(string $uid): array
    {
        return $this->mutate($uid, function (array &$r, string $day) {
            if (($r['last_day'] ?? null) === $day) throw ApiError::conflict('ALREADY_CLAIMED', '오늘 물방울은 이미 받았어요');
            $prev = gmdate('Y-m-d', strtotime("$day -1 day"));
            $r['streak'] = ($r['last_day'] ?? null) === $prev ? (int) $r['streak'] + 1 : 1;
            $cfg = $this->cfg ?? Config::defaults(); $got = $cfg->rule('farmDrops') + ($r['streak'] >= 3 ? $cfg->rule('farmStreak') : 0);
            $r['drops'] = (int) $r['drops'] + $got; $r['last_day'] = $day;
            return ['got' => $got];
        });
    }

    public function claimActivity(string $uid): array
    {
        return $this->mutate($uid, function (array &$r, string $day) use ($uid) {
            $given = ($r['act_day'] ?? null) === $day ? (int) $r['act_given'] : 0;
            $got = max(0, $this->activity($uid, $day) - $given);
            if ($got === 0) throw ApiError::conflict('NOTHING_TO_CLAIM', '새로 받을 활동 물방울이 없어요. 퀴즈·영상·출석을 해 보세요');
            $r['drops'] = (int) $r['drops'] + $got; $r['act_day'] = $day; $r['act_given'] = $given + $got;
            return ['got' => $got];
        });
    }

    public function water(string $uid, mixed $n): array
    {
        $n = is_int($n) ? $n : 1;
        if ($n < 1 || $n > 100) throw ApiError::badRequest('BAD_COUNT', '물은 1~100번까지 한 번에 줄 수 있어요');
        return $this->mutate($uid, function (array &$r) use ($n) {
            if (!$r['crop']) throw ApiError::conflict('NO_CROP', '먼저 씨앗을 심어 주세요');
            $room = (int) ceil((self::CROPS[$r['crop']][0] - (int) $r['grow']) / self::GROW);
            $use = min($n, (int) $r['drops'], $room);
            if ($use <= 0) throw ApiError::conflict($room <= 0 ? 'READY' : 'NO_DROPS', $room <= 0 ? '이제 수확할 수 있어요' : '물방울이 없어요');
            $r['drops'] = (int) $r['drops'] - $use; $r['grow'] = (int) $r['grow'] + $use * self::GROW;
            return ['used' => $use];
        });
    }

    public function harvest(string $uid): array
    {
        $res = $this->mutate($uid, function (array &$r) use ($uid) {
            if (!$r['crop'] || (int) $r['grow'] < self::CROPS[$r['crop']][0]) throw ApiError::conflict('NOT_READY', '아직 수확할 수 없어요');
            $name = self::CROPS[$r['crop']][1]; $pts = (int) ($this->cfg ?? Config::defaults())->get('farm.' . $r['crop']);
            $n = (int) $r['harvests'] + 1;
            $got = $this->ledger->credit($uid, $pts, "텃밭 수확: $name", "farm:$n");
            $r['crop'] = null; $r['grow'] = 0; $r['harvests'] = $n;
            return ['points' => $pts, 'credited' => $got];
        });
        $res['balance'] = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance'] ?? 0);
        return $res;
    }
}
