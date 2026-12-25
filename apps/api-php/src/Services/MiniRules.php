<?php
declare(strict_types=1);

namespace Kkb\Services;

/**
 * 포인트 미니게임 5종의 규칙. 화면의 apps/game-web/src/games/mini/rules.ts와 똑같아야 한다(정수만 쓴다).
 * 서버가 준 씨앗과 화면이 보낸 [박자, 동작] 기록으로 판을 처음부터 다시 돌려 점수를 정한다. 화면이 계산한 점수는 받지 않는다.
 * 바꾸면 data/mini-cases.json을 다시 만들고 tests/MiniPlayTest.php --unit으로 같은 결과인지 본다.
 */
final class MiniRules
{
    public const IDS = ['pmcross', 'pmcandle', 'pmpop', 'pmjuice', 'pmtiles'];
    public const GAP = 5;
    public const MAX_LOG = 1500;
    private const CROSS_GOAL = 40; private const CROSS_PASS = 12;
    private const STAGES = 8; private const FLY = 6; private const NEAR = 130; private const CANDLE_PASS = 13; private const REST = 40;
    private const POP_W = 8; private const POP_H = 10; private const POP_KINDS = 4; private const POP_PASS = 230; private const POP_BONUS = 200;
    private const CUP = 4; private const JUICES = 7;
    private const TW = 8; private const TH = 10;
    /** 판마다 끝나는 박자(1초 60번) */
    public const MAX = ['pmcross' => 7200, 'pmcandle' => 14400, 'pmpop' => 36000, 'pmjuice' => 36000, 'pmtiles' => 21600];

    public bool $over = false; public bool $cleared = false; public int $score = 0;
    private int $last = -self::GAP;
    // 길 건너기
    private array $rows = []; private int $x = 4; private int $y = 0;
    // 초 꽂기
    private int $stage = -1; private int $need = 0; private array $put = []; private int $ang = 0; private int $from = 0; private int $turn = 0; private int $dir = 1; private int $base = 0; private int $land = 0;
    // 묶음 팡, 그림 짝 잇기
    private array $b = []; private int $left = 0;
    // 주스 나누기
    private array $cups = []; private bool $extra = false;

    public function __construct(private readonly string $id, private int $s)
    {
        match ($id) { 'pmcross' => $this->crossInit(), 'pmcandle' => $this->candleNext(0), 'pmpop' => $this->popInit(), 'pmjuice' => $this->juiceInit(), 'pmtiles' => $this->tilesInit() };
    }

    /** 기록을 다시 돌린다. 있을 수 없는 동작이 하나라도 있으면 null */
    public static function replay(string $id, int $seed, array $log, int $end): ?self
    {
        $g = new self($id, $seed); $i = 0; $n = count($log);
        for ($t = 1; $t <= $end && !$g->over; $t++) {
            $g->step($t);
            if ($i < $n && $log[$i][0] === $t && !$g->act($t, $log[$i++][1])) return null;
        }
        return $i === $n ? $g : null;
    }

    public function passed(): bool
    {
        return match ($this->id) {
            'pmcross' => $this->score >= self::CROSS_PASS, 'pmcandle' => $this->score >= self::CANDLE_PASS,
            'pmpop' => $this->over && $this->score >= self::POP_PASS, default => $this->cleared,
        };
    }

    private function rnd(int $n): int { $this->s = ($this->s * 48271) % 2147483647; return $this->s % $n; }
    private function shuffle(array &$a): void { for ($i = count($a) - 1; $i > 0; $i--) { $j = $this->rnd($i + 1); [$a[$i], $a[$j]] = [$a[$j], $a[$i]]; } }
    private static function mod(int $a, int $n): int { return (($a % $n) + $n) % $n; }
    private function win(): void { $this->cleared = $this->over = true; }

    private function step(int $t): void
    {
        if ($t >= self::MAX[$this->id]) $this->over = true;
        if ($this->id === 'pmcross') { if ($this->crossHit($t)) $this->over = true; }
        elseif ($this->id === 'pmcandle') $this->candleStep($t);
        elseif ($this->id === 'pmtiles') $this->score = intdiv($t, 60);
    }

    private function act(int $t, int $a): bool
    {
        if ($this->over || $t - $this->last < self::GAP) return false;
        $ok = match ($this->id) { 'pmcross' => $this->crossMove($t, $a), 'pmcandle' => $this->candleMove($t, $a), 'pmpop' => $this->popMove($a), 'pmjuice' => $this->juiceMove($a), 'pmtiles' => $this->tilesMove($t, $a) };
        if ($ok) $this->last = $t;
        return $ok;
    }

    /* 1. 길 건너기 */
    private function crossInit(): void
    {
        for ($y = 0; $y <= self::CROSS_GOAL; $y++) {
            $row = ['road' => $y > 1 && $y < self::CROSS_GOAL && $y % 4 !== 0, 'trees' => [], 'v' => 0, 'len' => 0, 'period' => 1, 'off' => 0];
            if ($row['road']) {
                $dir = $this->rnd(2) ? 1 : -1; $row['v'] = $dir * (2 + $this->rnd(3) + intdiv($y, 12)); $row['len'] = $this->rnd(3) ? 110 : 190;
                $row['period'] = $row['len'] + 270 + $this->rnd(180) - $y * 2; $row['off'] = $this->rnd($row['period']);
            } elseif ($y > 1 && $y < self::CROSS_GOAL) $row['trees'] = [$this->rnd(9), $this->rnd(9), $this->rnd(9)];
            $this->rows[] = $row;
        }
    }
    private function crossHit(int $t): bool
    {
        $r = $this->rows[$this->y]; if (!$r['road']) return false;
        $rel = self::mod($this->x * 100 + 20 - self::mod($r['off'] + $r['v'] * $t, $r['period']), $r['period']);
        return $rel < $r['len'] || $rel + 60 > $r['period'];
    }
    private function crossMove(int $t, int $a): bool
    {
        $x = $this->x + ($a === 3 ? 1 : ($a === 2 ? -1 : 0)); $y = $this->y + ($a === 0 ? 1 : ($a === 1 ? -1 : 0));
        if ($a > 3 || $x < 0 || $x > 8 || $y < 0 || in_array($x, $this->rows[$y]['trees'], true)) return false;
        $this->x = $x; $this->y = $y; $this->score = max($this->score, $y);
        if ($y === self::CROSS_GOAL) $this->win(); elseif ($this->crossHit($t)) $this->over = true;
        return true;
    }

    /* 2. 초 꽂기 */
    private function candleNext(int $t): void
    {
        $s = ++$this->stage; $pre = min($s, 4);
        $this->need = 6 + min($s, 6); $this->from = $t; $this->ang = 0; $this->base = 18 + 3 * $s; $this->dir = $this->rnd(2) ? 1 : -1; $this->turn = $s < 2 ? 0 : 150 + $this->rnd(90);
        $this->put = [];
        for ($i = 0; $i < $pre; $i++) $this->put[] = intdiv(3600 * $i, $pre) + $this->rnd(300);
    }
    private function candleSpeed(int $t): int
    {
        if (!$this->turn) return $this->dir * $this->base;
        $u = $t - $this->from; $w = $u % $this->turn; $back = intdiv($u, $this->turn) % 2 ? -1 : 1;
        return $this->dir * $back * intdiv($this->base * min(10, intdiv($w, 2), intdiv($this->turn - $w, 2)), 10);
    }
    private function candleStep(int $t): void
    {
        if ($t < $this->from) return;
        $this->ang = self::mod($this->ang + $this->candleSpeed($t), 3600);
        if (!$this->land || $t < $this->land) return;
        $this->land = 0; $a = self::mod(900 - $this->ang, 3600);
        foreach ($this->put as $p) { $d = self::mod($p - $a, 3600); if (min($d, 3600 - $d) < self::NEAR) { $this->over = true; return; } }
        $this->put[] = $a; $this->score++;
        if (--$this->need) return;
        if ($this->stage + 1 >= self::STAGES) $this->win(); else $this->candleNext($t + self::REST);
    }
    private function candleMove(int $t, int $a): bool
    {
        if ($a !== 0 || $this->land || $t < $this->from) return false;
        $this->land = $t + self::FLY; return true;
    }

    /* 3. 묶음 팡 */
    private function popInit(): void { for ($i = 0; $i < self::POP_W * self::POP_H; $i++) $this->b[] = $this->rnd(self::POP_KINDS); }
    /** @return list<int> 이어진 같은 그림 */
    private function popGroup(int $i): array
    {
        $k = $this->b[$i] ?? -1; if ($k < 0) return [];
        $out = [$i]; $seen = [$i => true];
        for ($n = 0; $n < count($out); $n++) {
            $c = $out[$n]; $x = $c % self::POP_W;
            foreach ([$x > 0 ? $c - 1 : -1, $x < self::POP_W - 1 ? $c + 1 : -1, $c - self::POP_W, $c + self::POP_W] as $d) if (($this->b[$d] ?? -1) === $k && !isset($seen[$d])) { $seen[$d] = true; $out[] = $d; }
        }
        return $out;
    }
    private function popMove(int $a): bool
    {
        $g = $this->popGroup($a); $n = count($g); if ($n < 2) return false;
        foreach ($g as $i) $this->b[$i] = -1;
        $this->score += $n * ($n - 1);
        $nb = array_fill(0, self::POP_W * self::POP_H, -1); $to = 0;
        for ($x = 0; $x < self::POP_W; $x++) {
            $k = 0;
            for ($y = self::POP_H - 1; $y >= 0; $y--) { $v = $this->b[$y * self::POP_W + $x]; if ($v >= 0) $nb[(self::POP_H - 1 - $k++) * self::POP_W + $to] = $v; }
            if ($k) $to++;
        }
        $this->b = $nb;
        if (!$to) { $this->score += self::POP_BONUS; $this->win(); return true; }
        foreach ($nb as $i => $v) if ($v >= 0 && (($i % self::POP_W < self::POP_W - 1 && $nb[$i + 1] === $v) || ($nb[$i + self::POP_W] ?? -1) === $v)) return true;
        $this->over = true; return true;
    }

    /* 4. 주스 나누기 */
    private function juiceInit(): void
    {
        $a = []; for ($i = 0; $i < self::JUICES * self::CUP; $i++) $a[] = intdiv($i, self::CUP);
        $this->shuffle($a); $this->cups = [...array_chunk($a, self::CUP), [], []];
    }
    private function juiceMove(int $a): bool
    {
        if ($a === 99) { if ($this->extra) return false; $this->extra = true; $this->cups[] = []; return true; }
        $f = intdiv($a, 10); $to = $a % 10; $A = $this->cups[$f] ?? []; $B = $this->cups[$to] ?? null;
        if (!$A || $B === null || $f === $to || count($B) >= self::CUP || ($B && end($B) !== end($A))) return false;
        $k = end($A);
        while ($A && end($A) === $k && count($B) < self::CUP) $B[] = array_pop($A);
        $this->cups[$f] = $A; $this->cups[$to] = $B; $this->score++;
        foreach ($this->cups as $c) if ($c && (count($c) !== self::CUP || count(array_unique($c)) !== 1)) return true;
        $this->win(); return true;
    }

    /* 5. 그림 짝 잇기 */
    private function tilesInit(): void
    {
        $this->left = self::TW * self::TH;
        for ($i = 0; $i < $this->left; $i++) $this->b[] = intdiv($i, 4);
        $this->shuffle($this->b); $this->tilesMix();
    }
    private function free(int $x, int $y): bool { return $x < 0 || $y < 0 || $x >= self::TW || $y >= self::TH || $this->b[$y * self::TW + $x] < 0; }
    private function line(int $x1, int $y1, int $x2, int $y2): bool
    {
        $dx = $x2 <=> $x1; $dy = $y2 <=> $y1;
        for ($x = $x1 + $dx, $y = $y1 + $dy; $x !== $x2 || $y !== $y2; $x += $dx, $y += $dy) if (!$this->free($x, $y)) return false;
        return true;
    }
    private function joined(int $a, int $c): bool
    {
        if ($a === $c || ($this->b[$a] ?? -1) < 0 || $this->b[$a] !== ($this->b[$c] ?? -1)) return false;
        $ax = $a % self::TW; $ay = intdiv($a, self::TW); $cx = $c % self::TW; $cy = intdiv($c, self::TW);
        if (($ax === $cx || $ay === $cy) && $this->line($ax, $ay, $cx, $cy)) return true;
        for ($x = -1; $x <= self::TW; $x++) if (($x === $ax || ($this->free($x, $ay) && $this->line($ax, $ay, $x, $ay))) && ($x === $cx || ($this->free($x, $cy) && $this->line($x, $cy, $cx, $cy))) && ($ay === $cy || $this->line($x, $ay, $x, $cy)) && ($x !== $ax || $x !== $cx)) return true;
        for ($y = -1; $y <= self::TH; $y++) if (($y === $ay || ($this->free($ax, $y) && $this->line($ax, $ay, $ax, $y))) && ($y === $cy || ($this->free($cx, $y) && $this->line($cx, $y, $cx, $cy))) && ($ax === $cx || $this->line($ax, $y, $cx, $y)) && ($y !== $ay || $y !== $cy)) return true;
        return false;
    }
    private function tilesHint(): bool
    {
        $by = []; foreach ($this->b as $i => $v) if ($v >= 0) $by[$v][] = $i;
        foreach ($by as $l) foreach ($l as $n => $a) for ($m = $n + 1; $m < count($l); $m++) if ($this->joined($a, $l[$m])) return true;
        return false;
    }
    private function tilesMix(): void
    {
        for ($n = 0; $n < 50 && !$this->tilesHint(); $n++) {
            $at = array_keys(array_filter($this->b, fn ($v) => $v >= 0)); $k = array_map(fn ($i) => $this->b[$i], $at); $this->shuffle($k);
            foreach ($at as $j => $i) $this->b[$i] = $k[$j];
        }
    }
    private function tilesMove(int $t, int $a): bool
    {
        $x = intdiv($a, 100); $y = $a % 100; if (!$this->joined($x, $y)) return false;
        $this->b[$x] = $this->b[$y] = -1; $this->left -= 2; $this->score = intdiv($t, 60);
        if ($this->left) $this->tilesMix(); else $this->win();
        return true;
    }
}
