<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 가상 매장 미니게임. 카드 배치·출현표는 서버가 CSPRNG로 만들고 DB에만 둔다.
 * - 카드 뒤집기: 카드 한 장씩 서버가 공개하고 짝을 판정한다. 모두 맞히면 쌍 수에 따른 포인트.
 * - 상품 격파 슈팅: 서버가 준 출현표에 대해 클라이언트가 명중 기록을 내면, 서버가 시간창·간격·경과 시간을 검증해 점수를 매긴다.
 * 보상은 게임 종류별로 하루 한도(KST)가 있고 원장 source_key로 중복 지급을 막는다.
 */
final class MiniGames
{
    private ?array $catalog = null;

    public function __construct(
        private readonly Db $db,
        private readonly Config $cfg,
        private readonly Ledger $ledger,
        private readonly string $catalogPath,
    ) {}

    public function stores(): array
    {
        $c = $this->catalog();
        return ['notice' => $c['notice'], 'stores' => $c['stores']];
    }

    public function status(string $userId): array
    {
        $day = Db::kstDay($this->db->nowMs());
        $get = fn (string $n) => (int) ($this->db->one('SELECT value FROM kg_daily_reward_counters WHERE user_id = ? AND kst_date = ? AND counter = ?', [$userId, $day, $n])['value'] ?? 0);
        $limit = (int) $this->cfg->get('mini.dailyRewardLimit');
        return [
            'memory' => ['rewardedToday' => $get('mini_memory'), 'dailyLimit' => $limit, 'rewards' => $this->memoryRewards()],
            'quiz' => ['rewardedToday' => $get('mini_quiz'), 'dailyLimit' => (int) $this->cfg->get('mini.quiz.dailyRewardLimit'), 'reward' => (int) $this->cfg->get('mini.quiz.reward'),
                'questions' => (int) $this->cfg->get('mini.quiz.questions'), 'passScore' => (int) $this->cfg->get('mini.quiz.passScore')],
            'shoot' => ['rewardedToday' => $get('mini_shoot'), 'dailyLimit' => $limit, 'tiers' => array_map(fn ($t) => ['hits' => $t[0], 'points' => $t[1]], $this->cfg->get('mini.shoot.tiers'))],
        ];
    }

    // ---------- 카드 뒤집기 ----------

    public function memoryStart(string $userId, mixed $storeId, mixed $pairs): array
    {
        $pairs = is_int($pairs) ? $pairs : (int) (is_string($pairs) && ctype_digit($pairs) ? $pairs : 0);
        if (!array_key_exists($pairs, $this->memoryRewards())) throw ApiError::badRequest('INVALID_PAIRS', '카드 수를 다시 골라 주세요');
        $store = $storeId === null || $storeId === '' ? null : $this->store($storeId);
        $pool = $this->allItems();
        $own = $store ? array_values(array_map(fn ($i) => $i['id'], $store['items'])) : [];
        $others = array_values(array_diff(array_keys($pool), $own));
        $picked = array_slice(self::shuffle($own), 0, $pairs);
        $picked = array_merge($picked, array_slice(self::shuffle($others), 0, $pairs - count($picked)));
        $layout = self::shuffle(array_merge($picked, $picked));
        return $this->db->tx(function () use ($userId, $store, $pairs, $layout) {
            $now = $this->db->nowMs();
            $this->db->run("UPDATE kg_minigame_sessions SET status = 'EXPIRED' WHERE user_id = ? AND kind = 'memory' AND status = 'ACTIVE'", [$userId]);
            $id = self::uuid();
            $state = ['pairs' => $pairs, 'layout' => $layout, 'matched' => [], 'open' => null, 'flips' => 0];
            $this->db->run("INSERT INTO kg_minigame_sessions (id, user_id, kind, store_id, state_json, started_at) VALUES (?, ?, 'memory', ?, ?, ?)",
                [$id, $userId, $store['id'] ?? null, json_encode($state), Db::msToDt($now)]);
            return ['id' => $id, 'pairs' => $pairs, 'cards' => count($layout), 'storeId' => $store['id'] ?? null,
                'timeLimitMs' => (int) $this->cfg->get('mini.memory.timeLimitMs'), 'startedAt' => Db::iso($now)];
        });
    }

    public function memoryFlip(string $userId, string $sessionId, mixed $index): array
    {
        return $this->db->tx(function () use ($userId, $sessionId, $index) {
            $s = $this->lockSession($userId, $sessionId, 'memory');
            $st = json_decode($s['state_json'], true);
            $now = $this->db->nowMs();
            $started = Db::dtToMs($s['started_at']);
            if ($now - $started > (int) $this->cfg->get('mini.memory.timeLimitMs')) {
                $this->db->run("UPDATE kg_minigame_sessions SET status = 'EXPIRED', finished_at = ? WHERE id = ?", [Db::msToDt($now), $sessionId]);
                throw ApiError::conflict('SESSION_EXPIRED', '시간이 지나 게임이 끝났어요');
            }
            if (!is_int($index) || $index < 0 || $index >= count($st['layout'])) throw ApiError::badRequest('INVALID_CARD', '없는 카드예요');
            if (in_array($index, $st['matched'], true) || $st['open'] === $index) throw ApiError::conflict('CARD_OPEN', '이미 열린 카드예요');
            $st['flips']++;
            $card = ['index' => $index, 'item' => $this->publicItem($st['layout'][$index])];
            $out = ['card' => $card, 'result' => 'first', 'other' => null];
            if ($st['open'] === null) {
                $st['open'] = $index;
            } else {
                $o = $st['open'];
                $st['open'] = null;
                $out['other'] = ['index' => $o, 'item' => $this->publicItem($st['layout'][$o])];
                if ($st['layout'][$o] === $st['layout'][$index]) {
                    $st['matched'][] = $o; $st['matched'][] = $index;
                    $out['result'] = 'match';
                } else {
                    $out['result'] = 'miss';
                }
            }
            $done = count($st['matched']) === count($st['layout']);
            $reward = 0; $limited = false;
            if ($done) {
                $tooFast = $now - $started < $st['pairs'] * (int) $this->cfg->get('mini.memory.minMsPerPair');
                [$reward, $limited] = $tooFast ? [0, false] : $this->pay($userId, 'mini_memory', $this->memoryRewards()[$st['pairs']], '카드 뒤집기 성공', $sessionId);
                $this->db->run("UPDATE kg_minigame_sessions SET status = 'DONE', finished_at = ?, reward = ?, state_json = ? WHERE id = ?", [Db::msToDt($now), $reward, json_encode($st), $sessionId]);
            } else {
                $this->db->run('UPDATE kg_minigame_sessions SET state_json = ? WHERE id = ?', [json_encode($st), $sessionId]);
            }
            return $out + ['matchedPairs' => intdiv(count($st['matched']), 2), 'flips' => $st['flips'], 'done' => $done,
                'reward' => $reward, 'limitReached' => $limited, 'elapsedMs' => $now - $started];
        });
    }

    // ---------- 가격 맞히기 퀴즈 ----------

    /** 문제마다 상품 1개와 가격 보기 4개. 정답 위치는 서버에만 있다. */
    public function quizStart(string $userId): array
    {
        $c = $this->cfg->get('mini.quiz');
        $ids = array_slice(self::shuffle(array_keys($this->allItems())), 0, (int) $c['questions']);
        $qs = []; $answers = [];
        foreach ($ids as $id) {
            $price = $this->allItems()[$id]['price'];
            $opts = [$price];
            foreach (self::shuffle([0.5, 0.7, 0.8, 1.25, 1.4, 1.8]) as $f) {
                $v = (int) max(500, round($price * $f / 500) * 500);
                if (!in_array($v, $opts, true)) $opts[] = $v;
                if (count($opts) === 4) break;
            }
            $opts = self::shuffle($opts);
            $answers[] = array_search($price, $opts, true);
            $i = $this->publicItem($id); unset($i['price']);
            $qs[] = ['item' => $i, 'choices' => $opts];
        }
        return $this->db->tx(function () use ($userId, $qs, $answers, $c) {
            $now = $this->db->nowMs();
            $this->db->run("UPDATE kg_minigame_sessions SET status = 'EXPIRED' WHERE user_id = ? AND kind = 'quiz' AND status = 'ACTIVE'", [$userId]);
            $id = self::uuid();
            $this->db->run("INSERT INTO kg_minigame_sessions (id, user_id, kind, state_json, started_at) VALUES (?, ?, 'quiz', ?, ?)",
                [$id, $userId, json_encode(['answers' => $answers, 'given' => []]), Db::msToDt($now)]);
            return ['id' => $id, 'questions' => $qs, 'passScore' => (int) $c['passScore'], 'timeLimitMs' => (int) $c['timeLimitMs'], 'startedAt' => Db::iso($now)];
        });
    }

    public function quizAnswer(string $userId, string $sessionId, mixed $q, mixed $choice): array
    {
        return $this->db->tx(function () use ($userId, $sessionId, $q, $choice) {
            $s = $this->lockSession($userId, $sessionId, 'quiz');
            $c = $this->cfg->get('mini.quiz');
            $st = json_decode($s['state_json'], true);
            $now = $this->db->nowMs();
            if ($now - Db::dtToMs($s['started_at']) > (int) $c['timeLimitMs']) {
                $this->db->run("UPDATE kg_minigame_sessions SET status = 'EXPIRED', finished_at = ? WHERE id = ?", [Db::msToDt($now), $sessionId]);
                throw ApiError::conflict('SESSION_EXPIRED', '시간이 지나 퀴즈가 끝났어요');
            }
            if ($q !== count($st['given'])) throw ApiError::conflict('WRONG_ORDER', '문제를 순서대로 풀어 주세요');
            if (!is_int($choice) || $choice < 0 || $choice > 3) throw ApiError::badRequest('INVALID_CHOICE', '보기를 다시 골라 주세요');
            $st['given'][] = $choice;
            $answer = $st['answers'][$q];
            $score = count(array_filter($st['given'], fn ($g, $i) => $g === $st['answers'][$i], ARRAY_FILTER_USE_BOTH));
            $done = count($st['given']) === count($st['answers']);
            $reward = 0; $limited = false;
            if ($done) {
                if ($score >= (int) $c['passScore']) {
                    $day = Db::kstDay($now);
                    $this->ledger->lockWallet($userId);
                    if ($this->ledger->counter($userId, $day, 'mini_quiz') >= (int) $c['dailyRewardLimit']) $limited = true;
                    else { $this->ledger->bump($userId, $day, 'mini_quiz'); $this->ledger->credit($userId, (int) $c['reward'], '가격 맞히기 퀴즈', "mini:$sessionId"); $reward = (int) $c['reward']; }
                }
                $this->db->run("UPDATE kg_minigame_sessions SET status = 'DONE', finished_at = ?, reward = ?, state_json = ? WHERE id = ?", [Db::msToDt($now), $reward, json_encode($st), $sessionId]);
            } else {
                $this->db->run('UPDATE kg_minigame_sessions SET state_json = ? WHERE id = ?', [json_encode($st), $sessionId]);
            }
            return ['correct' => $choice === $answer, 'answer' => $answer, 'score' => $score, 'done' => $done, 'reward' => $reward, 'limitReached' => $limited];
        });
    }

    // ---------- 상품 격파 슈팅 ----------

    public function shootStart(string $userId, mixed $storeId): array
    {
        $store = $this->store($storeId);
        $c = $this->cfg->get('mini.shoot');
        $n = (int) $c['targets']; $dur = (int) $c['durationMs']; $life = (int) $c['lifeMs'];
        $items = array_map(fn ($i) => $i['id'], $store['items']);
        $targets = [];
        $span = max(1, $dur - $life);
        for ($i = 0; $i < $n; $i++) {
            $targets[] = ['t' => $i, 'itemId' => $items[random_int(0, count($items) - 1)], 'spawnMs' => intdiv($span * $i, $n) + random_int(0, 250),
                'lane' => random_int(0, 4), 'lifeMs' => $life - random_int(0, 1200)];
        }
        return $this->db->tx(function () use ($userId, $store, $targets, $dur) {
            $now = $this->db->nowMs();
            $this->db->run("UPDATE kg_minigame_sessions SET status = 'EXPIRED' WHERE user_id = ? AND kind = 'shoot' AND status = 'ACTIVE'", [$userId]);
            $id = self::uuid();
            $this->db->run("INSERT INTO kg_minigame_sessions (id, user_id, kind, store_id, state_json, started_at) VALUES (?, ?, 'shoot', ?, ?, ?)",
                [$id, $userId, $store['id'], json_encode(['targets' => $targets]), Db::msToDt($now)]);
            return ['id' => $id, 'storeId' => $store['id'], 'durationMs' => $dur, 'targets' => $targets, 'startedAt' => Db::iso($now)];
        });
    }

    /** @param mixed $hits [{t:int, at:int(ms, 게임 시작 기준)}] */
    public function shootFinish(string $userId, string $sessionId, mixed $hits): array
    {
        if (!is_array($hits) || count($hits) > 500) throw ApiError::badRequest('INVALID_HITS', '기록 형식이 올바르지 않아요');
        return $this->db->tx(function () use ($userId, $sessionId, $hits) {
            $s = $this->lockSession($userId, $sessionId, 'shoot');
            $c = $this->cfg->get('mini.shoot');
            $now = $this->db->nowMs();
            $elapsed = $now - Db::dtToMs($s['started_at']);
            // 서버 시계로 게임 시간이 다 지나야 결과를 받는다 (네트워크 지연 1초 허용)
            if ($elapsed < (int) $c['durationMs'] - 1000) throw ApiError::conflict('TOO_EARLY', '게임이 아직 끝나지 않았어요');
            $targets = json_decode($s['state_json'], true)['targets'];
            $valid = []; $seen = [];
            $list = array_values(array_filter($hits, fn ($h) => is_array($h) && is_int($h['t'] ?? null) && is_int($h['at'] ?? null)));
            usort($list, fn ($a, $b) => $a['at'] <=> $b['at']);
            $last = PHP_INT_MIN;
            foreach ($list as $h) {
                $tg = $targets[$h['t']] ?? null;
                if ($tg === null || isset($seen[$h['t']])) continue;               // 없는 표적·중복 명중
                if ($h['at'] < $tg['spawnMs'] || $h['at'] > $tg['spawnMs'] + $tg['lifeMs']) continue; // 화면에 없던 시각
                if ($h['at'] > $elapsed || $h['at'] - $last < (int) $c['minHitGapMs']) continue;   // 미래 시각·사람이 못 하는 연속 명중
                $seen[$h['t']] = true; $last = $h['at']; $valid[] = $tg;
            }
            $won = 0;
            foreach ($valid as $tg) $won += $this->allItems()[$tg['itemId']]['price'];
            $points = 0;
            foreach ($c['tiers'] as [$need, $p]) if (count($valid) >= $need) { $points = $p; break; }
            [$reward, $limited] = $points > 0 ? $this->pay($userId, 'mini_shoot', $points, '상품 격파 슈팅', $sessionId) : [0, false];
            $this->db->run("UPDATE kg_minigame_sessions SET status = 'DONE', finished_at = ?, reward = ? WHERE id = ?", [Db::msToDt($now), $reward, $sessionId]);
            return ['hits' => count($valid), 'submitted' => count($hits), 'totalWon' => $won, 'points' => $points, 'reward' => $reward, 'limitReached' => $limited];
        });
    }

    // ---------- 공통 ----------

    /** @return array{0:int,1:bool} [지급 포인트, 오늘 한도 도달로 미지급] */
    private function pay(string $userId, string $counter, int $points, string $reason, string $sessionId): array
    {
        $day = Db::kstDay($this->db->nowMs());
        $this->ledger->lockWallet($userId);
        if ($this->ledger->counter($userId, $day, $counter) >= (int) $this->cfg->get('mini.dailyRewardLimit')) return [0, true];
        $this->ledger->bump($userId, $day, $counter);
        $this->ledger->credit($userId, $points, $reason, "mini:$sessionId");
        return [$points, false];
    }

    private function lockSession(string $userId, string $id, string $kind): array
    {
        $s = $this->db->one('SELECT * FROM kg_minigame_sessions WHERE id = ? AND user_id = ? AND kind = ? FOR UPDATE', [$id, $userId, $kind]);
        if (!$s) throw ApiError::notFound('게임을 찾을 수 없어요');
        if ($s['status'] !== 'ACTIVE') throw ApiError::conflict('SESSION_CLOSED', '이미 끝난 게임이에요');
        return $s;
    }

    private function memoryRewards(): array { return $this->cfg->get('mini.memory.pairs'); }

    private function catalog(): array
    {
        if ($this->catalog === null) {
            $c = json_decode((string) @file_get_contents($this->catalogPath), true);
            if (!is_array($c) || !isset($c['stores'])) throw new \RuntimeException('catalog missing');
            $this->catalog = $c;
        }
        return $this->catalog;
    }

    private function store(mixed $id): array
    {
        foreach ($this->catalog()['stores'] as $s) if ($s['id'] === $id) return $s;
        throw ApiError::badRequest('INVALID_STORE', '매장을 다시 골라 주세요');
    }

    /** @return array<string,array> itemId → item(+store) */
    private function allItems(): array
    {
        static $map = [];
        $k = $this->catalogPath;
        if (!isset($map[$k])) {
            foreach ($this->catalog()['stores'] as $s) foreach ($s['items'] as $i) $map[$k][$i['id']] = $i + ['storeId' => $s['id'], 'storeName' => $s['name'], 'hue' => $s['hue']];
        }
        return $map[$k];
    }

    private function publicItem(string $id): array
    {
        $i = $this->allItems()[$id];
        return ['id' => $i['id'], 'name' => $i['name'], 'price' => $i['price'], 'img' => $i['img'] ?? null, 'emoji' => $i['emoji'] ?? null, 'storeName' => $i['storeName'], 'hue' => $i['hue']];
    }

    /** Fisher–Yates, random_int(CSPRNG) */
    private static function shuffle(array $a): array
    {
        for ($i = count($a) - 1; $i > 0; $i--) { $j = random_int(0, $i); [$a[$i], $a[$j]] = [$a[$j], $a[$i]]; }
        return $a;
    }

    private static function uuid(): string
    {
        $b = random_bytes(16);
        $b[6] = chr(ord($b[6]) & 0x0f | 0x40); $b[8] = chr(ord($b[8]) & 0x3f | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
    }
}
