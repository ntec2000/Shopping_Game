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
    public string $secretOld = ''; // 열쇠를 바꾸는 동안만 옛 열쇠도 받는다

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
    public function claim(Request $req, AppSend $send): array
    {
        $b = AppSend::verify($this->db, [$this->secret, $this->secretOld], $req); // 시각·한 번만 쓰는 번호·서명(v1)
        $code = strtoupper(str_replace('-', '', (string) ($b['code'] ?? '')));
        $member = (string) ($b['memberId'] ?? '');
        if (preg_match('/^[' . self::ABC . ']{8}$/', $code) !== 1) throw ApiError::badRequest('INVALID_CODE', '연결 코드 형식이 올바르지 않아요');
        if (preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $member) !== 1) throw ApiError::badRequest('INVALID_MEMBER', '회원 번호 형식이 올바르지 않아요');
        $member = strtolower($member);
        // couponguard를 켜면 까까바에서 휴대폰 본인 확인을 마친 회원만 잇는다(까까바 서버가 phoneVerified: true를 서명해 보낸다)
        if ($send->guardOn() && ($b['phoneVerified'] ?? null) !== true) throw new ApiError(403, 'NOT_VERIFIED', '까까바 앱에서 휴대폰 본인 확인을 먼저 해 주세요');
        $hint = $b['nameHint'] ?? null; // 까까바가 가린 이름(예: 김*수)만 받는다
        if ($hint !== null && (!is_string($hint) || mb_strlen($hint) > 20 || !str_contains($hint, '*'))) throw ApiError::badRequest('INVALID_NAME', 'nameHint는 가린 이름(20자까지, * 포함)이에요');
        // 까까바 회원 하나당 틀린 코드는 1시간에 10번까지
        $fk = 'lf:' . substr(hash('sha256', $member), 0, 33); $fw = gmdate('Y-m-d H:00:00');
        if ((int) ($this->db->one('SELECT hits FROM kg_rate_limits WHERE user_id = ? AND window_start = ?', [$fk, $fw])['hits'] ?? 0) >= 10) throw new ApiError(429, 'RATE_LIMITED', '잠시 뒤 다시 해 주세요');
        $verified = ($b['phoneVerified'] ?? null) === true;
        return $this->db->tx(function () use ($code, $member, $hint, $send, $fk, $fw, $verified) {
            $now = $this->db->nowMs();
            $lc = $this->db->one('SELECT * FROM kg_link_codes WHERE code = ? FOR UPDATE', [$code]);
            if (!$lc || $lc['used_at'] !== null || Db::dtToMs($lc['expires_at']) < $now) {
                $this->db->hit($fk, $fw);
                throw ApiError::notFound('코드가 없거나 만료됐어요. 게임앱에서 새 코드를 받아 주세요');
            }
            $uid = $lc['user_id'];
            $this->db->run('UPDATE kg_link_codes SET used_at = ?, member_id = ? WHERE code = ?', [Db::msToDt($now), $member, $code]);
            // 톡 계정은 따로 잇고 포인트를 합치지 않는다. 회원이 톡 화면에서 확인해야 보내기가 열린다
            if ($this->db->one('SELECT 1 x FROM kg_matrix_accounts WHERE user_id = ?', [$uid])) return $send->attach($uid, $member, $hint, $verified);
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
        // 진급 축하 포인트는 계급마다 한 번: 두 계정이 모두 받은 계급은 한 번만 옮기고, 옛 기기에서만 받은 계급은 받았다는 표시를 남긴다
        $promo = fn (string $u) => array_column($this->db->all("SELECT source_key k, amount a FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'promo:%'", [$u]), 'a', 'k');
        $here = $promo($from); $there = $promo($target); $twice = max(0, min($bal, array_sum(array_intersect_key($here, $there))));
        foreach (array_keys(array_diff_key($here, $there)) as $k) $this->ledger->credit($target, 0, '진급 축하 포인트 합침', (string) $k);
        if ($bal > 0) {
            $n = bin2hex(random_bytes(6)); // 같은 계정을 나중에 또 합쳐도 앞의 기록과 겹쳐 포인트가 사라지지 않게
            $this->ledger->credit($from, -$bal, $outLabel, "merge:out:$from:$n");
            $merged = $this->ledger->credit($target, $bal - $twice, '다른 기기 포인트 합침', "merge:$from:$n");
        } else {
            $this->ledger->credit($target, 0, '다른 기기 합침', "merge:$from"); // 탈퇴할 때 옛 기기 기록까지 찾아 지우는 표시
        }
        $this->db->run('UPDATE IGNORE kg_hwatu SET user_id = ? WHERE user_id = ?', [$target, $from]); $this->db->run('DELETE FROM kg_hwatu WHERE user_id = ?', [$from]); // 화투 전적: 옮길 계정에 이미 있으면 그쪽을 남긴다
        $this->db->run('DELETE FROM kg_link_codes WHERE user_id = ? AND used_at IS NULL', [$from]); // 합친 계정을 남은 코드로 다시 연결하지 못하게
        $this->db->run('UPDATE kg_coupon_exchange_orders SET user_id = ? WHERE user_id = ? AND coupon_code IS NOT NULL', [$target, $from]);
        Goals::merge($this->db, $from, $target);
        $this->db->run('DELETE FROM kg_board_plays WHERE user_id = ?', [$from]); // 두던 판은 옮기지 않는다
        $this->db->run('UPDATE kg_store_orders SET user_id = ? WHERE user_id = ?', [$target, $from]);
        $this->db->run('UPDATE kg_sing_songs SET user_id = ? WHERE user_id = ?', [$target, $from]);
        $this->db->run('UPDATE kg_open_polls SET user_id = ? WHERE user_id = ?', [$target, $from]);
        $this->db->run('UPDATE kg_surveys SET user_id = ? WHERE user_id = ?', [$target, $from]);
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
