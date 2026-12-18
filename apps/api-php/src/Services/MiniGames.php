<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 동네 매장 미니게임. 카드 배치·출현표는 서버가 CSPRNG로 만들고 DB에만 둔다.
 * - 카드 뒤집기: 카드 한 장씩 서버가 공개하고 짝을 판정한다. 모두 맞히면 쌍 수에 따른 포인트.
 * - 상품 격파 슈팅: 서버가 준 출현표에 대해 클라이언트가 명중 기록을 내면, 서버가 시간창·간격·경과 시간을 검증해 점수를 매긴다.
 * 보상은 게임 종류별로 하루 한도(KST)가 있고 원장 source_key로 중복 지급을 막는다.
 */
final class MiniGames
{
    private ?array $catalog = null;
    private ?array $items = null;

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
            'easy' => array_map(fn ($k) => ['kind' => $k, 'name' => self::NAMES[$k], 'rewardedToday' => $get("mini_$k"), 'dailyLimit' => (int) $this->cfg->get('mini.easy.dailyRewardLimit'), 'reward' => (int) $this->cfg->get('mini.easy.reward')], $this->cfg->get('mini.easy.kinds')),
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

    // ---------- 문제형 게임: 가격 맞히기(quiz) + 쉬운 게임 5종 ----------

    private function qcfg(string $kind): array
    {
        if ($kind === 'quiz') return $this->cfg->get('mini.quiz');
        if (!in_array($kind, $this->cfg->get('mini.easy.kinds'), true)) throw ApiError::badRequest('INVALID_GAME', '없는 게임이에요');
        return $this->cfg->get('mini.easy');
    }

    /** 공개용 상품 (가격·매장 숨김 여부 선택) */
    private function card(string $id, bool $price = false, bool $store = true): array
    {
        $i = $this->publicItem($id);
        if (!$price) unset($i['price']);
        if (!$store) unset($i['storeName']);
        return $i;
    }

    /** @return array{0:array,1:int} [문제, 정답 위치] */
    private function question(string $kind): array
    {
        $all = $this->allItems();
        $ids = self::shuffle(array_keys($all));
        $price = fn ($id) => $all[$id]['price'];
        $distinct = function (int $n) use ($ids, $price): array { $out = []; $seen = [];
            foreach ($ids as $id) { if (isset($seen[$price($id)])) continue; $seen[$price($id)] = 1; $out[] = $id; if (count($out) === $n) break; } return $out; };
        switch ($kind) {
            case 'quiz':
                $id = $ids[0]; $p = $price($id); $opts = [$p];
                foreach (self::shuffle([0.5, 0.7, 0.8, 1.25, 1.4, 1.8]) as $f) { $v = (int) max(500, round($p * $f / 500) * 500); if (!in_array($v, $opts, true)) $opts[] = $v; if (count($opts) === 4) break; }
                $opts = self::shuffle($opts);
                return [['prompt' => "{$all[$id]['name']}, 얼마일까요?", 'item' => $this->card($id), 'choices' => array_map(fn ($v) => ['label' => number_format($v) . '원'], $opts)], array_search($p, $opts, true)];
            case 'hilo':
                $two = $distinct(2);
                return [['prompt' => '더 비싼 상품은?', 'choices' => array_map(fn ($id) => ['item' => $this->card($id)], $two)], $price($two[0]) > $price($two[1]) ? 0 : 1];
            case 'cheapest':
                $four = $distinct(4); $min = 0;
                foreach ($four as $k => $id) if ($price($id) < $price($four[$min])) $min = $k;
                return [['prompt' => '가장 싼 상품은?', 'choices' => array_map(fn ($id) => ['item' => $this->card($id)], $four)], $min];
            case 'whichstore':
                $id = $ids[0]; $right = $all[$id]['storeName'];
                $names = array_values(array_unique(array_map(fn ($x) => $x['storeName'], $all)));
                $wrong = array_slice(self::shuffle(array_values(array_diff($names, [$right]))), 0, 3);
                $opts = self::shuffle(array_merge([$right], $wrong));
                return [['prompt' => '이 상품은 어느 매장 상품일까요?', 'item' => $this->card($id, true, false), 'choices' => array_map(fn ($n) => ['label' => $n], $opts)], array_search($right, $opts, true)];
            case 'budget':
                foreach (self::shuffle([5000, 10000, 20000, 50000]) as $b) {
                    $under = array_values(array_filter($ids, fn ($id) => $price($id) <= $b));
                    $over = array_values(array_filter($ids, fn ($id) => $price($id) > $b));
                    if ($under && count($over) >= 3) {
                        $opts = self::shuffle(array_merge([$under[0]], array_slice($over, 0, 3)));
                        return [['prompt' => number_format($b) . '원으로 살 수 있는 상품은?', 'choices' => array_map(fn ($id) => ['item' => $this->card($id)], $opts)], array_search($under[0], $opts, true)];
                    }
                }
                return $this->question('cheapest');
            case 'flash':
                $shown = array_slice($ids, 0, 4); $extra = $ids[4];
                $opts = self::shuffle(array_merge(array_slice($shown, 0, 3), [$extra]));
                return [['prompt' => '방금 보지 못한 상품은?', 'show' => array_map(fn ($id) => $this->card($id), $shown), 'showMs' => 3000,
                    'choices' => array_map(fn ($id) => ['item' => $this->card($id)], $opts)], array_search($extra, $opts, true)];
        }
        throw ApiError::badRequest('INVALID_GAME', '없는 게임이에요');
    }

    public function quizStart(string $userId, string $kind = 'quiz'): array
    {
        $c = $this->qcfg($kind);
        $qs = []; $answers = [];
        for ($i = 0; $i < (int) $c['questions']; $i++) { [$q, $a] = $this->question($kind); $qs[] = $q; $answers[] = $a; }
        return $this->db->tx(function () use ($userId, $kind, $qs, $answers, $c) {
            $now = $this->db->nowMs();
            $this->db->run("UPDATE kg_minigame_sessions SET status = 'EXPIRED' WHERE user_id = ? AND kind = ? AND status = 'ACTIVE'", [$userId, $kind]);
            $id = self::uuid();
            $this->db->run('INSERT INTO kg_minigame_sessions (id, user_id, kind, state_json, started_at) VALUES (?, ?, ?, ?, ?)',
                [$id, $userId, $kind, json_encode(['answers' => $answers, 'given' => []]), Db::msToDt($now)]);
            return ['id' => $id, 'kind' => $kind, 'questions' => $qs, 'passScore' => (int) $c['passScore'], 'reward' => (int) $c['reward'], 'timeLimitMs' => (int) $c['timeLimitMs'], 'startedAt' => Db::iso($now)];
        });
    }

    public function quizAnswer(string $userId, string $sessionId, mixed $q, mixed $choice): array
    {
        return $this->db->tx(function () use ($userId, $sessionId, $q, $choice) {
            $s = $this->db->one('SELECT * FROM kg_minigame_sessions WHERE id = ? AND user_id = ? FOR UPDATE', [$sessionId, $userId]);
            if (!$s || ($s['kind'] !== 'quiz' && !in_array($s['kind'], $this->cfg->get('mini.easy.kinds'), true))) throw ApiError::notFound('게임을 찾을 수 없어요');
            if ($s['status'] !== 'ACTIVE') throw ApiError::conflict('SESSION_CLOSED', '이미 끝난 게임이에요');
            $kind = $s['kind'];
            $c = $this->qcfg($kind);
            $st = json_decode($s['state_json'], true);
            $now = $this->db->nowMs();
            if ($now - Db::dtToMs($s['started_at']) > (int) $c['timeLimitMs']) {
                $this->db->run("UPDATE kg_minigame_sessions SET status = 'EXPIRED', finished_at = ? WHERE id = ?", [Db::msToDt($now), $sessionId]);
                throw ApiError::conflict('SESSION_EXPIRED', '시간이 지나 게임이 끝났어요');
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
                    $day = Db::kstDay($now); $counter = "mini_$kind";
                    $this->ledger->lockWallet($userId);
                    if ($this->ledger->counter($userId, $day, $counter) >= (int) $c['dailyRewardLimit']) $limited = true;
                    else { $this->ledger->bump($userId, $day, $counter); $reward = $this->ledger->credit($userId, (int) $c['reward'], self::NAMES[$kind] ?? '미니게임', "mini:$sessionId"); $limited = $reward === 0; }
                }
                $this->db->run("UPDATE kg_minigame_sessions SET status = 'DONE', finished_at = ?, reward = ?, state_json = ? WHERE id = ?", [Db::msToDt($now), $reward, json_encode($st), $sessionId]);
            } else {
                $this->db->run('UPDATE kg_minigame_sessions SET state_json = ? WHERE id = ?', [json_encode($st), $sessionId]);
            }
            return ['correct' => $choice === $answer, 'answer' => $answer, 'score' => $score, 'done' => $done, 'reward' => $reward, 'limitReached' => $limited];
        });
    }

    public const NAMES = ['quiz' => '가격 맞히기 퀴즈', 'hilo' => '더 비싼 상품 고르기', 'cheapest' => '최저가 찾기', 'whichstore' => '어느 매장 상품?', 'budget' => '예산 안에 장보기', 'flash' => '순간 기억'];

    // ---------- 상품 격파 슈팅 ----------

    /** 표적 일정: rain(하나씩 떨어짐) · boss(큰 상품 하나를 여러 번 눌러 부숨, 조각마다 표적) · swarm(같은 상품 여러 개 동시) */
    public function shootStart(string $userId, mixed $storeId, mixed $mode = 'rain'): array
    {
        $store = $this->store($storeId);
        $mode = in_array($mode, ['rain', 'boss', 'swarm'], true) ? $mode : 'rain';
        $c = $this->cfg->get('mini.shoot');
        $n = (int) $c['targets']; $dur = (int) $c['durationMs']; $life = (int) $c['lifeMs'];
        $items = array_map(fn ($i) => $i['id'], $store['items']);
        $pick = fn () => $items[random_int(0, count($items) - 1)];
        $targets = [];
        $span = max(1, $dur - $life);
        if ($mode === 'boss') {
            foreach ([6, 10, 12, 12] as $b => $hp) { $id = $pick(); for ($k = 0; $k < $hp && count($targets) < $n; $k++) $targets[] = ['t' => count($targets), 'itemId' => $id, 'spawnMs' => 0, 'lane' => 2, 'lifeMs' => $dur, 'boss' => $b]; }
        } elseif ($mode === 'swarm') {
            $id = $pick(); $waves = (int) ceil($n / 5);
            for ($i = 0; $i < $n; $i++) $targets[] = ['t' => $i, 'itemId' => $id, 'spawnMs' => intdiv($span * intdiv($i, 5), $waves) + random_int(0, 150), 'lane' => $i % 5, 'lifeMs' => $life - random_int(0, 800)];
        } else {
            for ($i = 0; $i < $n; $i++) {
                $targets[] = ['t' => $i, 'itemId' => $pick(), 'spawnMs' => intdiv($span * $i, $n) + random_int(0, 250),
                    'lane' => random_int(0, 4), 'lifeMs' => $life - random_int(0, 1200)];
            }
        }
        return $this->db->tx(function () use ($userId, $store, $targets, $dur, $mode) {
            $now = $this->db->nowMs();
            $this->db->run("UPDATE kg_minigame_sessions SET status = 'EXPIRED' WHERE user_id = ? AND kind = 'shoot' AND status = 'ACTIVE'", [$userId]);
            $id = self::uuid();
            $this->db->run("INSERT INTO kg_minigame_sessions (id, user_id, kind, store_id, state_json, started_at) VALUES (?, ?, 'shoot', ?, ?, ?)",
                [$id, $userId, $store['id'], json_encode(['targets' => $targets]), Db::msToDt($now)]);
            return ['id' => $id, 'storeId' => $store['id'], 'durationMs' => $dur, 'targets' => $targets, 'startedAt' => Db::iso($now), 'mode' => $mode];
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
                $seen[$h['t']] = true; $valid[] = $tg + ['at' => $h['at'], 'gap' => $h['at'] - $last]; $last = $h['at'];
            }
            // 콤보: 짧은 간격(comboGapMs)으로 2~5개 연속 격파하면 보너스. 5개 차면 새 콤보 시작, 합계 상한 comboMax
            [$combos, $bonus, $chain] = [[], 0, 0];
            $close = function () use (&$chain, &$combos, &$bonus, $c) {
                if ($chain >= 2) { $combos[] = $chain; $bonus += (int) ($c['comboPoints'][min($chain, 5)] ?? 0); }
                $chain = 0;
            };
            foreach ($valid as $v) {
                if ($chain > 0 && ($v['gap'] > (int) $c['comboGapMs'] || $chain >= 5)) $close();
                $chain++;
            }
            $close();
            $bonus = min($bonus, (int) $c['comboMax']);
            $won = 0;
            foreach ($valid as $tg) $won += $this->allItems()[$tg['itemId']]['price'];
            $points = 0;
            foreach ($c['tiers'] as [$need, $p]) if (count($valid) >= $need) { $points = $p; break; }
            $points += $bonus;
            [$reward, $limited] = $points > 0 ? $this->pay($userId, 'mini_shoot', $points, '상품 격파 슈팅', $sessionId) : [0, false];
            $this->db->run("UPDATE kg_minigame_sessions SET status = 'DONE', finished_at = ?, reward = ? WHERE id = ?", [Db::msToDt($now), $reward, $sessionId]);
            return ['hits' => count($valid), 'submitted' => count($hits), 'totalWon' => $won, 'points' => $points, 'comboBonus' => $bonus, 'combos' => $combos, 'reward' => $reward, 'limitReached' => $limited];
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
        $got = $this->ledger->credit($userId, $points, $reason, "mini:$sessionId");
        return [$got, $got === 0]; // 0이면 하루 상한(10,000P·게임 2,400P)에 걸린 것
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
            // 직접 등록된 매장 (승인됨 + 상품이 충분한 곳만)을 동네 매장 뒤에 붙인다
            $min = (int) $this->cfg->get('stores.minItemsForGames');
            $rows = $this->db->all("SELECT s.id, s.name, s.type, s.hue, s.intro, s.slogan, s.address, s.hours, s.contact, s.tags, s.promo, (s.promo_until > UTC_TIMESTAMP()) AS promoted, i.id AS item_id, i.name AS item_name, i.price, i.img, i.photos_json, i.detail
                FROM kg_stores s JOIN kg_store_items i ON i.store_id = s.id WHERE s.status = 'APPROVED' ORDER BY s.created_at, i.created_at");
            $own = [];
            foreach ($rows as $r) {
                $own[$r['id']] ??= ['id' => $r['id'], 'name' => $r['name'], 'type' => $r['type'], 'hue' => (int) $r['hue'], 'intro' => $r['intro'], 'registered' => true, 'items' => []]
                    + array_filter(['slogan' => $r['slogan'], 'address' => $r['address'], 'hours' => $r['hours'], 'contact' => $r['contact'], 'promo' => $r['promo'],
                        'tags' => $r['tags'] ? array_values(array_filter(array_map('trim', explode(',', $r['tags'])))) : null,
                        'promoted' => $r['promoted'] ? true : null], fn ($v) => $v !== null && $v !== '');
                $own[$r['id']]['items'][] = ['id' => $r['item_id'], 'name' => $r['item_name'], 'price' => (int) $r['price'], 'img' => $r['img'], 'photos'=>Stores::photos($r),'detail'=>$r['detail']];
            }
            $active = array_flip(array_column($this->db->all("SELECT store_id FROM kg_month_plans WHERE status='APPROVED' AND plan_month=?",
                [substr(Db::kstDay($this->db->nowMs()),0,7)]),'store_id'));
            foreach ($own as $st) {
                if (isset($active[$st['id']]) && count($st['items']) >= $min) array_unshift($c['stores'],$st);
                elseif (count($st['items']) >= $min) $c['stores'][]=$st;
            }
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
        if ($this->items === null) {
            $this->items = [];
            foreach ($this->catalog()['stores'] as $s) foreach ($s['items'] as $i) $this->items[$i['id']] = $i + ['storeId' => $s['id'], 'storeName' => $s['name'], 'hue' => $s['hue']];
        }
        return $this->items;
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
