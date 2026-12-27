<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Auth\GuestCookieAuth;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Http\Request;

/**
 * 채팅(까까바톡, Matrix) 계정으로 쇼핑 로그인: POST /v1/auth/matrix {accessToken}
 * 화면이 Matrix OpenID 토큰(짧은 수명)을 보내면 Synapse의 openid/userinfo로 직접 확인하고 kg_sid 쿠키를 준다.
 * - 토큰은 저장·기록하지 않는다. 확인 주소는 설정값(KG_MATRIX_URL)만 쓴다 (SSRF 방지).
 * - sub의 서버 이름이 KG_MATRIX_SERVER_NAME과 다르면 거절.
 * 계정 연결 (docs: 병렬협업계획 4-1)
 *  1) 이 Matrix ID에 연결된 계정이 있으면 그 계정으로 로그인. 지금 쿠키가 연결 안 된 다른 게스트면 그 포인트를 합친다.
 *  2) 없고 지금 쿠키가 연결 안 된 게스트면 그 계정에 연결.
 *  3) 그 밖에는 새 계정을 만들어 연결 (isNew).
 */
final class MatrixLogin
{
    public string $url = '';
    public string $serverName = '';
    /** @var (callable(string):array{0:int,1:?array})|null 시험용: 확인 URL → [HTTP 상태, JSON] */
    public $fetch = null;

    public function __construct(private readonly Db $db, private readonly GuestCookieAuth $auth, private readonly Link $link) {}

    /** @return array{0:int,1:array,2:array<string,string>} */
    public function login(Request $req): array
    {
        $this->auth->requireOrigin($req);
        if ($this->url === '' || $this->serverName === '') throw new ApiError(503, 'MATRIX_DISABLED', '채팅 계정 로그인이 아직 설정되지 않았어요');
        $tok = $req->json()['accessToken'] ?? null;
        if (!is_string($tok) || $tok === '' || strlen($tok) > 512 || preg_match('/^[\x21-\x7e]+$/', $tok) !== 1) {
            throw new ApiError(422, 'INVALID_TOKEN', '채팅 로그인 정보가 올바르지 않아요');
        }
        $mxid = $this->verify($tok);
        $this->auth->talkGate?->check($mxid);
        $current = $this->auth->peek($req);

        [$uid, $merged, $isNew] = $this->db->tx(function () use ($mxid, $current) {
            $own = $this->db->one('SELECT user_id FROM kg_matrix_accounts WHERE matrix_user_id = ? FOR UPDATE', [$mxid]);
            (new ReportSanctions($this->db))->assertAllowed(...array_values(array_unique(array_filter([$current, $own['user_id'] ?? null]))));
            if (!$own && $this->db->one('SELECT 1 FROM kg_matrix_accounts WHERE matrix_user_id = ?', [Withdraw::leftKey($mxid)])) throw new ApiError(403, 'LEFT_ACCOUNT', '탈퇴한 톡 계정이에요. 쇼핑을 다시 쓰려면 고객센터에 문의해 주세요');
            $freeGuest = $current !== null && $this->isFreeGuest($current);
            if ($own) {
                $uid = $own['user_id'];
                $merged = $freeGuest && $current !== $uid ? $this->link->mergeInto($current, $uid, '채팅 계정으로 합침') : 0;
                return [$uid, $merged, false];
            }
            if ($freeGuest) {
                $this->db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mxid, $current]);
                return [$current, 0, false];
            }
            $uid = Game::uuid();
            $this->db->run('INSERT INTO kg_accounts (user_id) VALUES (?)', [$uid]);
            $this->db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mxid, $uid]);
            return [$uid, 0, true];
        });
        $points = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance'] ?? 0);
        return [200, ['matrixUserId' => $mxid, 'points' => $points, 'mergedPoints' => $merged, 'isNew' => $isNew], ['Set-Cookie' => $this->auth->cookieFor($uid)]];
    }

    /** 까까바 회원·다른 Matrix ID와 연결되지 않은 게스트 계정인지 (FOR UPDATE로 잠금) */
    private function isFreeGuest(string $uid): bool
    {
        $a = $this->db->one('SELECT kind, linked_member_id, token_version FROM kg_accounts WHERE user_id = ? FOR UPDATE', [$uid]);
        if (!$a || (int) $a['token_version'] === 0 || $a['kind'] !== 'GUEST' || $a['linked_member_id'] !== null) return false;
        return !$this->db->one('SELECT 1 FROM kg_matrix_accounts WHERE user_id = ?', [$uid]);
    }

    private function verify(string $tok): string
    {
        $url = rtrim($this->url, '/') . '/_matrix/federation/v1/openid/userinfo?access_token=' . rawurlencode($tok);
        [$status, $json] = $this->fetch !== null ? ($this->fetch)($url) : $this->get($url);
        if ($status === 0 || $status >= 500) throw new ApiError(502, 'MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요. 잠시 후 다시 시도하세요');
        $sub = is_array($json) ? ($json['sub'] ?? null) : null;
        $want = '/^@[a-z0-9._=\/+-]{1,200}:' . preg_quote($this->serverName, '/') . '$/';
        if ($status !== 200 || !is_string($sub) || preg_match($want, $sub) !== 1) {
            throw new ApiError(401, 'MATRIX_TOKEN_REJECTED', '채팅 로그인을 확인하지 못했어요. 다시 로그인해 주세요');
        }
        return $sub;
    }

    /** @return array{0:int,1:?array} */
    private function get(string $url): array
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 5,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS, CURLOPT_MAXFILESIZE => 65536]);
        $body = curl_exec($ch);
        $status = $body === false ? 0 : (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        unset($ch);
        $json = is_string($body) && strlen($body) <= 65536 ? json_decode($body, true) : null;
        return [$status, is_array($json) ? $json : null];
    }
}
