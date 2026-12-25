<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 탈퇴: POST /v1/me/withdraw {confirm:"탈퇴"}. 이 계정의 기록을 한 번에 지운다. 되돌릴 수 없다.
 * {check:true}면 탈퇴할 수 있는지만 확인한다 (톡 계정을 지우기 전에 부른다).
 * shortcut: 탈퇴와 같은 순간에 처리 중이던 다른 요청이 찜·멱등 기록 한 줄을 남길 수 있다. 포인트·할인권은 잠금으로 막는다.
 * 새 kg_* 표에 회원 번호 칸을 더하면 WIPE나 KEEP에 꼭 넣는다 (tests/WithdrawTest.php가 빠진 칸을 찾는다).
 */
final class Withdraw
{
    /** 표 => 회원 번호 칸. 이 회원의 줄을 지운다 */
    public const WIPE = [
        'kg_board_plays'=>'user_id', 'kg_rich_posts'=>'user_id', 'kg_shop_docs'=>'owner_id',
        'kg_member_notes'=>'user_id',
        'kg_deal_joins'=>'uid',
        'kg_people'=>'uid', 'kg_stat_prefs'=>'uid', 'kg_stat_rooms'=>'owner_id', 'kg_member_perks'=>'uid',
        'kg_ad_views'=>'uid','kg_members'=>'uid',
        'kg_goal_members' => 'user_id', 'kg_goal_claims' => 'user_id', 'kg_goal_clips' => 'user_id',
        'kg_hwatu' => 'user_id',
        'kg_auction2_awards' => 'user_id',
        'kg_bonus_redeems' => 'user_id', 'kg_coupon_exchange_orders' => 'user_id', 'kg_coupon_holds' => 'user_id', 'kg_coupon_ledger' => 'user_id', 'kg_coupon_wallets' => 'user_id',
        'kg_ctx_sent' => 'user_id', 'kg_daily_reward_counters' => 'user_id', 'kg_envelope_opens' => 'user_id', 'kg_farm' => 'user_id', 'kg_favorites' => 'user_id', 'kg_fun_daily' => 'user_id',
        'kg_idempotency' => 'user_id', 'kg_invite_codes' => 'user_id', 'kg_link_codes' => 'user_id', 'kg_app_links' => 'user_id', 'kg_live_entries' => 'user_id', 'kg_minigame_sessions' => 'user_id', 'kg_mission_claims' => 'user_id',
        'kg_point_inquiries' => 'user_id', 'kg_poll_votes' => 'user_id', 'kg_profiles' => 'user_id', 'kg_profile_items' => 'user_id', 'kg_emoticons' => 'user_id', 'kg_quiz_reports' => 'user_id', 'kg_quiz_runs' => 'user_id', 'kg_quiz_stats' => 'user_id',
        'kg_raffle_tickets' => 'user_id', 'kg_rate_limits' => 'user_id', 'kg_reports' => 'user_id', 'kg_reviews' => 'user_id', 'kg_reward_ledger' => 'user_id', 'kg_reward_wallets' => 'user_id', 'kg_stamps' => 'user_id',
        'kg_video_sessions' => 'user_id', 'kg_video_watch_intervals' => 'user_id', 'kg_wheel_entries' => 'user_id', 'kg_bid_proxy' => 'member_id', 'kg_bid_viewers' => 'member_id', 'kg_bid_watch' => 'member_id',
        'kg_rounds' => 'user_id', 'kg_mall_claims' => 'user_id', 'kg_mall_asks' => 'user_id', 'kg_mall_reviews' => 'user_id', 'kg_mall_shops' => 'owner_id', 'kg_mall_queue' => 'user_id', 'kg_mall_jobs' => 'user_id', 'kg_mall_gift_off' => 'user_id',
    ];
    /** 남기는 칸과 이유. 계정·별명·톡 아이디가 지워지므로 남은 번호로는 누구인지 알 수 없다 */
    public const KEEP = [
        'kg_member_perks.ref'=>'경매 판·주문 번호. 회원 번호(uid) 기준으로 줄째 지운다',
        'kg_shop_docs.shop_id'=>'등록증 사진이 속한 가게 식별자. 회원 번호(owner_id) 기준으로 줄째 지운다',
        'kg_shop_slots.shop'=>'상품별 예약 정원에 연결한 가게 식별자. 탈퇴 시 가게와 회원 연결 해제',
        'kg_shop_deals.shop'=>'마감된 특가와 주문의 가게 식별자. 탈퇴 시 가게와 회원 연결 해제',
        'kg_clicks.uid'=>'광고비 집계용으로 무작위 치환',
        'kg_charged.uid'=>'결제 이력 무작위 치환', 'kg_pay_orders.uid'=>'결제 이력 무작위 치환',
        'kg_pay_events.actor'=>'추가 전용 사건 기록의 내부 식별자 유지',
        'kg_stream_bids.bidder'=>'입찰 기록 무작위 치환','kg_stream_sales.owner_id'=>'진행자 무작위 치환',
        'kg_stream_sales.leader'=>'낙찰자 무작위 치환',
        'kg_hidden_gifts.shop_id' => '회원이 아닌 가게의 상품 노출 설정',
        'kg_shop_orders.shop_id' => '거래에 연결된 가게 번호',
        'kg_talk_shops.owner_id' => '무작위 번호로 바꾸고 가게와 방 연결 해제',
        'kg_shop_orders.buyer_id' => '새 무작위 번호로 바꾸고 운송 정보 제거',
        'kg_shop_orders.recipient_id' => '수령인 번호 제거',
        'kg_return_reviews.actor' => '처리 이력을 별도 무작위 번호로 분리',
        'kg_mall_gifts.sender' => '기다리는 선물은 끝내고 새 무작위 번호로 바꾼다', 'kg_mall_gifts.recipient' => '기다리는 선물은 끝내고 새 무작위 번호로 바꾼다',
        'kg_mall_orders.user_id' => '진행 중 주문을 취소하고 새 무작위 번호로 바꿔 가게 기록만 남긴다', 'kg_mall_photos.user_id' => '비운다. 쓰지 않는 사진은 다음 정리 때 파일까지 지운다',
        'kg_goal_members.active_user' => 'user_id 행을 지우면 함께 지워지는 생성 칸', 'kg_mall_queue.active_user' => 'user_id 행을 지우면 함께 지워지는 생성 칸',
        'kg_mall_staff_log.user_id' => '새 무작위 번호로 바꿔 가게의 처리 기록만 남긴다',
        'kg_auction2_bids.member_id' => '번호를 비우고 다른 참가자의 가격 판정을 보존한다',
        'kg_auction2_rounds.winner_member_id' => '번호를 비우고 지난 낙찰가만 남긴다',
        'kg_store_orders.user_id' => '진행 중 주문을 취소하고 새 무작위 번호로 바꿔 매장 기록만 남긴다',
        'kg_accounts.user_id' => '빈 계정 표시 (token_version 0). 뒤늦은 적립을 막는다', 'kg_matrix_accounts.user_id' => '톡 아이디 변환값만 1년: 보상을 다시 받으려는 재연결 막기',
        'kg_accounts.linked_member_id' => '비운다', 'kg_referrals.member_id' => '줄마다 새 무작위 번호로 바꾸고 풀림(추천인 한도 유지)', 'kg_ref_cash.buyer_id' => '줄마다 새 무작위 번호로 바꾼다(소비 보상 합계만 남긴다)', 'kg_ref_cash.referrer_id' => '줄마다 새 무작위 번호로 바꾼다', 'kg_referrals.referrer_id' => '줄마다 새 무작위 번호로 바꾸고 풀림', 'kg_invites.inviter_id' => '초대받은 사람이 초대 보상을 또 받지 못하게', 'kg_invites.invitee_id' => '1번 자리와 같은 새 번호로 바꿈(초대한 사람의 수는 그대로, 옛 번호는 남지 않음)',
        'kg_bid_rounds.winner_member_id' => '지난 경매 결과', 'kg_haggle.winner' => '번호를 새로 바꾼다',
        'kg_bids.member_id' => '다른 참가자의 경매 결과', 'kg_live_rounds.winner_user_id' => '비운다', 'kg_prize_claims.user_id' => '이미 쓴 쿠폰은 매장 기록, 안 쓴 것은 지운다',
        'kg_open_polls.user_id' => '만든 투표와 표를 함께 지운다',
        'kg_surveys.user_id' => '만든 설문과 답을 함께 지운다',
        'kg_sing_songs.user_id' => '확인 전 신청은 지우고, 목록에 넣은 곡은 번호만 비운다',
        'kg_emoticons.from_user' => '받은 사람의 이모티콘은 두고 보낸 번호만 비운다',
        'kg_gifts.from_user' => '받은 사람의 기록 (메모는 지운다)', 'kg_gifts.to_user' => '보낸 사람의 기록', 'kg_envelopes.from_user' => '받은 사람의 기록 (메모는 지운다)',
        'kg_app_sends.user_id' => '까까바로 보낸 기록: 새 무작위 번호로 바꾸고 가져가지 않은 것은 취소', 'kg_app_sends.member_id' => '끝난 줄은 비우고, 까까바가 가져간 줄만 발급을 끝내도록 남긴다(한 달 한도는 해시 member_key로만 센다)',
        'kg_app_links.member_id' => '연결 줄째 지운다',
        'kg_community_reports.user_id' => '신고 처리 기록', 'kg_sanctions.user_id' => '제재 기록', 'kg_stores.owner_id' => '매장이 있으면 탈퇴 전에 정리',
    ];

    public function __construct(private readonly Db $db, private readonly string $uploadDir = '') {}

    private function checkShopOrders(string $uid): void
    {
        if ($this->db->one("SELECT 1 FROM kg_stream_sales WHERE state='open' AND (owner_id=? OR leader=?) LIMIT 1 FOR UPDATE",[$uid,$uid])
            || $this->db->one("SELECT 1 FROM kg_pay_orders WHERE uid=? AND state='checking' LIMIT 1 FOR UPDATE",[$uid]))
            throw ApiError::conflict('PENDING','진행 중인 경매 또는 결제 확인이 있어요.');
        $this->db->all('SELECT id FROM kg_talk_shops WHERE owner_id=? ORDER BY id FOR UPDATE', [$uid]);
        if ($this->db->one("SELECT 1 FROM kg_shop_orders o JOIN kg_talk_shops s ON s.id=o.shop_id
            WHERE (o.buyer_id=? OR o.recipient_id=? OR s.owner_id=?)
            AND o.state IN ('placed','accepted','cooking','shipped','returning') LIMIT 1 FOR UPDATE", [$uid,$uid,$uid])) {
            throw ApiError::conflict('ACTIVE_ORDER','톡 주문과 반품을 마친 뒤 탈퇴해 주세요.');
        }
    }

    // 탈퇴가 확정된 뒤에만 파일을 지운다. 실패한 파일은 다음 사진 정리 대상에 남긴다.
    private function removePhotos(array $files): void
    {
        if ($this->uploadDir === '' || $this->db->pdo->inTransaction()) return;
        foreach ($files as $file) {
            if (!preg_match('/^[a-zA-Z0-9_-]+\.(jpg|webp)$/D', $file)) continue;
            $path = $this->uploadDir . '/' . $file;
            if (!is_file($path) || @unlink($path)) {
                $this->db->run("DELETE FROM kg_mall_photos WHERE file=? AND user_id=''", [$file]);
            }
        }
    }

    public function run(string $uid, array $body): array
    {
        if (($body['confirm'] ?? null) !== '탈퇴') throw ApiError::badRequest('CONFIRM_REQUIRED', '탈퇴 확인이 필요해요');
        $check = ($body['check'] ?? null) === true;
        $files = []; $docs = [];
        $this->db->tx(function () use ($uid, $check, &$files, &$docs) {
            $this->lock($uid);
            if ($this->db->one('SELECT 1 FROM kg_stores WHERE owner_id = ? LIMIT 1', [$uid])) throw ApiError::conflict('STORE_OWNER', '운영 중인 매장이 있어요. 고객센터에서 매장을 먼저 정리해 주세요');
            if (Mall::busy($this->db, $uid)) throw ApiError::conflict('STORE_OWNER', '내 가게에 진행 중인 주문이 있어요. 주문을 끝낸 뒤 탈퇴해 주세요');
            $this->checkShopOrders($uid);
            if ($check) return;
            for ($todo = [$uid], $done = []; $todo;) {
                $u = array_pop($todo);
                if (isset($done[$u])) continue;
                $done[$u] = true;
                // 이 계정에 합쳐진 옛 기기 계정의 기록도 함께 지운다. 따로 연결된 계정은 건드리지 않는다
                if ($u !== $uid) $this->lock($u);
                foreach ($this->db->all("SELECT DISTINCT SUBSTRING(source_key, 7, 36) f FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'merge:%' AND source_key NOT LIKE 'merge:out:%'", [$u]) as $m) {
                    if ($this->db->one('SELECT 1 FROM kg_accounts a LEFT JOIN kg_matrix_accounts x ON x.user_id = a.user_id WHERE a.user_id = ? AND a.linked_member_id IS NULL AND x.user_id IS NULL FOR UPDATE', [$m['f']])) $todo[] = $m['f'];
                }
                if ($u !== $uid) $this->checkShopOrders($u);
                foreach ($this->db->all('SELECT file FROM kg_mall_photos WHERE user_id=? FOR UPDATE',[$u]) as $photo) $files[]=$photo['file'];
                foreach ($this->db->all('SELECT file FROM kg_shop_docs WHERE owner_id=? FOR UPDATE',[$u]) as $doc) $docs[]=$doc['file'];
                $this->wipe($u);
            }
        });
        $this->removePhotos($files);
        ShopDocs::unlink($docs); // 등록증 사진 파일은 줄을 지우고 커밋한 뒤에
        if (!$check) $this->reason($body);
        return ['ok' => true];
    }

    public const WHY = ['hard', 'missing', 'noisy', 'error', 'privacy', 'again', 'friends', 'etc', 'skip'];
    /** 탈퇴 이유는 회원 번호 없이 따로 남긴다. 적지 못해도 탈퇴는 된 것이다 */
    private function reason(array $b): void
    {
        $why = $b['why'] ?? null; $note = is_string($b['note'] ?? null) ? $b['note'] : '';
        if (!is_string($why) || !in_array($why, self::WHY, true) || $why === 'skip' || !mb_check_encoding($note, 'UTF-8')) return;
        $note = preg_replace(['/[^\s@]+@[^\s@]+/u', '/\d(?:[\s.\-]*\d){6,}/u', '/[\p{C}\s]+/u'], ['***', '***', ' '], $note) ?? ''; // 전자우편과 전화번호로 보이는 것은 지운다
        try { $this->db->run('INSERT INTO kg_leave_reasons (why, note, day) VALUES (?, ?, CURRENT_DATE)', [$why, mb_substr(trim($note), 0, 200)]); } catch (\PDOException) { /* 0084 전 DB */ }
    }

    /** 관리자 통계: 최근 1년의 이유별 수와 최근 글 30개 */
    public static function reasons(Db $db): array
    {
        try {
            $n = []; foreach ($db->all('SELECT why, COUNT(*) n FROM kg_leave_reasons GROUP BY why ORDER BY n DESC') as $r) $n[$r['why']] = (int) $r['n'];
            return ['counts' => (object) $n, 'notes' => $db->all("SELECT why, note, day FROM kg_leave_reasons WHERE note <> '' ORDER BY id DESC LIMIT 30")];
        } catch (\PDOException) { return ['counts' => (object) [], 'notes' => []]; }
    }
    public static function tidy(Db $db): void { $db->run('DELETE FROM kg_leave_reasons WHERE day < CURRENT_DATE - INTERVAL 1 YEAR'); }

    /** 톡 아이디를 되돌려 읽을 수 없는 값으로 (MatrixLogin이 다시 연결을 막을 때 쓴다) */
    public static function leftKey(string $mxid): string { return 'left:' . hash('sha256', $mxid); }

    /** 계정 → 지갑 순서로 잠근다 (Ledger::lockWallet과 같은 순서) */
    private function lock(string $u): void
    {
        $this->db->one('SELECT 1 FROM kg_accounts WHERE user_id = ? FOR UPDATE', [$u]);
        $this->db->one('SELECT 1 FROM kg_reward_wallets WHERE user_id = ? FOR UPDATE', [$u]);
    }

    private function wipe(string $u): void
    {
        $alias=Game::uuid();
        Stats::forget($this->db,$u); // 가게·광고·톡 아이디가 지워지기 전에
        AppSend::forget($this->db, $u, Game::uuid());
        $this->db->run('DELETE FROM kg_rate_limits WHERE user_id IN (?,?,?,?)',['bg:'.substr(hash('sha256',$u),0,33),'qr:'.substr(hash('sha256',$u),0,33),'mt:'.substr(hash('sha256',$u),0,33),'mc:'.substr(hash('sha256',$u),0,33)]);
        foreach($this->db->all('SELECT deal FROM kg_deal_joins WHERE uid=? ORDER BY deal',[$u]) as $join){
            $this->db->run('UPDATE kg_shop_deals d JOIN kg_deal_joins j ON j.deal=d.id SET d.joined=d.joined-1,d.reserved=d.reserved-j.qty WHERE j.uid=? AND d.id=? AND d.ends>?',[$u,$join['deal'],$this->db->nowMs()]);
        }
        $this->db->run('DELETE c FROM kg_campaigns c JOIN kg_mall_shops s ON s.id=c.shop WHERE s.owner_id=?',[$u]);
        // 가게가 지워지면 그 가게의 줄·직원 기록·일 줄·광고 자리·대행 신청도 지운다
        foreach (['kg_mall_queue', 'kg_mall_staff_log', 'kg_mall_jobs', 'kg_ad_slots', 'kg_ad_agency'] as $t) $this->db->run("DELETE x FROM $t x JOIN kg_mall_shops s ON s.id = x.shop_id WHERE s.owner_id = ?", [$u]);
        $this->db->run('UPDATE kg_mall_staff_log SET user_id = ? WHERE user_id = ?', [Game::uuid(), $u]);
        // 다른 가게의 직원이었다면 그 가게 정보에서 내 톡 아이디를 뺀다
        foreach ($this->db->all('SELECT matrix_user_id m FROM kg_matrix_accounts WHERE user_id = ?', [$u]) as $mx) {
            $needle = '%' . addcslashes(json_encode($mx['m'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), '%_\\') . '%';
            foreach ($this->db->all('SELECT id, data FROM kg_mall_shops WHERE data LIKE ? FOR UPDATE', [$needle]) as $s) {
                $d = json_decode($s['data'], true); if (!is_array($d) || !in_array($mx['m'], $d['staff'] ?? [], true)) continue;
                $d['staff'] = array_values(array_filter($d['staff'], fn ($x) => $x !== $mx['m']));
                $this->db->run('UPDATE kg_mall_shops SET data = ? WHERE id = ?', [json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $s['id']]);
            }
        }
        foreach (['kg_charged.uid','kg_pay_orders.uid','kg_stream_bids.bidder','kg_stream_sales.owner_id','kg_stream_sales.leader','kg_clicks.uid'] as $field) {
            [$table,$col]=explode('.',$field);
            $this->db->run("UPDATE $table SET $col=? WHERE $col=?",[$alias,$u]);
        }
        // 팀 완성 판정과 탈퇴가 엇갈리지 않도록 팀부터 잠근다.
        $this->db->all('SELECT t.id FROM kg_goal_teams t JOIN kg_goal_members m ON m.team_id = t.id WHERE m.user_id = ? ORDER BY t.id FOR UPDATE', [$u]);
        $this->db->run('DELETE FROM kg_rate_limits WHERE user_id IN (?,?)', ['gj:' . substr(hash('sha256', $u), 0, 33), 'cd:' . substr(hash('sha256', $u), 0, 33)]);
        // 정산이 입찰 목록을 읽는 동안 탈퇴가 목록을 바꾸지 않도록 회차부터 잠근다.
        $this->db->all('SELECT r.id FROM kg_auction2_rounds r JOIN kg_auction2_bids b ON b.round_id=r.id WHERE b.member_id=? ORDER BY r.id FOR UPDATE', [$u]);
        $this->db->run('UPDATE kg_auction2_bids SET member_id=NULL WHERE member_id=?', [$u]);
        $this->db->run('UPDATE kg_auction2_rounds SET winner_member_id=NULL WHERE winner_member_id=?', [$u]);
        $this->db->run("UPDATE kg_store_orders SET status = IF(status IN ('placed','accepted','ready'), 'canceled', status), user_id = ? WHERE user_id = ?", [Game::uuid(), $u]);
        MallGifts::leave($this->db, $u);
        Mall::leave($this->db, $u);
        $this->db->run('UPDATE kg_return_reviews SET actor=? WHERE actor=?',[Game::uuid(),$u]);
        $anon = Game::uuid();
        $this->db->run('UPDATE kg_shop_orders SET buyer_id=?, review_stars=NULL,review_text=NULL,qr_hash=NULL,qr_until=NULL, carrier=NULL, parcel_no=NULL WHERE buyer_id=?',[$anon,$u]);
        $this->db->run('UPDATE kg_shop_orders SET recipient_id=NULL,qr_hash=NULL,qr_until=NULL, carrier=NULL, parcel_no=NULL WHERE recipient_id=?',[$u]);
        $this->db->run("UPDATE kg_talk_shops SET room=CONCAT('closed-',id),owner_id=?,name='종료한 가게',biz='' WHERE owner_id=?",[$anon,$u]);
        $this->db->run('UPDATE kg_mall_shops s JOIN kg_matrix_accounts a ON BINARY a.matrix_user_id=BINARY s.reviewed_by SET s.reviewed_by=NULL WHERE a.user_id=?',[$u]);
        $this->db->run('DELETE e FROM kg_round_events e JOIN kg_rounds r ON r.id = e.round_id WHERE r.user_id = ?', [$u]);
        $this->db->run('UPDATE kg_live_rounds SET winner_user_id = NULL WHERE winner_user_id = ?', [$u]);
        $this->db->run('UPDATE kg_emoticons SET from_user = NULL WHERE from_user = ?', [$u]);
        OpenPolls::wipe($this->db, $u); Surveys::wipe($this->db, $u);
        $this->db->run("DELETE FROM kg_app_config WHERE config_key LIKE 'boardrank.%'"); // 순위표에 잠시 남은 회원 번호
        $this->db->run("DELETE FROM kg_sing_songs WHERE user_id = ? AND state = 'wait'", [$u]); $this->db->run('UPDATE kg_sing_songs SET user_id = NULL WHERE user_id = ?', [$u]);
        $this->db->run('UPDATE kg_gifts SET memo = NULL WHERE from_user = ?', [$u]);
        $this->db->run("UPDATE kg_envelopes SET memo = '' WHERE from_user = ?", [$u]);
        $this->db->run('DELETE FROM kg_prize_claims WHERE user_id = ? AND used_at IS NULL', [$u]);
        foreach ($this->db->all('SELECT id, entries, winner FROM kg_haggle WHERE entries LIKE ? FOR UPDATE', ["%$u%"]) as $h) { // 흥정 기록 안의 번호와 별명
            $e = json_decode($h['entries'], true); $new = Game::uuid();
            $e[$new] = ['nick' => '탈퇴한 회원'] + $e[$u]; unset($e[$u]);
            $this->db->run('UPDATE kg_haggle SET entries = ?, winner = ? WHERE id = ?', [json_encode($e), $h['winner'] === $u ? $new : $h['winner'], $h['id']]);
        }
        $this->db->run("DELETE FROM kg_matrix_accounts WHERE matrix_user_id LIKE 'left:%' AND created_at < UTC_TIMESTAMP(3) - INTERVAL 1 YEAR");
        if ($mx = $this->db->one('SELECT matrix_user_id m FROM kg_matrix_accounts WHERE user_id = ?', [$u])) {
            $this->db->run('UPDATE kg_matrix_accounts SET matrix_user_id = ?, user_id = ?, created_at = UTC_TIMESTAMP(3) WHERE user_id = ?', [self::leftKey($mx['m']), Game::uuid(), $u]);
        }
        // 추천 관계: 줄은 남기고(지우면 추천인 한도가 다시 빈다) 이 사람 쪽 번호만 줄마다 새 무작위 번호로, 풀림 표시
        $now = $this->db->nowMs();
        $first = null; // 가입 초대(kg_invites)는 1번 자리와 같은 새 번호로 바꿔야 두 표를 합쳐 셀 때 한 사람으로 남는다
        foreach ($this->db->all('SELECT slot FROM kg_referrals WHERE member_id = ? FOR UPDATE', [$u]) as $r) {
            $id = Game::uuid(); if ((int) $r['slot'] === 1) $first = $id;
            $this->db->run('UPDATE kg_referrals SET member_id = ?, released_ms = COALESCE(released_ms, ?) WHERE member_id = ? AND slot = ?', [$id, $now, $u, $r['slot']]);
        }
        $this->db->run('UPDATE kg_invites SET invitee_id = ? WHERE invitee_id = ?', [$first ?? Game::uuid(), $u]);
        foreach ($this->db->all('SELECT member_id, slot FROM kg_referrals WHERE referrer_id = ? FOR UPDATE', [$u]) as $r)
            $this->db->run('UPDATE kg_referrals SET referrer_id = ?, released_ms = COALESCE(released_ms, ?) WHERE member_id = ? AND slot = ?', [Game::uuid(), $now, $r['member_id'], $r['slot']]);
        try { foreach (['buyer_id', 'referrer_id'] as $col) foreach ($this->db->all("SELECT id FROM kg_ref_cash WHERE $col = ? FOR UPDATE", [$u]) as $r) $this->db->run("UPDATE kg_ref_cash SET $col = ? WHERE id = ?", [Game::uuid(), $r['id']]); } // 소비 보상 원장
        catch (\PDOException $e) { if (($e->errorInfo[0] ?? '') !== '42S02') throw $e; } // 표가 없을 때(0066 전)만 넘어간다. 다른 오류면 멈춰서 옛 번호가 조용히 남지 않게: 합계만 남긴다
        $this->db->run("UPDATE kg_accounts SET token_version = 0, linked_member_id = NULL, kind = 'GUEST' WHERE user_id = ?", [$u]);
        foreach (self::WIPE as $table => $col) $this->db->run("DELETE FROM $table WHERE $col = ?", [$u]);
    }
}
