<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 실시간 경매 (모두 같은 회차). 15분마다(KST 00·15·30·45분) 시작해 10분 동안 5초마다 가격이 내려가고,
 * 먼저 "지금 낙찰"을 누른 사람이 그 가격에 낙찰된다(게임 낙찰 = 포인트, 실제 구매 아님).
 * AI 참가자 수와 AI가 낙찰하는 시점은 회차 번호로 정해지는 수치이고, 화면에는 실제 참가자와 나눠 'AI'로 표시한다.
 */
final class Live
{
    /** dev 전용 테스트 시계 (public/index.php가 KG_ENV=dev·KG_AUTH=dev일 때만 연결) */
    public ?int $now = null;
    public string $metaPath = '';

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    private function clock(): int { return $this->now ?? $this->db->nowMs(); }
    private function c(string $k): int { return (int) $this->cfg->get("live.$k"); }
    private function periodMs(): int { return $this->c('periodMin') * 60_000; }

    /** FNV-1a 32비트 (화면 mock과 같은 식) */
    public static function fnv(string $s): int
    {
        $h = 0x811c9dc5;
        for ($i = 0, $n = strlen($s); $i < $n; $i++) { $h ^= ord($s[$i]); $h = ($h * 0x01000193) & 0xffffffff; }
        return $h;
    }

    public static function idOf(int $startMs): string { return gmdate('YmdHi', intdiv($startMs, 1000) + 9 * 3600); }

    private function startOf(string $id): int
    {
        if (!preg_match('/^\d{12}$/', $id)) throw ApiError::notFound('없는 경매 회차예요');
        $d = \DateTimeImmutable::createFromFormat('!YmdHi', $id, new \DateTimeZone('Asia/Seoul'));
        if (!$d || $d->format('YmdHi') !== $id) throw ApiError::notFound('없는 경매 회차예요');
        $ms = $d->getTimestamp() * 1000;
        $now = $this->clock();
        if ($ms % $this->periodMs() !== 0 || $ms > $now + $this->periodMs() || $ms < $now - 86_400_000) throw ApiError::notFound('없는 경매 회차예요');
        return $ms;
    }

    /** @return list<array<string,mixed>> */
    private function items(): array
    {
        static $cache = null;
        if ($cache === null) {
            $j = $this->metaPath !== '' && is_file($this->metaPath) ? json_decode((string) file_get_contents($this->metaPath), true) : null;
            $cache = array_values(array_filter((array) ($j['items'] ?? []), fn ($i) => isset($i['id'], $i['name'], $i['startPrice'])));
            if (!$cache) $cache = [['id' => 'live-gift', 'name' => '선물 세트', 'category' => '생활', 'startPrice' => 50000, 'emoji' => '🎁']];
        }
        return $cache;
    }

    /** 회차의 고정 수치: 상품, 단계 수, AI 수, AI 낙찰 단계 */
    private function plan(string $id): array
    {
        $items = $this->items();
        $item = $items[self::fnv("item:$id") % count($items)];
        $steps = intdiv($this->c('durationSec'), $this->c('tickSec'));
        $ai = $this->c('aiMin') + self::fnv("ai:$id") % ($this->c('aiMax') - $this->c('aiMin') + 1);
        $from = intdiv($steps * $this->c('aiWinFromPermille'), 1000);
        $to = intdiv($steps * $this->c('aiWinToPermille'), 1000);
        $aiStep = $from + self::fnv("win:$id") % max(1, $to - $from + 1);
        $start = (int) $item['startPrice'];
        $floor = intdiv($start * $this->c('floorPermille'), 1000);
        return compact('item', 'steps', 'ai', 'aiStep', 'start', 'floor');
    }

    private static function price(array $p, int $step): int
    {
        $v = $p['start'] - intdiv(($p['start'] - $p['floor']) * $step, $p['steps']);
        return intdiv($v, 100) * 100;
    }

    /**
     * 5초 칸 k의 입찰자 수(시뮬레이션 몫). 정수 계산만 써서 화면 mock과 똑같다.
     * 기본 인원에 느린 물결(입장·퇴장)과 작은 흔들림을 더한다. 사전 신청 동안은 0에서 차오른다.
     */
    public static function crowd(string $id, int $base, int $k, int $rampPermille = 1000): int
    {
        $tri = abs(($k + self::fnv("ph:$id") % 40) % 40 - 20);       // 0..20
        $f = 850 + $tri * 8 + (self::fnv("n$k:$id") % 101) - 50;     // 800..1060
        return max(1, intdiv(intdiv($base * $f, 1000) * $rampPermille, 1000));
    }
    /** 동시 접속자: 입찰자 + 구경하는 사람 */
    public static function viewers(string $id, int $total, int $k): int { return $total + intdiv($total * (400 + self::fnv("v$k:$id") % 600), 1000) + 3; }

    private function aiName(string $id, string $salt, int $ai): string { return sprintf('입찰자 %04d', self::fnv("$salt:$id") % 9000 + 1000); }

    public function view(int $startMs, ?string $userId): array
    {
        $id = self::idOf($startMs);
        $p = $this->plan($id);
        $tick = $this->c('tickSec') * 1000;
        $end = $startMs + $this->c('durationSec') * 1000;
        $pre = $startMs - $this->c('preMin') * 60_000;
        $now = $this->clock();
        $row = $this->db->one('SELECT winner_kind, winner_user_id, win_price, won_at FROM kg_live_rounds WHERE id = ?', [$id]);
        $step = $now < $startMs ? 0 : min($p['steps'], intdiv($now - $startMs, $tick));

        $winner = null;
        if ($row && $row['winner_kind'] !== null) {
            $at = Db::dtToMs($row['won_at']);
            $winner = ['kind' => $row['winner_kind'] === 'AI' ? 'AI' : ($row['winner_user_id'] === $userId ? 'ME' : 'USER'),
                'label' => $row['winner_kind'] === 'AI' ? $this->aiName($id, 'winner', $p['ai']) : ($row['winner_user_id'] === $userId ? '나' : '다른 입찰자'),
                'price' => (int) $row['win_price'], 'at' => Db::iso($at)];
            $step = min($step, intdiv($at - $startMs, $tick));
        } elseif ($now >= $startMs + $p['aiStep'] * $tick) {
            $winner = ['kind' => 'AI', 'label' => $this->aiName($id, 'winner', $p['ai']), 'price' => self::price($p, $p['aiStep']), 'at' => Db::iso($startMs + $p['aiStep'] * $tick)];
            $step = $p['aiStep'];
        }
        $status = $now < $pre ? 'soon' : ($now < $startMs ? 'open' : ($winner || $now >= $end ? 'ended' : 'live'));

        $real = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_live_entries WHERE round_id = ?', [$id])['n'] ?? 0);
        $mine = $userId !== null && $this->db->one('SELECT 1 FROM kg_live_entries WHERE round_id = ? AND user_id = ?', [$id, $userId]) !== null;
        $k = intdiv(max(0, $now - $pre), 5000);
        $ramp = $status === 'open' ? 100 + intdiv(900 * ($now - $pre), max(1, $startMs - $pre)) : 1000;
        $aiShown = $status === 'soon' ? 0 : self::crowd($id, $p['ai'], $status === 'ended' ? intdiv(min($now, $end) - $pre, 5000) : $k, $ramp);

        return [
            'id' => $id, 'opensAt' => Db::iso($pre), 'startsAt' => Db::iso($startMs), 'endsAt' => Db::iso($end), 'status' => $status,
            'item' => array_intersect_key($p['item'], array_flip(['id', 'name', 'category', 'emoji', 'img', 'credit', 'detail'])),
            'startPrice' => $p['start'], 'floorPrice' => $p['floor'], 'price' => self::price($p, $step), 'nextPrice' => self::price($p, min($p['steps'], $step + 1)),
            'step' => $step, 'steps' => $p['steps'], 'tickMs' => $tick,
            'real' => $real, 'ai' => $aiShown, 'viewers' => $status === 'soon' ? 0 : self::viewers($id, $real + $aiShown, $k), 'registered' => $mine, 'winner' => $winner,
            'log' => $this->log($id, $p, $status, $startMs, $pre, $now, $step, $tick, $winner),
        ];
    }

    /** 최근 기록 8줄 (새것이 위). AI 기록은 회차 번호로 정해지고 실제 참가자 입장은 표에서 읽는다. */
    private function log(string $id, array $p, string $status, int $start, int $pre, int $now, int $step, int $tick, ?array $winner): array
    {
        $ev = [];
        if ($status === 'open') {
            $k = intdiv($now - $pre, 10_000);
            for ($i = max(0, $k - 7); $i <= $k; $i++) $ev[] = [$pre + $i * 10_000, 'ai', $this->aiName($id, "reg$i", $p['ai']) . (self::fnv("rl$i:$id") % 5 === 0 ? ' 신청 취소' : ' 사전 신청')];
        } elseif ($status !== 'soon') {
            $ev[] = [$start, 'sys', '경매 시작 · ' . number_format($p['start']) . '원'];
            for ($i = max(1, $step - 7); $i <= $step; $i++) {
                $who = $this->aiName($id, "ev$i", $p['ai']);
                $r = self::fnv("act$i:$id") % 10;
                $want = self::price($p, min($p['steps'], $i + 1 + self::fnv("w$i:$id") % 12));
                $ev[] = [$start + $i * $tick, 'ai', match (true) {
                    $r < 6 => "$who 희망가 " . number_format($want) . '원 입찰',
                    $r < 8 => "$who 입장",
                    default => "$who 입찰 포기 · 퇴장",
                }];
            }
            if ($winner) $ev[] = [self::isoMs($winner['at']) + 1, $winner['kind'] === 'AI' ? 'ai' : 'win', $winner['label'] . ' 낙찰 · ' . number_format($winner['price']) . '원'];
        }
        foreach ($this->db->all('SELECT created_at FROM kg_live_entries WHERE round_id = ? ORDER BY created_at DESC LIMIT 3', [$id]) as $r) {
            $ev[] = [Db::dtToMs($r['created_at']), 'user', '실제 참가자 입장'];
        }
        usort($ev, fn ($a, $b) => $b[0] <=> $a[0]);
        return array_map(fn ($e) => ['at' => Db::iso($e[0]), 'kind' => $e[1], 'text' => $e[2]], array_slice($ev, 0, 8));
    }

    /**
     * 지난 경매 결과 (최근 24시간, 끝난 회차만, 새것이 위). 회차 값은 번호로 정해지므로 낙찰 기록 표만 한 번 읽는다.
     * @return array{now:string, rounds:list<array<string,mixed>>}
     */
    public function results(?string $userId): array
    {
        $now = $this->clock();
        $per = $this->periodMs();
        $tick = $this->c('tickSec') * 1000;
        $dur = $this->c('durationSec') * 1000;
        $cur = intdiv($now, $per) * $per;
        $n = intdiv(86_400_000, $per);
        $rows = [];
        foreach ($this->db->all('SELECT id, winner_kind, winner_user_id, win_price FROM kg_live_rounds WHERE starts_at >= ? AND winner_kind IS NOT NULL',
            [Db::msToDt($cur - $n * $per)]) as $r) $rows[$r['id']] = $r;
        $out = [];
        for ($i = 0; $i <= $n; $i++) {
            $start = $cur - $i * $per;
            $id = self::idOf($start);
            $p = $this->plan($id);
            $row = $rows[$id] ?? null;
            if ($row) {
                $mine = $userId !== null && $row['winner_user_id'] === $userId;
                $w = ['kind' => $row['winner_kind'] === 'AI' ? 'AI' : ($mine ? 'ME' : 'USER'), 'price' => (int) $row['win_price']];
            } elseif ($now >= $start + $p['aiStep'] * $tick || $now >= $start + $dur) {
                $w = ['kind' => 'AI', 'price' => self::price($p, $p['aiStep'])];
            } else continue; // 아직 진행 중
            $out[] = ['id' => $id, 'startsAt' => Db::iso($start),
                'item' => array_intersect_key($p['item'], array_flip(['id', 'name', 'category', 'emoji', 'img'])),
                'startPrice' => $p['start'], 'winPrice' => $w['price'], 'winner' => $w['kind']];
        }
        return ['now' => Db::iso($now), 'rounds' => $out];
    }

    public function overview(?string $userId): array
    {
        $now = $this->clock();
        $cur = intdiv($now, $this->periodMs()) * $this->periodMs();
        return [
            'now' => Db::iso($now), 'current' => $this->view($cur, $userId), 'next' => $this->view($cur + $this->periodMs(), $userId),
            'policy' => ['joinPoints' => $this->c('joinPoints'), 'winPoints' => $this->c('winPoints'), 'preMin' => $this->c('preMin'), 'periodMin' => $this->c('periodMin')],
        ];
    }

    private function ensureRow(string $id, int $startMs): void
    {
        $this->db->run('INSERT IGNORE INTO kg_live_rounds (id, starts_at, item_id) VALUES (?, ?, ?)', [$id, Db::msToDt($startMs), (string) $this->plan($id)['item']['id']]);
    }

    /** 사전 신청(시작 20분 전부터) 또는 진행 중 입장. 회차마다 한 번 참가 포인트 */
    public function register(string $userId, string $id): array
    {
        $start = $this->startOf($id);
        $v = $this->view($start, $userId);
        if ($v['status'] === 'soon') throw ApiError::conflict('LIVE_NOT_OPEN', "시작 {$this->c('preMin')}분 전부터 신청할 수 있어요");
        if ($v['status'] === 'ended') throw ApiError::conflict('LIVE_ENDED', '이미 끝난 경매예요');
        $got = $this->db->tx(function () use ($userId, $id, $start) {
            $this->ensureRow($id, $start);
            $n = $this->db->run('INSERT IGNORE INTO kg_live_entries (round_id, user_id) VALUES (?, ?)', [$id, $userId])->rowCount();
            return $n ? $this->ledger->credit($userId, $this->c('joinPoints'), '실시간 경매 참가', "live:join:$id") : 0;
        });
        return ['credited' => $got, 'round' => $this->view($start, $userId), 'points' => $this->balance($userId)];
    }

    /** 지금 가격에 낙찰. 먼저 누른 한 명만 낙찰되고, AI 낙찰 시점이 지나면 마감 */
    public function buy(string $userId, string $id): array
    {
        $start = $this->startOf($id);
        $p = $this->plan($id);
        $tick = $this->c('tickSec') * 1000;
        $r = $this->db->tx(function () use ($userId, $id, $start, $p, $tick) {
            $this->ensureRow($id, $start);
            $this->db->run('INSERT IGNORE INTO kg_live_entries (round_id, user_id) VALUES (?, ?)', [$id, $userId]);
            $row = $this->db->one('SELECT winner_kind FROM kg_live_rounds WHERE id = ? FOR UPDATE', [$id]);
            if ($row['winner_kind'] !== null) return 'taken';
            $now = $this->clock();
            if ($now < $start) return 'early';
            if ($now >= $start + $this->c('durationSec') * 1000) return 'ended';
            $step = intdiv($now - $start, $tick);
            if ($step >= $p['aiStep']) {
                $this->db->run("UPDATE kg_live_rounds SET winner_kind = 'AI', win_price = ?, won_at = ? WHERE id = ?", [self::price($p, $p['aiStep']), Db::msToDt($start + $p['aiStep'] * $tick), $id]);
                return 'taken';
            }
            $this->db->run("UPDATE kg_live_rounds SET winner_kind = 'USER', winner_user_id = ?, win_price = ?, won_at = ? WHERE id = ?", [$userId, self::price($p, $step), Db::msToDt($now), $id]);
            $this->ledger->credit($userId, $this->c('joinPoints'), '실시간 경매 참가', "live:join:$id");
            return $this->ledger->credit($userId, $this->c('winPoints'), '실시간 경매 낙찰', "live:win:$id");
        });
        if ($r === 'early') throw ApiError::conflict('LIVE_NOT_STARTED', '아직 시작 전이에요');
        if ($r === 'ended') throw ApiError::conflict('LIVE_ENDED', '이미 끝난 경매예요');
        if ($r === 'taken') throw ApiError::conflict('LIVE_TAKEN', '다른 참가자가 먼저 낙찰했어요');
        return ['credited' => $r, 'round' => $this->view($start, $userId), 'points' => $this->balance($userId)];
    }

    private static function isoMs(string $iso): int { return (int) round((float) (new \DateTimeImmutable($iso))->format('U.v') * 1000); }

    private function balance(string $userId): int
    {
        return (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$userId])['balance'] ?? 0);
    }
}
