<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};

/**
 * 활동 계급(이등병~대장 19단계). 지금까지 활동으로 모은 포인트로만 정하고 지갑 잔액은 보지 않는다: 할인권으로 바꾸거나 써도 내려가지 않는다.
 * 합치기·선물·봉투·돌려받은 포인트·관리자 조정·진급 축하 포인트는 활동이 아니라서 세지 않는다.
 * 한 번 축하 포인트를 받은 계급 아래로는 기준이 바뀌어도 내려가지 않는다(원장의 promo:번호).
 */
final class Ranks
{
    public const TOP = 18;
    /** 원장에서 세는 줄만 고르는 조건. $l 은 원장 표 이름표 */
    public static function counted(string $l): string { return "$l.amount > 0 AND SUBSTRING_INDEX($l.source_key, ':', 1) NOT IN ('merge','pgift','appret','admin','promo')"; }

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly ?Ledger $ledger = null) {}

    /** @return array{0:int[],1:int[]} [시작 포인트, 축하 포인트] 번호는 0(이병)부터 */
    public function table(): array
    {
        $at = [0]; $bonus = [0];
        for ($i = 1; $i <= self::TOP; $i++) { $at[$i] = (int) $this->cfg->get("rank.at.$i"); $bonus[$i] = (int) $this->cfg->get("rank.bonus.$i"); }
        return [$at, $bonus];
    }
    public function of(int $earned, int $kept = 0): int
    {
        [$at] = $this->table(); $i = 0;
        while ($i < self::TOP && $earned >= $at[$i + 1]) $i++;
        return max($i, $kept);
    }
    private function mine(string $u): array
    {
        $r = $this->db->one('SELECT COALESCE(SUM(CASE WHEN ' . self::counted('l') . " THEN l.amount END), 0) s FROM kg_reward_ledger l WHERE l.user_id = ?", [$u]);
        $paid = array_map(fn ($x) => (int) substr($x['k'], 6), $this->db->all("SELECT source_key k FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'promo:%'", [$u]));
        $earned = (int) $r['s']; $rank = $this->of($earned, $paid ? max($paid) : 0); $bonus = $this->table()[1];
        return [$earned, $rank, array_values(array_filter(range(0, $rank), fn ($i) => $bonus[$i] > 0 && !in_array($i, $paid, true)))];
    }
    public function view(string $u): array
    {
        [$earned, $rank, $due] = $this->mine($u); [$at, $bonus] = $this->table();
        return ['rank' => $rank, 'earned' => $earned, 'at' => array_values($at), 'bonus' => array_values($bonus), 'due' => $due];
    }
    /** 아직 받지 않은 진급 축하 포인트를 모두 준다. 계급마다 한 번(원장 열쇠), 하루 한도와 따로 */
    public function claim(string $u): array
    {
        return $this->db->tx(function () use ($u) {
            $this->ledger->lockWallet($u); [, $rank, $due] = $this->mine($u); $bonus = $this->table()[1]; $got = 0;
            foreach ($due as $i) $got += $this->ledger->credit($u, $bonus[$i], '진급 축하 포인트', "promo:$i");
            return ['rank' => $rank, 'got' => $got, 'ranks' => $got ? $due : []];
        });
    }
}
