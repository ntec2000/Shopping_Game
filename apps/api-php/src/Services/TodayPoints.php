<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/** 회원과 승패에 관계없이 한국 날짜마다 한 번 확정한다. */
final class TodayPoints
{
    /** 포인트를 주지 않는 게임: 카지노 모양 게임과, 재미로만 하는 화투(matgo, koikoi) */
    public const CASINO = ['matgo', 'koikoi', 'roulette', 'slot', 'blackjack', 'baccarat', 'vpoker', 'hilo', 'dice', 'keno', 'plinko', 'giftbox'];
    /** 오늘의 게임: 날마다 고른 게임 몇 개는 그 게임의 최대값(30P) */
    public const TODAY_GAMES = 3;

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}
    /** 오늘의 게임(게임 3~30P, 날마다 고른 게임 최대값, 홀덤 0P)은 스위치 todaygames를 켰을 때만 */
    private function games(): bool { return (bool) $this->cfg->get('features.todaygames'); }

    public static function catalog(): array
    {
        return json_decode(file_get_contents(__DIR__ . '/today-points-ids.json'), true, 512, JSON_THROW_ON_ERROR);
    }

    private function transaction(callable $fn): mixed
    {
        return $this->db->pdo->inTransaction() ? $fn() : $this->db->tx($fn);
    }

    private function setting(bool $lock = false): bool
    {
        $row = $this->db->one('SELECT enabled FROM kg_today_points_settings WHERE id=1' . ($lock ? ' FOR UPDATE' : ''));
        return (bool) ($row['enabled'] ?? false);
    }

    public function enabled(): bool
    {
        return (int) $this->cfg->get('features.activity') === 1 && $this->setting();
    }

    private function defaults(): array
    {
        // 활동은 정해진 값(두 배 없음), 게임만 날마다 바뀐다
        return ['hotCount'=>$this->games() ? 0 : 3, 'hotMin'=>2, 'hotMax'=>3,
            'items'=>array_map(fn ($item) => $item + ($this->games() && str_starts_with($item['id'], 'game:') ? ['min'=>3, 'max'=>30] : ['min'=>30, 'max'=>30]), self::catalog())];
    }

    private function rules(?string $day = null): array
    {
        $row = $day === null
            ? $this->db->one('SELECT rules_json FROM kg_today_points_rules ORDER BY effective_day DESC LIMIT 1')
            : $this->db->one('SELECT rules_json FROM kg_today_points_rules WHERE effective_day<=? ORDER BY effective_day DESC LIMIT 1', [$day]);
        if (!$row) return $this->defaults();
        $rules = json_decode($row['rules_json'], true, 512, JSON_THROW_ON_ERROR); // 저장한 뒤에 새로 생긴 게임은 처음 값으로 더한다
        $rules['items'] = [...$rules['items'], ...array_values(array_filter($this->defaults()['items'], fn ($i) => !in_array($i['id'], array_column($rules['items'], 'id'), true)))];
        return $rules;
    }

    /** 게임 포인트 [최소, 최대, 오늘의 게임 수] (관리자 설정, 범위를 벗어나면 맞춘다) */
    private function gameRange(): array
    {
        $min = max(1, min(1000, (int) $this->cfg->get('todayGames.min'))); $max = max($min, min(1000, (int) $this->cfg->get('todayGames.max')));
        return [$min, $max, max(0, min(10, (int) $this->cfg->get('todayGames.count')))];
    }

    public static function nextDay(string $day): string
    {
        return (new \DateTimeImmutable($day, new \DateTimeZone('Asia/Seoul')))->modify('+1 day')->format('Y-m-d');
    }

    private function lockDay(string $day): bool
    {
        $this->db->run('INSERT IGNORE INTO kg_today_points_days (day) VALUES (?)', [$day]);
        return (bool) $this->db->one('SELECT generated FROM kg_today_points_days WHERE day=? FOR UPDATE', [$day])['generated'];
    }

    private static function rows(array $rows): array
    {
        return array_map(fn ($r) => array_replace($r, ['points'=>(int) $r['points'], 'hot'=>(bool) $r['hot']]), $rows);
    }

    /** 날짜 인자를 받지 않는다. 미래 난수는 생성하거나 공개하지 않는다. */
    public function today(): array
    {
        return $this->transaction(function () {
            $on = $this->setting(true);
            $day = Db::kstDay($this->db->nowMs());
            $reset = (new \DateTimeImmutable(self::nextDay($day), new \DateTimeZone('Asia/Seoul')))->getTimestamp() * 1000;
            if (!$on || (int) $this->cfg->get('features.activity') !== 1) return ['day'=>$day, 'resetAt'=>$reset, 'rows'=>[]];
            if (!$this->lockDay($day)) {
                $rules = $this->rules($day);
                $previous = (new \DateTimeImmutable($day))->modify('-1 day')->format('Y-m-d');
                $oldHot = array_column($this->db->all('SELECT id FROM kg_today_points WHERE day=? AND hot=1', [$previous]), 'id');
                $fixed = array_column(self::rows($this->db->all('SELECT id, points, hot FROM kg_today_points_fixed WHERE day=?', [$day])), null, 'id');
                // 게임은 두 배 대상이 아니다(오늘의 게임이 따로 있다)
                $isGame = fn ($id) => $this->games() && str_starts_with($id, 'game:');
                $candidates = array_values(array_filter(array_column($rules['items'], 'id'), fn ($id) => !$isGame($id) && !in_array($id, $oldHot, true) && !isset($fixed[$id])));
                $games = array_values(array_filter(array_column($rules['items'], 'id'), fn ($id) => $isGame($id) && !in_array(substr($id, 5), [...self::CASINO, 'holdem'], true) && !in_array($id, $oldHot, true) && !isset($fixed[$id])));
                $todayGames = [];
                [$gMin, $gMax, $gCount] = $this->gameRange();
                while (count($todayGames) < $gCount && $games) { $i = random_int(0, count($games) - 1); $todayGames[$games[$i]] = true; array_splice($games, $i, 1); }
                $hot = [];
                $count = max(0, $rules['hotCount'] - count(array_filter($fixed, fn ($r) => $r['hot'])));
                while (count($hot) < $count && $candidates) {
                    $index = random_int(0, count($candidates) - 1);
                    $hot[$candidates[$index]] = true;
                    array_splice($candidates, $index, 1);
                }
                foreach ($rules['items'] as $item) {
                    $id = $item['id'];
                    $isHot = $fixed[$id]['hot'] ?? (isset($hot[$id]) || isset($todayGames[$id]));
                    if ($isGame($id)) $item = ['min' => $gMin, 'max' => $gMax] + $item; // 게임 값은 관리자 '포인트 설정'을 따른다
                    $points = isset($fixed[$id]) ? $fixed[$id]['points'] : (isset($todayGames[$id]) ? $item['max'] : random_int($item['min'], $item['max']) * ($isHot ? random_int($rules['hotMin'], $rules['hotMax']) : 1));
                    $this->db->run('INSERT INTO kg_today_points (day,id,points,hot) VALUES (?,?,?,?)', [$day,$id,$points,(int)$isHot]);
                }
                $this->db->run('UPDATE kg_today_points_days SET generated=1 WHERE day=?', [$day]);
            }
            // 실제로 0P인 카지노형 게임(그리고 오늘의 게임을 켰을 때 홀덤)은 목록에 보이지 않게 뺀다
            $zero = fn (array $r) => str_starts_with($r['id'], 'game:') && (in_array(substr($r['id'], 5), self::CASINO, true) || (substr($r['id'], 5) === 'holdem' && $this->games()));
            return ['day'=>$day, 'resetAt'=>$reset, 'rows'=>array_values(array_filter(self::rows($this->db->all('SELECT id,points,hot FROM kg_today_points WHERE day=? ORDER BY id', [$day])), fn ($r) => !$zero($r)))];
        });
    }

    public function amount(string $act, ?string $game = null, ?int &$atMs = null): int
    {
        $today = $this->today();
        // 잠금 대기 뒤 정한 날짜와 원장 상한 날짜를 자정에도 일치시킨다.
        $atMs = min($this->db->nowMs(), $today['resetAt'] - 1);
        if ($act === 'game' && (in_array($game, self::CASINO, true) || ($game === 'holdem' && $this->games()))) return 0; // 오늘의 게임을 켜면 홀덤도 카지노 모양이라 0P
        $rows = array_column($today['rows'], 'points', 'id');
        // 게임 미지정·알 수 없는 게임은 일반 game 활동으로 돌아간다.
        $id = $act === 'game' ? 'game:' . ($game ?? '') : $act;
        return $rows[$id] ?? $rows[$act] ?? max(0, min(1000, (int) $this->cfg->get('activity.points')));
    }

    public function admin(): array
    {
        return $this->transaction(function () {
            $on = $this->setting(true);
            $day = Db::kstDay($this->db->nowMs());
            // 미래의 난수는 없으며 관리자가 직접 입력한 예약값만 돌려준다.
            return ['on'=>$on] + $this->rules() + ['fixed'=>self::rows($this->db->all('SELECT day,id,points,hot FROM kg_today_points_fixed WHERE day>=? ORDER BY day,id', [$day]))];
        });
    }

    private static function integer(mixed $v, int $min, int $max): int
    {
        if (!is_int($v) || $v < $min || $v > $max) throw ApiError::badRequest('INVALID_REQUEST', '포인트 설정 범위를 확인하세요.');
        return $v;
    }

    public function save(array $body): array
    {
        ContextCards::only($body, ['on','hotCount','hotMin','hotMax','items']);
        if (!is_bool($body['on'] ?? null)) throw ApiError::badRequest('INVALID_REQUEST', '켜기 값을 확인하세요.');
        $catalog = array_column(self::catalog(), 'name', 'id');
        $rules = ['hotCount'=>self::integer($body['hotCount'] ?? null, 0, count($catalog)),
            'hotMin'=>self::integer($body['hotMin'] ?? null, 1, 1000), 'hotMax'=>self::integer($body['hotMax'] ?? null, 1, 1000)];
        if ($rules['hotMin'] > $rules['hotMax'] || !is_array($body['items'] ?? null) || !array_is_list($body['items']) || count($body['items']) !== count($catalog)) throw ApiError::badRequest('INVALID_REQUEST', '전체 항목과 배수 범위를 확인하세요.');
        $items = [];
        foreach ($body['items'] as $item) {
            if (!is_array($item)) throw ApiError::badRequest('INVALID_REQUEST', '항목을 확인하세요.');
            ContextCards::only($item, ['id','min','max']);
            $id = $item['id'] ?? null;
            if (!is_string($id) || !isset($catalog[$id]) || isset($items[$id])) throw ApiError::badRequest('INVALID_REQUEST', '중복 또는 없는 항목이에요.');
            $min = self::integer($item['min'] ?? null, 0, 1000);
            $max = self::integer($item['max'] ?? null, 0, 1000);
            if ($min > $max || ($rules['hotCount'] > 0 && $max * $rules['hotMax'] > 1000)) throw ApiError::badRequest('INVALID_REQUEST', '배수를 곱해도 1,000P 이하여야 해요.');
            $items[$id] = ['id'=>$id,'name'=>$catalog[$id],'min'=>$min,'max'=>$max];
        }
        $rules['items'] = array_values($items);
        return $this->transaction(function () use ($body, $rules) {
            $this->setting(true);
            $day = self::nextDay(Db::kstDay($this->db->nowMs()));
            $this->db->run('INSERT INTO kg_today_points_rules (effective_day,rules_json) VALUES (?,?) ON DUPLICATE KEY UPDATE rules_json=VALUES(rules_json)', [$day,json_encode($rules, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
            $this->db->run('UPDATE kg_today_points_settings SET enabled=? WHERE id=1', [(int)$body['on']]);
            return $this->admin();
        });
    }

    public function fix(array $body): array
    {
        ContextCards::only($body, ['day','rows']);
        $day = $body['day'] ?? null;
        if (!is_string($day) || !preg_match('/^[1-9][0-9]{3}-[0-9]{2}-[0-9]{2}$/D', $day) || !checkdate((int)substr($day,5,2), (int)substr($day,8,2), (int)substr($day,0,4))) throw ApiError::badRequest('INVALID_REQUEST', '날짜를 확인하세요.');
        if (!is_array($body['rows'] ?? null) || !array_is_list($body['rows']) || count($body['rows']) > count(self::catalog())) throw ApiError::badRequest('INVALID_REQUEST', '항목을 확인하세요.');
        $ids = array_column(self::catalog(), 'name', 'id'); $rows = [];
        foreach ($body['rows'] as $row) {
            if (!is_array($row)) throw ApiError::badRequest('INVALID_REQUEST', '항목을 확인하세요.');
            ContextCards::only($row, ['id','points','hot']);
            $id = $row['id'] ?? null;
            if (!is_string($id) || !isset($ids[$id]) || isset($rows[$id]) || !is_bool($row['hot'] ?? null)) throw ApiError::badRequest('INVALID_REQUEST', '중복 또는 없는 항목이에요.');
            $rows[$id] = ['id'=>$id, 'points'=>self::integer($row['points'] ?? null,0,1000), 'hot'=>$row['hot']];
        }
        return $this->transaction(function () use ($day, $rows) {
            $this->setting(true);
            if ($day < Db::kstDay($this->db->nowMs())) throw ApiError::badRequest('INVALID_REQUEST', '지난 날짜는 바꿀 수 없어요.');
            if ($this->lockDay($day)) throw ApiError::conflict('DAY_FROZEN', '이미 공개한 날짜는 바꿀 수 없어요.');
            $this->db->run('DELETE FROM kg_today_points_fixed WHERE day=?', [$day]);
            foreach ($rows as $row) $this->db->run('INSERT INTO kg_today_points_fixed (day,id,points,hot) VALUES (?,?,?,?)', [$day,$row['id'],$row['points'],(int)$row['hot']]);
            return ['day'=>$day, 'rows'=>array_values($rows)];
        });
    }
}
