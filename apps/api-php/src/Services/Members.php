<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Ledger;
use Kkb\Http\ApiError;

/**
 * 관리자 회원 관리(앱 관리자 화면). 관리자 여부는 Mall::admin(admins.json)으로 서버에서 확인한다.
 * - 총괄 관리자(owner): 모두. 부관리자(admins): 보기·메모·이용 정지. 포인트 고치기·CSV는 총괄만.
 * - 부관리자는 총괄 관리자를 정지하지 못한다.
 * - 톡 대화 내용·비밀번호는 이 서버에 없고, 보여 주지도 않는다. 전화번호·이메일도 이 서버에 저장하지 않는다.
 * - 보기와 바꾸기는 모두 kg_admin_audit(ip_hash='members')에 남긴다(지우거나 고치는 코드가 없다).
 */
final class Members
{
    public const PAGE = 50;
    private const FILTERS = ['', 'new', 'inactive', 'reported', 'suspended', 'seller', 'admin'];
    private const SORTS = ['join' => 'a.created_at DESC', 'last' => 'a.last_seen_at IS NULL, a.last_seen_at DESC', 'points' => 'balance DESC', 'name' => 'name ASC'];
    private const MX = '(SELECT MIN(matrix_user_id) FROM kg_matrix_accounts x WHERE x.user_id = a.user_id)';
    private const ACTIVE_BAN = "EXISTS (SELECT 1 FROM kg_sanctions s WHERE s.user_id = a.user_id AND s.kind IN ('suspend','ban') AND s.lifted_at IS NULL AND (s.until_at IS NULL OR s.until_at > UTC_TIMESTAMP(3)))";

    public function __construct(private readonly Db $db, private readonly Mall $mall, private readonly Ledger $ledger) {}

    /** [내 톡 아이디, 총괄인지, 관리자 톡 아이디 목록] */
    private function who(string $uid, bool $ownerOnly = false): array
    {
        $me = $this->mall->admin($uid, $ownerOnly);
        $x = json_decode((string) @file_get_contents($this->mall->adminsFile), true) ?: [];
        return [$me, ($x['owner'] ?? null) === $me, array_values(array_filter([$x['owner'] ?? null, ...array_keys($x['admins'] ?? [])], 'is_string')), $x['owner'] ?? ''];
    }

    private function log(string $me, string $action, array $detail): void
    {
        $this->db->run("INSERT INTO kg_admin_audit (ip_hash, action, ok, detail) VALUES ('members', ?, 1, ?)", [$action, json_encode(['by' => $me] + $detail, JSON_UNESCAPED_UNICODE)]);
    }

    private static function reason(mixed $v): string
    {
        $r = is_string($v) ? trim(preg_replace('/\p{Cc}/u', '', $v) ?? '') : '';
        if (mb_strlen($r) < 2 || mb_strlen($r) > 60) throw ApiError::badRequest('BAD_REASON', '까닭을 2~60자로 적어 주세요');
        return $r;
    }

    public function list(string $uid, array $q): array
    {
        [$me, , $admins] = $this->who($uid);
        $filter = (string) ($q['filter'] ?? ''); $sort = (string) ($q['sort'] ?? 'join'); $page = max(1, min(10000, (int) ($q['page'] ?? 1)));
        if (!in_array($filter, self::FILTERS, true) || !isset(self::SORTS[$sort])) throw ApiError::badRequest('BAD_QUERY', '거르기와 정렬을 확인해 주세요');
        [$where, $args] = $this->where($filter, trim((string) ($q['q'] ?? '')), $admins);
        $total = (int) $this->db->one("SELECT COUNT(*) n FROM kg_accounts a LEFT JOIN kg_reward_wallets w ON w.user_id = a.user_id WHERE $where", $args)['n'];
        $rows = $this->db->all('SELECT a.user_id, a.kind, a.linked_member_id, a.created_at, a.last_seen_at, COALESCE(w.balance, 0) balance, COALESCE(w.nickname, \'\') name, p.avatar, ' . self::MX . ' mx, ' . self::ACTIVE_BAN . ' banned,
            EXISTS (SELECT 1 FROM kg_mall_shops s WHERE s.owner_id = a.user_id AND s.status = \'APPROVED\') seller
            FROM kg_accounts a LEFT JOIN kg_reward_wallets w ON w.user_id = a.user_id LEFT JOIN kg_profiles p ON p.user_id = a.user_id
            WHERE ' . $where . ' ORDER BY ' . self::SORTS[$sort] . ', a.user_id LIMIT ' . self::PAGE . ' OFFSET ' . (($page - 1) * self::PAGE), $args);
        $this->log($me, 'members.list', ['filter' => $filter, 'page' => $page]);
        return ['total' => $total, 'page' => $page, 'pageSize' => self::PAGE, 'rows' => array_map(fn ($r) => $this->row($r, $admins), $rows)];
    }

    /** 지금 보고 있는 거르기로 회원 고르기(여러 명 작업용). 톡 회원만 센다 */
    private function where(string $filter, string $text, array $admins): array
    {
        $w = ['a.token_version > 0', 'EXISTS (SELECT 1 FROM kg_matrix_accounts x WHERE x.user_id = a.user_id)']; $args = [];
        if ($text !== '') {
            $like = '%' . addcslashes(mb_substr($text, 0, 40), '%_\\') . '%';
            $w[] = '(w.nickname LIKE ? OR EXISTS (SELECT 1 FROM kg_matrix_accounts x WHERE x.user_id = a.user_id AND CAST(x.matrix_user_id AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci LIKE ?))'; array_push($args, $like, $like);
        }
        $w[] = match ($filter) {
            'new' => 'a.created_at >= UTC_TIMESTAMP(3) - INTERVAL 7 DAY',
            'inactive' => '(a.last_seen_at IS NULL OR a.last_seen_at < UTC_TIMESTAMP(3) - INTERVAL 30 DAY)',
            'reported' => "EXISTS (SELECT 1 FROM kg_community_reports r JOIN kg_matrix_accounts x ON CAST(x.matrix_user_id AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci = r.target_id WHERE x.user_id = a.user_id AND r.kind = 'user' AND r.status = 'open')",
            'suspended' => self::ACTIVE_BAN,
            'seller' => "EXISTS (SELECT 1 FROM kg_mall_shops s WHERE s.owner_id = a.user_id AND s.status = 'APPROVED')",
            'admin' => $admins ? 'EXISTS (SELECT 1 FROM kg_matrix_accounts x WHERE x.user_id = a.user_id AND x.matrix_user_id IN (' . implode(',', array_fill(0, count($admins), '?')) . '))' : '0',
            default => '1',
        };
        if ($filter === 'admin') array_push($args, ...$admins);
        return [implode(' AND ', $w), $args];
    }

    private function row(array $r, array $admins): array
    {
        return ['id' => $r['user_id'], 'talkId' => $r['mx'], 'name' => $r['name'] !== '' ? $r['name'] : '이름 없음', 'avatar' => $r['avatar'] ?? null,
            'joinedAt' => Db::dtToMs($r['created_at']), 'lastAt' => Db::dtToMs($r['last_seen_at']), 'method' => $r['linked_member_id'] ? '까까바 연결' : '톡 아이디',
            'points' => (int) $r['balance'], 'status' => (int) $r['banned'] ? 'suspended' : 'ok', 'admin' => in_array($r['mx'], $admins, true), 'seller' => (bool) (int) $r['seller']];
    }

    public function stats(string $uid): array
    {
        [$me] = $this->who($uid);
        $base = "FROM kg_accounts a WHERE a.token_version > 0 AND EXISTS (SELECT 1 FROM kg_matrix_accounts x WHERE x.user_id = a.user_id)";
        $n = fn (string $more) => (int) $this->db->one("SELECT COUNT(*) n $base $more")['n'];
        $today = Db::kstDay($this->db->nowMs()) . ' 00:00:00';
        $days = $this->db->all("SELECT DATE(a.created_at + INTERVAL 9 HOUR) d, COUNT(*) n $base AND a.created_at >= UTC_TIMESTAMP(3) - INTERVAL 30 DAY GROUP BY d ORDER BY d");
        $recent = $this->db->all('SELECT a.user_id, a.kind, a.linked_member_id, a.created_at, a.last_seen_at, COALESCE(w.balance, 0) balance, COALESCE(w.nickname, \'\') name, NULL avatar, ' . self::MX . " mx, 0 banned, 0 seller
            FROM kg_accounts a LEFT JOIN kg_reward_wallets w ON w.user_id = a.user_id WHERE a.token_version > 0 AND EXISTS (SELECT 1 FROM kg_matrix_accounts x WHERE x.user_id = a.user_id) ORDER BY a.created_at DESC LIMIT 10");
        $this->log($me, 'members.stats', []);
        return ['total' => $n(''), 'today' => (int) $this->db->one("SELECT COUNT(*) n $base AND a.created_at >= ? - INTERVAL 9 HOUR", [$today])['n'],
            'week' => $n('AND a.created_at >= UTC_TIMESTAMP(3) - INTERVAL 7 DAY'), 'month' => $n('AND a.created_at >= UTC_TIMESTAMP(3) - INTERVAL 30 DAY'),
            'byMethod' => ['톡 아이디' => $n('AND a.linked_member_id IS NULL'), '까까바 연결' => $n('AND a.linked_member_id IS NOT NULL')],
            'leaving' => Withdraw::reasons($this->db),
            'withdrawn' => (int) $this->db->one('SELECT COUNT(*) n FROM kg_accounts WHERE token_version = 0')['n'],
            'daily' => array_map(fn ($r) => ['day' => $r['d'], 'n' => (int) $r['n']], $days), 'recent' => array_map(fn ($r) => $this->row($r, []), $recent)];
    }

    private function account(string $id): array
    {
        if (str_starts_with($id, '@') && strlen($id) <= 255) $id = $this->db->one('SELECT user_id FROM kg_matrix_accounts WHERE matrix_user_id = ?', [$id])['user_id'] ?? throw ApiError::notFound('없는 회원이에요'); // 톡 아이디로 찾기
        if (!preg_match('/^[0-9a-f-]{36}$/', $id)) throw ApiError::badRequest('BAD_USER', '회원 번호를 확인해 주세요');
        $r = $this->db->one('SELECT a.user_id, a.kind, a.linked_member_id, a.created_at, a.last_seen_at, COALESCE(w.balance, 0) balance, COALESCE(w.nickname, \'\') name, p.avatar, p.bio, ' . self::MX . ' mx, ' . self::ACTIVE_BAN . " banned,
            EXISTS (SELECT 1 FROM kg_mall_shops s WHERE s.owner_id = a.user_id AND s.status = 'APPROVED') seller
            FROM kg_accounts a LEFT JOIN kg_reward_wallets w ON w.user_id = a.user_id LEFT JOIN kg_profiles p ON p.user_id = a.user_id WHERE a.user_id = ? AND a.token_version > 0", [$id]);
        if (!$r || !$r['mx']) throw ApiError::notFound('없는 회원이에요');
        return $r;
    }

    public function detail(string $uid, string $id): array
    {
        [$me, $owner, $admins] = $this->who($uid);
        $r = $this->account($id); $id = $r['user_id'];
        $this->log($me, 'members.view', ['user' => $id]);
        return ['member' => $this->row($r, $admins) + ['bio' => $r['bio'] ?? ''],
            'points' => array_map(fn ($x) => ['amount' => (int) $x['amount'], 'reason' => $x['reason'], 'at' => Db::dtToMs($x['created_at'])], $this->db->all('SELECT amount, reason, created_at FROM kg_reward_ledger WHERE user_id = ? ORDER BY id DESC LIMIT 30', [$id])),
            'shop' => $this->db->one('SELECT id, status, JSON_UNQUOTE(JSON_EXTRACT(data, \'$.name\')) name FROM kg_mall_shops WHERE owner_id = ? LIMIT 1', [$id]),
            'orders' => (int) $this->db->one('SELECT COUNT(*) n FROM kg_mall_orders WHERE user_id = ?', [$id])['n'],
            'reports' => (int) $this->db->one("SELECT COUNT(*) n FROM kg_community_reports WHERE kind = 'user' AND target_id = CAST(? AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci", [$r['mx']])['n'],
            'sanctions' => array_map(fn ($x) => ['id' => (int) $x['id'], 'kind' => $x['kind'], 'reason' => $x['reason'], 'at' => Db::dtToMs($x['created_at']), 'until' => Db::dtToMs($x['until_at']), 'lifted' => $x['lifted_at'] !== null],
                $this->db->all('SELECT id, kind, reason, created_at, until_at, lifted_at FROM kg_sanctions WHERE user_id = ? ORDER BY id DESC LIMIT 20', [$id])),
            'memo' => $this->db->one('SELECT memo FROM kg_member_notes WHERE user_id = ?', [$id])['memo'] ?? '',
            'can' => ['points' => $owner, 'csv' => $owner, 'suspend' => $owner || $r['mx'] !== ($this->who($uid)[3])]];
    }

    public function memo(string $uid, string $id, array $b): array
    {
        [$me] = $this->who($uid); $this->account($id);
        ContextCards::only($b, ['memo']);
        $memo = is_string($b['memo'] ?? null) ? trim($b['memo']) : null;
        if ($memo === null || mb_strlen($memo) > 1000) throw ApiError::badRequest('BAD_MEMO', '메모는 1000자까지예요');
        $this->db->run('INSERT INTO kg_member_notes (user_id, memo, updated_by) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE memo = VALUES(memo), updated_by = VALUES(updated_by), updated_at = UTC_TIMESTAMP(3)', [$id, $memo, $me]);
        $this->log($me, 'members.memo', ['user' => $id]);
        return ['ok' => true];
    }

    /** 포인트 더하기·빼기(총괄 관리자만, 까닭 필수). 가상 포인트만 다룬다 */
    public function points(string $uid, array $ids, mixed $amount, mixed $why): array
    {
        [$me] = $this->who($uid, true); $why = self::reason($why);
        if (!is_int($amount) || $amount === 0 || abs($amount) > 100_000) throw ApiError::badRequest('BAD_AMOUNT', '포인트는 0이 아닌 정수(±100,000 이내)로 적어 주세요');
        foreach ($ids as $id) $this->account($id);
        // 모두 되거나 하나도 안 된다. 기록도 같은 트랜잭션에 남긴다
        $done = $this->db->tx(function () use ($ids, $amount, $why, $me) {
            $n = 0; foreach ($ids as $id) $n += $this->ledger->credit($id, $amount, "관리자: $why", 'admin:' . Game::uuid()) !== 0 ? 1 : 0;
            $this->log($me, 'members.points', ['users' => $ids, 'amount' => $amount, 'reason' => $why, 'done' => $n]);
            return $n;
        });
        return ['ok' => true, 'done' => $done];
    }

    /** 이용 정지(days 0 = 풀 때까지)와 풀기. 부관리자는 총괄을 정지하지 못한다 */
    public function suspend(string $uid, array $ids, bool $on, mixed $why, mixed $days): array
    {
        [$me, $owner, , $ownerMx] = $this->who($uid); $why = self::reason($why);
        $mod = new ReportSanctions($this->db);
        foreach ($ids as $id) { // 먼저 모두 확인하고, 바꾸기는 한 트랜잭션에서
            $r = $this->account($id);
            if ($r['mx'] === $me) throw ApiError::badRequest('SELF', '나를 정지할 수는 없어요');
            if (!$owner && $r['mx'] === $ownerMx) throw new ApiError(403, 'NOT_OWNER', '총괄 관리자는 부관리자가 바꿀 수 없어요');
        }
        $done = $this->db->tx(function () use ($ids, $on, $why, $days, $mod, $me) {
            $n = 0;
            foreach ($ids as $id) {
                if ($on) { $mod->sanction($id, ['kind' => 'suspend', 'days' => $days, 'reason' => $why]); $n++; }
                else foreach ($this->db->all("SELECT id FROM kg_sanctions WHERE user_id = ? AND kind IN ('suspend','ban') AND lifted_at IS NULL", [$id]) as $s) { $mod->lift((int) $s['id'], []); $n++; }
            }
            $this->log($me, $on ? 'members.suspend' : 'members.unsuspend', ['users' => $ids, 'reason' => $why, 'days' => $days, 'done' => $n]);
            return $n;
        });
        return ['ok' => true, 'done' => $done];
    }

    /** 여러 명에게 한 번에: 고른 번호(100명까지) */
    public static function ids(mixed $v): array
    {
        if (!is_array($v) || !array_is_list($v) || !$v || count($v) > 100) throw ApiError::badRequest('BAD_USERS', '회원을 1~100명 골라 주세요');
        foreach ($v as $x) if (!is_string($x) || !preg_match('/^[0-9a-f-]{36}$/', $x)) throw ApiError::badRequest('BAD_USERS', '회원 번호를 확인해 주세요');
        return array_values(array_unique($v));
    }

    /** 표로 받기(총괄만). 전화번호·이메일은 없다. 받은 기록을 남긴다 */
    public function csv(string $uid, array $q): string
    {
        [$me, , $admins] = $this->who($uid, true);
        $filter = (string) ($q['filter'] ?? '');
        if (!in_array($filter, self::FILTERS, true)) throw ApiError::badRequest('BAD_QUERY', '거르기를 확인해 주세요');
        [$where, $args] = $this->where($filter, trim((string) ($q['q'] ?? '')), $admins);
        $rows = $this->db->all('SELECT a.user_id, a.kind, a.linked_member_id, a.created_at, a.last_seen_at, COALESCE(w.balance, 0) balance, COALESCE(w.nickname, \'\') name, NULL avatar, ' . self::MX . ' mx, ' . self::ACTIVE_BAN . " banned,
            EXISTS (SELECT 1 FROM kg_mall_shops s WHERE s.owner_id = a.user_id AND s.status = 'APPROVED') seller
            FROM kg_accounts a LEFT JOIN kg_reward_wallets w ON w.user_id = a.user_id WHERE $where ORDER BY a.created_at DESC LIMIT 20000", $args);
        $cell = fn ($v) => '"' . str_replace('"', '""', preg_replace('/^[=+\-@]/', "'$0", (string) $v)) . '"'; // 표 프로그램 수식 막기
        $out = "\u{FEFF}이름,톡 아이디,가입일,가입 방법,마지막 접속,포인트,상태,관리자,판매자\n";
        foreach ($rows as $r) { $x = $this->row($r, $admins); $out .= implode(',', array_map($cell, [$x['name'], $x['talkId'], $r['created_at'], $x['method'], $r['last_seen_at'] ?? '', $x['points'], $x['status'] === 'ok' ? '정상' : '정지', $x['admin'] ? 'Y' : '', $x['seller'] ? 'Y' : ''])) . "\n"; }
        $this->log($me, 'members.csv', ['filter' => $filter, 'rows' => count($rows)]);
        return $out;
    }
}
