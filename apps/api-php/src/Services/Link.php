<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Http\Request;
use Kkb\Ledger;

/**
 * 까까바 앱 회원 연결 (docs/app-link-points.md).
 * 1) 게임앱: POST /v1/link/code → 1회용 8자 코드 (10분)
 * 2) 사용자가 그 코드를 로그인한 까까바 앱에 입력
 * 3) 까까바 서버 → POST /v1/link/claim {code, memberId}  (헤더 X-KG-Timestamp, X-KG-Signature = HMAC-SHA256(KG_LINK_SECRET, ts + "." + 본문))
 *    → 게임 계정을 회원에 연결하고, 같은 회원에 먼저 연결된 계정이 있으면 포인트를 그쪽으로 합친다. 보관 할인권은 그 회원에게 발급(ISSUED).
 */
final class Link
{
    private const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
    public string $secret = '';

    public function __construct(private readonly Db $db, private readonly Ledger $ledger) {}

    public function code(string $userId): array
    {
        $acc = $this->db->one('SELECT linked_member_id FROM kg_accounts WHERE user_id = ?', [$userId]);
        if ($acc && $acc['linked_member_id'] !== null) return ['linked' => true, 'code' => null, 'expiresAt' => null];
        $now = $this->db->nowMs();
        $this->db->run('DELETE FROM kg_link_codes WHERE user_id = ? AND used_at IS NULL', [$userId]); // 새 코드를 만들면 이전 코드는 무효
        do {
            $c = ''; for ($i = 0; $i < 8; $i++) $c .= self::ABC[random_int(0, strlen(self::ABC) - 1)];
        } while ($this->db->one('SELECT 1 FROM kg_link_codes WHERE code = ?', [$c]));
        $this->db->run('INSERT INTO kg_link_codes (code, user_id, expires_at) VALUES (?, ?, ?)', [$c, $userId, Db::msToDt($now + 600_000)]);
        return ['linked' => false, 'code' => substr($c, 0, 4) . '-' . substr($c, 4), 'expiresAt' => Db::iso($now + 600_000)];
    }

    /** 까까바 서버 전용 (사용자 인증 대신 서명 확인) */
    public function claim(Request $req): array
    {
        if (strlen($this->secret) < 32) throw new ApiError(503, 'LINK_DISABLED', '연결 기능이 아직 설정되지 않았어요');
        $ts = (string) $req->header('x-kg-timestamp');
        $sig = (string) $req->header('x-kg-signature');
        if (!ctype_digit($ts) || abs(time() - (int) $ts) > 300) throw new ApiError(401, 'BAD_SIGNATURE', '서명 시간이 맞지 않아요');
        if (!hash_equals(hash_hmac('sha256', $ts . '.' . $req->rawBody, $this->secret), strtolower($sig))) throw new ApiError(401, 'BAD_SIGNATURE', '서명이 올바르지 않아요');
        $b = $req->json();
        $code = strtoupper(str_replace('-', '', (string) ($b['code'] ?? '')));
        $member = (string) ($b['memberId'] ?? '');
        if (preg_match('/^[' . self::ABC . ']{8}$/', $code) !== 1) throw ApiError::badRequest('INVALID_CODE', '연결 코드 형식이 올바르지 않아요');
        if (preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $member) !== 1) throw ApiError::badRequest('INVALID_MEMBER', '회원 번호 형식이 올바르지 않아요');
        $member = strtolower($member);
        return $this->db->tx(function () use ($code, $member) {
            $now = $this->db->nowMs();
            $lc = $this->db->one('SELECT * FROM kg_link_codes WHERE code = ? FOR UPDATE', [$code]);
            if (!$lc || $lc['used_at'] !== null || Db::dtToMs($lc['expires_at']) < $now) throw ApiError::notFound('코드가 없거나 만료됐어요. 게임앱에서 새 코드를 받아 주세요');
            $uid = $lc['user_id'];
            $this->db->run('UPDATE kg_link_codes SET used_at = ?, member_id = ? WHERE code = ?', [Db::msToDt($now), $member, $code]);
            $owner = $this->db->one('SELECT user_id FROM kg_accounts WHERE linked_member_id = ? FOR UPDATE', [$member]);
            $target = $uid; $merged = 0;
            if ($owner && $owner['user_id'] !== $uid) { // 이 회원에 이미 연결된 기기 계정이 있으면 그쪽으로 포인트를 옮긴다
                $target = $owner['user_id'];
                $merged = $this->mergeInto($uid, $target, '까까바 회원 계정으로 합침');
            } else {
                $this->db->run("UPDATE kg_accounts SET linked_member_id = ?, kind = 'KAKKABA' WHERE user_id = ?", [$member, $uid]);
            }
            $issued = $this->db->run("UPDATE kg_coupon_exchange_orders SET status = 'ISSUED', member_id = ? WHERE user_id = ? AND status = 'HELD'", [$member, $target])->rowCount();
            $coupons = $this->db->all("SELECT coupon_code, face_value_won FROM kg_coupon_exchange_orders WHERE user_id = ? AND status = 'ISSUED' AND member_id = ?", [$target, $member]);
            $bal = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$target])['balance'] ?? 0);
            return ['ok' => true, 'memberId' => $member, 'points' => $bal, 'mergedPoints' => $merged, 'newlyIssued' => $issued,
                'coupons' => array_map(fn ($c) => ['code' => $c['coupon_code'], 'faceValueWon' => (int) $c['face_value_won']], $coupons)];
        });
    }

    /**
     * 게스트 계정 $from의 포인트·보관 할인권을 $target으로 옮기고 $from의 쿠키를 무효로 한다 (트랜잭션 안에서 부를 것).
     * 까까바 회원 연결(claim)과 채팅 계정 로그인(MatrixLogin)이 함께 쓴다. @return int 옮긴 포인트
     */
    public function mergeInto(string $from, string $target, string $outLabel): int
    {
        if ($from === $target) return 0;
        $merged = 0;
        $this->db->one('SELECT 1 FROM kg_accounts WHERE user_id = ? FOR UPDATE', [$from]);
        $this->ledger->lockWallet($from); $this->ledger->lockWallet($target);
        $bal = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$from])['balance'] ?? 0);
        if ($bal > 0) {
            $n = bin2hex(random_bytes(6)); // 같은 계정을 나중에 또 합쳐도 앞의 기록과 겹쳐 포인트가 사라지지 않게
            $this->ledger->credit($from, -$bal, $outLabel, "merge:out:$from:$n");
            $merged = $this->ledger->credit($target, $bal, '다른 기기 포인트 합침', "merge:$from:$n");
        } else {
            $this->ledger->credit($target, 0, '다른 기기 합침', "merge:$from"); // 탈퇴할 때 옛 기기 기록까지 찾아 지우는 표시
        }
        $this->db->run('UPDATE IGNORE kg_hwatu SET user_id = ? WHERE user_id = ?', [$target, $from]); $this->db->run('DELETE FROM kg_hwatu WHERE user_id = ?', [$from]); // 화투 전적: 옮길 계정에 이미 있으면 그쪽을 남긴다
        $this->db->run('DELETE FROM kg_link_codes WHERE user_id = ? AND used_at IS NULL', [$from]); // 합친 계정을 남은 코드로 다시 연결하지 못하게
        $this->db->run('UPDATE kg_coupon_exchange_orders SET user_id = ? WHERE user_id = ? AND coupon_code IS NOT NULL', [$target, $from]);
        Goals::merge($this->db, $from, $target);
        $this->db->run('UPDATE kg_store_orders SET user_id = ? WHERE user_id = ?', [$target, $from]);
        // 입찰 횟수·일일 보상을 옮겨 합치기로 제한이 초기화되지 않게 한다.
        $this->db->all('SELECT r.id FROM kg_auction2_rounds r JOIN kg_auction2_bids b ON b.round_id=r.id WHERE b.member_id IN (?,?) ORDER BY r.id FOR UPDATE', [$from, $target]);
        $this->db->run('UPDATE kg_auction2_bids SET member_id=? WHERE member_id=?', [$target, $from]);
        $this->db->run('UPDATE kg_auction2_rounds SET winner_member_id=? WHERE winner_member_id=?', [$target, $from]);
        // 같은 날짜는 대상 계정의 기록을 남긴다. 회차 유일 키 때문에 INSERT 후 삭제 대신 이동한다.
        $this->db->run('DELETE a FROM kg_auction2_awards a JOIN kg_auction2_awards t ON t.kst_date=a.kst_date AND t.user_id=? WHERE a.user_id=?', [$target, $from]);
        $this->db->run('UPDATE kg_auction2_awards SET user_id=? WHERE user_id=?', [$target, $from]);
        $this->db->run('UPDATE kg_accounts SET token_version = token_version + 1 WHERE user_id = ?', [$from]); // 옛 기기 쿠키는 무효
        return $merged;
    }
}
