<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 하루 한 번 즐길거리 (모두 무료, 포인트만, 판돈 없음).
 * - 룰렛: 칸 목록은 화면에 그대로 보여 주고 결과 칸은 서버가 정한다.
 * - 선물 상자: 10~1,000P 중 하나.
 * - 오늘의 운세: 운세 계산은 기기 안에서 하고(생년월일을 서버로 보내지 않음), 서버는 확인 포인트만 준다.
 */
final class Fun
{
    private const NAMES = ['roulette' => '오늘의 룰렛', 'gift' => '깜짝 선물 상자', 'fortune' => '오늘의 운세 확인'];

    /** @var \Closure():list<string>|null 룰렛 칸에 넣을 매장 ID 목록 (App이 카탈로그에서 넣어 줌) */
    public ?\Closure $storeIds = null;

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    /** 오늘의 룰렛 매장: 날짜로 섞어 칸 수만큼 (모두가 같은 날 같은 매장을 본다) */
    public function rouletteStores(string $day): array
    {
        // 매장은 10분마다 무작위로 바뀐다 (같은 10분 안에서는 모두 같은 매장)
        $ids = $this->storeIds ? ($this->storeIds)() : [];
        $key = $day . ':' . intdiv($this->db->nowMs(), 600_000);
        usort($ids, fn ($a, $b) => crc32("$key:$a") <=> crc32("$key:$b") ?: strcmp($a, $b));
        return array_slice($ids, 0, count($this->cfg->get('fun.roulette')));
    }

    public function status(string $userId): array
    {
        $day = Db::kstDay($this->db->nowMs());
        $rows = [];
        foreach ($this->db->all('SELECT kind, prize, slot, credited FROM kg_fun_daily WHERE user_id = ? AND day = ?', [$userId, $day]) as $r) $rows[$r['kind']] = $r;
        $one = fn (string $k) => isset($rows[$k]) ? ['done' => true, 'prize' => (int) $rows[$k]['prize'], 'credited' => (int) $rows[$k]['credited']] : ['done' => false, 'prize' => null, 'credited' => 0];
        return [
            'roulette' => $one('roulette') + ['segments' => array_map(fn ($s) => (int) $s[0], $this->cfg->get('fun.roulette')), 'stores' => $this->rouletteStores(Db::kstDay($this->db->nowMs())), 'slot' => isset($rows['roulette']) ? (int) $rows['roulette']['slot'] : null],
            'gift' => $one('gift'), 'fortune' => $one('fortune') + ['points' => (int) $this->cfg->get('fun.fortune')],
            'jackpot' => $this->jackpotView($userId, $day),
        ];
    }

    // ───────── 잭팟: 오늘의 매장 상품 6개로 3줄 맞추기 (무료, 하루 횟수 제한, 포인트만) ─────────
    private function jackpotSpins(string $userId, string $day): int
    {
        return (int) ($this->db->one("SELECT value FROM kg_daily_reward_counters WHERE user_id = ? AND kst_date = ? AND counter = 'jackpot_spins'", [$userId, $day])['value'] ?? 0);
    }
    private function jackpotView(string $userId, string $day): array
    {
        $j = $this->cfg->get('fun.jackpot');
        return ['spins' => $this->jackpotSpins($userId, $day), 'dailySpins' => (int) $j['dailySpins'], 'stores' => $this->rouletteStores($day),
            'pays' => ['three' => (int) $j['three'], 'two' => (int) $j['two'], 'none' => (int) $j['none']]];
    }
    public function jackpot(string $userId): array
    {
        $day = Db::kstDay($this->db->nowMs());
        $j = $this->cfg->get('fun.jackpot');
        $n = count($this->rouletteStores($day));
        if ($n < 3) throw ApiError::conflict('JACKPOT_CLOSED', '잭팟을 준비 중이에요');
        $r = $this->db->tx(function () use ($userId, $day, $j, $n) {
            $this->ledger->lockWallet($userId);
            $spin = $this->jackpotSpins($userId, $day) + 1;
            if ($spin > (int) $j['dailySpins']) return null;
            $this->db->run("INSERT INTO kg_daily_reward_counters (user_id, kst_date, counter, value) VALUES (?, ?, 'jackpot_spins', 1) ON DUPLICATE KEY UPDATE value = value + 1", [$userId, $day]);
            $reels = [random_int(0, $n - 1), random_int(0, $n - 1), random_int(0, $n - 1)];
            $same = max(array_count_values($reels));
            $prize = (int) ($same === 3 ? $j['three'] : ($same === 2 ? $j['two'] : $j['none']));
            $got = $prize > 0 ? $this->ledger->credit($userId, $prize, $same === 3 ? '잭팟 777' : '잭팟', "jackpot:$day:$spin") : 0;
            return ['reels' => $reels, 'match' => $same, 'prize' => $prize, 'credited' => $got, 'spins' => $spin];
        });
        if ($r === null) throw ApiError::conflict('ALREADY_CLAIMED', '오늘 잭팟은 다 돌렸어요. 내일 다시 할 수 있어요');
        $bal = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$userId])['balance'] ?? 0);
        return $r + ['points' => $bal, 'limited' => $r['credited'] < $r['prize'], 'dailySpins' => (int) $j['dailySpins']];
    }

    public function play(string $userId, string $kind): array
    {
        if (!isset(self::NAMES[$kind])) throw ApiError::notFound();
        $day = Db::kstDay($this->db->nowMs());
        $r = $this->db->tx(function () use ($userId, $kind, $day) {
            $this->ledger->lockWallet($userId); // 같은 사용자의 동시 요청을 줄 세운다
            if ($this->db->one('SELECT 1 FROM kg_fun_daily WHERE user_id = ? AND day = ? AND kind = ?', [$userId, $day, $kind])) return null;
            [$prize, $slot] = match ($kind) {
                'fortune' => [(int) $this->cfg->get('fun.fortune'), null],
                default => self::draw($this->cfg->get("fun.$kind")),
            };
            $got = $this->ledger->credit($userId, $prize, self::NAMES[$kind], "$kind:$day");
            $this->db->run('INSERT INTO kg_fun_daily (user_id, day, kind, prize, slot, credited) VALUES (?, ?, ?, ?, ?, ?)', [$userId, $day, $kind, $prize, $slot, $got]);
            return ['prize' => $prize, 'slot' => $slot, 'credited' => $got];
        });
        if ($r === null) throw ApiError::conflict('ALREADY_CLAIMED', '오늘은 이미 했어요. 내일 다시 할 수 있어요');
        $bal = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$userId])['balance'] ?? 0);
        return $r + ['points' => $bal, 'limited' => $r['credited'] < $r['prize']];
    }

    /** @param list<array{0:int,1:int}> $table [포인트, 가중치] @return array{0:int,1:int} [포인트, 칸 번호] */
    private static function draw(array $table): array
    {
        $sum = array_sum(array_map(fn ($t) => (int) $t[1], $table));
        $x = random_int(1, $sum);
        foreach ($table as $i => [$p, $w]) { $x -= (int) $w; if ($x <= 0) return [(int) $p, $i]; }
        return [(int) $table[0][0], 0];
    }
}
