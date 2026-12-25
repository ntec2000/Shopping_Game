<?php
declare(strict_types=1);

namespace Kkb;

/**
 * 전략 보드게임 다섯 가지의 규칙. 화면(apps/game-web/src/games/strat/*.ts)과 같은 규칙이며, 휴대폰이 보낸 기보를 처음부터 다시 두어 확인한다.
 * 한쪽을 고치면 다른 쪽도 고치고 tests/board-plays.json을 새로 만든다. 두 쪽 시험이 같은 기보로 결과를 맞춰 본다.
 * 화면에만 필요한 값(보인 곳, 발자국)은 여기서 계산하지 않는다.
 */
final class BoardRules
{
    public const GAMES = ['bgland', 'bgmarket', 'bgwar', 'bgshadow', 'bgisle'];
    /** 가장 긴 판보다 넉넉한 수. 넘으면 받지 않는다 */
    public const MAX_MOVES = 800;

    /** @return array{win:int,score:array{int,int}}|null 끝까지 규칙대로 둔 판의 결과. 틀린 수가 있거나 끝나지 않았으면 null */
    public static function replay(string $game, int $seed, mixed $moves): ?array
    {
        if (!in_array($game, self::GAMES, true) || !is_array($moves) || !array_is_list($moves) || !$moves || count($moves) > self::MAX_MOVES) return null;
        $name = substr($game, 2);
        $s = self::{$name . 'Setup'}($seed);
        foreach ($moves as $m) {
            if ($s['win'] !== -1 || !is_array($m) || !in_array($m, self::{$name . 'Moves'}($s), true)) return null;
            $s = self::{$name . 'Apply'}($s, $m);
        }
        return $s['win'] === -1 ? null : ['win' => $s['win'], 'score' => self::{$name . 'Score'}($s)];
    }

    /** 씨앗 난수(MINSTD). 화면의 dice()와 같은 수가 나온다 */
    private static function dice(int $seed): \Closure
    {
        $s = $seed % 2147483647 ?: 1;
        return function (int $n) use (&$s): int { $s = $s * 48271 % 2147483647; return $s % $n; };
    }
    private static function mix(array $a, \Closure $next): array
    {
        for ($i = count($a) - 1; $i > 0; $i--) { $j = $next($i + 1); [$a[$i], $a[$j]] = [$a[$j], $a[$i]]; }
        return $a;
    }
    /** 점수가 높은 쪽. 같으면 2(비김) */
    private static function lead(int $a, int $b): int { return $a === $b ? 2 : ($a > $b ? 0 : 1); }

    /** 육각 판: 줄마다 칸 수. @return array{n:int,nb:list<list<int>>,dist:list<list<int>>} */
    private static function hex(string $key, array $rows): array
    {
        static $made = [];
        if (isset($made[$key])) return $made[$key];
        $x = $y = [];
        foreach ($rows as $r => $w) for ($c = 0; $c < $w; $c++) { $x[] = 2 * $c - $w + 1; $y[] = $r; }
        $dist = $nb = [];
        foreach ($x as $a => $ax) {
            $nb[$a] = [];
            foreach ($x as $b => $bx) {
                $dy = abs($y[$a] - $y[$b]);
                $dist[$a][$b] = $dy + max(0, intdiv(abs($ax - $bx) - $dy, 2));
                if ($dist[$a][$b] === 1) $nb[$a][] = $b;
            }
        }
        return $made[$key] = ['n' => count($x), 'nb' => $nb, 'dist' => $dist];
    }

    // ── 영토 넓히기 ──
    private static function landHex(): array { return self::hex('land', [4, 5, 6, 7, 6, 5, 4]); }
    private static function landSetup(int $seed): array
    {
        $n = self::landHex()['n'];
        $order = self::mix(range(0, $n - 1), self::dice($seed));
        $own = array_fill(0, $n, -1);
        foreach (array_slice($order, 0, 5) as $i) $own[$i] = -2;
        return ['turn' => 0, 'win' => -1, 'own' => $own, 'val' => array_fill(0, $n, 0), 'castle' => array_slice($order, 5, 5), 'hand' => [array_fill(0, 8, 2), array_fill(0, 8, 2)]];
    }
    private static function landMoves(array $s): array
    {
        $out = [];
        foreach ($s['own'] as $i => $o) if ($o === -1) foreach ($s['hand'][$s['turn']] as $k => $n) if ($n) $out[] = [$i, $k + 1];
        return $out;
    }
    private static function landApply(array $s, array $m): array
    {
        [$cell, $v] = $m; $p = $s['turn'];
        $s['own'][$cell] = $p; $s['val'][$cell] = $v; $s['hand'][$p][$v - 1]--;
        foreach (self::landHex()['nb'][$cell] as $n) {
            if ($s['own'][$n] === 1 - $p && $s['val'][$n] < $v) $s['own'][$n] = $p;
            elseif ($s['own'][$n] === $p) $s['val'][$n] = min(9, $s['val'][$n] + 1);
        }
        $s['turn'] = 1 - $p;
        if (!in_array(-1, $s['own'], true)) $s['win'] = self::lead(...self::landScore($s));
        return $s;
    }
    private static function landScore(array $s): array
    {
        $pt = [4, 0]; // 먼저 두는 쪽은 4점을 얹고 시작한다
        foreach ($s['own'] as $i => $o) if ($o >= 0) $pt[$o] += in_array($i, $s['castle'], true) ? 3 : 1;
        return $pt;
    }

    // ── 시장 골목 ──
    private const SHOP_COST = [2, 2, 3, 3, 4], SHOP_EXTRA = [0, 0, 1, 2], ROUNDS = 14;
    private static function marketSetup(int $seed): array
    {
        $bag = self::mix(array_map(fn (int $i) => $i % 5, range(0, 39)), self::dice($seed));
        return ['turn' => 0, 'win' => -1, 'round' => 1, 'offer' => array_splice($bag, 0, 4), 'bag' => $bag, 'coin' => [3, 3], 'alley' => [array_fill(0, 9, -1), array_fill(0, 9, -1)]];
    }
    private static function price(array $s, int $slot): int { return self::SHOP_COST[$s['offer'][$slot]] + self::SHOP_EXTRA[$slot]; }
    private static function marketMoves(array $s): array
    {
        $out = [[0]]; $p = $s['turn'];
        foreach ($s['offer'] as $i => $k) if ($k >= 0 && self::price($s, $i) <= $s['coin'][$p]) foreach ($s['alley'][$p] as $c => $v) if ($v < 0) $out[] = [1, $i, $c];
        return $out;
    }
    private static function marketApply(array $s, array $m): array
    {
        $p = $s['turn'];
        if ($m[0] === 0) $s['coin'][$p] += 2 + count(array_keys($s['alley'][$p], 0, true));
        else {
            $s['coin'][$p] -= self::price($s, $m[1]); $s['alley'][$p][$m[2]] = $s['offer'][$m[1]];
            array_splice($s['offer'], $m[1], 1); $s['offer'][] = $s['bag'] ? array_shift($s['bag']) : -1;
        }
        $s['turn'] = 1 - $p;
        if ($p === 1) {
            if ($s['round'] >= self::ROUNDS || !in_array(-1, $s['alley'][0], true) || !in_array(-1, $s['alley'][1], true)) $s['win'] = self::lead(...self::marketScore($s));
            else $s['round']++;
        }
        return $s;
    }
    private static function shopPoint(array $a, int $c): int
    {
        $by = [];
        foreach ([$c % 3 ? $c - 1 : -1, $c % 3 < 2 ? $c + 1 : -1, $c - 3, $c + 3] as $n) if ($n >= 0 && $n < 9 && $a[$n] >= 0) $by[] = $a[$n];
        return match ($a[$c]) {
            0 => 1,
            1 => count(array_unique(array_filter($by, fn (int $v) => $v !== 1))),
            2 => 2 * count(array_keys($by, 2, true)),
            3 => in_array(3, $by, true) ? 1 : 4,
            4 => count(array_unique(array_filter($a, fn (int $v) => $v >= 0))),
            default => 0,
        };
    }
    private static function marketScore(array $s): array
    {
        return array_map(function (int $p) use ($s): int {
            $sum = intdiv($s['coin'][$p], 3);
            for ($c = 0; $c < 9; $c++) $sum += self::shopPoint($s['alley'][$p], $c);
            return $sum;
        }, [0, 1]);
    }

    // ── 고지 점령 ── 부대 종류 0 보병, 1 기병, 2 포병. 지도는 위 절반만 적고 아래는 반 바퀴 돌린 모양
    private const WAR_HALF = ['........f..f...h.f..f.w..h*.f', '.........ff...h...h...wf..*w.', '.......f....f..fh....h..w.*..', '........h..h....w...ff..f.*f.'];
    private const UNIT_HP = [5, 4, 3], UNIT_MOVE = [2, 4, 2], GOAL = 8, TURNS = 40;
    private static function warHex(): array { return self::hex('war', [7, 6, 7, 6, 7, 6, 7, 6, 7]); }
    private static function warMap(int $i): string { return self::WAR_HALF[$i] . '*' . strrev(self::WAR_HALF[$i]); }
    private static function warSetup(int $seed): array
    {
        $top = [[1, 0], [0, 1], [2, 2], [0, 3], [0, 5]]; $last = self::warHex()['n'] - 1;
        $mk = fn (bool $far) => array_map(fn (array $t) => ['k' => $t[0], 'hp' => self::UNIT_HP[$t[0]], 'at' => $far ? $last - $t[1] : $t[1]], $top);
        return ['turn' => 0, 'win' => -1, 'map' => self::warMap(self::dice($seed)(count(self::WAR_HALF))), 'tn' => 1, 'left' => 1, 'used' => [], 'u' => [...$mk(true), ...$mk(false)], 'vp' => [0, 0]];
    }
    private static function side(int $unit): int { return $unit < 5 ? 0 : 1; }
    private static function cover(string $c): bool { return $c === 'f' || $c === 'h'; }
    /** 갈 수 있는 칸. 숲·언덕은 두 걸음, 적 옆에 닿으면 멈춘다 */
    private static function reach(array $s, int $i): array
    {
        $nb = self::warHex()['nb']; $at = $s['u'][$i]['at'];
        $left = [$at => self::UNIT_MOVE[$s['u'][$i]['k']]]; $foe = $full = [];
        foreach ($s['u'] as $j => $u) if ($u['hp'] > 0) { $full[$u['at']] = true; if (self::side($j) !== self::side($i)) foreach ($nb[$u['at']] as $n) $foe[$n] = true; }
        for ($q = [$at]; $q;) {
            $c = array_shift($q);
            if ($c !== $at && isset($foe[$c])) continue;
            foreach ($nb[$c] as $n) {
                if ($s['map'][$n] === 'w' || isset($full[$n])) continue;
                $v = $left[$c] - (self::cover($s['map'][$n]) ? 2 : 1);
                if ($v >= 0 && $v > ($left[$n] ?? -1)) { $left[$n] = $v; $q[] = $n; }
            }
        }
        unset($left[$at]);
        return array_keys($left);
    }
    private static function warMoves(array $s): array
    {
        $out = [[-1]]; $dist = self::warHex()['dist'];
        foreach ($s['u'] as $i => $u) {
            if ($u['hp'] <= 0 || self::side($i) !== $s['turn'] || in_array($i, $s['used'], true)) continue;
            foreach ([$u['at'], ...self::reach($s, $i)] as $c) {
                if ($c !== $u['at']) $out[] = [$i, $c, -1];
                foreach ($s['u'] as $j => $t) {
                    if ($t['hp'] <= 0 || self::side($j) === self::side($i)) continue;
                    if ($u['k'] === 2 ? $c === $u['at'] && $dist[$c][$t['at']] <= 3 : $dist[$c][$t['at']] === 1) $out[] = [$i, $c, $j];
                }
            }
        }
        return $out;
    }
    private static function hit(array $s, int $i, int $j): int
    {
        $at = $s['u'][$j]['at']; $cover = self::cover($s['map'][$at]); $help = 0;
        foreach ($s['u'] as $x => $u) if ($x !== $i && $u['hp'] > 0 && self::side($x) === self::side($i) && self::warHex()['dist'][$u['at']][$at] === 1) $help = 1;
        return max(1, 2 + $help + ($s['u'][$i]['k'] === 1 && !$cover ? 1 : 0) - ($cover ? 1 : 0));
    }
    private static function power(array $s, int $p): int { return array_sum(array_column(array_slice($s['u'], $p * 5, 5), 'hp')); }
    private static function warApply(array $s, array $m): array
    {
        $p = $s['turn'];
        if ($m[0] < 0) $s['left'] = 0;
        else {
            [$i, $c, $j] = $m;
            $s['u'][$i]['at'] = $c; $s['used'][] = $i; $s['left']--;
            if ($j >= 0) {
                $s['u'][$j]['hp'] = max(0, $s['u'][$j]['hp'] - self::hit($s, $i, $j));
                if ($s['u'][$j]['hp'] > 0 && $s['u'][$j]['k'] !== 2 && self::warHex()['dist'][$c][$s['u'][$j]['at']] === 1) $s['u'][$i]['hp']--;
            }
        }
        $a = self::power($s, 0); $b = self::power($s, 1);
        if (!$a || !$b) { $s['win'] = $a ? 0 : 1; return $s; }
        if ($s['left']) foreach ($s['u'] as $i => $u) if ($u['hp'] > 0 && self::side($i) === $p && !in_array($i, $s['used'], true)) return $s;
        foreach (array_slice($s['u'], $p * 5, 5) as $u) if ($u['hp'] > 0 && $s['map'][$u['at']] === '*') $s['vp'][$p]++;
        if ($s['vp'][$p] >= self::GOAL) { $s['win'] = $p; return $s; }
        if ($s['tn'] >= self::TURNS) { $s['win'] = $s['vp'][0] === $s['vp'][1] ? self::lead($a, $b) : self::lead(...$s['vp']); return $s; }
        $s['tn']++; $s['turn'] = 1 - $p; $s['left'] = 2; $s['used'] = [];
        return $s;
    }
    private static function warScore(array $s): array { return $s['vp']; }

    // ── 그림자 추적 ── 0번 편은 탐정 둘, 1번 편은 그림자
    private const WALK = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [2, 7], [4, 9], [5, 6], [6, 7], [8, 9], [1, 6], [3, 8], [5, 10], [7, 12], [8, 13], [10, 11], [11, 12], [13, 14], [9, 14], [6, 11],
        [10, 15], [11, 16], [12, 17], [13, 18], [14, 19], [16, 17], [17, 18], [15, 20], [16, 21], [18, 23], [19, 24], [20, 21], [22, 23], [23, 24], [17, 22], [20, 25], [21, 26], [22, 27], [24, 29], [25, 26], [26, 27], [27, 28], [28, 29], [12, 13]];
    private const BUS = [[0, 11], [11, 22], [22, 29], [4, 13], [13, 21], [21, 25], [2, 8], [8, 19], [15, 6], [6, 3], [17, 28], [5, 16], [16, 24]];
    private const START = [2, 9, 10, 19, 22, 25], TEAM = [7, 28], NIGHTS = 8;
    private static function shadowSetup(int $seed): array
    {
        return ['turn' => 1, 'win' => -1, 'night' => 1, 'team' => self::TEAM, 'who' => 0, 'ghost' => self::START[self::dice($seed)(count(self::START))], 'hush' => 3];
    }
    private static function shadowMoves(array $s): array
    {
        $at = $s['turn'] ? $s['ghost'] : $s['team'][$s['who']]; $out = $s['turn'] ? [] : [[$at, -1]];
        foreach ([self::WALK, self::BUS] as $by => $roads) foreach ($roads as [$a, $b]) {
            if ($a !== $at && $b !== $at) continue;
            $n = $a === $at ? $b : $a;
            if (in_array($n, $s['team'], true)) continue;
            if (!$s['turn']) $out[] = [$n, $by];
            else { $out[] = [$n, $by, 0]; if ($s['hush']) $out[] = [$n, $by, 1]; }
        }
        return $out;
    }
    private static function shadowApply(array $s, array $m): array
    {
        if ($s['turn']) { $s['ghost'] = $m[0]; $s['hush'] -= $m[2]; $s['turn'] = 0; $s['who'] = 0; return $s; }
        $s['team'][$s['who']] = $m[0];
        if ($m[0] === $s['ghost']) { $s['win'] = 0; return $s; }
        if ($s['who'] < count(self::TEAM) - 1) { $s['who']++; return $s; }
        if ($s['night'] >= self::NIGHTS) { $s['win'] = 1; return $s; }
        $s['night']++; $s['turn'] = 1; $s['who'] = 0;
        if (!self::shadowMoves($s)) $s['win'] = 0;
        return $s;
    }
    private static function shadowScore(array $s): array { return [$s['win'] === 0 ? 1 : 0, $s['win'] === 1 ? 1 : 0]; }

    // ── 섬 개척 ──
    private const COST = [[1, 1, 1, 0], [0, 0, 2, 2]], NEED = 12, LIMIT = 60;
    private static function isleHex(): array { return self::hex('isle', [3, 4, 5, 4, 3]); }
    private static function isleSetup(int $seed): array
    {
        $d = self::dice($seed);
        $land = self::mix([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, -1], $d);
        $nums = self::mix(array_map(fn (int $i) => $i % 6 + 1, range(0, 17)), $d);
        $num = array_map(function (int $v) use (&$nums): int { return $v < 0 ? 0 : array_shift($nums); }, $land);
        return ['turn' => 0, 'win' => -1, 'rng' => $d(2147483646) + 1, 'land' => $land, 'num' => $num, 'own' => array_fill(0, 19, -1), 'lv' => array_fill(0, 19, 0), 'res' => [[1, 1, 1, 0], [1, 1, 1, 1]], 'step' => 0];
    }
    /** 옆 칸에 p의 것이 있나. p가 null이면 누구의 것이든 */
    private static function beside(array $s, int $i, ?int $p): bool
    {
        foreach (self::isleHex()['nb'][$i] as $n) if ($p === null ? $s['own'][$n] >= 0 : $s['own'][$n] === $p) return true;
        return false;
    }
    private static function can(array $have, array $cost): bool
    {
        foreach ($cost as $i => $v) if ($have[$i] < $v) return false;
        return true;
    }
    private static function isleMoves(array $s): array
    {
        $p = $s['turn']; $r = $s['res'][$p]; $out = [];
        if ($s['step'] < 4) {
            foreach ($s['own'] as $i => $o) if ($o < 0 && $s['land'][$i] >= 0 && !self::beside($s, $i, null)) $out[] = [1, $i];
            return $out;
        }
        $camp = self::can($r, self::COST[0]); $town = self::can($r, self::COST[1]);
        foreach ($s['own'] as $i => $o) {
            if ($camp && $o < 0 && self::beside($s, $i, $p)) $out[] = [1, $i];
            if ($town && $o === $p && $s['lv'][$i] === 1) $out[] = [2, $i];
        }
        foreach ($r as $a => $v) if ($v >= 3) for ($b = 0; $b < 4; $b++) if ($b !== $a) $out[] = [3, $a, $b];
        $out[] = [0];
        return $out;
    }
    private static function isleNext(array $s): array
    {
        $s['turn'] = 1 - $s['turn']; $s['step']++;
        $s['rng'] = $s['rng'] * 48271 % 2147483647; $roll = $s['rng'] % 6 + 1;
        foreach ($s['own'] as $i => $o) if ($o >= 0 && $s['num'][$i] === $roll && $s['land'][$i] >= 0) $s['res'][$o][$s['land'][$i]] += $s['lv'][$i];
        return $s;
    }
    private static function isleApply(array $s, array $m): array
    {
        $p = $s['turn'];
        if ($s['step'] < 4) {
            $s['own'][$m[1]] = $p; $s['lv'][$m[1]] = 1;
            if ($s['step'] === 3) { $s['turn'] = 1; return self::isleNext($s); }
            $s['turn'] = [1, 1, 0][$s['step']]; $s['step']++;
            return $s;
        }
        if ($m[0] === 3) { $s['res'][$p][$m[1]] -= 3; $s['res'][$p][$m[2]]++; return $s; }
        if ($m[0]) { foreach (self::COST[$m[0] - 1] as $i => $v) $s['res'][$p][$i] -= $v; $s['own'][$m[1]] = $p; $s['lv'][$m[1]]++; }
        $pt = self::isleScore($s);
        if ($pt[$p] >= self::NEED) { $s['win'] = $p; return $s; }
        if ($m[0]) return $s;
        if ($s['step'] >= self::LIMIT + 3) { $s['win'] = self::lead(...$pt); return $s; }
        return self::isleNext($s);
    }
    /** 이어진 땅 가운데 가장 큰 무리 */
    private static function band(array $s, int $p): int
    {
        $seen = []; $top = 0;
        foreach ($s['own'] as $i => $o) {
            if ($o !== $p || isset($seen[$i])) continue;
            $n = 0; $seen[$i] = true;
            for ($q = [$i]; $q;) { $c = array_pop($q); $n++; foreach (self::isleHex()['nb'][$c] as $x) if ($s['own'][$x] === $p && !isset($seen[$x])) { $seen[$x] = true; $q[] = $x; } }
            $top = max($top, $n);
        }
        return $top;
    }
    private static function isleScore(array $s): array
    {
        $pt = [0, 0];
        foreach ($s['own'] as $i => $o) if ($o >= 0) $pt[$o] += $s['lv'][$i];
        $a = self::band($s, 0); $b = self::band($s, 1);
        if ($a !== $b) $pt[$a > $b ? 0 : 1] += 2;
        return $pt;
    }
}
