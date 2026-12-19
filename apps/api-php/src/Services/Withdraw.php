<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 탈퇴: POST /v1/me/withdraw {confirm:"탈퇴"}. 이 계정의 기록을 한 번에 지운다. 되돌릴 수 없다.
 * 새 kg_* 표에 회원 번호 칸을 더하면 WIPE나 KEEP에 꼭 넣는다 (tests/WithdrawTest.php가 빠진 칸을 찾는다).
 */
final class Withdraw
{
    /** 표 => 회원 번호 칸. 이 회원의 줄을 지운다 */
    public const WIPE = [
        'kg_bonus_redeems' => 'user_id', 'kg_coupon_exchange_orders' => 'user_id', 'kg_coupon_holds' => 'user_id', 'kg_coupon_ledger' => 'user_id', 'kg_coupon_wallets' => 'user_id',
        'kg_ctx_sent' => 'user_id', 'kg_daily_reward_counters' => 'user_id', 'kg_envelope_opens' => 'user_id', 'kg_farm' => 'user_id', 'kg_favorites' => 'user_id', 'kg_fun_daily' => 'user_id',
        'kg_idempotency' => 'user_id', 'kg_invite_codes' => 'user_id', 'kg_link_codes' => 'user_id', 'kg_live_entries' => 'user_id', 'kg_minigame_sessions' => 'user_id', 'kg_mission_claims' => 'user_id',
        'kg_point_inquiries' => 'user_id', 'kg_poll_votes' => 'user_id', 'kg_profiles' => 'user_id', 'kg_profile_items' => 'user_id', 'kg_quiz_reports' => 'user_id', 'kg_quiz_runs' => 'user_id', 'kg_quiz_stats' => 'user_id',
        'kg_raffle_tickets' => 'user_id', 'kg_rate_limits' => 'user_id', 'kg_reports' => 'user_id', 'kg_reviews' => 'user_id', 'kg_reward_ledger' => 'user_id', 'kg_reward_wallets' => 'user_id', 'kg_stamps' => 'user_id',
        'kg_video_sessions' => 'user_id', 'kg_video_watch_intervals' => 'user_id', 'kg_wheel_entries' => 'user_id', 'kg_bid_proxy' => 'member_id', 'kg_bid_viewers' => 'member_id', 'kg_bid_watch' => 'member_id',
        'kg_rounds' => 'user_id', 'kg_matrix_accounts' => 'user_id', 'kg_accounts' => 'user_id',
    ];
    /** 남기는 칸과 이유. 계정·별명·톡 아이디가 지워지므로 남은 번호로는 누구인지 알 수 없다 */
    public const KEEP = [
        'kg_bids.member_id' => '다른 참가자의 경매 결과', 'kg_live_rounds.winner_user_id' => '비운다', 'kg_prize_claims.user_id' => '이미 쓴 쿠폰은 매장 기록, 안 쓴 것은 지운다',
        'kg_gifts.from_user' => '받은 사람의 기록 (메모는 지운다)', 'kg_gifts.to_user' => '보낸 사람의 기록', 'kg_envelopes.from_user' => '받은 사람의 기록 (메모는 지운다)',
        'kg_community_reports.user_id' => '신고 처리 기록', 'kg_sanctions.user_id' => '제재 기록', 'kg_stores.owner_id' => '매장이 있으면 탈퇴 전에 정리',
    ];

    public function __construct(private readonly Db $db) {}

    public function run(string $uid, array $body): array
    {
        if (($body['confirm'] ?? null) !== '탈퇴') throw ApiError::badRequest('CONFIRM_REQUIRED', '탈퇴 확인이 필요해요');
        $this->db->tx(function () use ($uid) {
            $this->db->one('SELECT 1 FROM kg_accounts WHERE user_id = ? FOR UPDATE', [$uid]);
            if ($this->db->one('SELECT 1 FROM kg_stores WHERE owner_id = ? LIMIT 1', [$uid])) throw ApiError::conflict('STORE_OWNER', '운영 중인 매장이 있어요. 고객센터에서 매장을 먼저 정리해 주세요');
            for ($todo = [$uid], $done = []; $todo;) {
                $u = array_pop($todo);
                if (isset($done[$u])) continue;
                $done[$u] = true;
                // 이 계정에 합쳐진 옛 기기 계정의 기록도 함께 지운다. 따로 연결된 계정은 건드리지 않는다
                foreach ($this->db->all("SELECT SUBSTRING(source_key, 7) f FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'merge:%' AND source_key NOT LIKE 'merge:out:%'", [$u]) as $m) {
                    if ($this->db->one('SELECT 1 FROM kg_accounts a LEFT JOIN kg_matrix_accounts x ON x.user_id = a.user_id WHERE a.user_id = ? AND a.linked_member_id IS NULL AND x.user_id IS NULL', [$m['f']])) $todo[] = $m['f'];
                }
                $this->wipe($u);
            }
        });
        return ['ok' => true];
    }

    private function wipe(string $u): void
    {
        $this->db->run('DELETE e FROM kg_round_events e JOIN kg_rounds r ON r.id = e.round_id WHERE r.user_id = ?', [$u]);
        $this->db->run('UPDATE kg_live_rounds SET winner_user_id = NULL WHERE winner_user_id = ?', [$u]);
        $this->db->run('UPDATE kg_gifts SET memo = NULL WHERE from_user = ?', [$u]);
        $this->db->run("UPDATE kg_envelopes SET memo = '' WHERE from_user = ?", [$u]);
        $this->db->run('DELETE FROM kg_prize_claims WHERE user_id = ? AND used_at IS NULL', [$u]);
        foreach (self::WIPE as $table => $col) $this->db->run("DELETE FROM $table WHERE $col = ?", [$u]);
    }
}
