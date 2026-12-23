<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

/**
 * 추천인 1:2 (스위치 referral2). 회원 한 명에게 추천인 자리 두 개. 1번은 가입 때 초대(Extras::redeem이 같은 거래에서 적는다),
 * 2번은 가입 뒤 코드로 붙인다. 붙을 때마다 양쪽에 환영 포인트 한 번. 관계는 지우지 않고 풀기만 한다.
 * 한 단계만: 추천인의 추천인과는 아무 관계가 없다. 한 사람이 계정 둘로 자기를 추천하는 것은 이 규칙으로 막지 못한다(지급을 만들기 전에 다시 점검).
 */
final class Referrals
{
    public function __construct(private readonly Db $db, private readonly Ledger $ledger, private readonly Config $cfg, private readonly ?\Closure $returning = null) {}

    private function n(string $k, int $d, int $lo, int $hi): int { return max($lo, min($hi, (int) ($this->cfg->get("referral.$k") ?? $d))); }
    private function points(): int { return $this->n('points', 500, 0, 100_000); }

    /** 두 사람이 서로 추천하는지, 추천인이 나보다 늦게 가입했는지. 두 지갑을 잠근 뒤에 부른다(Extras::redeem도 같이 쓴다) */
    public static function guard(Db $db, string $member, string $referrer): void
    {
        if ($member === $referrer) throw ApiError::badRequest('SELF_INVITE', '내 코드는 넣을 수 없어요');
        if ($db->one('SELECT 1 FROM kg_invites WHERE inviter_id = ? AND invitee_id = ?', [$member, $referrer])
            || $db->one('SELECT 1 FROM kg_referrals WHERE member_id = ? AND referrer_id = ?', [$referrer, $member])) throw ApiError::conflict('MUTUAL_INVITE', '내가 추천한 친구의 코드는 넣을 수 없어요');
        $t = $db->one('SELECT (SELECT created_at FROM kg_accounts WHERE user_id = ?) AS r, (SELECT created_at FROM kg_accounts WHERE user_id = ?) AS m', [$referrer, $member]);
        // 추천인은 나보다 먼저 가입한 사람만: 돌려 묶기(A→B→C→A)를 막는다
        if ($t['r'] === null || $t['m'] === null || $t['r'] >= $t['m']) throw ApiError::conflict('REFERRER_NEWER', '나보다 먼저 가입한 친구의 코드만 넣을 수 있어요');
    }

    /**
     * 추천인 한 명의 한도(가입 초대 redeem과 코드 link가 같이 쓴다). 두 표를 합쳐 사람 수로 센다(같은 회원은 한 번).
     * perDay 기본 0은 제한 없음(시험 기간에는 넉넉하게). 두 지갑을 잠근 뒤에 부른다.
     */
    public static function limits(Db $db, ?Config $cfg, string $ref, int $now): void
    {
        $max = max(0, min(1000, (int) ($cfg?->get('invite.max') ?? 30))); // 한 사람 전체 인원은 기존 invite.max 설정 하나로
        $perDay = max(0, min(100, (int) ($cfg?->get('referral.perDay') ?? 0)));
        $total = (int) $db->one('SELECT COUNT(*) n FROM (SELECT member_id m FROM kg_referrals WHERE referrer_id = ? UNION SELECT invitee_id FROM kg_invites WHERE inviter_id = ?) x', [$ref, $ref])['n'];
        if ($total >= $max) throw ApiError::conflict('INVITE_FULL', '이 코드는 초대 인원이 다 찼어요');
        if ($perDay > 0) {
            $day = 86_400_000; $start = intdiv($now + 9 * 3_600_000, $day) * $day - 9 * 3_600_000; // 오늘(한국 날짜) 0시
            $today = (int) $db->one("SELECT COUNT(*) n FROM (SELECT member_id m FROM kg_referrals WHERE referrer_id = ? AND created_ms >= ? UNION SELECT invitee_id FROM kg_invites WHERE inviter_id = ? AND created_at >= FROM_UNIXTIME(0) + INTERVAL (? DIV 1000) SECOND) x", [$ref, $start, $ref, $start])['n'];
            if ($today >= $perDay) throw ApiError::conflict('INVITE_FULL', '이 코드는 오늘 더 받을 수 없어요');
        }
    }

    /** Extras::redeem 안(같은 거래)에서 1번 자리를 적는다. 스위치와 상관없이 적고, 포인트는 redeem이 이미 줬다 */
    public static function recordFirst(Db $db, string $member, string $referrer): void
    {
        $now = $db->nowMs();
        $db->run('INSERT INTO kg_referrals (member_id, slot, referrer_id, created_ms, credited_ms) VALUES (?, 1, ?, ?, ?)', [$member, $referrer, $now, $now]);
    }

    public function mine(string $uid): array
    {
        $rows = $this->db->all('SELECT r.slot, r.created_ms, r.released_ms, w.nickname FROM kg_referrals r LEFT JOIN kg_reward_wallets w ON w.user_id = r.referrer_id WHERE r.member_id = ? ORDER BY r.slot', [$uid]);
        return ['slots' => $this->n('slots', 2, 0, 2), 'points' => $this->points(),
            'mine' => array_map(fn ($r) => ['slot' => (int) $r['slot'], 'name' => $r['nickname'] ?: '까까바 회원', 'since' => (int) $r['created_ms'], 'released' => $r['released_ms'] !== null], $rows),
            'referred' => (int) ($this->db->one('SELECT COUNT(*) n FROM kg_referrals WHERE referrer_id = ?', [$uid])['n'] ?? 0)];
    }

    /** 코드로 추천인 붙이기. confirm이 아니면 별명만 돌려준다(앱이 "OO님을 추천인으로 할까요?"를 묻는다) */
    public function link(string $uid, mixed $code, bool $confirm): array
    {
        $code = is_string($code) ? strtoupper(trim($code)) : '';
        if (!preg_match('/^[A-Z2-9]{8}$/D', $code)) throw ApiError::badRequest('BAD_CODE', '추천 코드 8자리를 확인해 주세요');
        $this->db->run('INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES (?, UTC_DATE(), 1) ON DUPLICATE KEY UPDATE hits = hits + 1', [$key = 'rf:' . substr(hash('sha256', $uid), 0, 33)]);
        if ((int) $this->db->one('SELECT hits FROM kg_rate_limits WHERE user_id = ? AND window_start = UTC_DATE()', [$key])['hits'] > 20) throw new ApiError(429, 'RATE_LIMITED', '오늘은 더 찾을 수 없어요. 내일 다시 해 주세요', 3_600_000);
        $ref = $this->db->one('SELECT user_id FROM kg_invite_codes WHERE code = ?', [$code])['user_id'] ?? throw ApiError::notFound('없는 코드예요');
        if (!$this->db->one("SELECT 1 FROM kg_accounts WHERE user_id = ? AND token_version > 0", [$ref])) throw ApiError::notFound('없는 코드예요');
        if (!$this->db->one("SELECT 1 FROM kg_accounts a WHERE a.user_id = ? AND (a.kind = 'KAKKABA' OR EXISTS (SELECT 1 FROM kg_matrix_accounts m WHERE m.user_id = a.user_id))", [$uid])) throw ApiError::conflict('LINK_FIRST', '까까바 회원만 추천인을 넣을 수 있어요');
        if (!$confirm) return ['name' => $this->db->one('SELECT nickname FROM kg_reward_wallets WHERE user_id = ?', [$ref])['nickname'] ?? null ?: '까까바 회원'];
        if ($this->returning && ($this->returning)($uid)) throw ApiError::conflict('RETURNING', '다시 가입한 계정은 추천 포인트를 받을 수 없어요');
        return $this->db->tx(function () use ($uid, $ref) {
            $pair = [$uid, $ref]; sort($pair, SORT_STRING); foreach ($pair as $w) $this->ledger->lockWallet($w);
            self::guard($this->db, $uid, $ref);
            $now = $this->db->nowMs(); $day = 86_400_000;
            $have = array_column($this->db->all('SELECT slot, referrer_id FROM kg_referrals WHERE member_id = ? FOR UPDATE', [$uid]), 'referrer_id', 'slot');
            // 가입 초대가 kg_invites에만 있어도(예: 0065를 되돌린 동안의 초대) 1번 자리는 찬 것으로 본다
            if (!isset($have[1]) && ($inv = $this->db->one('SELECT inviter_id FROM kg_invites WHERE invitee_id = ?', [$uid]))) $have[1] = $inv['inviter_id'];
            if (in_array($ref, $have, true)) throw ApiError::conflict('ALREADY_LINKED', '이미 추천인으로 넣은 친구예요');
            $slot = !isset($have[1]) ? 1 : (!isset($have[2]) ? 2 : 0);
            if ($slot === 0 || $slot > $this->n('slots', 2, 0, 2)) throw ApiError::conflict('TWO_MAX', '추천인은 두 명까지예요');
            $joined = (int) ($this->db->one("SELECT TIMESTAMPDIFF(MICROSECOND, '1970-01-01 00:00:00', created_at) DIV 1000 AS t FROM kg_accounts WHERE user_id = ?", [$uid])['t'] ?? $now);
            if (($min = $this->n('minDays', 0, 0, 365)) > 0 && $now - $joined < $min * $day) throw ApiError::conflict('TOO_SOON', "가입하고 {$min}일이 지나야 추천인을 넣을 수 있어요");
            if ($slot === 2 && ($win = $this->n('secondDays', 0, 0, 3650)) > 0 && $now - $joined > $win * $day) throw ApiError::conflict('TOO_LATE', "둘째 추천인은 가입하고 {$win}일 안에만 넣을 수 있어요");
            self::limits($this->db, $this->cfg, $ref, $now);
            $this->db->run('INSERT INTO kg_referrals (member_id, slot, referrer_id, created_ms) VALUES (?, ?, ?, ?)', [$uid, $slot, $ref, $now]);
            $p = $this->points();
            $sent = $this->ledger->credit($ref, $p, '친구 추천 보상', "referral:$uid:$slot");
            $got = $this->ledger->credit($uid, $p, '추천인 연결 보상', "referred:$slot");
            // 실제로 들어갔을 때만 받은 것으로 적는다(하루 한도 등에 걸려 0이면 나중에 다시 줄 수 있게)
            if ($p === 0 || ($sent > 0 && $got > 0)) $this->db->run('UPDATE kg_referrals SET credited_ms = ? WHERE member_id = ? AND slot = ? AND credited_ms IS NULL', [$now, $uid, $slot]);
            return ['ok' => true, 'slot' => $slot, 'credited' => $got];
        });
    }

    private function uidOf(mixed $mx): string
    {
        if (!is_string($mx) || preg_match('/^@[a-z0-9._=\-\/]{1,200}:[A-Za-z0-9.\-:]{1,200}$/D', $mx) !== 1) throw ApiError::badRequest('BAD_USER', '톡 아이디를 확인해 주세요');
        return $this->db->one('SELECT user_id FROM kg_matrix_accounts WHERE matrix_user_id = ?', [$mx])['user_id'] ?? throw ApiError::notFound('그 회원은 쇼핑에 연결되지 않았어요');
    }

    /** 관리자: 한 회원의 추천 관계(그 회원의 추천인, 그 회원이 추천한 사람). 다른 쪽은 톡 아이디로 보여 준다 */
    public function adminList(string $uid, Mall $mall, mixed $mx): array
    {
        $mall->admin($uid); $u = $this->uidOf($mx);
        $row = fn ($r, string $other) => ['slot' => (int) $r['slot'], 'user' => $r['mx'] ?? '(탈퇴)', 'since' => (int) $r['created_ms'], 'credited' => $r['credited_ms'] !== null, 'released' => $r['released_ms'] !== null];
        return ['referrers' => array_map(fn ($r) => $row($r, 'referrer_id'), $this->db->all('SELECT r.*, m.matrix_user_id mx FROM kg_referrals r LEFT JOIN kg_matrix_accounts m ON m.user_id = r.referrer_id WHERE r.member_id = ? ORDER BY r.slot', [$u])),
            'referred' => array_map(fn ($r) => $row($r, 'member_id'), $this->db->all('SELECT r.*, m.matrix_user_id mx FROM kg_referrals r LEFT JOIN kg_matrix_accounts m ON m.user_id = r.member_id WHERE r.referrer_id = ? ORDER BY r.created_ms DESC LIMIT 200', [$u]))];
    }

    /** 관리자: 잘못 붙은 관계 풀기. 줄은 남기고 풀린 표시만. 풀린 자리는 다시 채우지 않고 포인트도 다시 주지 않는다 */
    public function adminRelease(string $uid, Mall $mall, array $b): array
    {
        $me = $mall->admin($uid); $u = $this->uidOf($b['user'] ?? null); $slot = $b['slot'] ?? null;
        $why = is_string($b['reason'] ?? null) ? trim($b['reason']) : '';
        if (!in_array($slot, [1, 2], true) || $why === '' || mb_strlen($why) > 100) throw ApiError::badRequest('BAD_RELEASE', '자리와 사유(100자까지)를 적어 주세요');
        if ($this->db->run('UPDATE kg_referrals SET released_ms = ? WHERE member_id = ? AND slot = ? AND released_ms IS NULL', [$this->db->nowMs(), $u, $slot])->rowCount() !== 1) throw ApiError::notFound('풀 관계가 없어요');
        $this->db->run('INSERT INTO kg_admin_audit (ip_hash, action, ok, detail) VALUES (?, ?, 1, ?)', [substr(hash('sha256', 'talk:' . $me), 0, 16), 'referral.release', json_encode(['admin' => $me, 'user' => $b['user'], 'slot' => $slot, 'reason' => $why], JSON_UNESCAPED_UNICODE)]);
        return ['ok' => true];
    }
}
