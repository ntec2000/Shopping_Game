<?php
declare(strict_types=1);

namespace Kkb\Services;

/**
 * 고스톱·맞고 규칙. 화면의 apps/game-web/src/games/gostop-rules.ts와 똑같이 움직인다(시험 자료: tests/hwatu-vectors.json).
 * 화투는 0~47: 달은 intdiv(번호, 4) + 1, 그 달 안 순서는 번호 % 4.
 */
final class HwatuGostop
{
    private const KINDS = ['gtpp', 'ytpp', 'gtpp', 'ytpp', 'ytpp', 'ytpp', 'ytpp', 'gypp', 'ytpp', 'ytpp', 'gppp', 'gytp'];
    private const SAKE = 32; // 9월 국진: 열끗이나 쌍피

    /** @var list<array{hand:list<int>,pile:list<int>,skip:int,go:int,at:int,shake:int,stuck:int}> */
    public array $seats = [];
    /** @var list<int> */
    public array $floor;
    /** @var list<int> */
    public array $deck;
    /** @var array<int,int> 뻑으로 쌓인 달 → 싼 사람 */
    private array $ppeok = [];
    /** 이긴 사람. -1이면 무승부 */
    public ?int $winner = null;
    public ?int $ask = null;
    private string $why = '';

    /** @param list<int> $cards */
    public function __construct(array $cards, int $players, public int $turn, private readonly int $mult, private readonly int $level)
    {
        $n = $players === 2 ? 10 : 7;
        for ($i = 0; $i < $players; $i++) { $hand = array_splice($cards, 0, $n); sort($hand); $this->seats[] = ['hand' => $hand, 'pile' => [], 'skip' => 0, 'go' => 0, 'at' => 0, 'shake' => 0, 'stuck' => 0]; }
        $this->floor = array_splice($cards, 0, $players === 2 ? 8 : 6); $this->deck = $cards;
        foreach ($this->seats as $i => $s) if (self::four($s['hand'])) { $this->winner = $i; $this->why = 'chongtong'; break; }
    }

    public static function month(int $c): int { return intdiv($c, 4) + 1; }
    public static function kind(int $c): string { return self::KINDS[intdiv($c, 4)][$c % 4]; }
    /** 쌍피: 11월의 색 바탕 피와 12월 피 */
    public static function double(int $c): bool { return $c === 42 || $c === 47; }
    /** @param list<int> $l @return list<int> 같은 달 */
    public static function by(array $l, int $m): array { return array_values(array_filter($l, fn ($c) => self::month($c) === $m)); }
    /** @param list<int> $l 같은 달이 네 장인가 */
    public static function four(array $l): bool { return in_array(4, array_count_values(array_map(self::month(...), $l)), true); }

    /** @param list<int> $pile */
    private static function has(array $pile, string $t, int ...$months): bool
    {
        foreach ($months as $m) if (!array_filter($pile, fn ($c) => self::kind($c) === $t && self::month($c) === $m)) return false;
        return true;
    }
    /** @param list<int> $pile */
    private static function tallyAs(array $pile, bool $sakeJunk): array
    {
        $g = $y = $t = []; $junk = 0;
        foreach ($pile as $c) match (true) {
            $sakeJunk && $c === self::SAKE => $junk += 2,
            self::kind($c) === 'g' => $g[] = $c, self::kind($c) === 'y' => $y[] = $c, self::kind($c) === 't' => $t[] = $c,
            default => $junk += self::double($c) ? 2 : 1,
        };
        $gp = match (count($g)) { 5 => 15, 4 => 4, 3 => self::has($g, 'g', 12) ? 2 : 3, default => 0 }; $jp = max(0, $junk - 9);
        $lines = array_filter(['광' => $gp, '고도리' => self::has($y, 'y', 2, 4, 8) ? 5 : 0, '열끗' => count($y) - 4, '홍단' => self::has($t, 't', 1, 2, 3) ? 3 : 0, '청단' => self::has($t, 't', 6, 9, 10) ? 3 : 0,
            '초단' => self::has($t, 't', 4, 5, 7) ? 3 : 0, '띠' => count($t) - 4, '피' => $jp], fn ($n) => $n > 0);
        return ['total' => array_sum($lines), 'lines' => $lines, 'junk' => $junk, 'gwang' => count($g), 'gwangPts' => $gp, 'junkPts' => $jp, 'animals' => count($y)];
    }
    /** @param list<int> $pile 국진은 점수가 높은 쪽으로 센다 */
    public static function tally(array $pile): array { $a = self::tallyAs($pile, false); $b = self::tallyAs($pile, true); return $b['total'] > $a['total'] ? $b : $a; }

    private function need(): int { return count($this->seats) === 2 ? 7 : 3; }
    private static function worth(int $c): float
    {
        if (self::double($c)) return 3.2; if ($c === self::SAKE) return 4; $k = self::kind($c);
        return self::month($c) === 12 && $k !== 'g' ? 2 : ['g' => 5, 'y' => 3, 't' => 2.5, 'p' => 1][$k];
    }
    /** @param list<int> $l */
    private static function best(array $l): int { $top = $l[0]; foreach ($l as $c) if (self::worth($c) > self::worth($top)) $top = $c; return $top; }

    /** @param int $c 화투(-1이면 뒤집기만) $pick·$flip 바닥에서 고른 순서(-1이면 고르지 않음) $how 0 그냥, 1 폭탄, 2 흔들기 */
    public function play(int $c, int $pick = -1, int $flip = -1, int $how = 0): void
    {
        if ($this->winner !== null || $this->ask !== null) throw new \DomainException('not your turn');
        $me = $this->turn; $s = &$this->seats[$me]; $got = []; $steal = 0; $near = []; $card = null;
        $take = function (array $cards) use (&$got) { $this->floor = array_values(array_diff($this->floor, $cards)); array_push($got, ...$cards); };
        $heap = function (int $m) use (&$steal, $me) { if (!isset($this->ppeok[$m])) $steal++; else { $steal += $this->ppeok[$m] === $me ? 2 : 1; unset($this->ppeok[$m]); } };
        if ($c < 0) { if ($s['skip'] < 1) throw new \DomainException('bad move'); $s['skip']--; }
        else {
            if (!in_array($c, $s['hand'], true)) throw new \DomainException('bad move');
            $card = $c; $m = self::month($c); $near = self::by($this->floor, $m); $three = self::by($s['hand'], $m);
            if ($how === 1 && count($three) === 3 && count($near) === 1) { $s['hand'] = array_values(array_diff($s['hand'], $three)); $take($near); array_push($got, ...$three); $s['skip'] += 2; $s['shake']++; $steal++; $card = null; }
            else { if ($how === 2 && count($three) === 3 && !$near) $s['shake']++; $s['hand'] = array_values(array_diff($s['hand'], [$c])); }
        }
        $last = !array_filter($this->seats, fn ($x) => $x['hand'] || $x['skip']); $top = array_pop($this->deck);
        $chosen = fn (array $f, int $i) => array_values(array_filter($f, fn ($x) => $x % 4 === $i))[0] ?? self::best($f);
        if ($card !== null && $top !== null && self::month($top) === self::month($card)) {
            if (!$near) { array_push($got, $card, $top); if (!$last) $steal++; }
            elseif (count($near) === 1) { array_push($this->floor, $card, $top); $this->ppeok[self::month($card)] = $me; $s['stuck']++; }
            else { $take($near); array_push($got, $card, $top); if (!$last) $steal++; }
        } else foreach ([[$card, $near, $pick], [$top, null, $flip]] as [$x, $f, $want]) {
            if ($x === null) continue; $f ??= self::by($this->floor, self::month($x));
            if (!$f) $this->floor[] = $x; elseif (count($f) === 3) { $take($f); $got[] = $x; $heap(self::month($x)); } else { $take([$chosen($f, $want)]); $got[] = $x; }
        }
        if (!$this->floor && $got && !$last) $steal++;
        array_push($s['pile'], ...$got);
        if ($steal) foreach (array_keys($this->seats) as $i) if ($i !== $me) for ($k = 0; $k < $steal; $k++) {
            $junk = array_values(array_filter($this->seats[$i]['pile'], fn ($x) => self::kind($x) === 'p')); if (!$junk) break;
            usort($junk, fn ($a, $b) => (int) self::double($a) <=> (int) self::double($b));
            $this->seats[$i]['pile'] = array_values(array_diff($this->seats[$i]['pile'], [$junk[0]])); $s['pile'][] = $junk[0];
        }
        if ($s['stuck'] >= 3) { $this->winner = $me; $this->why = 'ppeok3'; return; }
        $now = self::tally($s['pile'])['total'];
        if ($now >= $this->need() && $now > $s['at']) { if ($last || (!$s['hand'] && !$s['skip'])) $this->winner = $me; else $this->ask = $me; return; }
        $this->next();
    }
    private function next(): void
    {
        $n = count($this->seats);
        for ($k = 1; $k <= $n; $k++) { $i = ($this->turn + $k) % $n; if ($this->seats[$i]['hand'] || $this->seats[$i]['skip']) { $this->turn = $i; return; } }
        $this->winner = -1;
    }
    public function answer(bool $go): void
    {
        if ($this->ask === null) throw new \DomainException('nothing to answer'); $i = $this->ask; $this->ask = null;
        if (!$go) { $this->winner = $i; return; } $this->seats[$i]['go']++; $this->seats[$i]['at'] = self::tally($this->seats[$i]['pile'])['total']; $this->next();
    }
    /** 컴퓨터 차례 하나 */
    public function auto(): void
    {
        if ($this->ask !== null) {
            $s = $this->seats[$this->ask]; $go = $this->level > 1 && count($s['hand']) >= 3 && $s['go'] < 3;
            foreach ($this->seats as $k => $o) if ($k !== $this->ask && self::tally($o['pile'])['total'] >= $this->need() - 2) $go = false;
            $this->answer($go); return;
        }
        $hand = $this->seats[$this->turn]['hand']; if (!$hand) { $this->play(-1); return; }
        if ($this->level === 1) { foreach ($hand as $c) if (self::by($this->floor, self::month($c))) { $this->play($c); return; } $this->play($hand[0]); return; }
        $pick = $hand[0]; $top = null; $bomb = false;
        foreach ($hand as $c) {
            $f = self::by($this->floor, self::month($c)); $own = count(self::by($hand, self::month($c)));
            $r = match (true) { $own === 3 && count($f) === 1 => 20, count($f) === 3 => 15 + self::worth($c), (bool) $f => 6 + self::worth($c) + self::worth(self::best($f)), default => -self::worth($c) - ($own > 1 ? 0 : .5) };
            if ($top === null || $r > $top) { $top = $r; $pick = $c; $bomb = (bool) $f; }
        }
        $this->play($pick, -1, -1, $bomb ? 1 : 2);
    }
    /** 끝난 판. points는 0번 자리(사람)가 얻거나 잃은 점수, marks는 이긴 모양 이름 @return array{points:int,marks:list<string>} */
    public function result(): array
    {
        $w = $this->winner; if ($w === null || $w < 0) return ['points' => 0, 'marks' => []];
        $s = $this->seats[$w]; $two = count($this->seats) === 2; $loss = []; $names = [];
        if ($this->why !== '') { foreach ($this->seats as $i => $_) if ($i !== $w) $loss[$i] = ($two ? 10 : 5) * $this->mult; $names = [$this->why === 'chongtong' ? '총통' : '뻑 세 번']; }
        else {
            $t = self::tally($s['pile']); $base = $t['total'] + $s['go']; if ($s['go'] >= 3) $base *= 2 ** ($s['go'] - 2); $base *= 2 ** $s['shake'] * ($t['animals'] >= 7 ? 2 : 1) * $this->mult;
            $names = [...array_keys($t['lines']), ...($s['go'] ? ['고'] : []), ...($s['shake'] ? ['흔들기'] : []), ...($t['animals'] >= 7 ? ['멍박'] : [])];
            foreach ($this->seats as $i => $x) { if ($i === $w) continue;
                $o = self::tally($x['pile']); $p = $base;
                if ($t['junkPts'] && $o['junk'] > 0 && $o['junk'] < ($two ? 8 : 6)) { $p *= 2; $names[] = '피박'; } if ($t['gwangPts'] && !$o['gwang']) { $p *= 2; $names[] = '광박'; }
                if ($x['go'] && $two) { $p *= 2; $names[] = '고박'; } $loss[$i] = $p;
            }
            if (!$two) { $called = null; foreach ($loss as $i => $_) if ($this->seats[$i]['go'] && ($called === null || $this->seats[$i]['go'] > $this->seats[$called]['go'])) $called = $i;
                if ($called !== null) { $all = array_sum($loss); $loss = array_map(fn () => 0, $loss); $loss[$called] = $all; $names[] = '고박'; } }
        }
        return ['points' => $w === 0 ? array_sum($loss) : -$loss[0], 'marks' => array_values(array_unique($names))];
    }
}
