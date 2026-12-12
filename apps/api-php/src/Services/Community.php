<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 동네 커뮤니티 (기능 스위치 community, 기본 꺼짐). 게시판 4개, 동네는 직접 고름(위치 정보 안 씀).
 * 등업: 출석 3일 + 댓글 3개 뒤 글쓰기. 전화·계좌번호 모양은 자동 가림. 신고 3건 = 30일 임시조치(관리자 확인).
 * 매장 홍보 글은 금지(매장 소식은 매장 화면으로).
 */
final class Community
{
    public const BOARDS = ['ask' => '동네 질문', 'food' => '맛집·매장 추천', 'daily' => '일상', 'share' => '분실·나눔'];
    public const AREAS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
    public const NEED_DAYS = 3, NEED_COMMENTS = 3, POSTS_PER_DAY = 5, COMMENTS_PER_DAY = 30;

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    private function now(): int { return $this->db->nowMs(); }
    private function visible(): string { return '(deleted = 0 AND (hidden_until IS NULL OR hidden_until < ?))'; }

    public function me(string $uid): array
    {
        $days = (int) ($this->db->one("SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'attendance:%'", [$uid])['n'] ?? 0);
        $cm = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_comments WHERE user_id = ? AND deleted = 0', [$uid])['n'] ?? 0);
        return ['name' => Extras::mask($uid), 'days' => $days, 'comments' => $cm, 'canPost' => $days >= self::NEED_DAYS && $cm >= self::NEED_COMMENTS,
            'need' => ['days' => self::NEED_DAYS, 'comments' => self::NEED_COMMENTS], 'boards' => self::BOARDS, 'areas' => self::AREAS];
    }

    public function list(string $uid, array $q): array
    {
        $area = in_array($q['area'] ?? '', self::AREAS, true) ? $q['area'] : self::AREAS[0];
        $board = isset(self::BOARDS[$q['board'] ?? '']) ? $q['board'] : null;
        $before = ctype_digit((string) ($q['before'] ?? '')) ? (int) $q['before'] : PHP_INT_MAX;
        $now = Db::msToDt($this->now());
        $rows = $this->db->all('SELECT id, board, user_id, body, comments, created_at FROM kg_posts WHERE area = ?' . ($board ? ' AND board = ?' : '') . ' AND id < ? AND ' . $this->visible() . ' ORDER BY id DESC LIMIT 20',
            $board ? [$area, $board, $before, $now] : [$area, $before, $now]);
        return ['area' => $area, 'board' => $board, 'me' => $this->me($uid), 'posts' => array_map(fn ($r) => $this->view($r, $uid), $rows)];
    }
    private function view(array $r, string $uid): array
    {
        return ['id' => (int) $r['id'], 'board' => $r['board'], 'name' => Extras::mask($r['user_id']), 'mine' => $r['user_id'] === $uid, 'body' => $r['body'],
            'comments' => (int) ($r['comments'] ?? 0), 'at' => Db::iso(Db::dtToMs($r['created_at']))];
    }
    public function post(string $uid, int $id): array
    {
        $now = Db::msToDt($this->now());
        $p = $this->db->one('SELECT * FROM kg_posts WHERE id = ? AND ' . $this->visible(), [$id, $now]);
        if (!$p) throw ApiError::notFound('없거나 가려진 글이에요');
        $cs = $this->db->all('SELECT id, user_id, body, created_at FROM kg_comments WHERE post_id = ? AND ' . $this->visible() . ' ORDER BY id LIMIT 200', [$id, $now]);
        return $this->view($p, $uid) + ['area' => $p['area'], 'list' => array_map(fn ($c) => $this->view($c, $uid), $cs)];
    }
    private function today(string $table, string $uid): int
    {
        return (int) ($this->db->one("SELECT COUNT(*) n FROM $table WHERE user_id = ? AND created_at >= ?", [$uid, Db::msToDt($this->now() - 86_400_000)])['n'] ?? 0);
    }
    private static function body(mixed $v, int $max): string
    {
        $t = (string) Market::clean($v, $max, '내용');
        if (preg_match('/(https?:\/\/|www\.|open\.kakao|카톡\s*아이디|텔레그램)/iu', $t)) throw ApiError::badRequest('NO_LINKS', '링크·메신저 아이디는 쓸 수 없어요 (홍보·사기 방지)');
        return Market::maskPrivate($t);
    }
    public function write(string $uid, array $b): array
    {
        $me = $this->me($uid);
        if (!$me['canPost']) throw ApiError::conflict('NEED_LEVEL', sprintf('출석 %d일과 댓글 %d개를 채우면 글을 쓸 수 있어요 (지금 %d일·%d개)', self::NEED_DAYS, self::NEED_COMMENTS, $me['days'], $me['comments']));
        if ($this->today('kg_posts', $uid) >= self::POSTS_PER_DAY) throw ApiError::conflict('POST_LIMIT', '글은 하루 5개까지예요');
        $area = $b['area'] ?? null; $board = $b['board'] ?? null;
        if (!in_array($area, self::AREAS, true) || !isset(self::BOARDS[$board])) throw ApiError::badRequest('BAD_BOARD', '동네와 게시판을 골라 주세요');
        $this->db->run('INSERT INTO kg_posts (area, board, user_id, body) VALUES (?, ?, ?, ?)', [$area, $board, $uid, self::body($b['body'] ?? null, 500)]);
        return $this->post($uid, (int) $this->db->one('SELECT LAST_INSERT_ID() i')['i']);
    }
    public function comment(string $uid, int $id, mixed $text): array
    {
        if ($this->today('kg_comments', $uid) >= self::COMMENTS_PER_DAY) throw ApiError::conflict('COMMENT_LIMIT', '댓글은 하루 30개까지예요');
        $body = self::body($text, 200);
        $this->post($uid, $id); // 보이는 글인지 확인
        $this->db->run('INSERT INTO kg_comments (post_id, user_id, body) VALUES (?, ?, ?)', [$id, $uid, $body]);
        $this->db->run('UPDATE kg_posts SET comments = comments + 1 WHERE id = ?', [$id]);
        return $this->post($uid, $id);
    }
    public function delete(string $uid, string $kind, int $id): array
    {
        $table = $kind === 'comment' ? 'kg_comments' : 'kg_posts';
        $n = $this->db->run("UPDATE $table SET deleted = 1 WHERE id = ? AND user_id = ?", [$id, $uid])->rowCount();
        if (!$n) throw ApiError::notFound('지울 수 있는 글이 아니에요');
        return ['ok' => true];
    }
}
