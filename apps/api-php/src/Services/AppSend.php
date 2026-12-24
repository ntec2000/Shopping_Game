<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\{ApiError, Request};

/**
 * 까까바 앱으로 포인트 보내기(docs/까까바_포인트_연동.md, 스위치 apppoints).
 * 회원이 '보내기'를 누르면 포인트를 빼고 pending으로 남긴다. 까까바 서버가 서명해서 가져가(pull) 할인권을 만든 뒤 장수만 알린다(ack).
 * 우리 서버는 밖으로 요청하지 않는다. 포인트는 까까바 할인권으로만 바뀌고 현금으로는 바뀌지 않는다.
 * 게임 결과·봉투·기기 합치기로 받은 포인트는 바꿀 수 없다(EARNED에 없는 출처는 모두 뺀다).
 */
final class AppSend
{
    public const FACE_WON = 1000;
    private const DAY = 86_400_000;
    private const TTL = 7 * self::DAY;
    /**
     * 바꿀 수 있는 포인트의 출처: 서버가 직접 확인한 적립만. 출석(서버 날짜), 가입·초대(서버가 확인한 가입), 가게 스탬프(사장님이 찍음),
     * 광고 확인(ad: 서버가 시작·확인 시각을 잰다), 영상 끝까지 보기(video: 서버가 구간을 잰다), 돌려받은 것(appret).
     * 앱이 알리기만 하는 활동(activity·talkmsg·evt·ctxad·health)과 게임·미션·봉투·합치기·관리자 지급은 뺀다
     */
    private const EARNED = ['attendance', 'attendance-week', 'welcome', 'invite', 'invited', 'referral', 'referred', 'stamp', 'ad', 'video', 'appret'];

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger, private readonly ?\Closure $isBack = null) {}

    /** 여러 계정으로 할인권을 모으는 것을 막는다(스위치 couponguard, 처음엔 꺼 둠): 다시 가입한 계정, 가입 30일 안 된 톡 계정은 보내지 못한다 */
    public function guardOn(): bool { return (int) ($this->cfg->get('features.couponguard') ?? 0) === 1; }

    private function guard(string $uid): void
    {
        if (!$this->guardOn()) return;
        $mx = $this->db->one('SELECT matrix_user_id, created_at FROM kg_matrix_accounts WHERE user_id = ?', [$uid]);
        if (!$mx) throw new ApiError(403, 'TALK_ONLY', '까까바톡 계정으로만 보낼 수 있어요');
        // 스위치를 켜기 전에 확인 없이 이은 연결도 막는다(켜는 순서: couponguard를 apppoints보다 먼저)
        if (($this->db->one('SELECT verified_ms FROM kg_app_links WHERE user_id = ?', [$uid])['verified_ms'] ?? null) === null) throw new ApiError(403, 'NOT_VERIFIED', '까까바 앱에서 휴대폰 본인 확인을 한 뒤 다시 이어 주세요');
        if (Db::dtToMs($mx['created_at']) > $this->db->nowMs() - 30 * 86_400_000) throw new ApiError(403, 'TOO_NEW', '가입하고 30일이 지나면 보낼 수 있어요');
        $back = $this->isBack ? ($this->isBack)((string) $mx['matrix_user_id']) : null;
        if ($back === null) throw new ApiError(503, 'TRY_LATER', '지금은 확인하지 못했어요. 잠시 뒤에 다시 해 주세요');
        if ($back) throw new ApiError(403, 'RETURNED', '탈퇴 뒤 다시 가입한 계정은 할인권으로 바꿀 수 없어요');
    }

    public static function key(string $id): string { return hash('sha256', 'kkb-member:' . $id); }

    /**
     * 까까바 서버 요청 확인. 서명할 글 = v1, 메서드, 경로, 시각, 번호, 본문 SHA-256(hex)을 줄바꿈으로 이은 것.
     * 열쇠를 바꾸는 동안은 새 열쇠와 옛 열쇠를 함께 받는다. 번호는 15분 동안 한 번만 쓴다. 맞으면 본문을 돌려준다
     */
    public static function verify(Db $db, array $secrets, Request $req): array
    {
        $secrets = array_values(array_filter($secrets, fn ($s) => strlen($s) >= 32));
        if (!$secrets) throw new ApiError(503, 'LINK_DISABLED', '연결 기능이 아직 설정되지 않았어요');
        if (strlen($req->rawBody) > 8192) throw new ApiError(413, 'TOO_LARGE', '본문이 너무 커요');
        $min = gmdate('Y-m-d H:i:00'); $bad = 'lb:' . substr(hash('sha256', \Kkb\Http\ClientIp::get($req)), 0, 33);
        // 틀린 서명은 IP마다 센다(1분 30번). 아무나 까까바의 몫을 써 버리지 못하게, 맞은 요청만 전체 600번에 센다
        if ((int) ($db->one('SELECT hits FROM kg_rate_limits WHERE user_id = ? AND window_start = ?', [$bad, $min])['hits'] ?? 0) >= 30) throw new ApiError(429, 'RATE_LIMITED', '잠시 뒤 다시 보내 주세요');
        $fail = function (string $code, string $msg) use ($db, $bad, $min) { $db->hit($bad, $min); return new ApiError(401, $code, $msg); };
        $ts = (string) $req->header('x-kg-timestamp'); $nonce = (string) $req->header('x-kg-nonce'); $sig = strtolower((string) $req->header('x-kg-signature'));
        if (!ctype_digit($ts) || abs(time() - (int) $ts) > 300) throw $fail('BAD_SIGNATURE', '서명 시간이 맞지 않아요');
        if (preg_match('/^[A-Za-z0-9_-]{16,64}$/D', $nonce) !== 1) throw $fail('BAD_SIGNATURE', '요청 번호가 없어요');
        $msg = implode("\n", ['v1', $req->method, rtrim($req->path, '/'), $ts, $nonce, hash('sha256', $req->rawBody)]);
        $ok = false; foreach ($secrets as $s) $ok = hash_equals(hash_hmac('sha256', $msg, $s), $sig) || $ok;
        if (!$ok) throw $fail('BAD_SIGNATURE', '서명이 올바르지 않아요');
        if ($db->hit('linkapi', $min) > 600) throw new ApiError(429, 'RATE_LIMITED', '잠시 뒤 다시 보내 주세요');
        $now = $db->nowMs();
        $db->run('DELETE FROM kg_link_nonces WHERE at_ms < ?', [$now - 900_000]);
        if ($db->run('INSERT IGNORE INTO kg_link_nonces (nonce, at_ms) VALUES (?, ?)', [$nonce, $now])->rowCount() === 0) throw new ApiError(401, 'REPLAYED', '이미 쓴 요청이에요');
        $b = json_decode($req->rawBody === '' ? '{}' : $req->rawBody, true);
        if (!is_array($b) || array_is_list($b) && $b !== []) throw ApiError::badRequest('INVALID_REQUEST', '본문이 올바르지 않아요');
        return $b;
    }

    private function on(): void { if ((int) $this->cfg->get('features.apppoints') !== 1) throw new ApiError(403, 'FEATURE_OFF', '준비 중입니다.'); }
    private function rate(): int { return max(100, (int) ($this->cfg->get('kkbcoupon.rate') ?? 1000)); }
    private function link(string $uid, bool $lock = false): ?array { return $this->db->one('SELECT * FROM kg_app_links WHERE user_id = ?' . ($lock ? ' FOR UPDATE' : ''), [$uid]); }
    private function log(string $uid, string $member, string $what): void
    {
        $this->db->run('INSERT INTO kg_app_link_log (user_key, member_key, what, at_ms) VALUES (?, ?, ?, ?)', [hash('sha256', 'kkb-user:' . $uid), self::key($member), $what, $this->db->nowMs()]);
    }
    /** 교환 코드: 까까바 앱에 직접 넣는 12자(보내기 번호의 앞부분). 받는 회원이 맞을 때만, 끝나기 전까지만 쓸 수 있다 */
    private static function code(array $r): string { return implode('-', str_split(strtoupper(substr($r['id'], 0, 12)), 4)); }
    private function view(array $r): array
    {
        $open = $r['status'] === 'pending' && $r['cancel_ms'] === null && (int) $r['expires_ms'] > $this->db->nowMs();
        return ['code' => $open ? self::code($r) : null, 'id' => $r['id'], 'points' => (int) $r['points'], 'vouchers' => (int) $r['vouchers'], 'faceValueWon' => (int) $r['face_won'], 'at' => (int) $r['created_ms'],
            'expiresAt' => (int) $r['expires_ms'], 'status' => $r['status'], 'cancelling' => $r['cancel_ms'] !== null && $r['status'] === 'pending', 'doneAt' => $r['done_ms'] === null ? null : (int) $r['done_ms']];
    }
    /** 한국 시각 오늘 0시와 이번 달 1일 0시(ms), 오늘 날짜 */
    private function windows(): array
    {
        $k = (new \DateTimeImmutable('@' . intdiv($this->db->nowMs(), 1000)))->setTimezone(new \DateTimeZone('Asia/Seoul'));
        return [$k->setTime(0, 0)->getTimestamp() * 1000, $k->modify('first day of this month')->setTime(0, 0)->getTimestamp() * 1000, $k->format('Y-m-d')];
    }
    /** 보낸 양. 돌려받은 것은 세지 않는다(다시 보낼 수 있게) */
    private function used(string $col, ?string $v, int $from): int
    {
        return (int) $this->db->one('SELECT COALESCE(SUM(points), 0) n FROM kg_app_sends WHERE ' . ($v === null ? '1' : "$col = ?") . " AND status <> 'returned' AND created_ms >= ?", $v === null ? [$from] : [$v, $from])['n'];
    }
    /** 톡 회원·까까바 회원 양쪽의 하루·한 달 한도와 전체 하루 한도 중 남은 양 */
    private function left(string $uid, ?string $member): int
    {
        [$day, $month] = $this->windows();
        $dc = (int) $this->cfg->get('kkbcoupon.dayPoints'); $mc = (int) $this->cfg->get('kkbcoupon.monthPoints'); $all = (int) $this->cfg->get('kkbcoupon.allDayPoints');
        $left = $dc - $this->used('user_id', $uid, $day);
        if ($mc > 0) $left = min($left, $mc - $this->used('user_id', $uid, $month));
        if ($member !== null) {
            $left = min($left, $dc - $this->used('member_key', self::key($member), $day));
            if ($mc > 0) $left = min($left, $mc - $this->used('member_key', self::key($member), $month));
        }
        if ($all > 0) $left = min($left, $all - $this->used('', null, $day));
        return max(0, $left);
    }
    /** 바꿀 수 있는 포인트 = 잔액 - 다른 출처로 받은 적립 전부(쓴 포인트는 바꿀 수 있는 쪽에서 먼저 나간 것으로 본다) */
    public function exchangeable(string $uid): int
    {
        $bal = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance'] ?? 0);
        $in = implode(',', array_fill(0, count(self::EARNED), '?'));
        $other = (int) $this->db->one("SELECT COALESCE(SUM(amount), 0) n FROM kg_reward_ledger WHERE user_id = ? AND amount > 0 AND SUBSTRING_INDEX(source_key, ':', 1) NOT IN ($in)", [$uid, ...self::EARNED])['n'];
        return max(0, $bal - $other);
    }

    public function mine(string $uid): array
    {
        $l = $this->link($uid);
        $bal = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance'] ?? 0);
        return ['linked' => $l !== null, 'confirmed' => $l !== null && $l['confirmed_ms'] !== null, 'nameHint' => $l['name_hint'] ?? null,
            'points' => $bal, 'exchangeable' => $this->exchangeable($uid), 'rate' => $this->rate(), 'faceValueWon' => self::FACE_WON,
            'dayLeft' => $this->left($uid, $l['member_id'] ?? null),
            'items' => array_map($this->view(...), $this->db->all('SELECT * FROM kg_app_sends WHERE user_id = ? ORDER BY created_ms DESC LIMIT 50', [$uid]))];
    }

    /** 까까바 서버가 연결을 알린 뒤, 회원이 톡 화면에서 가린 이름을 보고 '맞아요'(yes) 또는 '아니에요'를 누른다 */
    public function confirm(string $uid, array $b): array
    {
        ContextCards::only($b, ['yes']); $yes = $b['yes'] ?? null;
        if (!is_bool($yes)) throw ApiError::badRequest('INVALID_REQUEST', 'yes를 확인해 주세요');
        $this->db->tx(function () use ($uid, $yes) {
            $l = $this->link($uid, true); if (!$l || $l['confirmed_ms'] !== null) throw ApiError::conflict('NOT_PENDING', '확인할 연결이 없어요');
            if ($yes) $this->db->run('UPDATE kg_app_links SET confirmed_ms = ? WHERE user_id = ?', [$this->db->nowMs(), $uid]);
            else $this->db->run('DELETE FROM kg_app_links WHERE user_id = ?', [$uid]);
            $this->log($uid, $l['member_id'], $yes ? 'confirm' : 'reject');
        });
        return $this->mine($uid);
    }

    /** 멱등 거래 안에서 부른다(App: POST /v1/points/app). 받는 회원은 연결을 확인한 회원뿐이다 */
    public function send(string $uid, array $b): array
    {
        $this->on(); ContextCards::only($b, ['vouchers']); $this->guard($uid);
        $n = $b['vouchers'] ?? null;
        if (!is_int($n) || $n < 1 || $n > 100) throw new ApiError(422, 'BAD_AMOUNT', '할인권은 1~100장으로 골라 주세요');
        $this->ledger->lockWallet($uid);
        $l = $this->link($uid, true);
        if (!$l || $l['confirmed_ms'] === null) throw new ApiError(409, 'LINK_FIRST', '먼저 까까바 앱과 연결하고 확인해 주세요');
        [, , $day] = $this->windows();
        $this->db->run('INSERT IGNORE INTO kg_app_send_days (day) VALUES (?)', [$day]);
        $this->db->one('SELECT day FROM kg_app_send_days WHERE day = ? FOR UPDATE', [$day]); // 전체 하루 한도를 겹친 요청이 함께 넘지 않게
        $points = $n * $this->rate();
        if ($points > $this->exchangeable($uid)) throw new ApiError(422, 'NOT_EXCHANGEABLE', '바꿀 수 있는 포인트가 부족해요. 게임 결과로 받은 포인트는 바꿀 수 없어요');
        if ($points > $this->left($uid, $l['member_id'])) throw new ApiError(422, 'BAD_AMOUNT', '오늘(또는 이번 달) 바꿀 수 있는 한도를 넘어요');
        $id = bin2hex(random_bytes(16)); $now = $this->db->nowMs();
        $this->ledger->credit($uid, -$points, "까까바 할인권 {$n}장으로 보냄", "app:$id");
        $this->db->run("INSERT INTO kg_app_sends (id, user_id, member_id, member_key, points, vouchers, face_won, status, created_ms, expires_ms) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)",
            [$id, $uid, $l['member_id'], self::key($l['member_id']), $points, $n, self::FACE_WON, $now, $now + self::TTL]);
        return $this->mine($uid);
    }

    /** 회원 취소: 까까바가 아직 가져가지 않았으면 바로 돌려주고, 가져갔으면 취소 요청만 남긴다(까까바가 '발급 안 함'으로 답할 때 돌려준다) */
    public function cancel(string $uid, string $id): array
    {
        $this->db->tx(function () use ($uid, $id) {
            $r = $this->db->one('SELECT * FROM kg_app_sends WHERE id = ? AND user_id = ? FOR UPDATE', [$id, $uid]) ?? throw ApiError::notFound('없는 보내기예요');
            if ($r['status'] !== 'pending') throw ApiError::conflict('DONE', '이미 끝난 보내기예요');
            if ($r['pulled_ms'] === null) $this->finish($r, false, '회원이 취소');
            elseif ($r['cancel_ms'] === null) $this->db->run('UPDATE kg_app_sends SET cancel_ms = ? WHERE id = ?', [$this->db->nowMs(), $id]);
        });
        return $this->mine($uid);
    }

    /** 까까바 서버: 받을 것(기한 안, 오래된 것부터)과 취소 요청. 상태는 바꾸지 않고 처음 가져간 때만 적는다 */
    public function pull(Request $req, array $secrets): array
    {
        $b = self::verify($this->db, $secrets, $req); ContextCards::only($b, ['limit']);
        $lim = $b['limit'] ?? 50; if (!is_int($lim) || $lim < 1 || $lim > 100) throw ApiError::badRequest('INVALID_LIMIT', 'limit은 1~100이에요');
        // 기한이 지나도록 가져가지 않은 것은 저절로 돌려준다(까까바는 본 적이 없다)
        foreach ($this->db->all("SELECT id FROM kg_app_sends WHERE status = 'pending' AND pulled_ms IS NULL AND expires_ms <= ? LIMIT 100", [$this->db->nowMs()]) as $x)
            $this->db->tx(function () use ($x) { $r = $this->db->one("SELECT * FROM kg_app_sends WHERE id = ? AND status = 'pending' AND pulled_ms IS NULL FOR UPDATE", [$x['id']]); if ($r) $this->finish($r, false, '기한 지남'); });
        // 한 거래에서 잠그고 고른다: 고른 뒤 회원 취소가 끼어들어 돌려준 것이 실려 나가지 않게
        [$rows, $cancels] = $this->db->tx(function () use ($lim) {
            $now = $this->db->nowMs();
            $rows = $this->db->all("SELECT * FROM kg_app_sends WHERE status = 'pending' AND cancel_ms IS NULL AND expires_ms > ? AND member_id IS NOT NULL ORDER BY created_ms LIMIT $lim FOR UPDATE", [$now]);
            if ($rows) $this->db->run('UPDATE kg_app_sends SET pulled_ms = COALESCE(pulled_ms, ?) WHERE id IN (' . implode(',', array_fill(0, count($rows), '?')) . ')', [$now, ...array_column($rows, 'id')]);
            return [$rows, $this->db->all("SELECT id, member_id, vouchers FROM kg_app_sends WHERE status = 'pending' AND cancel_ms IS NOT NULL AND pulled_ms IS NOT NULL ORDER BY cancel_ms LIMIT 100")];
        });
        $item = fn ($r) => ['id' => $r['id'], 'memberId' => $r['member_id'], 'vouchers' => (int) $r['vouchers']];
        return ['items' => array_map(fn ($r) => $item($r) + ['points' => (int) $r['points'], 'faceValueWon' => (int) $r['face_won'], 'at' => (int) $r['created_ms'], 'expiresAt' => (int) $r['expires_ms']], $rows),
            'cancels' => array_map($item, $cancels)];
    }

    /**
     * 까까바 서버: 회원이 까까바 앱에 넣은(또는 QR로 읽은) 교환 코드 확인. pull과 같은 줄을 돌려주고, 발급한 뒤 ack로 끝낸다.
     * 끝난 코드는 409. ack 전에는 같은 id를 다시 돌려준다(답을 못 받았을 때). 까까바는 id로 중복 발급을 막는다
     */
    public function redeem(Request $req, array $secrets): array
    {
        $b = self::verify($this->db, $secrets, $req); ContextCards::only($b, ['code', 'memberId']);
        $code = strtolower(str_replace('-', '', is_string($b['code'] ?? null) ? $b['code'] : '')); $member = strtolower(is_string($b['memberId'] ?? null) ? $b['memberId'] : '');
        if (preg_match('/^[a-f0-9]{12}$/D', $code) !== 1 || $member === '') throw ApiError::badRequest('INVALID_CODE', '교환 코드 형식이 올바르지 않아요');
        $fk = 'lc:' . substr(self::key($member), 0, 33); $fw = gmdate('Y-m-d H:00:00'); // 회원마다 틀린 코드는 1시간에 10번까지
        if ((int) ($this->db->one('SELECT hits FROM kg_rate_limits WHERE user_id = ? AND window_start = ?', [$fk, $fw])['hits'] ?? 0) >= 10) throw new ApiError(429, 'RATE_LIMITED', '잠시 뒤 다시 해 주세요');
        $r = $this->db->tx(function () use ($code, $member) {
            $now = $this->db->nowMs();
            $r = $this->db->one('SELECT * FROM kg_app_sends WHERE id LIKE ? AND member_key = ? FOR UPDATE', [$code . '%', self::key($member)]);
            if (!$r) return null;
            if ($r['status'] !== 'pending' || $r['cancel_ms'] !== null) throw ApiError::conflict('CODE_USED', '이미 쓰거나 취소한 코드예요');
            if ((int) $r['expires_ms'] <= $now) throw ApiError::conflict('CODE_EXPIRED', '기한이 지난 코드예요');
            $this->db->run('UPDATE kg_app_sends SET pulled_ms = COALESCE(pulled_ms, ?) WHERE id = ?', [$now, $r['id']]);
            return $r;
        });
        // 남의 코드와 없는 코드를 구별해 알려 주지 않는다
        if (!$r) { $this->db->hit($fk, $fw); throw ApiError::notFound('이 회원이 쓸 수 있는 코드가 아니에요'); }
        return ['id' => $r['id'], 'memberId' => $r['member_id'], 'vouchers' => (int) $r['vouchers'], 'points' => (int) $r['points'], 'faceValueWon' => (int) $r['face_won'], 'expiresAt' => (int) $r['expires_ms']];
    }

    /** 리워드 카드: 내 포인트로 몇 장인지(1,000P에 1장), 그중 지금 바꿀 수 있는 장수, 이어진 까까바 회원의 가린 이름 */
    public function card(string $uid, int $balance): array
    {
        $l = $this->link($uid);
        return ['vouchers' => intdiv(max(0, $balance), $this->rate()), 'vouchersNow' => intdiv($this->exchangeable($uid), $this->rate()), 'voucherRate' => $this->rate(),
            'appName' => $l && $l['confirmed_ms'] !== null ? $l['name_hint'] : null];
    }

    /** 까까바 서버: 발급했으면 ok true, 발급하지 않았으면 false(포인트를 돌려준다). 회원·장수·가져간 것인지 맞춰 본다. 여러 번 와도 결과가 같다 */
    public function ack(Request $req, array $secrets): array
    {
        $b = self::verify($this->db, $secrets, $req); ContextCards::only($b, ['id', 'ok', 'memberId', 'vouchers']);
        $id = $b['id'] ?? null; $ok = $b['ok'] ?? null;
        if (!is_string($id) || preg_match('/^[a-f0-9]{32}$/D', $id) !== 1 || !is_bool($ok) || !is_string($b['memberId'] ?? null) || !is_int($b['vouchers'] ?? null)) throw ApiError::badRequest('INVALID_REQUEST', 'id, ok, memberId, vouchers를 확인해 주세요');
        $out = $this->db->tx(function () use ($id, $ok, $b) {
            $r = $this->db->one('SELECT * FROM kg_app_sends WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::notFound('없는 보내기예요');
            $member = $r['member_id']; // 탈퇴 뒤 끝난 줄은 비어 있어 해시로 맞춰 본다
            if ($r['pulled_ms'] === null || ($member !== null && $member !== strtolower($b['memberId'])) || $r['member_key'] !== self::key(strtolower($b['memberId'])) || (int) $r['vouchers'] !== $b['vouchers']) throw ApiError::conflict('MISMATCH', '가져간 내용과 맞지 않아요');
            if ($r['status'] === 'pending') $this->finish($r, $ok, $ok ? null : '까까바: 발급 안 함');
            elseif ($r['status'] === 'returned' && $ok) { // 이미 포인트를 돌려줬는데 발급했다고 한다: 둘 다 나감
                $this->db->run('UPDATE kg_app_sends SET both_ms = COALESCE(both_ms, ?) WHERE id = ?', [$this->db->nowMs(), $id]);
                return null;
            }
            return ['id' => $id, 'status' => $r['status']];
        });
        if ($out === null) throw ApiError::conflict('ALREADY_RETURNED', '이미 포인트를 돌려준 보내기예요. 할인권을 무효로 하고 담당자에게 알려 주세요');
        return $out;
    }

    private function finish(array &$r, bool $ok, ?string $reason): void
    {
        $r['status'] = $ok ? 'done' : 'returned';
        $this->db->run('UPDATE kg_app_sends SET status = ?, done_ms = ?, reason = ? WHERE id = ?', [$r['status'], $this->db->nowMs(), $reason, $r['id']]);
        // 탈퇴한 회원(무작위 번호로 바뀐 줄)에게는 돌려주지 않고, 끝났으니 까까바 회원 번호도 지운다
        if (!$this->db->one('SELECT 1 x FROM kg_accounts WHERE user_id = ? AND token_version > 0', [$r['user_id']])) { $this->db->run('UPDATE kg_app_sends SET member_id = NULL WHERE id = ?', [$r['id']]); $r['member_id'] = null; }
        elseif (!$ok) $this->ledger->credit($r['user_id'], (int) $r['points'], '까까바로 보내지 못해 돌려받음', 'appret:' . $r['id']);
    }

    /** 관리자(2단계 인증 콘솔): 보낸 내역, 하루 넘게 확인 중인 수, 오늘 합계 */
    public function admin(array $q): array
    {
        $st = $q['status'] ?? ''; if (!in_array($st, ['', 'pending', 'done', 'returned'], true)) throw ApiError::badRequest('INVALID_REQUEST', '상태를 확인해 주세요');
        $rows = $this->db->all('SELECT * FROM kg_app_sends' . ($st === '' ? '' : ' WHERE status = ?') . ' ORDER BY created_ms DESC LIMIT 100', $st === '' ? [] : [$st]);
        [$day] = $this->windows();
        return ['items' => array_map(fn ($r) => self::view($r) + ['member' => substr($r['member_key'], 0, 8), 'pulled' => $r['pulled_ms'] !== null, 'both' => $r['both_ms'] !== null], $rows),
            'both' => (int) $this->db->one('SELECT COUNT(*) n FROM kg_app_sends WHERE both_ms IS NOT NULL')['n'],
            'stale' => (int) $this->db->one("SELECT COUNT(*) n FROM kg_app_sends WHERE status = 'pending' AND created_ms < ?", [$this->db->nowMs() - self::DAY])['n'],
            'today' => $this->used('', null, $day)];
    }

    /** 관리자: 기한에서 하루 더 지난 보내기를 까까바와 확인한 뒤 돌려주기(이유 필수). 감사 기록은 관리자 콘솔이 같은 거래에서 남긴다 */
    public function adminReturn(string $id, array $b): array
    {
        ContextCards::only($b, ['reason']);
        $reason = trim((string) ($b['reason'] ?? '')); if ($reason === '' || mb_strlen($reason) > 200) throw ApiError::badRequest('BAD_REASON', '까까바와 확인한 내용을 적어 주세요');
        $r = $this->db->one('SELECT * FROM kg_app_sends WHERE id = ? FOR UPDATE', [$id]) ?? throw ApiError::notFound();
        if ($r['status'] !== 'pending' || (int) $r['expires_ms'] + self::DAY > $this->db->nowMs()) throw ApiError::conflict('NOT_STALE', '기한에서 하루 더 지난 것만 돌려줄 수 있어요');
        $this->finish($r, false, '관리자: ' . $reason);
        return ['id' => $id, 'status' => $r['status'], 'reason' => $reason];
    }

    /** 톡 계정의 연결 끊기. 확인 중인 보내기가 있으면 끊지 않는다 */
    public function unlink(string $uid): array
    {
        $this->db->tx(function () use ($uid) {
            $l = $this->link($uid, true); if (!$l) throw ApiError::conflict('NOT_LINKED', '연결된 까까바 회원이 없어요');
            if ($this->db->one("SELECT 1 x FROM kg_app_sends WHERE user_id = ? AND status = 'pending'", [$uid])) throw ApiError::conflict('PENDING', '까까바로 보내는 중인 포인트가 있어요. 끝난 뒤에 끊을 수 있어요');
            $this->db->run('DELETE FROM kg_app_links WHERE user_id = ?', [$uid]);
            $this->log($uid, $l['member_id'], 'unlink');
        });
        return $this->mine($uid);
    }

    /**
     * 톡 계정 연결(Link::claim이 부른다, 거래 안). 끊은 지 7일 안이면 다시 잇지 않는다. 포인트는 합치지 않는다.
     * $hint는 까까바가 보낸 가린 이름(예: 김*수)만 받는다
     */
    public function attach(string $uid, string $member, ?string $hint, bool $verified = false): array
    {
        $this->db->one('SELECT user_id FROM kg_accounts WHERE user_id = ? FOR UPDATE', [$uid]);
        if ($this->link($uid, true)) throw ApiError::conflict('ALREADY_LINKED', '이미 까까바 회원과 연결돼 있어요');
        if ($this->db->one('SELECT 1 x FROM kg_app_links WHERE member_id = ? FOR UPDATE', [$member])) throw ApiError::conflict('ALREADY_LINKED', '이 까까바 회원은 이미 다른 톡 계정과 연결돼 있어요');
        $since = $this->db->nowMs() - self::TTL;
        if ($this->db->one("SELECT 1 x FROM kg_app_link_log WHERE what = 'unlink' AND at_ms > ? AND (user_key = ? OR member_key = ?)", [$since, hash('sha256', 'kkb-user:' . $uid), self::key($member)]))
            throw ApiError::conflict('RELINK_WAIT', '연결을 끊은 뒤 7일이 지나야 다시 이을 수 있어요');
        $now = $this->db->nowMs();
        $this->db->run('INSERT INTO kg_app_links (user_id, member_id, name_hint, linked_ms, verified_ms) VALUES (?, ?, ?, ?, ?)', [$uid, $member, $hint, $now, $verified ? $now : null]);
        $this->log($uid, $member, 'link');
        return ['ok' => true, 'memberId' => $member, 'confirmed' => false];
    }

    /** 탈퇴(거래 안): 아직 가져가지 않은 보내기는 취소, 가져간 것은 까까바가 끝낼 수 있게 회원 번호를 남기고, 끝난 줄은 회원 번호를 비운다 */
    public static function forget(Db $db, string $uid, string $alias): void
    {
        // 탈퇴 뒤 새 계정으로 같은 까까바 회원을 바로 다시 잇지 못하게 '끊음'으로 남긴다(해시만)
        foreach ($db->all('SELECT member_id FROM kg_app_links WHERE user_id = ?', [$uid]) as $l)
            $db->run("INSERT INTO kg_app_link_log (user_key, member_key, what, at_ms) VALUES (?, ?, 'unlink', ?)", [hash('sha256', 'kkb-user:' . $uid), self::key($l['member_id']), $db->nowMs()]);
        $db->run("UPDATE kg_app_sends SET status = 'returned', done_ms = ?, reason = '탈퇴' WHERE user_id = ? AND status = 'pending' AND pulled_ms IS NULL", [$db->nowMs(), $uid]);
        $db->run("UPDATE kg_app_sends SET member_id = NULL WHERE user_id = ? AND status <> 'pending'", [$uid]);
        $db->run('UPDATE kg_app_sends SET user_id = ? WHERE user_id = ?', [$alias, $uid]);
    }
}
