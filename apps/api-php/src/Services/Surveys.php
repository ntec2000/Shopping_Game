<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 앱 전체 설문: 주소를 받은 회원이 이름 없이 한 사람 한 번 답한다. 규칙은 오픈 투표(OpenPolls)와 같다.
 * - 답에는 회원 번호 대신 설문마다 다른 salt로 만든 값만 적고, 끝나면 salt를 지운다. 만든 사람도 누구의 답인지 볼 수 없다.
 * - 안내에 동의한 답만 받는다. 개인정보를 묻는 질문은 만들 수 없고, 글 답의 전화번호·주민등록번호·이메일은 가린다.
 * - 글로 쓴 답은 만든 사람에게만 준다. 고른 답은 모아서 센 수만 준다.
 */
final class Surveys
{
    public const ASKS = 20, OPTIONS = 10, DAYS = 30;
    /** 앱의 club3.ts PRIVATE와 같은 규칙 */
    private const PRIVATE = '/주민\s*(등록)?\s*번호|비밀\s*번호|계좌\s*번호|카드\s*번호|여권\s*번호|(전화|핸드폰|휴대폰|휴대\s*전화|연락처)\s*(번호)?.{0,6}(적|알려|남겨|입력|써)|(집|상세)\s*주소/u';

    public function __construct(private Db $db, private ?Config $cfg = null) {}
    private function rule(string $k): int { return ($this->cfg ?? Config::defaults())->rule($k); }

    public function create(string $uid, array $b): array
    {
        $title = self::clean($b['title'] ?? '', 40); $note = self::clean($b['note'] ?? '', 200); $days = $b['days'] ?? 7; $asks = self::questions($b['questions'] ?? null);
        if ($title === '') throw ApiError::badRequest('SURVEY_TITLE', '설문 제목을 적어 주세요');
        if (!is_int($days) || $days < 1 || $days > self::DAYS) throw ApiError::badRequest('SURVEY_DAYS', '기간은 1일부터 30일까지예요');
        $all = "$title $note"; foreach ($asks as $q) $all .= ' ' . $q['q'] . ' ' . implode(' ', [...$q['options'], ...($q['ends'] ?? [])]);
        if (preg_match('#https?:|www\.#i', $all)) throw ApiError::badRequest('SURVEY_LINK', '설문에는 인터넷 주소를 넣을 수 없어요');
        if (preg_match(self::PRIVATE, $all)) throw ApiError::badRequest('SURVEY_PRIVATE', '전화번호나 주소 같은 개인정보는 물을 수 없어요');
        return $this->db->tx(function () use ($uid, $title, $note, $asks, $days) {
            $this->db->one('SELECT 1 FROM kg_accounts WHERE user_id=? FOR UPDATE', [$uid]); // 함께 눌러도 하루 한도를 넘지 않게
            if ((int) $this->db->one('SELECT COUNT(*) n FROM kg_surveys WHERE user_id=? AND created_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY', [$uid])['n'] >= $this->rule('surveysDay')) throw ApiError::conflict('SURVEY_MANY', '하루에 ' . $this->rule('surveysDay') . '개까지 만들 수 있어요');
            $id = bin2hex(random_bytes(6));
            $this->db->run('INSERT INTO kg_surveys(id,user_id,title,note,questions,salt,ends_at,created_at) VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3) + INTERVAL ? DAY,UTC_TIMESTAMP(3))', [$id, $uid, $title, $note, json_encode($asks, JSON_UNESCAPED_UNICODE), bin2hex(random_bytes(16)), $days]);
            return $this->view($uid, $id);
        });
    }

    /** @return list<array{id:string,title:string,ended:bool,total:int}> 내가 만든 설문 */
    public function mine(string $uid): array
    {
        return array_map(fn ($r) => ['id' => $r['id'], 'title' => $r['title'], 'ended' => (bool) (int) $r['ended'], 'total' => (int) $r['total']],
            $this->db->all('SELECT s.id, s.title, s.ends_at <= UTC_TIMESTAMP(3) ended, (SELECT COUNT(*) FROM kg_survey_answers a WHERE a.survey_id=s.id) total FROM kg_surveys s WHERE s.user_id=? ORDER BY s.created_at DESC LIMIT 50', [$uid]));
    }

    /** 결과는 답한 사람과 만든 사람에게, 끝난 뒤에는 주소를 아는 회원에게 준다 */
    public function view(string $uid, string $id): array
    {
        $s = $this->row($id); $ended = (bool) (int) $s['ended']; $asks = json_decode($s['questions'], true); $own = $s['user_id'] === $uid; $mine = null;
        if ($ended && $s['salt'] !== '') $this->db->run("UPDATE kg_surveys SET salt='' WHERE id=? AND ends_at <= UTC_TIMESTAMP(3)", [$id]);
        if (!$ended && ($a = $this->db->one('SELECT answers FROM kg_survey_answers WHERE survey_id=? AND voter=?', [$id, self::voter($s['salt'], $uid)]))) $mine = json_decode($a['answers'], true);
        // 답 순서로 누가 언제 답했는지 짐작하지 못하게 무작위 값(voter) 순서로 읽는다
        $all = $ended || $own || $mine !== null ? array_map(fn ($a) => json_decode($a['answers'], true), $this->db->all('SELECT answers FROM kg_survey_answers WHERE survey_id=? ORDER BY voter', [$id])) : null;
        $total = $all === null ? (int) $this->db->one('SELECT COUNT(*) n FROM kg_survey_answers WHERE survey_id=?', [$id])['n'] : count($all);
        return ['id' => $id, 'title' => $s['title'], 'note' => $s['note'], 'questions' => $asks, 'endsAt' => (int) $s['ends'] * 1000, 'ended' => $ended, 'own' => $own, 'mine' => $mine, 'total' => $total, 'rows' => $all === null ? null : self::tally($asks, $all, $own)];
    }

    /** 끝나기 전에는 다시 답해 고칠 수 있다 */
    public function answer(string $uid, string $id, array $b): array
    {
        if (($b['agree'] ?? null) !== true) throw ApiError::badRequest('SURVEY_AGREE', '안내를 읽고 동의해 주세요');
        $this->db->tx(function () use ($uid, $id, $b) {
            $s = $this->row($id, true); if ((int) $s['ended'] || $s['salt'] === '') throw ApiError::conflict('SURVEY_ENDED', '끝난 설문이에요');
            $said = self::said(json_decode($s['questions'], true), $b['answers'] ?? null); $voter = self::voter($s['salt'], $uid);
            if (!$this->db->one('SELECT 1 FROM kg_survey_answers WHERE survey_id=? AND voter=?', [$id, $voter]) && (int) $this->db->one('SELECT COUNT(*) n FROM kg_survey_answers WHERE survey_id=?', [$id])['n'] >= $this->rule('surveyPeople')) throw ApiError::conflict('SURVEY_FULL', '답할 수 있는 인원이 다 찼어요');
            $this->db->run('INSERT INTO kg_survey_answers(survey_id,voter,answers) VALUES(?,?,?) ON DUPLICATE KEY UPDATE answers=VALUES(answers)', [$id, $voter, json_encode($said, JSON_UNESCAPED_UNICODE)]);
        });
        return $this->view($uid, $id);
    }

    public function close(string $uid, string $id): array
    {
        $this->owned($uid, $id); $this->db->run("UPDATE kg_surveys SET ends_at=LEAST(ends_at,UTC_TIMESTAMP(3)), salt='' WHERE id=?", [$id]);
        return $this->view($uid, $id);
    }
    /** 만든 사람이 지우기. 답도 함께 지운다 */
    public function remove(string $uid, string $id): array
    {
        $this->owned($uid, $id); $this->db->tx(fn () => self::drop($this->db, 'id=?', [$id]));
        return ['ok' => true];
    }
    /** 탈퇴한 회원이 만든 설문과 답 */
    public static function wipe(Db $db, string $uid): void { self::drop($db, 'user_id=?', [$uid]); }
    /** 끝난 지 90일이 지난 설문 정리 (새벽 작업) */
    public static function tidy(Db $db): void { $db->run("UPDATE kg_surveys SET salt='' WHERE salt<>'' AND ends_at <= UTC_TIMESTAMP(3)"); self::drop($db, 'ends_at < UTC_TIMESTAMP(3) - INTERVAL 90 DAY', []); }

    /* ── 앱 안 설문 카드: 관리자가 고른 설문 ── */
    public const SPOTS = ['home', 'mall', 'game'];
    /** 이 자리에서 아직 답하지 않은 가장 새 설문 하나 */
    public function now(string $uid, mixed $at): array
    {
        if (!in_array($at, self::SPOTS, true)) throw ApiError::badRequest('INVALID_REQUEST', '보일 자리를 확인하세요');
        foreach ($this->db->all('SELECT s.id, s.title, s.questions, s.salt FROM kg_survey_spots p JOIN kg_surveys s ON s.id=p.survey_id WHERE p.spot=? AND p.starts_at <= UTC_TIMESTAMP(3) AND p.ends_at > UTC_TIMESTAMP(3) AND s.ends_at > UTC_TIMESTAMP(3) AND s.salt<>\'\' ORDER BY p.starts_at DESC, s.id LIMIT 10', [$at]) as $s)
            if (!$this->db->one('SELECT 1 FROM kg_survey_answers WHERE survey_id=? AND voter=?', [$s['id'], self::voter($s['salt'], $uid)])) return ['survey' => ['id' => $s['id'], 'title' => $s['title'], 'asks' => count(json_decode($s['questions'], true))]];
        return ['survey' => null];
    }
    public function spots(): array
    {
        return ['items' => array_map(fn ($r) => ['spot' => $r['spot'], 'surveyId' => $r['survey_id'], 'title' => $r['title'], 'startsAt' => (int) $r['a'] * 1000, 'endsAt' => (int) $r['b'] * 1000, 'live' => (bool) (int) $r['live'], 'total' => (int) $r['total']],
            $this->db->all("SELECT p.spot, p.survey_id, s.title, TIMESTAMPDIFF(SECOND,'1970-01-01',p.starts_at) a, TIMESTAMPDIFF(SECOND,'1970-01-01',LEAST(p.ends_at, s.ends_at)) b, p.starts_at <= UTC_TIMESTAMP(3) AND LEAST(p.ends_at, s.ends_at) > UTC_TIMESTAMP(3) live,
                (SELECT COUNT(*) FROM kg_survey_answers a WHERE a.survey_id=s.id) total FROM kg_survey_spots p JOIN kg_surveys s ON s.id=p.survey_id ORDER BY p.starts_at DESC LIMIT 100"))];
    }
    /** 때는 1970년부터 센 밀리초 */
    public function setSpot(array $b): array
    {
        [$spot, $id, $from, $to] = [$b['spot'] ?? null, $b['surveyId'] ?? null, $b['startsAt'] ?? null, $b['endsAt'] ?? null];
        if (!in_array($spot, self::SPOTS, true) || !is_string($id) || !is_int($from) || !is_int($to) || $from < 0 || $to <= $from || $to - $from > self::DAYS * 86_400_000 || $to > 4_000_000_000_000) throw ApiError::badRequest('INVALID_REQUEST', '자리와 기간을 확인하세요');
        if ((int) $this->row($id)['ended']) throw ApiError::conflict('SURVEY_ENDED', '끝난 설문이에요');
        $this->db->run('REPLACE INTO kg_survey_spots(spot,survey_id,starts_at,ends_at) VALUES(?,?,?,?)', [$spot, $id, Db::msToDt($from), Db::msToDt($to)]);
        return ['spot' => $spot, 'surveyId' => $id];
    }
    public function removeSpot(array $b): array
    {
        if (!in_array($b['spot'] ?? null, self::SPOTS, true) || !is_string($b['surveyId'] ?? null)) throw ApiError::badRequest('INVALID_REQUEST', '자리와 설문을 확인하세요');
        $this->db->run('DELETE FROM kg_survey_spots WHERE spot=? AND survey_id=?', [$b['spot'], $b['surveyId']]);
        return ['spot' => $b['spot'], 'surveyId' => $b['surveyId']];
    }

    /** @return list<array{q:string,options:list<string>,kind?:string,ends?:list<string>,opt?:bool}> */
    private static function questions(mixed $v): array
    {
        if (!is_array($v) || !$v || count($v) > self::ASKS) throw ApiError::badRequest('SURVEY_ASKS', '질문은 1개부터 20개까지 넣어 주세요');
        $out = []; foreach (array_values($v) as $x) $out[] = self::question($x, $out);
        return $out;
    }
    /** @param list<array> $before 앞에 있는 질문 */
    private static function question(mixed $x, array $before): array
    {
            $x = is_array($x) ? $x : []; $q = self::clean($x['q'] ?? '', 100); $kind = $x['kind'] ?? null; $raw = is_array($x['options'] ?? null) ? array_values($x['options']) : [];
            if ($q === '' || ($kind !== null && !in_array($kind, ['multi', 'star', 'scale'], true)) || count($raw) > self::OPTIONS) throw ApiError::badRequest('SURVEY_ASKS', '질문을 빠짐없이 적어 주세요');
            $opts = match ($kind) { 'star' => self::upTo(5), 'scale' => self::upTo(count($raw) === 7 ? 7 : 5), default => array_values(array_unique(array_filter(array_map(fn ($o) => self::clean($o, 40), $raw), fn ($o) => $o !== ''))) };
            if (count($opts) === 1 || ($kind === 'multi' && !$opts) || array_filter($opts, fn ($o) => str_contains($o, ' / '))) throw ApiError::badRequest('SURVEY_ASKS', '보기는 서로 다르게 2개 이상 넣어 주세요');
            $ends = $kind === 'scale' && is_array($x['ends'] ?? null) ? [self::clean($x['ends'][0] ?? '', 20), self::clean($x['ends'][1] ?? '', 20)] : ['', ''];
            return ['q' => $q, 'options' => $opts] + ($kind !== null ? ['kind' => $kind] : []) + ($ends !== ['', ''] ? ['ends' => $ends] : []) + (($x['opt'] ?? null) === true ? ['opt' => true] : []) + (isset($x['when']) ? ['when' => self::when($x['when'], $before)] : []);
    }
    /** 앞 질문에서 is 가운데 하나를 고른 사람에게만 묻기 */
    private static function when(mixed $w, array $before): array
    {
        $at = is_array($w) ? $w['q'] ?? null : null; $opts = is_int($at) ? $before[$at]['options'] ?? [] : [];
        $is = is_array($w['is'] ?? null) ? array_values(array_unique(array_filter($w['is'], 'is_string'))) : [];
        if (!$opts || !$is || array_diff($is, $opts)) throw ApiError::badRequest('SURVEY_WHEN', '조건은 앞에 있는 질문의 보기에서 골라 주세요');
        return ['q' => $at, 'is' => $is];
    }
    /** 묻지 않은 질문의 답은 비운다. 앱의 onlyAsked와 같은 규칙 @return array{0:list<string>,1:list<bool>} */
    private static function onlyAsked(array $asks, array $said): array
    {
        $on = [];
        foreach ($asks as $i => $q) {
            $w = $q['when'] ?? null; $a = $w && is_string($said[$w['q']] ?? '') ? $said[$w['q']] ?? '' : '';
            $on[$i] = !$w || $on[$w['q']] && array_intersect(($asks[$w['q']]['kind'] ?? '') === 'multi' ? explode(' / ', $a) : [$a], $w['is']);
            $said[$i] = $on[$i] ? $said[$i] ?? '' : '';
        }
        return [$said, $on];
    }
    /** 질문에 맞는 답만 받는다. 없는 보기는 거절하고, 글은 줄여서 개인정보를 가린다 */
    private static function said(array $asks, mixed $v): array
    {
        [$v, $on] = self::onlyAsked($asks, is_array($v) ? array_values($v) : []); $bad = fn () => ApiError::badRequest('SURVEY_ANSWER', '질문에 맞게 답해 주세요');
        return array_map(function ($q, $i) use ($v, $on, $bad) {
            if (!$on[$i]) return '';
            $a = $v[$i] ?? ''; if (!is_string($a) || mb_strlen($a) > 500) throw $bad();
            if (!$q['options']) $a = self::hide(self::clean($a, 200));
            elseif ($a !== '' && ($q['kind'] ?? '') === 'multi') { $p = array_values(array_intersect($q['options'], explode(' / ', $a))); if (count($p) !== count(explode(' / ', $a))) throw $bad(); $a = implode(' / ', $p); }
            elseif ($a !== '' && !in_array($a, $q['options'], true)) throw $bad();
            if ($a === '' && !($q['opt'] ?? false)) throw ApiError::badRequest('SURVEY_MUST', '꼭 답해야 하는 질문이 남았어요');
            return $a;
        }, $asks, array_keys($asks));
    }
    /** 앱의 tallyAsks와 같은 모양 */
    private static function tally(array $asks, array $all, bool $own): array
    {
        return array_map(function ($q, $i) use ($all, $own) {
            $said = array_values(array_filter(array_map(fn ($a) => (string) ($a[$i] ?? ''), $all), fn ($a) => $a !== '')); $kind = $q['kind'] ?? ''; $num = $kind === 'star' || $kind === 'scale';
            $n = array_count_values($kind === 'multi' ? array_merge(...array_map(fn ($a) => explode(' / ', $a), $said ?: [''])) : $said);
            return ['q' => $q['q'], 'texts' => $q['options'] || !$own ? [] : $said, 'counts' => array_map(fn ($o) => ['text' => (string) $o, 'n' => $n[$o] ?? 0], $q['options']), 'n' => count($said)]
                + ($kind !== '' ? ['kind' => $kind] : []) + (isset($q['ends']) ? ['ends' => $q['ends']] : []) + (isset($q['when']) ? ['when' => $q['when']] : []) + ($num ? ['mean' => $said ? array_sum(array_map('intval', $said)) / count($said) : 0] : []);
        }, $asks, array_keys($asks));
    }

    private static function drop(Db $db, string $where, array $a): void
    {
        $db->run("DELETE a FROM kg_survey_answers a JOIN kg_surveys s ON s.id=a.survey_id WHERE s.$where", $a); $db->run("DELETE p FROM kg_survey_spots p JOIN kg_surveys s ON s.id=p.survey_id WHERE s.$where", $a); $db->run("DELETE FROM kg_surveys WHERE $where", $a);
    }
    private function row(string $id, bool $lock = false): array
    {
        $r = preg_match('/^[0-9a-f]{12}$/D', $id) ? $this->db->one('SELECT *, ends_at <= UTC_TIMESTAMP(3) ended, TIMESTAMPDIFF(SECOND,\'1970-01-01\',ends_at) ends FROM kg_surveys WHERE id=?' . ($lock ? ' FOR UPDATE' : ''), [$id]) : null;
        if (!$r) throw ApiError::notFound('없거나 지운 설문이에요'); return $r;
    }
    private function owned(string $uid, string $id): void { if ($this->row($id)['user_id'] !== $uid) throw ApiError::notFound('없거나 지운 설문이에요'); }
    private static function voter(string $salt, string $uid): string { return substr(hash_hmac('sha256', $uid, $salt), 0, 32); }
    /** @return list<string> */
    private static function upTo(int $n): array { return array_map('strval', range(1, $n)); }
    private static function clean(mixed $v, int $n): string { return is_string($v) ? mb_substr(trim(preg_replace('/[\p{Cc}\p{Cf}\s]+/u', ' ', $v) ?? ''), 0, $n) : ''; }
    private static function hide(string $s): string { return preg_replace(['/\d{6}\s*-\s*[1-8]\d{6}/', '/0\d{1,2}[-. ]?\d{3,4}[-. ]?\d{4}/', '/[\w.+-]+@[\w-]+\.[\w.]+/', '/\d(?:[- ]?\d){9,}/'], '***', $s) ?? ''; }
}
