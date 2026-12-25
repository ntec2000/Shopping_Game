<?php
declare(strict_types=1);

namespace Kkb\Services;

/**
 * 카드 대전 규칙. 화면의 apps/game-web/src/games/duel/engine.ts와 줄 순서까지 같다(같은 씨앗·같은 수면 같은 판).
 * 한쪽을 고치면 다른 쪽도 고치고 duel-cases.json 시험을 다시 만든다. 셈은 모두 정수.
 */
final class CardDuelRules
{
    private static ?array $data = null;
    private static array $cards = [];

    public static function data(): array
    {
        if (self::$data === null) {
            self::$data = json_decode(file_get_contents(__DIR__ . '/card-duel.json'), true, 512, JSON_THROW_ON_ERROR);
            self::$cards = array_column(self::$data['cards'], null, 'id');
        }
        return self::$data;
    }
    private static function card(string $id): ?array { self::data(); return self::$cards[$id] ?? null; }
    private static function roll(array &$s, int $n): int { $s['r'] = ($s['r'] * 48271) % 2147483647; return $s['r'] % $n; }
    private static function has(array $u, string $w): bool { return in_array($w, $u['w'], true); }
    private static function near(array $a, int $x, int $y): bool { return max(abs($a['x'] - $x), abs($a['y'] - $y)) === 1; }
    private static function isGen(array $u): bool { return $u['c'][0] === 'g'; }
    /** 그 칸 카드의 자리(u 배열의 열쇠), 없으면 null */
    private static function at(array $s, int $x, int $y): ?int { foreach ($s['u'] as $k => $u) if ($u['x'] === $x && $u['y'] === $y) return $k; return null; }
    private static function general(array $s, int $o): ?int { foreach ($s['u'] as $k => $u) if ($u['o'] === $o && self::isGen($u)) return $k; return null; }
    private static function unit(array $s, int $i): ?int { foreach ($s['u'] as $k => $u) if ($u['i'] === $i) return $k; return null; }

    public static function deckOk(int $k, array $deck): bool
    {
        $d = self::data(); if (!in_array($k, [1, 2, 3], true) || !array_is_list($deck) || count($deck) !== $d['deck']) return false;
        $seen = [];
        foreach ($deck as $id) {
            $c = is_string($id) ? self::card($id) : null; if (!$c) return false;
            $seen[$id] = ($seen[$id] ?? 0) + 1;
            if ($id[0] === 'g' || $id[0] === 't' || ($c['k'] !== 0 && $c['k'] !== $k) || $seen[$id] > $d['copies']) return false;
        }
        return true;
    }

    private static function add(array &$s, int $o, string $id, int $x, int $y): int
    {
        $c = self::card($id); $rush = in_array('rush', $c['w'], true);
        $s['u'][] = ['i' => $s['n'], 'o' => $o, 'c' => $id, 'x' => $x, 'y' => $y, 'a' => $c['a'], 'h' => $c['h'], 'm' => $c['h'], 'w' => $c['w'], 'mv' => !$rush, 'at' => !$rush, 'st' => false];
        $s['n']++;
        return array_key_last($s['u']);
    }
    private static function draw(array &$s, int $o): void
    {
        if (count($s['hand'][$o]) >= self::data()['handMax']) return;
        $id = array_shift($s['deck'][$o]);
        if ($id !== null) { $s['hand'][$o][] = $id; return; }
        $g = self::general($s, $o); if ($g !== null) $s['u'][$g]['h'] -= ++$s['tired'][$o];
    }

    /** @param array{int,int} $kinds @param array{list<string>,list<string>} $decks */
    public static function start(int $seed, array $kinds, array $decks, string $rule): array
    {
        $s = ['r' => $seed, 't' => 1, 'p' => 0, 'mana' => 0, 'rule' => self::data()['rules'][$rule], 'u' => [], 'hand' => [[], []], 'deck' => [[], []], 'tired' => [0, 0], 'swap' => false, 'n' => 1, 'win' => -1];
        self::roll($s, 2);
        foreach ([0, 1] as $o) {
            $g = self::add($s, $o, 'g' . $kinds[$o], 2, $o ? 0 : self::data()['size'] - 1);
            $s['u'][$g] = ['h' => $s['rule']['hp'], 'm' => $s['rule']['hp'], 'mv' => false, 'at' => false] + $s['u'][$g];
            $d = $decks[$o]; for ($i = count($d) - 1; $i > 0; $i--) { $j = self::roll($s, $i + 1); [$d[$i], $d[$j]] = [$d[$j], $d[$i]]; } $s['deck'][$o] = $d;
        }
        $s['p'] = self::roll($s, 2); $s['mana'] = $s['rule']['mana'];
        foreach ([0, 1] as $o) for ($i = 0; $i < $s['rule']['hand'] + ($o === $s['p'] ? 0 : 1); $i++) self::draw($s, $o);
        return $s;
    }

    private static function hurt(array &$u, int $n): int
    {
        if ($n <= 0) return 0;
        if (self::has($u, 'shield')) { $u['w'] = array_values(array_diff($u['w'], ['shield'])); return 0; }
        $u['h'] -= $n; return $n;
    }
    private static function run(array &$s, int $o, array $fx, array $from, ?int $t = null): void
    {
        [$op, $who] = $fx; $n = $fx[2] ?? 0; $m = $fx[3] ?? 0;
        if ($op === 'draw') { for ($i = 0; $i < $n; $i++) self::draw($s, $o); return; }
        if ($op === 'token') {
            $left = $n; $size = self::data()['size'];
            for ($y = $from['y'] - 1; $y <= $from['y'] + 1; $y++) for ($x = $from['x'] - 1; $x <= $from['x'] + 1; $x++)
                if ($left && $x >= 0 && $y >= 0 && $x < $size && $y < $size && self::at($s, $x, $y) === null) { self::add($s, $o, (string) $m, $x, $y); $left--; }
            return;
        }
        $to = [];
        foreach ($s['u'] as $k => $u) {
            if (match ($who) { 't' => $k === $t, 'myG' => $u['o'] === $o && self::isGen($u), 'allies' => $u['o'] === $o && !self::isGen($u) && $u['i'] !== $from['i'],
                'foes' => $u['o'] !== $o && !self::isGen($u), default => $u['o'] !== $o && self::near($from, $u['x'], $u['y']) }) $to[] = $k;
        }
        foreach ($to as $k) {
            $u = &$s['u'][$k];
            if ($op === 'dmg') self::hurt($u, $n);
            elseif ($op === 'heal') $u['h'] = min($u['m'], $u['h'] + $n);
            elseif ($op === 'buff') { $u['a'] += $n; $u['h'] += $m; $u['m'] += $m; }
            elseif ($op === 'stun') $u['st'] = true;
            elseif ($op === 'key') { if (!self::has($u, $n)) $u['w'][] = $n; }
            elseif ($op === 'back') { $v = $u; unset($u, $s['u'][$k]); if ($v['c'][0] !== 't' && count($s['hand'][$v['o']]) < self::data()['handMax']) $s['hand'][$v['o']][] = $v['c']; }
            unset($u);
        }
        $s['u'] = array_values($s['u']);
    }
    private static function sweep(array &$s): void
    {
        for (;;) {
            $dead = array_filter($s['u'], fn ($u) => $u['h'] <= 0); if (!$dead) break;
            $s['u'] = array_values(array_filter($s['u'], fn ($u) => $u['h'] > 0));
            foreach ($dead as $u) foreach (self::card($u['c'])['out'] ?? [] as $fx) self::run($s, $u['o'], $fx, $u);
        }
        $a = self::general($s, 0); $b = self::general($s, 1);
        if ($a === null || $b === null) $s['win'] = $a !== null ? 0 : ($b !== null ? 1 : 2);
    }

    private static function guards(array $s, array $u): array
    {
        return array_keys(array_filter($s['u'], fn ($v) => $v['o'] !== $u['o'] && self::has($v, 'guard') && self::near($u, $v['x'], $v['y'])));
    }
    /** @return list<array{int,int}> */
    private static function moves(array $s, array $u): array
    {
        if ($u['o'] !== $s['p'] || $u['mv'] || $u['at'] || $u['st'] || self::guards($s, $u)) return [];
        $out = []; $fly = self::has($u, 'fly'); $size = self::data()['size']; $who = [];
        foreach ($s['u'] as $v) $who[$v['y'] * $size + $v['x']] = $v['o'];
        for ($y = 0; $y < $size; $y++) for ($x = 0; $x < $size; $x++) {
            $d = abs($u['x'] - $x) + abs($u['y'] - $y); if (!$d || isset($who[$y * $size + $x])) continue;
            if ($fly || $d === 1) { $out[] = [$x, $y]; continue; }
            if ($d !== 2) continue;
            $mid = $u['x'] === $x ? [[$x, intdiv($u['y'] + $y, 2)]] : ($u['y'] === $y ? [[intdiv($u['x'] + $x, 2), $y]] : [[$u['x'], $y], [$x, $u['y']]]);
            foreach ($mid as [$a, $b]) if (($who[$b * $size + $a] ?? $u['o']) === $u['o']) { $out[] = [$x, $y]; break; }
        }
        return $out;
    }
    /** @return list<int> u 배열의 열쇠 */
    private static function targets(array $s, array $u): array
    {
        if ($u['o'] !== $s['p'] || $u['at'] || $u['st'] || $u['a'] <= 0) return [];
        if ($g = self::guards($s, $u)) return $g;
        $range = self::has($u, 'range');
        return array_keys(array_filter($s['u'], fn ($v) => $v['o'] !== $u['o'] && ($range || self::near($u, $v['x'], $v['y']))));
    }
    private static function spots(array $s, int $i): array
    {
        $c = self::card($s['hand'][$s['p']][$i] ?? ''); if (!$c || $c['c'] > $s['mana']) return [];
        if ($c['t'] === 's') {
            if ($c['tg'] === '') { $g = $s['u'][self::general($s, $s['p'])]; return [[$g['x'], $g['y']]]; }
            $foe = str_starts_with($c['tg'], 'foe'); $noGen = str_ends_with($c['tg'], 'u');
            return array_values(array_map(fn ($u) => [$u['x'], $u['y']], array_filter($s['u'], fn ($u) => ($u['o'] !== $s['p']) === $foe && !($noGen && self::isGen($u)))));
        }
        $out = []; $size = self::data()['size']; $mine = array_filter($s['u'], fn ($u) => $u['o'] === $s['p']);
        for ($y = 0; $y < $size; $y++) for ($x = 0; $x < $size; $x++) if (self::at($s, $x, $y) === null) foreach ($mine as $u) if (self::near($u, $x, $y)) { $out[] = [$x, $y]; break; }
        return $out;
    }

    /** 한 수를 둔다. 모양이 틀리거나 규칙에 맞지 않으면 false */
    public static function play(array &$s, mixed $mv): bool
    {
        if ($s['win'] !== -1 || !is_array($mv) || !array_is_list($mv)) return false;
        $kind = array_shift($mv); foreach ($mv as $v) if (!is_int($v)) return false;
        if (count($mv) !== (['p' => 3, 'm' => 3, 'a' => 2, 'r' => 1, 'e' => 0][is_string($kind) ? $kind : ''] ?? -1)) return false;
        $me = $s['p'];
        if ($kind === 'p') {
            [$i, $x, $y] = $mv; if (!in_array([$x, $y], self::spots($s, $i), true)) return false;
            $c = self::card($s['hand'][$me][$i]); array_splice($s['hand'][$me], $i, 1); $s['mana'] -= $c['c'];
            if ($c['t'] === 'u') { $u = $s['u'][self::add($s, $me, $c['id'], $x, $y)]; foreach ($c['in'] ?? [] as $fx) self::run($s, $me, $fx, $u); }
            else { $t = self::at($s, $x, $y); foreach ($c['fx'] as $fx) self::run($s, $me, $fx, ['x' => $x, 'y' => $y, 'i' => 0], $t); }
        } elseif ($kind === 'm') {
            $k = self::unit($s, $mv[0]); if ($k === null || !in_array([$mv[1], $mv[2]], self::moves($s, $s['u'][$k]), true)) return false;
            $s['u'][$k] = ['x' => $mv[1], 'y' => $mv[2], 'mv' => true] + $s['u'][$k];
        } elseif ($kind === 'a') {
            $k = self::unit($s, $mv[0]); $j = self::unit($s, $mv[1]); if ($k === null || $j === null || !in_array($j, self::targets($s, $s['u'][$k]), true)) return false;
            $u = &$s['u'][$k]; $v = &$s['u'][$j]; $u['at'] = true;
            $back = $v['a'] > 0 && !$v['st'] && (self::has($v, 'range') || self::near($u, $v['x'], $v['y'])); $hit = self::hurt($v, $u['a']);
            if ($back && !(self::has($u, 'first') && $v['h'] <= 0)) self::hurt($u, $v['a']);
            $drain = $hit && self::has($u, 'drain'); unset($u, $v);
            if ($drain) { $g = &$s['u'][self::general($s, $me)]; $g['h'] = min($g['m'], $g['h'] + $hit); unset($g); }
        } elseif ($kind === 'r') {
            $id = $s['hand'][$me][$mv[0]] ?? null; if ($s['swap'] || $id === null || !$s['deck'][$me]) return false;
            $s['swap'] = true; array_splice($s['hand'][$me], $mv[0], 1); self::draw($s, $me);
            array_splice($s['deck'][$me], self::roll($s, count($s['deck'][$me]) + 1), 0, [$id]);
        } else {
            foreach ($s['u'] as &$u) { if ($u['o'] === $me) $u['st'] = false; else $u['mv'] = $u['at'] = false; } unset($u);
            $s['p'] = 1 - $me; $s['t']++; $s['swap'] = false; $s['mana'] = min($s['rule']['cap'], $s['rule']['mana'] + intdiv($s['t'] - 1, 2));
            self::draw($s, $s['p']);
        }
        self::sweep($s);
        if ($s['win'] === -1 && $s['t'] > self::data()['turnMax']) { $a = $s['u'][self::general($s, 0)]['h']; $b = $s['u'][self::general($s, 1)]['h']; $s['win'] = $a > $b ? 0 : ($b > $a ? 1 : 2); }
        return true;
    }

    /* ── 컴퓨터 상대 ── */
    private static function value(array $s, int $me, bool $hard): int
    {
        if ($s['win'] !== -1) return $s['win'] === $me ? 100000 : ($s['win'] === 2 ? -50000 : -100000);
        $mine = $s['u'][self::general($s, $me)]; $foe = $s['u'][self::general($s, 1 - $me)];
        $v = 7 * count($s['hand'][$me]) - 7 * count($s['hand'][1 - $me]); $danger = 0;
        foreach ($s['u'] as $u) {
            $sign = $u['o'] === $me ? 1 : -1;
            if (self::isGen($u)) { $v += $sign * (6 * $u['h'] + 3 * $u['a'] - ($u['h'] < 9 ? 5 * (9 - $u['h']) : 0)); continue; }
            $v += $sign * (6 + 10 * $u['a'] + 7 * $u['h'] + 6 * count($u['w']) - ($u['st'] ? 5 * $u['a'] : 0));
            if ($sign === 1) $v -= 2 * (abs($u['x'] - $foe['x']) + abs($u['y'] - $foe['y']));
            elseif (self::has($u, 'range') || abs($u['x'] - $mine['x']) + abs($u['y'] - $mine['y']) <= 4) $danger += $u['a'];
        }
        if ($hard) { if ($danger >= $mine['h']) $v -= 300; if ($mine['h'] > 12) $v -= abs($mine['x'] - $foe['x']) + abs($mine['y'] - $foe['y']); }
        return $v;
    }
    private static function options(array $s): array
    {
        $out = []; $hand = $s['hand'][$s['p']];
        foreach ($hand as $i => $id) if (array_search($id, $hand, true) === $i) foreach (self::spots($s, $i) as [$x, $y]) $out[] = ['p', $i, $x, $y];
        foreach ($s['u'] as $u) { foreach (self::targets($s, $u) as $j) $out[] = ['a', $u['i'], $s['u'][$j]['i']]; foreach (self::moves($s, $u) as [$x, $y]) $out[] = ['m', $u['i'], $x, $y]; }
        return $out;
    }
    private static function greedy(array $s, bool $hard): array
    {
        $me = $s['p']; $now = self::value($s, $me, $hard); $good = []; $best = ['e']; $top = $now;
        foreach (self::options($s) as $mv) { $c = $s; self::play($c, $mv); $v = self::value($c, $me, $hard); if ($v > $now) $good[] = [$mv, $v]; if ($v > $top) { $top = $v; $best = $mv; } }
        return [$best, $good];
    }
    private static function finishTurn(array &$s): void
    {
        $me = $s['p']; for ($i = 0; $i < 30 && $s['win'] === -1 && $s['p'] === $me; $i++) self::play($s, $i === 29 ? ['e'] : self::greedy($s, false)[0]);
    }
    public static function think(array &$s, int $level): array
    {
        if ($level === 0 && self::roll($s, 5) === 0) return ['e'];
        $me = $s['p']; [$best, $good] = self::greedy($s, $level === 2);
        if ($level === 0) return $good ? $good[self::roll($s, count($good))][0] : $best;
        if ($level === 1 || !$good) return $best;
        usort($good, fn ($a, $b) => $b[1] <=> $a[1]); // PHP 8 usort는 같은 값의 차례를 지킨다
        $top = -1000000; $pick = $best;
        foreach ([...array_column(array_slice($good, 0, 4), 0), ['e']] as $mv) {
            $c = $s; self::play($c, $mv); if ($c['win'] === -1 && $c['p'] === $me) self::finishTurn($c);
            if ($c['win'] === -1) { $c['hand'][1 - $me] = []; self::finishTurn($c); }
            $v = self::value($c, $me, true); if ($v > $top) { $top = $v; $pick = $mv; }
        }
        return $pick;
    }
}
