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

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    public function status(string $userId): array
    {
        $day = Db::kstDay($this->db->nowMs());
        $rows = [];
        foreach ($this->db->all('SELECT kind, prize, slot, credited FROM kg_fun_daily WHERE user_id = ? AND day = ?', [$userId, $day]) as $r) $rows[$r['kind']] = $r;
        $one = fn (string $k) => isset($rows[$k]) ? ['done' => true, 'prize' => (int) $rows[$k]['prize'], 'credited' => (int) $rows[$k]['credited']] : ['done' => false, 'prize' => null, 'credited' => 0];
        return [
            'roulette' => $one('roulette') + ['segments' => array_map(fn ($s) => (int) $s[0], $this->cfg->get('fun.roulette')), 'slot' => isset($rows['roulette']) ? (int) $rows['roulette']['slot'] : null],
            'gift' => $one('gift'), 'fortune' => $one('fortune') + ['points' => (int) $this->cfg->get('fun.fortune')],
        ];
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
