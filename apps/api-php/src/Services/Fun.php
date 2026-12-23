<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 하루 한 번 즐길거리 (모두 무료, 포인트만, 판돈 없음). 결과가 무엇이든 받는 포인트는 같다.
 * - 룰렛: 어느 매장 상품을 보여 줄지만 서버가 고른다.
 * - 선물 상자: 정해진 포인트.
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
        return array_slice($ids, 0, (int) $this->cfg->get('fun.rouletteSlots'));
    }

    public function status(string $userId): array
    {
        $day = Db::kstDay($this->db->nowMs());
        $rows = [];
        foreach ($this->db->all('SELECT kind, prize, slot, credited FROM kg_fun_daily WHERE user_id = ? AND day = ?', [$userId, $day]) as $r) $rows[$r['kind']] = $r;
        $one = fn (string $k) => isset($rows[$k]) ? ['done' => true, 'prize' => (int) $rows[$k]['prize'], 'credited' => (int) $rows[$k]['credited']] : ['done' => false, 'prize' => null, 'credited' => 0];
        return [
            'roulette' => $one('roulette') + ['segments' => array_fill(0, (int) $this->cfg->get('fun.rouletteSlots'), (int) $this->cfg->get('fun.roulettePoints')), 'stores' => $this->rouletteStores(Db::kstDay($this->db->nowMs())), 'slot' => isset($rows['roulette']) ? (int) $rows['roulette']['slot'] : null],
            'gift' => $one('gift'), 'fortune' => $one('fortune') + ['points' => (int) $this->cfg->get('fun.fortune')],
            'jackpot' => $this->jackpotView($userId, $day),
        ];
    }

    // ───────── 상품 맞추기: 오늘의 매장 상품 6개로 3줄 (무료, 하루 횟수 제한, 맞은 개수와 상관없이 같은 포인트) ─────────
    private function jackpotSpins(string $userId, string $day): int
    {
        return (int) ($this->db->one("SELECT value FROM kg_daily_reward_counters WHERE user_id = ? AND kst_date = ? AND counter = 'jackpot_spins'", [$userId, $day])['value'] ?? 0);
    }
    private function jackpotView(string $userId, string $day): array
    {
        $p = (int) $this->cfg->get('fun.spinPoints');
        return ['spins' => $this->jackpotSpins($userId, $day), 'dailySpins' => (int) $this->cfg->get('fun.dailySpins'), 'stores' => $this->rouletteStores($day),
            'pays' => ['three' => $p, 'two' => $p, 'none' => $p]]; // 옛 앱이 읽는 모양
    }
    public function jackpot(string $userId): array
    {
        $day = Db::kstDay($this->db->nowMs());
        $max = (int) $this->cfg->get('fun.dailySpins'); $prize = (int) $this->cfg->get('fun.spinPoints');
        $n = count($this->rouletteStores($day));
        if ($n < 3) throw ApiError::conflict('JACKPOT_CLOSED', '상품 맞추기를 준비 중이에요');
        $r = $this->db->tx(function () use ($userId, $day, $max, $prize, $n) {
            $this->ledger->lockWallet($userId);
            $spin = $this->jackpotSpins($userId, $day) + 1;
            if ($spin > $max) return null;
            $this->db->run("INSERT INTO kg_daily_reward_counters (user_id, kst_date, counter, value) VALUES (?, ?, 'jackpot_spins', 1) ON DUPLICATE KEY UPDATE value = value + 1", [$userId, $day]);
            $reels = [random_int(0, $n - 1), random_int(0, $n - 1), random_int(0, $n - 1)];
            $same = max(array_count_values($reels));
            $got = $prize > 0 ? $this->ledger->credit($userId, $prize, '상품 맞추기', "jackpot:$day:$spin") : 0;
            return ['reels' => $reels, 'match' => $same, 'prize' => $prize, 'credited' => $got, 'spins' => $spin];
        });
        if ($r === null) throw ApiError::conflict('ALREADY_CLAIMED', '오늘 상품 맞추기는 다 했어요. 내일 다시 할 수 있어요');
        $bal = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$userId])['balance'] ?? 0);
        return $r + ['points' => $bal, 'limited' => $r['credited'] < $r['prize'], 'dailySpins' => $max];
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
                'roulette' => [(int) $this->cfg->get('fun.roulettePoints'), random_int(0, (int) $this->cfg->get('fun.rouletteSlots') - 1)],
                'gift' => [(int) $this->cfg->get('fun.giftPoints'), null],
            };
            $got = $this->ledger->credit($userId, $prize, self::NAMES[$kind], "$kind:$day");
            $this->db->run('INSERT INTO kg_fun_daily (user_id, day, kind, prize, slot, credited) VALUES (?, ?, ?, ?, ?, ?)', [$userId, $day, $kind, $prize, $slot, $got]);
            return ['prize' => $prize, 'slot' => $slot, 'credited' => $got];
        });
        if ($r === null) throw ApiError::conflict('ALREADY_CLAIMED', '오늘은 이미 했어요. 내일 다시 할 수 있어요');
        $bal = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$userId])['balance'] ?? 0);
        return $r + ['points' => $bal, 'limited' => $r['credited'] < $r['prize']];
    }
}
