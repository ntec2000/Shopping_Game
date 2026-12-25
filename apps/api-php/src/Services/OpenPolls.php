<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 오픈 투표: 주소를 받은 회원이 이름 없이 한 사람 한 표씩 고른다.
 * - 누가 무엇을 골랐는지는 만든 사람에게도 관리자 화면에도 보이지 않는다. 표에는 회원 번호 대신 투표마다 다른 salt로 만든 값만 적는다.
 * - 끝나면 salt를 지워 더 고칠 수 없고 누구의 표인지도 알 수 없다. 돈이나 포인트를 걸지 않는다.
 * - 결과는 고른 사람과 만든 사람, 끝난 뒤에는 주소를 아는 회원에게 보인다.
 */
final class OpenPolls
{
    public const OPTIONS = 10, DAYS = 30;

    public function __construct(private Db $db, private ?Config $cfg = null) {}
    private function rule(string $k): int { return ($this->cfg ?? Config::defaults())->rule($k); }

    public function create(string $uid, array $b): array
    {
        $title = self::clean($b['title'] ?? '', 40); $note = self::clean($b['note'] ?? '', 200); $days = $b['days'] ?? 7; $raw = is_array($b['options'] ?? null) ? array_slice(array_values($b['options']), 0, self::OPTIONS + 1) : [];
        $opts = array_values(array_unique(array_filter(array_map(fn ($o) => self::clean($o, 40), $raw), fn ($o) => $o !== '')));
        if ($title === '') throw ApiError::badRequest('POLL_TITLE', '투표 제목을 적어 주세요');
        if (count($opts) < 2 || count($opts) > self::OPTIONS) throw ApiError::badRequest('POLL_OPTIONS', '서로 다른 항목을 2개부터 10개까지 넣어 주세요');
        if (!is_int($days) || $days < 1 || $days > self::DAYS) throw ApiError::badRequest('POLL_DAYS', '기간은 1일부터 30일까지예요');
        if (preg_match('#https?:|www\.#i', "$title $note " . implode(' ', $opts))) throw ApiError::badRequest('POLL_LINK', '투표에는 인터넷 주소를 넣을 수 없어요');
        return $this->db->tx(function () use ($uid, $title, $note, $opts, $days) {
            $this->db->one('SELECT 1 FROM kg_accounts WHERE user_id=? FOR UPDATE', [$uid]); // 함께 눌러도 하루 한도를 넘지 않게
            if ((int) $this->db->one('SELECT COUNT(*) n FROM kg_open_polls WHERE user_id=? AND created_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY', [$uid])['n'] >= $this->rule('pollsDay')) throw ApiError::conflict('POLL_MANY', '하루에 ' . $this->rule('pollsDay') . '개까지 만들 수 있어요');
            $id = bin2hex(random_bytes(6));
            $this->db->run('INSERT INTO kg_open_polls(id,user_id,title,note,options,salt,ends_at,created_at) VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3) + INTERVAL ? DAY,UTC_TIMESTAMP(3))', [$id, $uid, $title, $note, json_encode($opts, JSON_UNESCAPED_UNICODE), bin2hex(random_bytes(16)), $days]);
            return $this->view($uid, $id);
        });
    }

    /** @return list<array{id:string,title:string,ended:bool,total:int}> 내가 만든 투표 */
    public function mine(string $uid): array
    {
        return array_map(fn ($r) => ['id' => $r['id'], 'title' => $r['title'], 'ended' => (bool) (int) $r['ended'], 'total' => (int) $r['total']],
            $this->db->all('SELECT p.id, p.title, p.ends_at <= UTC_TIMESTAMP(3) ended, (SELECT COUNT(*) FROM kg_open_poll_votes v WHERE v.poll_id=p.id) total FROM kg_open_polls p WHERE p.user_id=? ORDER BY p.created_at DESC LIMIT 50', [$uid]));
    }

    public function view(string $uid, string $id): array
    {
        $p = $this->row($id); $ended = (bool) (int) $p['ended']; $opts = json_decode($p['options'], true); $mine = null;
        if ($ended && $p['salt'] !== '') $this->db->run("UPDATE kg_open_polls SET salt='' WHERE id=? AND ends_at <= UTC_TIMESTAMP(3)", [$id]);
        if (!$ended) $mine = $this->db->one('SELECT pick FROM kg_open_poll_votes WHERE poll_id=? AND voter=?', [$id, self::voter($p['salt'], $uid)])['pick'] ?? null;
        $votes = array_fill(0, count($opts), 0);
        foreach ($this->db->all('SELECT pick, COUNT(*) n FROM kg_open_poll_votes WHERE poll_id=? GROUP BY pick', [$id]) as $v) if (isset($votes[(int) $v['pick']])) $votes[(int) $v['pick']] = (int) $v['n'];
        $own = $p['user_id'] === $uid; $show = $ended || $own || $mine !== null;
        return ['id' => $id, 'title' => $p['title'], 'note' => $p['note'], 'options' => $opts, 'endsAt' => (int) $p['ends'] * 1000, 'ended' => $ended, 'own' => $own, 'mine' => $mine === null ? null : (int) $mine, 'total' => array_sum($votes), 'votes' => $show ? $votes : null];
    }

    /** 한 사람 한 표. 끝나기 전에는 다시 골라 바꿀 수 있다 */
    public function vote(string $uid, string $id, mixed $pick): array
    {
        $this->db->tx(function () use ($uid, $id, $pick) {
            $p = $this->row($id, true); if ((int) $p['ended'] || $p['salt'] === '') throw ApiError::conflict('POLL_ENDED', '끝난 투표예요');
            if (!is_int($pick) || $pick < 0 || $pick >= count(json_decode($p['options'], true))) throw ApiError::badRequest('POLL_PICK', '항목을 하나 골라 주세요');
            $this->db->run('INSERT INTO kg_open_poll_votes(poll_id,voter,pick) VALUES(?,?,?) ON DUPLICATE KEY UPDATE pick=VALUES(pick)', [$id, self::voter($p['salt'], $uid), $pick]);
        });
        return $this->view($uid, $id);
    }

    /** 만든 사람이 끝내기 */
    public function close(string $uid, string $id): array
    {
        $this->owned($uid, $id); $this->db->run("UPDATE kg_open_polls SET ends_at=LEAST(ends_at,UTC_TIMESTAMP(3)), salt='' WHERE id=?", [$id]);
        return $this->view($uid, $id);
    }
    /** 만든 사람이 지우기. 표도 함께 지운다 */
    public function remove(string $uid, string $id): array
    {
        $this->owned($uid, $id); $this->db->tx(fn () => self::drop($this->db, 'id=?', [$id]));
        return ['ok' => true];
    }
    /** 탈퇴한 회원이 만든 투표와 표 */
    public static function wipe(Db $db, string $uid): void { self::drop($db, 'user_id=?', [$uid]); }
    /** 끝난 지 90일이 지난 투표 정리 (새벽 작업) */
    public static function tidy(Db $db): void { $db->run("UPDATE kg_open_polls SET salt='' WHERE salt<>'' AND ends_at <= UTC_TIMESTAMP(3)"); self::drop($db, 'ends_at < UTC_TIMESTAMP(3) - INTERVAL 90 DAY', []); }

    private static function drop(Db $db, string $where, array $a): void
    {
        $db->run("DELETE v FROM kg_open_poll_votes v JOIN kg_open_polls p ON p.id=v.poll_id WHERE p.$where", $a); $db->run("DELETE FROM kg_open_polls WHERE $where", $a);
    }
    private function row(string $id, bool $lock = false): array
    {
        $r = preg_match('/^[0-9a-f]{12}$/D', $id) ? $this->db->one('SELECT *, ends_at <= UTC_TIMESTAMP(3) ended, TIMESTAMPDIFF(SECOND,\'1970-01-01\',ends_at) ends FROM kg_open_polls WHERE id=?' . ($lock ? ' FOR UPDATE' : ''), [$id]) : null;
        if (!$r) throw ApiError::notFound('없거나 지운 투표예요'); return $r;
    }
    private function owned(string $uid, string $id): void { if ($this->row($id)['user_id'] !== $uid) throw ApiError::notFound('없거나 지운 투표예요'); }
    private static function voter(string $salt, string $uid): string { return substr(hash_hmac('sha256', $uid, $salt), 0, 32); }
    private static function clean(mixed $v, int $n): string { return is_string($v) ? mb_substr(trim(preg_replace('/[\p{Cc}\p{Cf}\s]+/u', ' ', $v) ?? ''), 0, $n) : ''; }
}
