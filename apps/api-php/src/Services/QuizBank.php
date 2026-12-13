<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 상식 퀴즈 (30분야, 4지선다). 문제는 kg_quiz_questions(SQL 0010), 분야 이름은 data/quiz.json.
 * 정답은 서버에만 있고, 보기 순서는 판마다 섞는다. 맞힌 문제마다 포인트, 판이 끝나면 분야별 통계를 쌓는다.
 */
final class QuizBank
{
    public string $metaPath = '';

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    private function c(string $k): int { return (int) $this->cfg->get("quizBank.$k"); }

    /** @return array<string,array{id:string,name:string,icon:string}> */
    private function cats(): array
    {
        static $cache = null;
        if ($cache === null) {
            $j = $this->metaPath !== '' && is_file($this->metaPath) ? json_decode((string) file_get_contents($this->metaPath), true) : null;
            $cache = [];
            foreach ((array) ($j['categories'] ?? []) as $c) $cache[$c['id']] = ['id' => $c['id'], 'name' => $c['name'], 'icon' => $c['icon']];
        }
        return $cache;
    }

    public function categories(string $userId): array
    {
        $counts = [];
        foreach ($this->db->all('SELECT category, COUNT(*) n FROM kg_quiz_questions WHERE active = 1 GROUP BY category') as $r) $counts[$r['category']] = (int) $r['n'];
        $mine = [];
        foreach ($this->db->all('SELECT category, answered, correct, best FROM kg_quiz_stats WHERE user_id = ?', [$userId]) as $r) $mine[$r['category']] = ['answered' => (int) $r['answered'], 'correct' => (int) $r['correct'], 'best' => (int) $r['best']];
        $day = Db::kstDay($this->db->nowMs());
        $out = [];
        foreach ($this->cats() as $id => $c) {
            if (($counts[$id] ?? 0) < 4) continue;
            $out[] = $c + ['count' => $counts[$id], 'my' => $mine[$id] ?? ['answered' => 0, 'correct' => 0, 'best' => 0]];
        }
        return ['categories' => $out, 'questionsPerRun' => $this->c('questions'), 'pointsPerCorrect' => $this->c('pointsPerCorrect'),
            'todayRuns' => $this->ledger->counter($userId, $day, 'quiz_runs'), 'dailyRuns' => $this->c('dailyRuns')];
    }

    public function start(string $userId, mixed $category): array
    {
        if (!is_string($category) || !isset($this->cats()[$category])) throw ApiError::badRequest('BAD_CATEGORY', '없는 분야예요');
        $n = $this->c('questions');
        // 번호만 색인(ix_cat)으로 섞어 고른 뒤 본문을 가져온다: 큰 분야(수천 문제)에서도 본문 정렬 없이 빠름
        $ids = array_map('intval', array_column($this->db->all('SELECT id FROM kg_quiz_questions WHERE category = ? AND active = 1 ORDER BY RAND() LIMIT ' . (int) $n, [$category]), 'id'));
        $qs = $ids ? $this->db->all('SELECT id, question, answer, wrong1, wrong2, wrong3, media FROM kg_quiz_questions WHERE id IN (' . implode(',', $ids) . ')') : [];
        shuffle($qs);
        if (count($qs) < 4) throw ApiError::conflict('QUIZ_EMPTY', '이 분야는 아직 문제가 모자라요');
        $day = Db::kstDay($this->db->nowMs());
        $id = Game::uuid();
        $items = []; $view = [];
        foreach ($qs as $i => $q) {
            $order = [0, 1, 2, 3]; shuffle($order);
            $opts = [$q['answer'], $q['wrong1'], $q['wrong2'], $q['wrong3']];
            $items[] = ['q' => (int) $q['id'], 'ans' => array_search(0, $order, true), 'pick' => null];
            $view[] = ['n' => $i, 'q' => $q['question'], 'choices' => array_map(fn ($k) => $opts[$k], $order)] + ($q['media'] ?? null ? ['media' => $q['media']] : []);
        }
        $this->db->tx(function () use ($userId, $id, $category, $items, $day) {
            $this->ledger->lockWallet($userId);
            $this->ledger->bump($userId, $day, 'quiz_runs');
            $this->db->run('INSERT INTO kg_quiz_runs (id, user_id, category, items) VALUES (?, ?, ?, ?)', [$id, $userId, $category, json_encode($items)]);
        });
        $runs = $this->ledger->counter($userId, $day, 'quiz_runs');
        return ['id' => $id, 'category' => $this->cats()[$category], 'questions' => $view, 'rewarded' => $runs <= $this->c('dailyRuns'), 'pointsPerCorrect' => $this->c('pointsPerCorrect')];
    }

    public function answer(string $userId, string $runId, array $body): array
    {
        $n = $body['n'] ?? null; $choice = $body['choice'] ?? null;
        if (!is_int($n) || !is_int($choice) || $choice < 0 || $choice > 3) throw ApiError::badRequest('BAD_ANSWER', '답을 다시 골라 주세요');
        return $this->db->tx(function () use ($userId, $runId, $n, $choice) {
            $run = $this->db->one('SELECT * FROM kg_quiz_runs WHERE id = ? AND user_id = ? FOR UPDATE', [$runId, $userId]);
            if (!$run) throw ApiError::notFound('없는 퀴즈예요');
            $items = json_decode($run['items'], true);
            if (!isset($items[$n])) throw ApiError::badRequest('BAD_ANSWER', '없는 문제예요');
            if ($items[$n]['pick'] !== null) throw ApiError::conflict('ALREADY_ANSWERED', '이미 답한 문제예요');
            $items[$n]['pick'] = $choice;
            $ok = $choice === $items[$n]['ans'];
            $answered = (int) $run['answered'] + 1; $correct = (int) $run['correct'] + ($ok ? 1 : 0);
            $done = $answered >= count($items);
            $this->db->run('UPDATE kg_quiz_runs SET items = ?, answered = ?, correct = ?, finished_at = IF(?, UTC_TIMESTAMP(3), NULL) WHERE id = ?', [json_encode($items), $answered, $correct, $done ? 1 : 0, $runId]);
            $credited = 0;
            $day = Db::kstDay($this->db->nowMs());
            if ($ok && $this->ledger->counter($userId, $day, 'quiz_runs') <= $this->c('dailyRuns')) {
                $credited = $this->ledger->credit($userId, $this->c('pointsPerCorrect'), '상식 퀴즈 정답', "quiz:$runId:$n");
            }
            $stats = null;
            if ($done) {
                $this->db->run('INSERT INTO kg_quiz_stats (user_id, category, answered, correct, best) VALUES (?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE answered = answered + VALUES(answered), correct = correct + VALUES(correct), best = GREATEST(best, VALUES(best))',
                    [$userId, $run['category'], $answered, $correct, $correct]);
                $s = $this->db->one('SELECT answered, correct, best FROM kg_quiz_stats WHERE user_id = ? AND category = ?', [$userId, $run['category']]);
                $earned = (int) ($this->db->one("SELECT COALESCE(SUM(amount),0) s FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE ?", [$userId, "quiz:$runId:%"])['s'] ?? 0);
                $stats = ['score' => $correct, 'total' => count($items), 'earned' => $earned,
                    'category' => ['answered' => (int) $s['answered'], 'correct' => (int) $s['correct'], 'best' => (int) $s['best']]];
            }
            return ['correct' => $ok, 'answer' => $items[$n]['ans'], 'credited' => $credited, 'answered' => $answered, 'score' => $correct, 'done' => $done, 'result' => $stats];
        });
    }

    public const REPORT_REASONS = ['wrong_answer', 'two_answers', 'typo', 'photo', 'other'];

    /** 문제 신고. 답한 문제만 신고할 수 있고, 같은 사람의 같은 문제 신고는 한 번만 센다. */
    public function report(string $userId, string $runId, array $body): array
    {
        $n = $body['n'] ?? null; $reason = $body['reason'] ?? null;
        if (!is_int($n) || !in_array($reason, self::REPORT_REASONS, true)) throw ApiError::badRequest('BAD_REPORT', '신고 이유를 골라 주세요');
        $run = $this->db->one('SELECT items FROM kg_quiz_runs WHERE id = ? AND user_id = ?', [$runId, $userId]);
        if (!$run) throw ApiError::notFound('없는 퀴즈예요');
        $item = json_decode($run['items'], true)[$n] ?? null;
        if (!$item) throw ApiError::badRequest('BAD_REPORT', '없는 문제예요');
        if ($item['pick'] === null) throw ApiError::conflict('NOT_ANSWERED', '답을 고른 뒤에 신고할 수 있어요');
        $qid = (int) $item['q'];
        $day = Db::kstDay($this->db->nowMs());
        return $this->db->tx(function () use ($userId, $qid, $reason, $day) {
            $this->ledger->lockWallet($userId);
            if ($this->ledger->counter($userId, $day, 'quiz_reports') >= $this->c('dailyReports')) throw ApiError::conflict('REPORT_LIMIT', '오늘은 신고를 더 할 수 없어요');
            $new = $this->db->run('INSERT IGNORE INTO kg_quiz_reports (question_id, user_id, reason) VALUES (?, ?, ?)', [$qid, $userId, $reason])->rowCount() > 0;
            if ($new) $this->ledger->bump($userId, $day, 'quiz_reports');
            $cnt = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_quiz_reports WHERE question_id = ?', [$qid])['n'] ?? 0);
            if ($cnt >= $this->c('autoHideReports')) $this->db->run('UPDATE kg_quiz_questions SET active = 0 WHERE id = ? AND active = 1', [$qid]);
            return ['ok' => true, 'duplicate' => !$new];
        });
    }
}
