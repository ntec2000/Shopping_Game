<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Services\HwatuGostop as H;

/** 코이코이 규칙. 화면의 apps/game-web/src/games/koikoi-rules.ts와 똑같이 움직인다(시험 자료: tests/hwatu-vectors.json) */
final class HwatuKoikoi
{
    /** @var array{list<int>,list<int>} */
    private array $hands;
    /** @var array{list<int>,list<int>} */
    private array $piles = [[], []];
    /** @var list<int> */
    private array $floor;
    /** @var list<int> */
    private array $deck;
    private array $koi = [0, 0];
    private array $at = [0, 0];
    public ?int $ask = null;
    public ?int $winner = null;
    private string $dealt = '';

    /** @param list<int> $cards */
    public function __construct(array $cards, public int $turn, private readonly int $level)
    {
        $a = array_splice($cards, 0, 8); $b = array_splice($cards, 0, 8); sort($a); sort($b);
        $this->hands = [$a, $b]; $this->floor = array_splice($cards, 0, 8); $this->deck = $cards;
        $luck = array_map(function (array $l) { $n = array_count_values(array_map(H::month(...), $l)); return in_array(4, $n, true) ? '같은 달 네 장' : (array_unique(array_values($n)) === [2] ? '짝 네 쌍' : ''); }, $this->hands);
        if ($luck[0] !== '' && $luck[1] !== '') $this->winner = -1; elseif ($luck[0] !== '' || $luck[1] !== '') { $this->winner = $luck[0] !== '' ? 0 : 1; $this->dealt = $luck[$this->winner]; }
    }
    /** @param list<int> $pile @return array<string,int> */
    public static function yaku(array $pile): array
    {
        $is = function (string $t, int ...$months) use ($pile) { foreach ($months as $m) if (!array_filter($pile, fn ($c) => H::kind($c) === $t && H::month($c) === $m)) return false; return true; };
        $n = array_count_values(array_map(H::kind(...), $pile)) + ['g' => 0, 'y' => 0, 't' => 0, 'p' => 0]; $rain = $is('g', 12); $g = $n['g'];
        return array_filter(['오광' => $g === 5 ? 10 : 0, '사광' => $g === 4 && !$rain ? 8 : 0, '비사광' => $g === 4 && $rain ? 7 : 0, '삼광' => $g === 3 && !$rain ? 5 : 0,
            '벚꽃과 술잔' => $is('g', 3) && $is('y', 9) ? 5 : 0, '보름달과 술잔' => $is('g', 8) && $is('y', 9) ? 5 : 0, '멧돼지·사슴·나비' => $is('y', 6, 7, 10) ? 5 : 0,
            '홍단' => $is('t', 1, 2, 3) ? 5 : 0, '청단' => $is('t', 6, 9, 10) ? 5 : 0, '열끗' => $n['y'] - 4, '띠' => $n['t'] - 4, '피' => $n['p'] - 9], fn ($v) => $v > 0);
    }
    private function score(int $i): int { return array_sum(self::yaku($this->piles[$i])); }
    private static function value(int $c): float
    {
        $m = H::month($c);
        return match (H::kind($c)) { 'g' => $m === 12 ? 4 : 5, 'y' => $m === 9 ? 5 : (in_array($m, [6, 7, 10], true) ? 3 : 2), 't' => in_array($m, [1, 2, 3, 6, 9, 10], true) ? 3 : 1.5, default => 1 };
    }
    /** @param list<int> $l */
    private static function best(array $l): int { $top = $l[0]; foreach ($l as $c) if (self::value($c) > self::value($top)) $top = $c; return $top; }

    public function play(int $c, int $pick = -1, int $flip = -1): void
    {
        if ($this->winner !== null || $this->ask !== null || !in_array($c, $this->hands[$this->turn], true)) throw new \DomainException('bad move');
        $me = $this->turn; $this->hands[$me] = array_values(array_diff($this->hands[$me], [$c]));
        foreach ([[$c, $pick], [array_pop($this->deck), $flip]] as [$x, $want]) {
            $f = H::by($this->floor, H::month($x)); if (!$f) { $this->floor[] = $x; continue; }
            if (count($f) === 2) $f = [array_values(array_filter($f, fn ($k) => $k % 4 === $want))[0] ?? self::best($f)];
            $this->floor = array_values(array_diff($this->floor, $f)); array_push($this->piles[$me], $x, ...$f);
        }
        if ($this->score($me) > $this->at[$me]) { if ($this->hands[$me]) $this->ask = $me; else $this->winner = $me; return; }
        $this->pass();
    }
    private function pass(): void { $this->turn = 1 - $this->turn; if (!$this->hands[$this->turn]) $this->winner = -1; }
    public function answer(bool $koi): void
    {
        if ($this->ask === null) throw new \DomainException('nothing to answer'); $i = $this->ask; $this->ask = null;
        if (!$koi) { $this->winner = $i; return; } $this->koi[$i]++; $this->at[$i] = $this->score($i); $this->pass();
    }
    /** 컴퓨터 차례 하나 */
    public function auto(): void
    {
        if ($this->ask !== null) { $i = $this->ask; $this->answer($this->level > 1 && count($this->hands[$i]) >= 4 && $this->koi[$i] < 2 && $this->score($i) < 7 && $this->score(1 - $i) === 0); return; }
        $hand = $this->hands[$this->turn]; $pick = $hand[0]; $top = null;
        foreach ($hand as $c) {
            $f = H::by($this->floor, H::month($c)); if ($this->level === 1) { if ($f) { $pick = $c; break; } continue; }
            $r = $f ? 6 + self::value($c) + self::value(self::best($f)) : -self::value($c); if ($top === null || $r > $top) { $top = $r; $pick = $c; }
        }
        $this->play($pick);
    }
    /** @return array{points:int,marks:list<string>} */
    public function result(): array
    {
        $w = $this->winner; if ($w === null || $w < 0) return ['points' => 0, 'marks' => []];
        if ($this->dealt !== '') { $p = 6; $names = [$this->dealt]; }
        else { $p = $this->score($w); $names = array_keys(self::yaku($this->piles[$w])); if ($p >= 7) $p *= 2; if ($this->koi[1 - $w]) $p *= 2; if ($this->koi[$w]) $names[] = '코이코이'; }
        return ['points' => $w === 0 ? $p : -$p, 'marks' => $names];
    }
}
