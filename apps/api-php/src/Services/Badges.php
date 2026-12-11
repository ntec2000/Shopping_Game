<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;

/**
 * 수집 배지용 내 기록 숫자. 포인트는 주지 않고 화면에 보여 주기만 한다.
 * 배지 이름·단계는 화면(src/badges.ts)에 있다. 숫자는 이미 있는 표에서 센다 (새 표 없음).
 */
final class Badges
{
    public function __construct(private readonly Db $db) {}

    public function stats(string $u): array
    {
        $n = fn (string $sql) => (int) ($this->db->one($sql, [$u])['n'] ?? 0);
        $q = $this->db->one('SELECT COALESCE(SUM(answered),0) a, COALESCE(SUM(correct),0) c, COUNT(*) k FROM kg_quiz_stats WHERE user_id = ? AND answered > 0', [$u]);
        return ['stats' => [
            'attendance' => $n("SELECT COUNT(*) n FROM kg_mission_claims WHERE user_id = ? AND mission_id = 'attendance'"),
            'quizAnswered' => (int) $q['a'],
            'quizCorrect' => (int) $q['c'],
            'quizCategories' => (int) $q['k'],
            'quizPerfect' => $n('SELECT COUNT(*) n FROM kg_quiz_runs WHERE user_id = ? AND finished_at IS NOT NULL AND correct = answered AND answered >= 5'),
            'auctionWins' => $n("SELECT COUNT(*) n FROM kg_rounds WHERE user_id = ? AND status = 'WON'"),
            'liveEntries' => $n('SELECT COUNT(*) n FROM kg_live_entries WHERE user_id = ?'),
            'liveWins' => $n("SELECT COUNT(*) n FROM kg_live_rounds WHERE winner_user_id = ? AND winner_kind = 'USER'"),
            'videos' => $n("SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'video:done:%'"),
            'miniGames' => $n("SELECT COUNT(*) n FROM kg_minigame_sessions WHERE user_id = ? AND status = 'DONE'"),
        ]];
    }
}
