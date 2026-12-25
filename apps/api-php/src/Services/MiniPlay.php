<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

/**
 * 포인트 미니게임: 서버가 씨앗과 시작 시각을 정하고, 끝나면 화면이 보낸 동작 기록을 다시 돌려 확인한다.
 * - 점수·금액은 화면에서 받지 않는다. 기준을 넘기면 점수와 상관없이 그날의 게임 포인트 하나(순위·점수별 보상 없음).
 * - 같은 게임은 하루 3판까지 그날 값, 그다음은 1P. 1분에 한 번. 전체는 활동 하루 한도(daily.caps.activity)를 따른다.
 * - 새 표 없음: 광고 타이머처럼 kg_rate_limits에 회원·게임마다 한 줄(시작 시각, 씨앗)을 두고 한 번 쓰면 지운다. 하루 지난 줄은 db-tidy가 지운다.
 */
final class MiniPlay
{
    private const FULL = 3;
    /** 시계 초 단위 반올림과 통신 때문에 봐주는 시간 */
    private const SLACK_MS = 2000;

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    private static function key(string $uid, string $game): string { return 'pm:' . substr(hash('sha256', "$uid|$game"), 0, 33); }

    private function game(array $body, array $keys): string
    {
        ContextCards::only($body, $keys);
        $g = $body['game'] ?? null;
        if (!is_string($g) || !in_array($g, MiniRules::IDS, true)) throw ApiError::badRequest('INVALID_REQUEST', '없는 게임이에요');
        return $g;
    }

    private function linked(string $uid, string $lock = ''): void
    {
        if (!$this->db->one("SELECT 1 FROM kg_matrix_accounts WHERE user_id = ?$lock", [$uid])) throw new ApiError(401, 'MATRIX_LINK_REQUIRED', '톡 계정으로 로그인해 주세요');
    }

    /** 이 게임으로 그날 값을 더 받을 수 있는 판 수 */
    private function left(string $uid, string $game, int $now): int
    {
        $n = (int) $this->db->one('SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE ? AND created_at >= DATE_SUB(?, INTERVAL 9 HOUR)', [$uid, "activity:repeat:game:$game:%", Db::kstDay($now) . ' 00:00:00'])['n'];
        return max(0, self::FULL - $n);
    }

    public function start(string $uid, array $body): array
    {
        $game = $this->game($body, ['game']); $this->linked($uid);
        $k = self::key($uid, $game); $seed = random_int(1, 2147483646); $now = null;
        $points = (new TodayPoints($this->db, $this->cfg))->amount('game', $game, $now);
        $this->db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', [$k]);
        $this->db->run('INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES (?, UTC_TIMESTAMP(), ?)', [$k, $seed]);
        $left = $this->left($uid, $game, $now);
        return ['seed' => $seed, 'points' => $left ? $points : min(1, $points), 'left' => $left];
    }

    public function finish(string $uid, array $body): array
    {
        $game = $this->game($body, ['game', 'log', 'end']);
        $log = $body['log'] ?? null; $end = $body['end'] ?? null;
        if (!is_int($end) || $end < 1 || $end > MiniRules::MAX[$game] || !is_array($log) || !array_is_list($log) || count($log) > MiniRules::MAX_LOG) throw ApiError::badRequest('INVALID_REQUEST', '게임 기록을 확인하세요.');
        $prev = 0;
        foreach ($log as $e) {
            if (!is_array($e) || !array_is_list($e) || count($e) !== 2 || !is_int($e[0]) || !is_int($e[1]) || $e[0] <= $prev || $e[0] > $end || $e[1] < 0 || $e[1] > 9999) throw ApiError::badRequest('INVALID_REQUEST', '게임 기록을 확인하세요.');
            $prev = $e[0];
        }
        $this->linked($uid, ' FOR UPDATE');
        $k = self::key($uid, $game);
        $row = $this->db->one('SELECT TIMESTAMPDIFF(SECOND, window_start, UTC_TIMESTAMP()) s, hits FROM kg_rate_limits WHERE user_id = ? ORDER BY window_start DESC LIMIT 1 FOR UPDATE', [$k]);
        if ($row === null || (int) $row['s'] > 3600) throw ApiError::badRequest('GAME_NOT_STARTED', '게임을 다시 시작해 주세요');
        // 60박자가 1초다. 실제로 흐른 시간보다 오래 한 판은 받지 않는다(빨리 돌린 기록)
        if (intdiv($end * 1000, 60) > (int) $row['s'] * 1000 + self::SLACK_MS) throw ApiError::badRequest('GAME_TOO_FAST', '게임 시간이 맞지 않아요');
        $this->db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', [$k]);
        $sim = MiniRules::replay($game, (int) $row['hits'], $log, $end);
        if ($sim === null) throw ApiError::badRequest('GAME_MISMATCH', '게임 기록이 맞지 않아요');
        $now = null; $got = 0; $passed = $sim->passed();
        $points = (new TodayPoints($this->db, $this->cfg))->amount('game', $game, $now);
        $left = $this->left($uid, $game, $now);
        if ($passed && $points > 0 && !$this->db->one('SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE ? AND created_at > FROM_UNIXTIME(? / 1000) LIMIT 1', [$uid, "activity:repeat:game:$game:%", $now - 60000]))
            $got = $this->ledger->credit($uid, $left ? $points : 1, '미니게임 포인트', "activity:repeat:game:$game:$now", $now);
        $w = $this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid]);
        return ['score' => $sim->score, 'passed' => $passed, 'credited' => $got, 'left' => max(0, $left - ($got > 0 ? 1 : 0)), 'balance' => (int) ($w['balance'] ?? 0)];
    }
}
