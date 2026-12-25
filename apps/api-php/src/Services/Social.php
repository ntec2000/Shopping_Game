<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;
use Kkb\{Config, Db};
use Kkb\Ledger;

/**
 * 프로필·등급·씨앗 꾸미기·포인트 선물.
 * - 등급: 지금까지 모은 포인트(합치기·받은 선물 제외)로 정한다.
 * - 꾸미기: 포인트(도토리처럼)로 사서 프로필에 붙인다. 산 포인트는 차감되고 포인트 현황에 "아이템 구매"로 나온다.
 * - 포인트 선물: 연결된 회원끼리만, 1회·하루·한 달 한도, 가입 7일 이후. 받은 선물은 등급에 넣지 않는다.
 */
final class Social
{
    /** [최소 모은 포인트, 이름, 그림] */
    public const GRADES = [['새싹', '🌱'], ['떡잎', '🌿'], ['꽃봉오리', '🌷'], ['꽃', '🌸'], ['열매', '🍎'], ['큰나무', '🌳']];
    public const THEMES = ['plain', 'mint', 'sky', 'peach', 'night', 'forest'];
    public const AVATARS = ['🙂', '😎', '🐻', '🐰', '🦊', '🐱', '🐶', '🐼', '🐯', '🦄', '🐸', '🐧'];
    /** 꾸미기: id => [이름, 그림]. 값은 관리자 설정 decor */
    public const DECOR = [
        'flower' => ['꽃 화분', '🪴'], 'star' => ['반짝 별', '⭐'], 'cake' => ['조각 케이크', '🍰'], 'music' => ['음표', '🎵'],
        'cat' => ['고양이 인형', '🐈'], 'balloon' => ['풍선', '🎈'], 'crown' => ['왕관', '👑'], 'rainbow' => ['무지개', '🌈'],
        'castle' => ['성', '🏰'], 'rocket' => ['로켓', '🚀'],
    ];

    public function __construct(private readonly Db $db, private readonly Ledger $ledger, private readonly ?Config $cfg = null) {}
    private function rule(string $k): int { return ($this->cfg ?? Config::defaults())->rule($k); }

    private function decor(string $id): int { return (int) ($this->cfg ?? Config::defaults())->get("decor.$id"); }

    public static function grade(int $earned, ?Config $cfg = null): array
    {
        $at = [0] + ($cfg ?? Config::defaults())->get('grade'); $n = 0;
        foreach ($at as $i => $need) if ($earned >= $need) $n = max($n, $i);
        [$name, $emoji] = self::GRADES[$n]; $next = self::GRADES[$n + 1] ?? null;
        return ['name' => $name, 'emoji' => $emoji, 'earned' => $earned, 'next' => $next ? ['name' => $next[0], 'emoji' => $next[1], 'at' => (int) $at[$n + 1]] : null];
    }

    private function earned(string $uid): int
    {
        return (int) ($this->db->one("SELECT COALESCE(SUM(amount),0) s FROM kg_reward_ledger WHERE user_id = ? AND amount > 0 AND source_key NOT LIKE 'merge:%' AND source_key NOT LIKE 'pgift:%'", [$uid])['s'] ?? 0);
    }

    private function view(string $uid, bool $mine): array
    {
        $p = $this->db->one('SELECT bio, avatar, theme, shown FROM kg_profiles WHERE user_id = ?', [$uid]) ?? [];
        $w = $this->db->one('SELECT nickname FROM kg_reward_wallets WHERE user_id = ?', [$uid]);
        $acc = $this->db->one('SELECT created_at FROM kg_accounts WHERE user_id = ?', [$uid]);
        $earned = $this->earned($uid);
        $shown = array_values(array_filter(explode(',', (string) ($p['shown'] ?? '')), fn ($x) => isset(self::DECOR[$x])));
        $out = ['nickname' => $w['nickname'] ?? null, 'bio' => $p['bio'] ?? null, 'avatar' => $p['avatar'] ?? '🙂', 'theme' => $p['theme'] ?? 'plain',
            'shown' => array_map(fn ($id) => ['id' => $id, 'name' => self::DECOR[$id][0], 'emoji' => self::DECOR[$id][1]], $shown),
            'grade' => self::grade($earned, $this->cfg), 'since' => $acc ? substr((string) $acc['created_at'], 0, 7) : null];
        if (!$mine) { unset($out['grade']['earned']); return $out; }
        $owned = array_column($this->db->all('SELECT item_id FROM kg_profile_items WHERE user_id = ?', [$uid]), 'item_id');
        $bal = (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance'] ?? 0);
        return $out + ['points' => $bal, 'owned' => $owned, 'verified' => $this->verified($uid),
            'catalog' => ['themes' => self::THEMES, 'avatars' => self::AVATARS,
                'decor' => array_map(fn ($id, $d) => ['id' => $id, 'name' => $d[0], 'emoji' => $d[1], 'points' => $this->decor($id)], array_keys(self::DECOR), self::DECOR)],
            'giftRules' => ['min' => $this->rule('giftMin'), 'max' => $this->rule('giftMax'), 'day' => $this->rule('giftDay'), 'month' => $this->rule('giftMonth'), 'receiveDay' => $this->rule('giftReceiveDay'), 'ageDays' => $this->rule('giftAgeDays')]];
    }

    public function me(string $uid): array { return $this->view($uid, true); }

    public function byNick(mixed $nick): array
    {
        $nick = is_string($nick) ? trim($nick) : '';
        $w = $nick === '' ? null : $this->db->one('SELECT user_id FROM kg_reward_wallets WHERE nickname = ?', [$nick]);
        if (!$w) throw ApiError::notFound('없는 닉네임이에요');
        return $this->view($w['user_id'], false);
    }

    public function update(string $uid, array $b): array
    {
        $bio = isset($b['bio']) ? trim(preg_replace('/[\x00-\x1F\x7F\x{200B}-\x{200F}\x{202A}-\x{202E}]/u', '', (string) $b['bio']) ?? '') : null;
        if ($bio !== null && mb_strlen($bio) > 60) throw ApiError::badRequest('BIO_TOO_LONG', '소개는 60자까지 쓸 수 있어요');
        if ($bio !== null && preg_match('#https?://|www\.|\.(com|net|kr|io|me)\b|open\.kakao#iu', $bio)) throw ApiError::badRequest('NO_LINKS', '소개에는 링크를 넣을 수 없어요');
        $avatar = $b['avatar'] ?? null;
        if ($avatar !== null && !in_array($avatar, self::AVATARS, true)) throw ApiError::badRequest('BAD_AVATAR', '고를 수 없는 그림이에요');
        $theme = $b['theme'] ?? null;
        if ($theme !== null && !in_array($theme, self::THEMES, true)) throw ApiError::badRequest('BAD_THEME', '고를 수 없는 배경이에요');
        $shown = null;
        if (isset($b['shown'])) {
            if (!is_array($b['shown'])) throw ApiError::badRequest('BAD_SHOWN', '꾸미기 목록이 올바르지 않아요');
            $owned = array_column($this->db->all('SELECT item_id FROM kg_profile_items WHERE user_id = ?', [$uid]), 'item_id');
            $list = array_values(array_unique(array_filter($b['shown'], 'is_string')));
            if (count($list) > 6 || array_diff($list, $owned)) throw ApiError::badRequest('BAD_SHOWN', '가진 꾸미기를 6개까지 붙일 수 있어요');
            $shown = implode(',', $list);
        }
        $this->db->run('INSERT INTO kg_profiles (user_id, bio, avatar, theme, shown) VALUES (?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE bio = COALESCE(?, bio), avatar = COALESCE(?, avatar), theme = COALESCE(?, theme), shown = COALESCE(?, shown)',
            [$uid, $bio ?: null, $avatar, $theme ?? 'plain', $shown ?? '', $bio === null ? null : $bio, $avatar, $theme, $shown]);
        if ($bio === '') $this->db->run('UPDATE kg_profiles SET bio = NULL WHERE user_id = ?', [$uid]);
        return $this->me($uid);
    }

    public function buyDecor(string $uid, string $item): array
    {
        $d = self::DECOR[$item] ?? throw ApiError::notFound('없는 꾸미기예요'); $price = $this->decor($item);
        $this->db->tx(function () use ($uid, $item, $d, $price) {
            $this->ledger->lockWallet($uid); // 같은 사람의 동시 구매를 한 줄로
            if ($this->db->one('SELECT 1 FROM kg_profile_items WHERE user_id = ? AND item_id = ?', [$uid, $item])) throw ApiError::conflict('ALREADY_OWNED', '이미 가진 꾸미기예요');
            $this->ledger->credit($uid, -$price, "꾸미기 구매: {$d[0]}", "decor:$item"); // 포인트가 모자라면 INSUFFICIENT_POINTS
            $this->db->run('INSERT INTO kg_profile_items (user_id, item_id, points) VALUES (?, ?, ?)', [$uid, $item, $price]);
        });
        return $this->me($uid);
    }

    public function verified(string $uid): bool
    {
        return ($this->db->one('SELECT kind FROM kg_accounts WHERE user_id = ?', [$uid])['kind'] ?? '') === 'KAKKABA'
            || $this->db->one('SELECT 1 FROM kg_matrix_accounts WHERE user_id = ?', [$uid]) !== null;
    }

    private function sum(string $col, string $uid, int $sinceMs): int
    {
        $since = Db::msToDt($sinceMs);
        $gifts = (int) $this->db->one("SELECT COALESCE(SUM(amount),0) s FROM kg_gifts WHERE $col = ? AND created_at >= ?", [$uid, $since])['s'];
        $sql = $col === 'from_user'
            ? 'SELECT COALESCE(SUM(amount),0) s FROM kg_envelopes WHERE from_user = ? AND created_at >= ?'
            : 'SELECT COALESCE(SUM(amount),0) s FROM kg_envelope_opens WHERE user_id = ? AND created_at >= ?';
        if ($col === 'from_user') { // 이모티콘 선물도 같은 한도에 넣는다. 받는 쪽은 포인트가 늘지 않아 세지 않는다
            try { $gifts += (int) $this->db->one('SELECT COALESCE(SUM(points),0) s FROM kg_emoticons WHERE from_user = ? AND created_at >= ?', [$uid, $since])['s']; }
            catch (\PDOException $e) { if ((int) ($e->errorInfo[1] ?? 0) !== 1146) throw $e; }
        }
        try { return $gifts + (int) $this->db->one($sql, [$uid, $since])['s']; }
        catch (\PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) !== 1146) throw $e;
            return $gifts;
        }
    }

    public function requireSender(string $uid, int $now): void
    {
        if (!$this->verified($uid)) throw ApiError::conflict('VERIFY_FIRST', '회원 연결을 해야 보낼 수 있어요');
        $created = Db::dtToMs($this->db->one('SELECT created_at FROM kg_accounts WHERE user_id = ?', [$uid])['created_at'] ?? null) ?? $now;
        if ($now - $created < $this->rule('giftAgeDays') * 86_400_000) throw ApiError::conflict('TOO_NEW', '가입하고 ' . $this->rule('giftAgeDays') . '일이 지나면 보낼 수 있어요');
    }

    /** 선물과 봉투 모두 지갑을 잠근 뒤 같은 한도를 검사한다. 환불로 송신 한도를 되살리지 않는다. */
    public function checkSendLimits(string $uid, int $amount, int $now): void
    {
        $day = strtotime(Db::kstDay($now) . ' 00:00:00 UTC') * 1000 - 9 * 3_600_000;
        $month = strtotime(substr(Db::kstDay($now), 0, 7) . '-01 00:00:00 UTC') * 1000 - 9 * 3_600_000;
        if ($this->sum('from_user', $uid, $day) + $amount > $this->rule('giftDay')) throw ApiError::conflict('GIFT_DAY_LIMIT', '오늘 보낼 수 있는 선물을 다 썼어요');
        if ($this->sum('from_user', $uid, $month) + $amount > $this->rule('giftMonth')) throw ApiError::conflict('GIFT_MONTH_LIMIT', '이번 달 보낼 수 있는 선물을 다 썼어요');
    }

    public function checkReceiveLimit(string $uid, int $amount, int $now): void
    {
        $day = strtotime(Db::kstDay($now) . ' 00:00:00 UTC') * 1000 - 9 * 3_600_000;
        if ($this->sum('to_user', $uid, $day) + $amount > $this->rule('giftReceiveDay')) throw ApiError::conflict('RECEIVE_LIMIT', '오늘 받을 수 있는 선물을 넘어요');
    }

    public function gift(string $uid, array $b): array
    {
        $amount = filter_var($b['amount'] ?? null, FILTER_VALIDATE_INT);
        $nick = is_string($b['to'] ?? null) ? trim($b['to']) : '';
        $memo = is_string($b['memo'] ?? null) ? mb_substr(trim(preg_replace('/[\x00-\x1F\x7F]/u', '', $b['memo']) ?? ''), 0, 40) : '';
        if ($amount === false || $amount < $this->rule('giftMin') || $amount > $this->rule('giftMax') || $amount % 100 !== 0)
            throw ApiError::badRequest('BAD_AMOUNT', sprintf('한 번에 %s~%sP, 100P 단위로 보낼 수 있어요', number_format($this->rule('giftMin')), number_format($this->rule('giftMax'))));
        if (!$this->verified($uid)) throw ApiError::conflict('VERIFY_FIRST', '까까바 앱이나 까까바톡 회원으로 연결해야 선물할 수 있어요');
        $to = $nick === '' ? null : $this->db->one('SELECT user_id FROM kg_reward_wallets WHERE nickname = ?', [$nick]);
        if (!$to) throw ApiError::notFound('받는 사람 닉네임을 찾지 못했어요');
        $to = $to['user_id'];
        if ($to === $uid) throw ApiError::badRequest('SELF_GIFT', '나에게는 보낼 수 없어요');
        if (!$this->verified($to)) throw ApiError::conflict('RECEIVER_NOT_VERIFIED', '받는 사람도 회원 연결을 해야 받을 수 있어요');
        $now = $this->db->nowMs();
        $created = Db::dtToMs((string) ($this->db->one('SELECT created_at FROM kg_accounts WHERE user_id = ?', [$uid])['created_at'] ?? Db::msToDt($now)));
        if ($now - $created < $this->rule('giftAgeDays') * 86_400_000) throw ApiError::conflict('TOO_NEW', '가입하고 ' . $this->rule('giftAgeDays') . '일이 지나면 선물할 수 있어요');
        $dayStart = strtotime(Db::kstDay($now) . ' 00:00:00 UTC') * 1000 - 9 * 3_600_000;
        $id = bin2hex(random_bytes(16));
        $transfer = function () use ($uid, $to, $amount, $memo, $id, $nick) {
            foreach ($uid < $to ? [$uid, $to] : [$to, $uid] as $u) $this->ledger->lockWallet($u); // 송수신 지갑을 잠가 봉투와 한도를 공유한다
            $now = $this->db->nowMs();
            $this->checkSendLimits($uid, $amount, $now);
            $this->checkReceiveLimit($to, $amount, $now);
            $me = $this->db->one('SELECT nickname FROM kg_reward_wallets WHERE user_id = ?', [$uid])['nickname'] ?? '회원';
            $this->ledger->credit($uid, -$amount, "선물 보냄: $nick", "pgift:out:$id");
            $this->ledger->credit($to, $amount, "선물 받음: $me", "pgift:in:$id");
            $this->db->run('INSERT INTO kg_gifts (id, from_user, to_user, amount, memo) VALUES (?, ?, ?, ?, ?)', [$id, $uid, $to, $amount, $memo ?: null]);
        };
        if ($this->db->pdo->inTransaction()) $transfer(); else $this->db->tx($transfer);
        return ['id' => $id, 'to' => $nick, 'amount' => $amount, 'balance' => (int) $this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance'],
            'sentToday' => $this->sum('from_user', $uid, $dayStart)];
    }

    public function gifts(string $uid): array
    {
        $rows = $this->db->all('SELECT g.id, g.from_user, g.amount, g.memo, g.created_at, wf.nickname fn, wt.nickname tn FROM kg_gifts g
            LEFT JOIN kg_reward_wallets wf ON wf.user_id = g.from_user LEFT JOIN kg_reward_wallets wt ON wt.user_id = g.to_user
            WHERE g.from_user = ? OR g.to_user = ? ORDER BY g.created_at DESC LIMIT 50', [$uid, $uid]);
        return array_map(fn ($r) => ['id' => $r['id'], 'dir' => $r['from_user'] === $uid ? 'out' : 'in', 'who' => ($r['from_user'] === $uid ? $r['tn'] : $r['fn']) ?? '회원',
            'amount' => (int) $r['amount'], 'memo' => $r['memo'], 'at' => Db::iso(Db::dtToMs($r['created_at']))], $rows);
    }
}
