<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

/** 클라이언트가 알린 활동. 원문과 방 정보는 받지 않는다. */
final class Activity
{
    private const ACTS = ['talk', 'post', 'comment', 'answer', 'market', 'work', 'news', 'ai', 'card', 'money', 'pet', 'friend', 'game'];

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    private function linked(string $uid, bool $lock = false): void
    {
        if (!$this->db->one('SELECT 1 FROM kg_matrix_accounts WHERE user_id = ?' . ($lock ? ' FOR UPDATE' : ''), [$uid])) {
            throw new ApiError(401, 'MATRIX_LINK_REQUIRED', '톡 계정으로 로그인해 주세요');
        }
    }

    public function listing(string $uid): array
    {
        $this->linked($uid);
        $today = (new TodayPoints($this->db, $this->cfg))->today();
        $day = $today['day'];
        $dailyPoints = array_column($today['rows'], 'points', 'id');
        // 이전 날짜 키와 새 키 모두 세 번째 항목이 활동 이름이다.
        $keys = array_flip(array_column($this->db->all(
            "SELECT DISTINCT SUBSTRING_INDEX(SUBSTRING_INDEX(source_key, ':', 3), ':', -1) AS act
             FROM kg_reward_ledger WHERE user_id=? AND source_key LIKE 'activity:%'
             AND created_at >= DATE_SUB(?, INTERVAL 9 HOUR) AND created_at < DATE_ADD(?, INTERVAL 15 HOUR)",
            [$uid, "$day 00:00:00", "$day 00:00:00"],
        ), 'act'));
        $points = max(0, min(1000, (int) $this->cfg->get('activity.points')));
        return ['rows' => array_map(fn ($act) => ['id' => $act, 'points' => $dailyPoints[$act] ?? $points,
            'done' => isset($keys[$act])], self::ACTS)];
    }

    /** 지갑 잠금과 요청 멱등 처리는 App의 단일 트랜잭션에서 수행한다. */
    public function claim(string $uid, array $body): array
    {
        ContextCards::only($body, ['act', 'ref', 'game']);
        $ref = $body['ref'] ?? null;
        if (array_key_exists('ref', $body) && (!is_string($ref) || !preg_match('/^[a-z0-9]{16,64}$/D', $ref))) {
            throw ApiError::badRequest('INVALID_REQUEST', '활동 식별값을 확인하세요.');
        }
        $act = $body['act'] ?? null;
        if (!is_string($act) || !in_array($act, self::ACTS, true)) {
            throw ApiError::badRequest('INVALID_REQUEST', '없는 활동이에요');
        }
        if (array_key_exists('game', $body) && ($act !== 'game' || !is_string($body['game']) || !preg_match('/^[a-z0-9][a-z0-9_-]{0,39}$/D', $body['game']))) {
            throw ApiError::badRequest('INVALID_REQUEST', '게임 아이디를 확인하세요.');
        }
        $this->linked($uid, true);
        $now = null;
        $points = (new TodayPoints($this->db, $this->cfg))->amount($act, $body['game'] ?? null, $now);
        if ($ref !== null) {
            $source = "activity:$uid:$act:$ref";
        } else {
            // 자정을 넘어도 마지막 지급부터 60초를 센다.
            $source = "activity:repeat:$act:$now";
            if ($this->db->one(
                "SELECT 1 FROM kg_reward_ledger WHERE user_id=? AND created_at > FROM_UNIXTIME(? / 1000)
                 AND (source_key LIKE ? OR source_key LIKE ?) LIMIT 1",
                [$uid, $now - 60000, "activity:repeat:$act:%", "activity:____-__-__:$act"]
            )) $points = 0;
        }
        $got = $points === 0 ? 0 : $this->ledger->credit($uid, $points, '활동 포인트', $source, $now);
        $wallet = $this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid]);
        return ['credited' => $got, 'balance' => (int) ($wallet['balance'] ?? 0)];
    }
}
