<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 화투(맞고·고스톱·코이코이) 판과 전적. 컴퓨터와 재미로만 하고 포인트·돈·경품과 연결하지 않는다.
 * 섞은 화투는 서버가 정해 적어 두고, 끝나면 앱이 보낸 '내가 고른 것'만으로 같은 판을 다시 두어 승패와 점수를 서버가 정한다.
 */
final class Hwatu
{
    public const GAMES = ['matgo', 'gostop', 'koikoi'];
    private const RECENT = 10, STEPS = 80, MULT = 8;

    public function __construct(private readonly Db $db) {}

    public function stats(string $uid): array
    {
        $rows = array_column($this->db->all('SELECT * FROM kg_hwatu WHERE user_id = ?', [$uid]), null, 'game'); $out = [];
        foreach (self::GAMES as $g) $out[$g] = self::shape($rows[$g] ?? null);
        return ['stats' => $out];
    }

    /** 새 판. 끝내지 않은 앞 판은 버리고 전적에 넣지 않는다 */
    public function start(string $uid, string $game, array $b): array
    {
        $level = $b['level'] ?? null; if ($level !== 1 && $level !== 2) throw ApiError::badRequest('HWATU_LEVEL', '난이도를 다시 골라 주세요');
        do { $deck = self::shuffled(); } while (HwatuGostop::four(match ($game) { 'matgo' => array_slice($deck, 20, 8), 'gostop' => array_slice($deck, 21, 6), default => array_slice($deck, 16, 8) }));
        $id = bin2hex(random_bytes(16));
        return $this->db->tx(function () use ($uid, $game, $level, $deck, $id) {
            $this->db->run('INSERT INTO kg_hwatu (user_id, game, match_id, level, deck, done) VALUES (?, ?, ?, ?, ?, 0) ON DUPLICATE KEY UPDATE match_id = VALUES(match_id), level = VALUES(level), deck = VALUES(deck), done = 0', [$uid, $game, $id, $level, json_encode($deck)]);
            $r = $this->db->one('SELECT first, mult FROM kg_hwatu WHERE user_id = ? AND game = ?', [$uid, $game]);
            return ['id' => $id, 'deck' => $deck, 'first' => (int) $r['first'], 'mult' => (int) $r['mult'], 'level' => $level];
        });
    }

    public function finish(string $uid, string $game, string $id, array $b): array
    {
        $steps = self::steps($b['steps'] ?? null);
        return $this->db->tx(function () use ($uid, $game, $id, $steps) {
            $r = $this->db->one('SELECT * FROM kg_hwatu WHERE user_id = ? AND game = ? FOR UPDATE', [$uid, $game]);
            if (!$r || $r['match_id'] !== $id) throw ApiError::conflict('HWATU_MATCH', '다른 곳에서 새 판을 시작했어요');
            if ((int) $r['done']) return ['stats' => self::shape($r)];
            [$winner, $points, $marks] = self::judge($game, json_decode($r['deck'], true), (int) $r['first'], (int) $r['mult'], (int) $r['level'], $steps);
            $won = $winner === 0; $draw = $winner < 0; $streak = $won ? (int) $r['streak'] + 1 : ($draw ? (int) $r['streak'] : 0);
            $count = json_decode($r['marks'], true) ?: []; if ($won) foreach ($marks as $m) $count[$m] = ($count[$m] ?? 0) + 1;
            $recent = array_slice([$points, ...(json_decode($r['recent'], true) ?: [])], 0, self::RECENT);
            $new = ['first' => $draw ? (int) $r['first'] : $winner, 'mult' => $draw && $game !== 'koikoi' ? min(self::MULT, (int) $r['mult'] * 2) : 1, 'plays' => (int) $r['plays'] + 1, 'wins' => (int) $r['wins'] + (int) $won, 'draws' => (int) $r['draws'] + (int) $draw,
                'streak' => $streak, 'best_streak' => max((int) $r['best_streak'], $streak), 'best_points' => max((int) $r['best_points'], $points),
                'marks' => json_encode((object) $count, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), 'recent' => json_encode($recent)];
            $this->db->run('UPDATE kg_hwatu SET done = 1, ' . implode(', ', array_map(fn ($k) => "$k = ?", array_keys($new))) . ' WHERE user_id = ? AND game = ?', [...array_values($new), $uid, $game]);
            return ['stats' => self::shape($new)];
        });
    }

    /** 같은 판을 다시 둔다 @return array{int,int,list<string>} 이긴 자리, 내 점수, 이긴 모양 */
    public static function judge(string $game, array $deck, int $first, int $mult, int $level, array $steps): array
    {
        $g = $game === 'koikoi' ? new HwatuKoikoi($deck, $first, $level) : new HwatuGostop($deck, $game === 'matgo' ? 2 : 3, $first, $mult, $level); $k = 0;
        try {
            while ($g->winner === null) {
                if (($g->ask ?? $g->turn) !== 0) { $g->auto(); continue; }
                $s = $steps[$k++] ?? throw new \DomainException('unfinished'); if (is_int($s) !== ($g->ask !== null)) throw new \DomainException('bad move');
                if (is_int($s)) $g->answer($s === 1); elseif ($g instanceof HwatuKoikoi) $g->play($s[0], $s[1], $s[2]); else $g->play(...$s);
            }
            if ($k !== count($steps)) throw new \DomainException('extra');
        } catch (\DomainException) { throw ApiError::badRequest('HWATU_STEPS', '이 판의 기록이 맞지 않아 전적에 넣지 못했어요'); }
        $r = $g->result(); return [$g->winner, $r['points'], $r['marks']];
    }

    /** @return list<int|array{int,int,int,int}> */
    private static function steps(mixed $v): array
    {
        $bad = fn () => ApiError::badRequest('HWATU_STEPS', '이 판의 기록이 맞지 않아 전적에 넣지 못했어요');
        if (!is_array($v) || !array_is_list($v) || count($v) > self::STEPS) throw $bad();
        foreach ($v as $s) {
            if ($s === 0 || $s === 1) continue;
            if (!is_array($s) || !array_is_list($s) || count($s) !== 4 || array_filter($s, fn ($n) => !is_int($n)) || $s[0] < -1 || $s[0] > 47 || min($s[1], $s[2]) < -1 || max($s[1], $s[2]) > 3 || $s[3] < 0 || $s[3] > 2) throw $bad();
        }
        return $v;
    }
    /** @return list<int> 짐작할 수 없는 난수로 섞는다 */
    private static function shuffled(): array { $d = range(0, 47); for ($i = 47; $i > 0; $i--) { $j = random_int(0, $i); [$d[$i], $d[$j]] = [$d[$j], $d[$i]]; } return $d; }
    private static function shape(?array $r): array
    {
        $n = fn (string $k) => (int) ($r[$k] ?? 0);
        return ['plays' => $n('plays'), 'wins' => $n('wins'), 'draws' => $n('draws'), 'streak' => $n('streak'), 'bestStreak' => $n('best_streak'), 'best' => $n('best_points'),
            'marks' => (object) (json_decode($r['marks'] ?? '{}', true) ?: []), 'recent' => json_decode($r['recent'] ?? '[]', true) ?: []];
    }
}
