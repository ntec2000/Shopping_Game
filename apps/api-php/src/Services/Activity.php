<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

/** 클라이언트가 알린 활동. 원문과 방 정보는 받지 않는다. */
final class Activity
{
    private const ACTS = ['talk', 'post', 'comment', 'answer', 'market', 'work', 'news', 'ai', 'card', 'money', 'pet'];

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
        $day = Db::kstDay($this->db->nowMs());
        $keys = array_flip(array_column($this->db->all(
            'SELECT source_key FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE ?',
            [$uid, "activity:$day:%"],
        ), 'source_key'));
        $points = max(0, (int) $this->cfg->get('activity.points'));
        return ['rows' => array_map(fn ($act) => ['id' => $act, 'points' => $points,
            'done' => isset($keys["activity:$day:$act"])], self::ACTS)];
    }

    /** 지갑 잠금과 요청 멱등 처리는 App의 단일 트랜잭션에서 수행한다. */
    public function claim(string $uid, array $body): array
    {
        ContextCards::only($body, ['act']);
        $act = $body['act'] ?? null;
        if (!is_string($act) || !in_array($act, self::ACTS, true)) {
            throw ApiError::badRequest('INVALID_REQUEST', '없는 활동이에요');
        }
        $this->linked($uid, true);
        $now = $this->db->nowMs();
        $day = Db::kstDay($now);
        $points = max(0, (int) $this->cfg->get('activity.points'));
        $got = $points === 0 ? 0 : $this->ledger->credit($uid, $points, '활동 포인트', "activity:$day:$act", $now);
        $wallet = $this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid]);
        return ['credited' => $got, 'balance' => (int) ($wallet['balance'] ?? 0)];
    }
}
