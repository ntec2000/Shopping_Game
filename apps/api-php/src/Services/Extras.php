<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * v9 작은 기능 묶음: 오늘의 미션 3개, 주간 랭킹 TOP10, 친구 초대, 매장 스탬프, 건강 미션.
 * 규칙 숫자는 apps/game-web/src/extras/extras.ts 와 같다.
 */
final class Extras
{
    /** 적립 기록 앞부분 → [미션 이름, 화면 경로] */
    public const MISSIONS = ['attendance' => ['출석 체크하기', '#/'], 'video' => ['영상 1개 보기', '#/videos'], 'quiz' => ['상식 퀴즈 맞히기', '#/trivia'],
        'mini' => ['1분 게임 성공하기', '#/play'], 'roulette' => ['매장 룰렛 돌리기', '#/roulette'], 'fortune' => ['오늘의 운세 보기', '#/fortune'],
        'game' => ['경매 게임 하기', '#/game'], 'live' => ['실시간 경매 입찰하기', '#/live'], 'gift' => ['선물 상자 열기', '#/fun']];
    public const INVITE_POINTS = 500, INVITE_MAX = 30;
    public string $secret = '';
    /** @var callable():array<int,string> 매장 id 목록 */
    public $storeIds;
    /** @var callable(string,mixed):bool 매장 QR 확인 (features.stampQr가 꺼져 있으면 늘 true) */
    public $stampQr;

    /** @param ?\Closure(string): ?bool $isBack 톡 계정이 탈퇴 기록으로 다시 가입했는지(null = 지금 알 수 없음) */
    public function __construct(private readonly Db $db, private readonly Ledger $ledger, private readonly ?Config $cfg = null, private readonly ?\Closure $isBack = null) {}

    /** 추천인 1:2에서도 같은 재가입 확인을 쓴다 */
    public function returningCheck(): \Closure { return fn (string $uid): bool => $this->returning($uid); }

    /** 다시 가입한 계정이면 true. returncheck가 꺼져 있거나 톡 계정이 아니면 false. 물어보지 못하면 나중에 다시 하게 막는다 */
    private function returning(string $uid): bool
    {
        if ((int) ($this->cfg?->get('features.returncheck') ?? 0) !== 1 || !$this->isBack) return false;
        $mx = $this->db->one('SELECT matrix_user_id FROM kg_matrix_accounts WHERE user_id = ?', [$uid])['matrix_user_id'] ?? null;
        if ($mx === null) return false;
        return ($this->isBack)((string) $mx) ?? throw new ApiError(503, 'TRY_LATER', '지금은 확인하지 못했어요. 잠시 뒤에 다시 받을 수 있어요');
    }
    private function rule(string $k): int { return ($this->cfg ?? Config::defaults())->rule($k); }
    private function invitePoints(): int { return max(0, min(100000, (int) ($this->cfg?->get('invite.points') ?? self::INVITE_POINTS))); }
    private function inviteMax(): int { return max(0, min(1000, (int) ($this->cfg?->get('invite.max') ?? self::INVITE_MAX))); }

    private function day(): string { return Db::kstDay($this->db->nowMs()); }
    /** KST 날짜 00:00 → UTC DATETIME */
    public static function since(string $day): string { return Db::msToDt((int) Db::dtToMs("$day 00:00:00") - 9 * 3_600_000); }
    private static function pick(string $day): array
    {
        $keys = array_keys(self::MISSIONS);
        usort($keys, fn ($a, $b) => strcmp(hash('crc32b', "$day|$a"), hash('crc32b', "$day|$b")));
        return array_slice($keys, 0, 3);
    }
    private function balance(string $uid): int { return (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance'] ?? 0); }
    private function once(string $uid, string $id, string $period): bool
    {
        return $this->db->run('INSERT IGNORE INTO kg_mission_claims (user_id, mission_id, period_key) VALUES (?, ?, ?)', [$uid, $id, $period])->rowCount() === 1;
    }
    private function claimed(string $uid, string $id, string $period): bool
    {
        return (bool) $this->db->one('SELECT 1 FROM kg_mission_claims WHERE user_id = ? AND mission_id = ? AND period_key = ?', [$uid, $id, $period]);
    }

    // ───────── 오늘의 미션 ─────────
    public function missions(string $uid): array
    {
        $day = $this->day();
        $done = array_column($this->db->all("SELECT DISTINCT SUBSTRING_INDEX(source_key, ':', 1) AS p FROM kg_reward_ledger WHERE user_id = ? AND created_at >= ? AND amount > 0", [$uid, self::since($day)]), 'p');
        $list = array_map(fn ($k) => ['id' => $k, 'name' => self::MISSIONS[$k][0], 'href' => self::MISSIONS[$k][1], 'done' => in_array($k, $done, true)], self::pick($day));
        return ['day' => $day, 'missions' => $list, 'bonus' => $this->rule('missionPoints'), 'claimed' => $this->claimed($uid, 'daily3', $day)];
    }

    public function claimMissions(string $uid): array
    {
        $v = $this->missions($uid);
        if (in_array(false, array_column($v['missions'], 'done'), true)) throw ApiError::conflict('NOT_DONE', '미션 3개를 모두 마치면 받을 수 있어요');
        return $this->db->tx(function () use ($uid, $v) {
            $this->ledger->lockWallet($uid);
            if (!$this->once($uid, 'daily3', $v['day'])) throw ApiError::conflict('ALREADY_CLAIMED', '오늘 미션 보너스는 이미 받았어요');
            $got = $this->ledger->credit($uid, $this->rule('missionPoints'), '오늘의 미션 3개 완료', "mission3:{$v['day']}");
            return ['claimed' => true, 'credited' => $got, 'balance' => $this->balance($uid)];
        });
    }

    // ───────── 주간 랭킹 (월요일 00시 KST부터, 적립 합계) ─────────
    public static function mask(string $uid): string { return '까까 회원 ' . strtoupper(substr(hash('sha256', "rank|$uid"), 0, 4)); }

    /** 순위 기간이 시작하는 한국 날짜 */
    public static function periodStart(string $day, string $period): string
    {
        return ['day' => $day, 'month' => substr($day, 0, 8) . '01'][$period] ?? gmdate('Y-m-d', strtotime("$day -" . ((int) gmdate('N', strtotime($day)) - 1) . ' day'));
    }

    /** @param string $period day(오늘)|week(월요일부터)|month(1일부터) */
    public function ranking(string $uid, string $period = 'week'): array
    {
        $day = $this->day();
        $monday = self::periodStart($day, 'week');
        $period = in_array($period, ['day', 'week', 'month'], true) ? $period : 'week';
        $start = self::periodStart($day, $period);
        $since = self::since($start);
        $skip = 'AND ' . Ranks::counted('kg_reward_ledger') . " AND source_key NOT LIKE 'rankbonus:%'"; // 선물·봉투로 받은 포인트로 순위를 올리지 못하게 활동으로 모은 것만;
        $top = $this->db->all("SELECT t.*,w.nickname FROM (SELECT user_id, SUM(amount) AS pts, MIN(created_at) first_at FROM kg_reward_ledger WHERE created_at >= ? AND amount > 0 $skip GROUP BY user_id ORDER BY pts DESC, first_at LIMIT 10) t LEFT JOIN kg_reward_wallets w USING(user_id) ORDER BY pts DESC, first_at", [$since]);
        $mine = (int) ($this->db->one("SELECT COALESCE(SUM(amount),0) AS pts FROM kg_reward_ledger WHERE user_id = ? AND created_at >= ? AND amount > 0 $skip", [$uid, $since])['pts'] ?? 0);
        $above = $mine > 0 ? (int) ($this->db->one("SELECT COUNT(*) AS n FROM (SELECT user_id FROM kg_reward_ledger WHERE created_at >= ? AND amount > 0 $skip GROUP BY user_id HAVING SUM(amount) > ?) t", [$since, $mine])['n'] ?? 0) : null;
        return ['period' => $period, 'week' => $monday, 'since' => $start, 'top' => array_map(fn ($r, $i) => ['rank' => $i + 1, 'name' => $r['nickname'] ?? self::mask($r['user_id']), 'points' => (int) $r['pts'], 'me' => $r['user_id'] === $uid], $top, array_keys($top)),
            'me' => ['name' => self::mask($uid), 'points' => $mine, 'rank' => $above === null ? null : $above + 1]];
    }

    // ───────── 친구 초대 (까까바 회원으로 연결한 친구만, 서로 1번) ─────────
    private function code(string $uid): string
    {
        $r = $this->db->one('SELECT code FROM kg_invite_codes WHERE user_id = ?', [$uid]);
        if ($r) return $r['code'];
        $abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        for ($i = 0; $i < 5; $i++) {
            $h = hash_hmac('sha256', "invite|$uid|$i", $this->secret ?: 'kg', true); $c = '';
            for ($j = 0; $j < 8; $j++) $c .= $abc[ord($h[$j]) % 32];
            if ($this->db->run('INSERT IGNORE INTO kg_invite_codes (code, user_id) VALUES (?, ?)', [$c, $uid])->rowCount() === 1) return $c;
        }
        throw ApiError::conflict('CODE_BUSY', '잠시 후 다시 해 주세요');
    }

    /** 가입 환영 포인트: 톡 계정이 이어진 회원에게 한 번. 가입한 지 30일 안에만(옛 회원에게 저절로 주지 않는다) */
    /** 초대 코드를 넣을 수 있는 회원: 까까바 앱 회원, 또는 talkinvite 스위치가 켜졌을 때 톡 계정으로 가입한 회원 */
    private function canInvite(string $uid): bool
    {
        if (($this->db->one('SELECT kind FROM kg_accounts WHERE user_id = ?', [$uid])['kind'] ?? '') === 'KAKKABA') return true;
        return (int) ($this->cfg?->get('features.talkinvite') ?? 0) === 1 && (bool) $this->db->one('SELECT 1 FROM kg_matrix_accounts WHERE user_id = ?', [$uid]);
    }

    public function welcome(string $uid, bool $take): array
    {
        $pts = max(0, min(100000, (int) ($this->cfg?->get('welcome.points') ?? 0)));
        $got = (bool) $this->db->one("SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key = 'welcome:1'", [$uid]);
        // 스위치를 켠 시각(welcome.since, UTC 'Y-m-d H:i:s') 뒤에 가입한 회원에게만. 비어 있으면 아무에게도 주지 않는다
        $since = (string) ($this->cfg?->get('welcome.since') ?? '');
        $new = preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/D', $since) === 1 && (bool) $this->db->one('SELECT 1 FROM kg_accounts a WHERE a.user_id = ? AND a.created_at >= ? AND a.created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY AND EXISTS (SELECT 1 FROM kg_matrix_accounts m WHERE m.user_id = a.user_id)', [$uid, $since]);
        if (!$take) { // open: 지금 받을 수 있는 회원인지(앱이 웰컴 게임을 보여 줄지 정한다)
            try { $open = !$got && $new && $pts > 0 && !$this->returning($uid); } catch (ApiError) { $open = false; }
            return ['points' => $pts, 'got' => $got, 'credited' => 0, 'open' => $open];
        }
        if ($got || !$new || $pts === 0) return ['points' => $pts, 'got' => $got, 'credited' => 0];
        if ($this->returning($uid)) return ['points' => $pts, 'got' => false, 'credited' => 0, 'back' => true];
        $c = $this->db->tx(fn () => $this->ledger->credit($uid, $pts, '가입 환영 포인트', 'welcome:1'));
        return ['points' => $pts, 'got' => true, 'credited' => $c];
    }

    public function invite(string $uid): array
    {
        $n = (int) ($this->db->one('SELECT COUNT(*) AS n FROM (SELECT invitee_id m FROM kg_invites WHERE inviter_id = ? UNION SELECT member_id FROM kg_referrals WHERE referrer_id = ?) x', [$uid, $uid])['n'] ?? 0); // 가입 초대와 코드 추천을 합쳐 한 사람으로
        $used = $this->db->one('SELECT 1 FROM kg_invites WHERE invitee_id = ?', [$uid]) ?? $this->db->one('SELECT 1 FROM kg_referrals WHERE member_id = ? AND slot = 1', [$uid]);
        return ['code' => $this->code($uid), 'invited' => $n, 'max' => $this->inviteMax(), 'points' => $this->invitePoints(), 'redeemed' => (bool) $used, 'open' => $this->canInvite($uid)];
    }

    public function redeem(string $uid, mixed $code): array
    {
        $code = is_string($code) ? strtoupper(trim($code)) : '';
        if (!preg_match('/^[A-Z2-9]{8}$/', $code)) throw ApiError::badRequest('BAD_CODE', '초대 코드 8자리를 확인해 주세요');
        $acc = $this->db->one('SELECT kind FROM kg_accounts WHERE user_id = ?', [$uid]);
        // 까까바 앱 회원이거나 톡 계정으로 가입한 회원만(손님 쿠키만으로는 못 넣는다)
        if (!$this->canInvite($uid)) throw ApiError::conflict('LINK_FIRST', '지금은 까까바 앱 회원만 초대 코드를 넣을 수 있어요');
        // 가입한 지 30일 안에만(오래된 회원끼리 코드를 주고받지 못하게)
        if (!$this->db->one('SELECT 1 FROM kg_accounts WHERE user_id = ? AND created_at > UTC_TIMESTAMP(3) - INTERVAL 30 DAY', [$uid])) throw ApiError::conflict('TOO_LATE', '초대 코드는 가입하고 30일 안에만 넣을 수 있어요');
        $from = $this->db->one('SELECT user_id FROM kg_invite_codes WHERE code = ?', [$code]);
        if (!$from) throw ApiError::notFound('없는 초대 코드예요');
        $inviter = $from['user_id'];
        if ($inviter === $uid) throw ApiError::badRequest('SELF_INVITE', '내 코드는 넣을 수 없어요');
        if ($this->returning($uid)) throw ApiError::conflict('RETURNING', '다시 가입한 계정은 초대 포인트를 받을 수 없어요');
        return $this->db->tx(function () use ($uid, $inviter) {
            // 두 지갑을 늘 같은 순서로 잠근다(서로 기다리다 막히지 않게). 잠근 뒤에 서로 초대를 확인해야 동시에 넣어도 한쪽만 된다
            $pair = [$uid, $inviter]; sort($pair, SORT_STRING); foreach ($pair as $w) $this->ledger->lockWallet($w);
            // 추천인 1:2와 같은 규칙: 서로 추천(두 표 모두)과 나보다 늦게 가입한 추천인을 막고, 1번 자리가 이미 찼으면(코드로 먼저 붙였으면) 두 번 받지 않게
            Referrals::guard($this->db, $uid, $inviter);
            if ($this->db->one('SELECT 1 FROM kg_referrals WHERE member_id = ? AND slot = 1', [$uid])) throw ApiError::conflict('ALREADY_REDEEMED', '초대 코드는 한 번만 넣을 수 있어요');
            Referrals::limits($this->db, $this->cfg, $inviter, $this->db->nowMs()); // 코드로 붙인 추천(link)과 같은 한도, 두 표를 합쳐 센다
            if ($this->db->run('INSERT IGNORE INTO kg_invites (invitee_id, inviter_id) VALUES (?, ?)', [$uid, $inviter])->rowCount() === 0) throw ApiError::conflict('ALREADY_REDEEMED', '초대 코드는 한 번만 넣을 수 있어요');
            Referrals::recordFirst($this->db, $uid, $inviter); // 스위치와 상관없이 1번 자리로 적는다
            $this->ledger->credit($inviter, $this->invitePoints(), '친구 초대 보상', "invite:$uid");
            $got = $this->ledger->credit($uid, $this->invitePoints(), '초대받은 친구 보상', 'invited:1');
            return ['ok' => true, 'credited' => $got, 'balance' => $this->balance($uid)];
        });
    }

    // ───────── 매장 단골 스탬프 (하루 1개, 10개 모으면 포인트) ─────────
    public function stamps(string $uid): array
    {
        $rows = $this->db->all('SELECT store_id, stamps, rewards FROM kg_stamps WHERE user_id = ? ORDER BY updated_at DESC', [$uid]);
        return ['goal' => $this->rule('stampGoal'), 'points' => $this->rule('stampPoints'), 'stampedToday' => $this->claimed($uid, 'stamp', $this->day()),
            'stores' => array_map(fn ($r) => ['storeId' => $r['store_id'], 'stamps' => (int) $r['stamps'], 'rewards' => (int) $r['rewards']], $rows)];
    }

    public function stamp(string $uid, string $store, mixed $code = null): array
    {
        if (!in_array($store, ($this->storeIds)(), true)) throw ApiError::notFound('없는 매장이에요');
        if (!($this->stampQr)($store, $code)) throw new ApiError(403, 'STAMP_QR', '매장에 있는 QR을 새로 찍어 주세요. QR은 5분마다 바뀌어요');
        $day = $this->day();
        $res = $this->db->tx(function () use ($uid, $store, $day) {
            $this->ledger->lockWallet($uid);
            if (!$this->once($uid, 'stamp', $day)) throw ApiError::conflict('ALREADY_STAMPED', '스탬프는 하루에 1개만 찍을 수 있어요');
            $this->db->run('INSERT IGNORE INTO kg_stamps (user_id, store_id) VALUES (?, ?)', [$uid, $store]);
            $r = $this->db->one('SELECT stamps, rewards FROM kg_stamps WHERE user_id = ? AND store_id = ? FOR UPDATE', [$uid, $store]);
            $s = (int) $r['stamps'] + 1; $rw = (int) $r['rewards']; $got = 0;
            if ($s >= $this->rule('stampGoal')) { $rw++; $s -= $this->rule('stampGoal'); $got = $this->ledger->credit($uid, $this->rule('stampPoints'), '단골 스탬프', "stamp:$store:$rw"); }
            $this->db->run('UPDATE kg_stamps SET stamps = ?, rewards = ? WHERE user_id = ? AND store_id = ?', [$s, $rw, $uid, $store]);
            return ['storeId' => $store, 'stamps' => $s, 'rewards' => $rw, 'credited' => $got];
        });
        return $res + ['balance' => $this->balance($uid)];
    }

    // ───────── 건강 미션 (기록은 기기에만, 서버는 "오늘 3개 이상 했다"만 받음) ─────────
    public function claimHealth(string $uid, mixed $done): array
    {
        if (!is_int($done) || $done < $this->rule('healthMin') || $done > 10) throw ApiError::conflict('NOT_DONE', '건강 체크를 ' . $this->rule('healthMin') . '개 이상 하면 받을 수 있어요');
        $day = $this->day();
        return $this->db->tx(function () use ($uid, $day) {
            $this->ledger->lockWallet($uid);
            if (!$this->once($uid, 'health', $day)) throw ApiError::conflict('ALREADY_CLAIMED', '오늘 건강 미션 보상은 이미 받았어요');
            $got = $this->ledger->credit($uid, $this->rule('healthPoints'), '건강 미션', "health:$day");
            return ['claimed' => true, 'credited' => $got, 'balance' => $this->balance($uid)];
        });
    }
}
