<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * v11 적립 편의 기능 (plan-freecash A–K 중 법적 위험 없는 것).
 * 모두 무료 참여·현금화 불가 포인트. 확률형 보상 없음.
 *  - 단계 보상(B+K): 게임별 누적 1·5·20판 → 10·30·100P (처음 해 보는 게임 보너스 포함)
 *  - 퀵폴(F): 관리자 질문 1개에 답하면 10P, 결과는 비율만
 *  - 조각 모으기(J): 출석한 날 조각 1개(순서대로), 9조각 → 500P
 *  - 보너스 코드(D): 관리자 발급, 1인 1회, 수량·기한
 *  - 적립 누락 문의(C) + 내 포인트 한눈에(G)
 *  - 랭킹 보너스(E): 기능 스위치 rankBonus(기본 꺼짐, 법률 확인 후 켜기). 지난주 TOP3 포인트만
 */
final class Perks
{
    public const STEPS = [1, 5, 20];
    public const GAMES = ['memory' => '카드 뒤집기', 'shoot' => '상품 격파', 'quiz' => '가격 맞히기', 'hilo' => '더 비싼 상품', 'cheapest' => '최저가 찾기',
        'whichstore' => '어느 매장 상품?', 'budget' => '예산 안에 장보기', 'flash' => '순간 기억'];
    public const PUZZLE_SIZE = 9;

    public function __construct(private readonly Db $db, private readonly Ledger $ledger, private readonly ?Config $cfg = null) {}
    private function rule(string $k): int { return ($this->cfg ?? Config::defaults())->rule($k); }

    private function day(): string { return Db::kstDay($this->db->nowMs()); }
    private function balance(string $uid): int { return (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance'] ?? 0); }
    private static function text(mixed $v, int $max, string $name, bool $required = true): string
    {
        $s = is_string($v) ? trim(preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $v) ?? '') : '';
        if ($required && $s === '') throw ApiError::badRequest('BAD_INPUT', "$name 을(를) 써 주세요");
        if (mb_strlen($s) > $max) throw ApiError::badRequest('TOO_LONG', "$name 은(는) {$max}자까지예요");
        return $s;
    }

    // ───────── 단계 보상 + 처음 해 보는 게임 (B·K) ─────────
    public function steps(string $uid): array
    {
        $plays = array_column($this->db->all("SELECT kind, COUNT(*) n FROM kg_minigame_sessions WHERE user_id = ? AND status = 'DONE' GROUP BY kind", [$uid]), 'n', 'kind');
        $got = array_column($this->db->all("SELECT source_key FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'perk:step:%'", [$uid]), 'source_key');
        $list = [];
        foreach (self::GAMES as $k => $name) {
            $n = (int) ($plays[$k] ?? 0);
            $list[] = ['game' => $k, 'name' => $name, 'plays' => $n, 'steps' => array_map(fn ($at) => ['at' => $at, 'points' => $this->rule("step$at"), 'reached' => $n >= $at,
                'claimed' => in_array("perk:step:$k:$at", $got, true)], self::STEPS)];
        }
        return ['games' => $list];
    }

    public function claimStep(string $uid, string $game, int $at): array
    {
        if (!isset(self::GAMES[$game]) || !in_array($at, self::STEPS, true)) throw ApiError::notFound('없는 단계예요');
        $n = (int) ($this->db->one("SELECT COUNT(*) n FROM kg_minigame_sessions WHERE user_id = ? AND kind = ? AND status = 'DONE'", [$uid, $game])['n'] ?? 0);
        if ($n < $at) throw ApiError::conflict('NOT_REACHED', "{$at}판을 마치면 받을 수 있어요");
        return $this->db->tx(function () use ($uid, $game, $at) {
            $this->ledger->lockWallet($uid);
            $label = $at === 1 ? '처음 해 보는 게임 보너스' : "{$at}판 달성 보너스";
            $got = $this->ledger->credit($uid, $this->rule("step$at"), self::GAMES[$game] . " $label", "perk:step:$game:$at");
            if ($got === 0 && $this->db->one('SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key = ?', [$uid, "perk:step:$game:$at"])) throw ApiError::conflict('ALREADY_CLAIMED', '이미 받은 보너스예요');
            return ['credited' => $got, 'balance' => $this->balance($uid)];
        });
    }

    // ───────── 퀵폴 (F) ─────────
    private function activePoll(): ?array
    {
        $d = $this->day();
        return $this->db->one("SELECT * FROM kg_polls WHERE status = 'ON' AND starts_on <= ? AND ends_on >= ? ORDER BY id DESC LIMIT 1", [$d, $d]);
    }
    private function pollView(array $p, string $uid): array
    {
        $opts = json_decode($p['options_json'], true) ?: [];
        $mine = $this->db->one('SELECT choice FROM kg_poll_votes WHERE poll_id = ? AND user_id = ?', [$p['id'], $uid]);
        $out = ['id' => (int) $p['id'], 'question' => $p['question'], 'options' => $opts, 'points' => $this->rule('pollPoints'), 'endsOn' => $p['ends_on'], 'voted' => $mine ? (int) $mine['choice'] : null, 'result' => null];
        if ($mine) {
            $cnt = array_column($this->db->all('SELECT choice, COUNT(*) n FROM kg_poll_votes WHERE poll_id = ? GROUP BY choice', [$p['id']]), 'n', 'choice');
            $total = max(1, array_sum($cnt));
            $out['result'] = array_map(fn ($i) => (int) round(100 * (int) ($cnt[$i] ?? 0) / $total), array_keys($opts)); // 비율만 공개
        }
        return $out;
    }
    public function poll(string $uid): array { $p = $this->activePoll(); return ['poll' => $p ? $this->pollView($p, $uid) : null]; }

    public function vote(string $uid, int $id, mixed $choice): array
    {
        $p = $this->activePoll();
        if (!$p || (int) $p['id'] !== $id) throw ApiError::conflict('POLL_CLOSED', '지금은 참여할 수 없는 질문이에요');
        $opts = json_decode($p['options_json'], true) ?: [];
        if (!is_int($choice) || !isset($opts[$choice])) throw ApiError::badRequest('BAD_CHOICE', '보기를 골라 주세요');
        return $this->db->tx(function () use ($uid, $p, $id, $choice) {
            $this->ledger->lockWallet($uid);
            if ($this->db->run('INSERT IGNORE INTO kg_poll_votes (poll_id, user_id, choice) VALUES (?, ?, ?)', [$id, $uid, $choice])->rowCount() === 0) throw ApiError::conflict('ALREADY_VOTED', '이미 답했어요');
            $got = $this->ledger->credit($uid, $this->rule('pollPoints'), '오늘의 질문 참여', "perk:poll:$id");
            return ['credited' => $got, 'balance' => $this->balance($uid), 'poll' => $this->pollView($p, $uid)];
        });
    }

    // ───────── 조각 모으기 (J): 출석한 날 1조각, 무작위 아님 ─────────
    public function puzzle(string $uid): array
    {
        $total = (int) ($this->db->one("SELECT COUNT(*) n FROM kg_mission_claims WHERE user_id = ? AND mission_id = 'puzzle'", [$uid])['n'] ?? 0);
        $day = $this->day();
        $today = (bool) $this->db->one("SELECT 1 FROM kg_mission_claims WHERE user_id = ? AND mission_id = 'puzzle' AND period_key = ?", [$uid, $day]);
        $attended = (bool) $this->db->one('SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key = ?', [$uid, "attendance:$day"]);
        return ['pieces' => $total % self::PUZZLE_SIZE, 'size' => self::PUZZLE_SIZE, 'completed' => intdiv($total, self::PUZZLE_SIZE), 'points' => $this->rule('puzzlePoints'), 'today' => $today, 'attendedToday' => $attended];
    }

    public function takePiece(string $uid): array
    {
        $day = $this->day();
        if (!$this->db->one('SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key = ?', [$uid, "attendance:$day"])) throw ApiError::conflict('ATTEND_FIRST', '오늘 출석 체크를 먼저 해 주세요');
        $got = $this->db->tx(function () use ($uid, $day) {
            $this->ledger->lockWallet($uid);
            if ($this->db->run("INSERT IGNORE INTO kg_mission_claims (user_id, mission_id, period_key) VALUES (?, 'puzzle', ?)", [$uid, $day])->rowCount() === 0) throw ApiError::conflict('ALREADY_TAKEN', '오늘 조각은 이미 받았어요');
            $total = (int) ($this->db->one("SELECT COUNT(*) n FROM kg_mission_claims WHERE user_id = ? AND mission_id = 'puzzle'", [$uid])['n'] ?? 0);
            return $total % self::PUZZLE_SIZE === 0 ? $this->ledger->credit($uid, $this->rule('puzzlePoints'), '조각 9개 완성', 'perk:puzzle:' . intdiv($total, self::PUZZLE_SIZE)) : 0;
        });
        return $this->puzzle($uid) + ['credited' => $got, 'balance' => $this->balance($uid)];
    }

    // ───────── 보너스 코드 (D) ─────────
    public function redeemCode(string $uid, mixed $code): array
    {
        $code = is_string($code) ? strtoupper(preg_replace('/[\s-]+/', '', $code) ?? '') : '';
        if (!preg_match('/^[A-Z0-9]{4,16}$/', $code)) throw ApiError::badRequest('BAD_CODE', '코드를 확인해 주세요');
        return $this->db->tx(function () use ($uid, $code) {
            $c = $this->db->one('SELECT * FROM kg_bonus_codes WHERE code = ? FOR UPDATE', [$code]);
            if (!$c || $c['status'] !== 'ON') throw ApiError::notFound('없거나 끝난 코드예요');
            if ($c['expires_on'] < $this->day()) throw ApiError::conflict('EXPIRED', '기한이 지난 코드예요');
            if ((int) $c['used'] >= (int) $c['max_uses']) throw ApiError::conflict('SOLD_OUT', '준비한 수량이 모두 사용됐어요');
            $this->ledger->lockWallet($uid);
            if ($this->db->run('INSERT IGNORE INTO kg_bonus_redeems (code, user_id) VALUES (?, ?)', [$code, $uid])->rowCount() === 0) throw ApiError::conflict('ALREADY_USED', '이미 사용한 코드예요');
            $this->db->run('UPDATE kg_bonus_codes SET used = used + 1 WHERE code = ?', [$code]);
            $got = $this->ledger->credit($uid, (int) $c['points'], '보너스 코드', "bonuscode:$code");
            return ['credited' => $got, 'balance' => $this->balance($uid)];
        });
    }

    // ───────── 내 포인트 한눈에 (G) + 누락 문의 (C) ─────────
    public function overview(string $uid): array
    {
        $d30 = Db::kstDay($this->db->nowMs() + 30 * 86_400_000);
        return [
            'balance' => $this->balance($uid),
            'today' => $this->ledger->today($uid),
            'coupons' => (int) ($this->db->one("SELECT COUNT(*) n FROM kg_coupon_exchange_orders WHERE user_id = ? AND coupon_code IS NOT NULL", [$uid])['n'] ?? 0),
            'stamps' => (int) ($this->db->one('SELECT COALESCE(SUM(stamps),0) n FROM kg_stamps WHERE user_id = ?', [$uid])['n'] ?? 0),
            'expiring' => array_map(fn ($r) => ['title' => $r['title'], 'storeName' => $r['name'], 'validUntil' => $r['valid_until']],
                $this->db->all('SELECT p.title, s.name, p.valid_until FROM kg_prize_claims c JOIN kg_store_prizes p ON p.id = c.prize_id LEFT JOIN kg_stores s ON s.id = p.store_id
                    WHERE c.user_id = ? AND c.code IS NOT NULL AND c.used_at IS NULL AND p.valid_until BETWEEN ? AND ? ORDER BY p.valid_until LIMIT 10', [$uid, $this->day(), $d30])),
            'pointsExpire' => false, // 지금 정책: 포인트 소멸 기한 없음 (Config 변경 시 여기도 바꿈)
            'inquiries' => array_map(fn ($r) => ['id' => (int) $r['id'], 'about' => $r['about'], 'status' => $r['status'], 'answer' => $r['answer'], 'at' => Db::iso(Db::dtToMs($r['created_at']))],
                $this->db->all('SELECT id, about, status, answer, created_at FROM kg_point_inquiries WHERE user_id = ? ORDER BY id DESC LIMIT 10', [$uid])),
        ];
    }

    public function inquire(string $uid, array $b): array
    {
        $about = self::text($b['about'] ?? null, 40, '어떤 적립인지');
        $memo = self::text($b['memo'] ?? null, 300, '설명', false);
        $open = (int) ($this->db->one("SELECT COUNT(*) n FROM kg_point_inquiries WHERE user_id = ? AND status = 'OPEN'", [$uid])['n'] ?? 0);
        if ($open >= $this->rule('inquiryOpen')) throw ApiError::conflict('TOO_MANY', '답변을 기다리는 문의가 ' . $open . '개 있어요. 답변 후 다시 남겨 주세요');
        $this->db->run('INSERT INTO kg_point_inquiries (user_id, about, memo) VALUES (?, ?, ?)', [$uid, $about, $memo]);
        return ['ok' => true];
    }

    // ───────── 랭킹 보너스 (E, 기능 스위치 rankBonus 켜야 지급) ─────────
    /** 지난주(월~일, KST) 적립 TOP3에 포인트만 지급. 같은 주는 한 번만. */
    public function payRankBonus(Extras $extras): array
    {
        $mon = Market::monday($this->day());
        $last = gmdate('Y-m-d', strtotime("$mon -7 day"));
        $since = Db::msToDt((int) Db::dtToMs("$last 00:00:00") - 9 * 3_600_000);
        $until = Db::msToDt((int) Db::dtToMs("$mon 00:00:00") - 9 * 3_600_000);
        $skip = 'AND ' . Ranks::counted('kg_reward_ledger') . " AND source_key NOT LIKE 'rankbonus:%'";
        $top = $this->db->all("SELECT user_id, SUM(amount) pts FROM kg_reward_ledger WHERE created_at >= ? AND created_at < ? AND amount > 0 $skip GROUP BY user_id ORDER BY pts DESC, MIN(created_at) LIMIT 3", [$since, $until]);
        $paid = [];
        foreach ($top as $i => $r) {
            $got = $this->db->tx(fn () => $this->ledger->credit($r['user_id'], $this->rule('rank' . ($i + 1)), "주간 랭킹 " . ($i + 1) . '위 보너스', "rankbonus:$last"));
            $paid[] = ['rank' => $i + 1, 'name' => Extras::mask($r['user_id']), 'credited' => $got];
        }
        return ['week' => $last, 'paid' => $paid];
    }

    // ───────── 관리자 ─────────
    public function adminView(): array
    {
        return [
            'codes' => $this->db->all('SELECT code, points, max_uses, used, expires_on, status, memo FROM kg_bonus_codes ORDER BY created_at DESC LIMIT 50'),
            'polls' => array_map(function ($p) {
                $p['options'] = json_decode($p['options_json'], true); unset($p['options_json']);
                $p['votes'] = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_poll_votes WHERE poll_id = ?', [$p['id']])['n'] ?? 0);
                return $p;
            }, $this->db->all('SELECT id, question, options_json, starts_on, ends_on, status FROM kg_polls ORDER BY id DESC LIMIT 20')),
            'inquiries' => array_map(fn ($r) => $r + ['user' => Extras::mask($r['user_id'])], $this->db->all("SELECT id, user_id, about, memo, status, answer, created_at FROM kg_point_inquiries ORDER BY status = 'OPEN' DESC, id DESC LIMIT 100")),
            'errors' => ['today' => (int) ($this->db->one('SELECT COUNT(*) n FROM kg_error_log WHERE at >= UTC_TIMESTAMP() - INTERVAL 1 DAY')['n'] ?? 0),
                'recent' => $this->db->all('SELECT at, kind, path, message FROM kg_error_log ORDER BY id DESC LIMIT 20')],
            'rankBonus' => [$this->rule('rank1'), $this->rule('rank2'), $this->rule('rank3')],
        ];
    }

    public function createCode(array $b): array
    {
        $code = strtoupper(is_string($b['code'] ?? null) ? trim($b['code']) : '');
        if ($code === '') { $abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; for ($i = 0; $i < 8; $i++) $code .= $abc[random_int(0, 31)]; }
        if (!preg_match('/^[A-Z0-9]{4,16}$/', $code)) throw ApiError::badRequest('BAD_CODE', '코드는 영문·숫자 4~16자예요');
        $pts = $b['points'] ?? null; $max = $b['maxUses'] ?? null; $exp = $b['expiresOn'] ?? null;
        if (!is_int($pts) || $pts < 1 || $pts > $this->rule('codeMaxPoints')) throw ApiError::badRequest('BAD_POINTS', '포인트는 1~' . number_format($this->rule('codeMaxPoints')) . 'P예요');
        if (!is_int($max) || $max < 1 || $max > 100000) throw ApiError::badRequest('BAD_MAX', '수량은 1~100,000이에요');
        if (!is_string($exp) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $exp) || $exp < $this->day()) throw ApiError::badRequest('BAD_DATE', '기한을 오늘 이후로 정해 주세요');
        if ($this->db->run('INSERT IGNORE INTO kg_bonus_codes (code, points, max_uses, expires_on, memo) VALUES (?, ?, ?, ?, ?)', [$code, $pts, $max, $exp, self::text($b['memo'] ?? null, 60, '메모', false)])->rowCount() === 0) throw ApiError::conflict('DUP', '이미 있는 코드예요');
        return ['code' => $code];
    }
    public function stopCode(string $code): array { $this->db->run("UPDATE kg_bonus_codes SET status = 'OFF' WHERE code = ?", [$code]); return ['ok' => true]; }

    private static function pollOptions(mixed $values): array
    {
        $options = array_map(fn ($o) => self::text($o, 30, '보기', false), is_array($values) ? $values : []);
        return array_values(array_filter($options, fn ($option) => $option !== ''));
    }

    public function createPoll(array $b): array
    {
        $q = self::text($b['question'] ?? null, 80, '질문');
        $opts = self::pollOptions($b['options'] ?? null);
        if (count($opts) < 2 || count($opts) > 5) throw ApiError::badRequest('BAD_OPTIONS', '보기는 2~5개예요');
        $days = is_int($b['days'] ?? null) ? max(1, min(30, $b['days'])) : 7;
        $d = $this->day();
        $this->db->run("UPDATE kg_polls SET status = 'OFF' WHERE status = 'ON'");
        $this->db->run("INSERT INTO kg_polls (question, options_json, starts_on, ends_on) VALUES (?, ?, ?, ?)", [$q, json_encode($opts, JSON_UNESCAPED_UNICODE), $d, gmdate('Y-m-d', strtotime("$d +" . ($days - 1) . ' day'))]);
        return ['ok' => true];
    }
    public function closePoll(int $id): array { $this->db->run("UPDATE kg_polls SET status = 'OFF' WHERE id = ?", [$id]); return ['ok' => true]; }

    public function answer(int $id, mixed $text): array
    {
        $a = self::text($text, 300, '답변');
        $this->db->run("UPDATE kg_point_inquiries SET status = 'DONE', answer = ?, answered_at = UTC_TIMESTAMP(3) WHERE id = ?", [$a, $id]);
        return ['ok' => true];
    }

    /** 서버 오류 기록 (개인정보·토큰 없이 종류·경로·앞부분만) */
    public static function logError(Db $db, string $kind, string $path, string $msg): void
    {
        try {
            $msg = preg_replace('/[\w.+-]+@[\w-]+\.[\w.]+|\b[0-9a-f]{8}-[0-9a-f-]{27}\b|\d{6,}/i', '*', $msg) ?? '';
            $db->run('INSERT INTO kg_error_log (kind, path, message) VALUES (?, ?, ?)', [mb_substr($kind, 0, 60), mb_substr(preg_replace('/\?.*/', '', $path) ?? '', 0, 120), mb_substr($msg, 0, 200)]);
            if (random_int(1, 50) === 1) $db->run('DELETE FROM kg_error_log WHERE at < UTC_TIMESTAMP() - INTERVAL 30 DAY');
        } catch (\Throwable) { /* 기록 실패는 무시 */ }
    }
}
