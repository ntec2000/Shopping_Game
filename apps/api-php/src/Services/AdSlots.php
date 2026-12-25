<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 광고 자리 예약판(스위치 adslots). 가게가 내일부터 60일 안의 날을 골라 맨 위 띠 광고를 신청하고, 관리자가 승인하면 그날 보인다.
 * 하루 3자리, 가게마다 한 달 4번까지, 같은 날 한 번. 돈·포인트는 받지 않는다.
 */
final class AdSlots
{
    /** 고를 수 있는 나이대. 10대는 없다(만 19세 미만 제외) */
    public const AGES = ['20', '30', '40', '50', '60+'];
    /** 이보다 적은 대상은 신청·승인·내보내기를 하지 않는다(문의한 손님이 누구인지 좁혀지지 않게) */
    public const MIN_REACH = 50;
    /** 승인된 자리. 대상을 고른 광고는 'targeted'로 둬서, 옛 판으로 되돌려도 모두에게 보이지 않는다 */
    private const LIVE = "('approved','targeted')";

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Mall $mall) {}

    /** 달력: 그 달 날마다 승인된 자리 수와 내 신청 */
    public function board(string $uid, mixed $month): array
    {
        $shop = $this->shop($uid); [$from, $to] = self::month($month);
        $taken = []; foreach ($this->db->all("SELECT day, COUNT(*) n FROM kg_ad_slots WHERE state IN " . self::LIVE . " AND day >= ? AND day < ? GROUP BY day", [$from, $to]) as $r) $taken[$r['day']] = (int) $r['n'];
        return ['month' => substr($from, 0, 7), 'perDay' => $this->cfg->rule('adSlotsDay'), 'taken' => $taken, 'mine' => array_map(self::view(...), $this->db->all('SELECT * FROM kg_ad_slots WHERE shop_id = ? AND day >= ? AND day < ? ORDER BY day', [$shop, $from, $to]))];
    }
    public function book(string $uid, array $b): array
    {
        $shop = $this->shop($uid); $today = Db::kstDay($this->db->nowMs());
        $day = is_string($b['day'] ?? null) && preg_match('/^20\d{2}-\d{2}-\d{2}$/D', $b['day']) && checkdate((int) substr($b['day'], 5, 2), (int) substr($b['day'], 8, 2), (int) substr($b['day'], 0, 4)) ? $b['day'] : throw ApiError::badRequest('BAD_DAY', '날짜를 골라 주세요');
        if ($day <= $today || $day > date('Y-m-d', strtotime("$today +60 days"))) throw ApiError::badRequest('BAD_DAY', '내일부터 60일 안의 날을 골라 주세요');
        $title = self::text($b['title'] ?? null, 40); $body = self::text($b['body'] ?? null, 80); $target = $this->targetOn($b['target'] ?? null);
        if ($title === '') throw ApiError::badRequest('BAD_AD', '광고 제목을 적어 주세요');
        if (Campaigns::sensitive("$title $body")) throw ApiError::badRequest('SENSITIVE', '광고할 수 없는 말이 들어 있어요. 도박, 대출, 성인, 약물 같은 말은 쓸 수 없어요.');
        $this->db->one('SELECT id FROM kg_mall_shops WHERE id = ? FOR UPDATE', [$shop]);
        $live = "state IN ('pending','approved','targeted')";
        if ($this->db->one("SELECT 1 FROM kg_ad_slots WHERE shop_id = ? AND day = ? AND $live", [$shop, $day])) throw ApiError::conflict('SAME_DAY', '이 날에는 이미 신청했어요');
        $m = substr($day, 0, 7) . '-01';
        if ((int) $this->db->one("SELECT COUNT(*) n FROM kg_ad_slots WHERE shop_id = ? AND day >= ? AND day < ? AND $live", [$shop, $m, date('Y-m-d', strtotime("$m +1 month"))])['n'] >= 4) throw ApiError::conflict('MONTH_LIMIT', '한 달에 4번까지 신청할 수 있어요');
        if ((int) $this->db->one("SELECT COUNT(*) n FROM kg_ad_slots WHERE day = ? AND state IN " . self::LIVE, [$day])['n'] >= $this->cfg->rule('adSlotsDay')) throw ApiError::conflict('FULL', '이 날은 자리가 다 찼어요');
        // 대상 인원은 맨 뒤에, 미리 보기와 같은 하루 30번 안에서만 답한다(다른 오류와 견줘 인원을 알아내지 못하게)
        if ($target) { $this->ask($uid); if ($this->reachOf($target) < self::MIN_REACH) throw ApiError::badRequest('FEW', '대상이 50명보다 적어요. 범위를 넓혀 주세요'); }
        $id = bin2hex(random_bytes(16));
        $this->db->run("INSERT INTO kg_ad_slots (id, shop_id, day, title, body, state, created_at" . ($target ? ', target' : '') . ") VALUES (?, ?, ?, ?, ?, 'pending', NOW(3)" . ($target ? ', ?' : '') . ')', [$id, $shop, $day, $title, $body, ...($target ? [json_encode($target, JSON_UNESCAPED_UNICODE)] : [])]);
        return self::view($this->db->one('SELECT * FROM kg_ad_slots WHERE id = ?', [$id]));
    }
    /** 가게: 그날이 되기 전에 내 신청 취소 */
    public function cancel(string $uid, string $id): array
    {
        $shop = $this->shop($uid);
        if (!$this->db->run("UPDATE kg_ad_slots SET state = 'canceled' WHERE id = ? AND shop_id = ? AND state IN ('pending','approved','targeted') AND day > ?", [$id, $shop, Db::kstDay($this->db->nowMs())])->rowCount()) throw ApiError::notFound();
        return ['ok' => true];
    }
    /** 관리자: 기다리는 신청 */
    public function pending(string $uid): array
    {
        $this->on(); $this->mall->admin($uid);
        return ['slots' => array_map(fn ($r) => self::view($r) + ['shopName' => (string) $r['name'], 'taken' => (int) $r['taken']], $this->db->all("SELECT a.*, JSON_UNQUOTE(JSON_EXTRACT(s.data, '$.name')) name,
            (SELECT COUNT(*) FROM kg_ad_slots b WHERE b.day = a.day AND b.state IN " . self::LIVE . ") taken FROM kg_ad_slots a JOIN kg_mall_shops s ON s.id = a.shop_id WHERE a.state = 'pending' AND a.day > ? ORDER BY a.day, a.created_at LIMIT 100", [Db::kstDay($this->db->nowMs())]))];
    }
    public function decide(string $uid, string $id, bool $ok): array
    {
        $this->on(); $this->mall->admin($uid);
        $r = $this->db->one("SELECT * FROM kg_ad_slots WHERE id = ? AND state = 'pending' FOR UPDATE", [$id]) ?? throw ApiError::notFound();
        $t = self::targetOf($r);
        if ($ok && $t && $this->reachOf($t, true) < self::MIN_REACH) throw ApiError::conflict('FEW', '대상이 50명보다 적어 승인할 수 없어요. 거절할 때 가게에는 인원을 알리지 마세요');
        if ($ok && (int) $this->db->one("SELECT COUNT(*) n FROM kg_ad_slots WHERE day = ? AND state IN " . self::LIVE . " FOR UPDATE", [$r['day']])['n'] >= $this->cfg->rule('adSlotsDay')) throw ApiError::conflict('FULL', '이 날은 자리가 다 찼어요');
        $this->db->run('UPDATE kg_ad_slots SET state = ? WHERE id = ?', [$ok ? ($t ? 'targeted' : 'approved') : 'rejected', $id]);
        return $this->pending($uid);
    }
    /** 오늘 보일 띠 광고(Ads::list가 맨 위 자리에 섞는다). 스위치가 꺼졌거나 표가 없으면 빈 목록 */
    public static function today(Db $db, Config $cfg): array
    {
        if (!$cfg->get('features.adslots')) return [];
        // 대상을 고른 광고는 공개 목록(모두 같은 캐시)에 넣지 않는다. /v1/ads/mine에서 서버가 골라 준다
        $q = "SELECT id, shop_id, title, body FROM kg_ad_slots WHERE day = ? AND state = 'approved'%s ORDER BY created_at"; $d = [Db::kstDay($db->nowMs())];
        try { $rows = $db->all(sprintf($q, ' AND target IS NULL'), $d); }
        catch (\PDOException $e) { if (($e->errorInfo[0] ?? '') !== '42S22') return []; try { $rows = $db->all(sprintf($q, ''), $d); } catch (\PDOException) { return []; } } // 칸이 없을 때(0067 전)만 예전대로
        return array_map(fn ($r) => ['id' => 'slot-' . $r['id'], 'slot' => 'top', 'label' => '광고', 'title' => $r['title'], 'body' => $r['body'], 'href' => '#/mall?shop=' . $r['shop_id'], 'cta' => '가게 보기', 'tone' => 'mint'], $rows);
    }

    /** 가게: 대상 어림 인원. 50명보다 적으면 숫자 없이 알려 준다. 회원당 하루 30번 */
    public function reach(string $uid, array $q): array
    {
        $this->shop($uid); $t = $this->targetOn(['sex' => $q['sex'] ?? null, 'ages' => self::list($q['ages'] ?? ''), 'regions' => self::list($q['regions'] ?? ''), 'interests' => self::list($q['interests'] ?? '')]) ?? [];
        $this->ask($uid);
        $n = self::rough($this->reachOf($t)); return ['about' => $n, 'few' => $n === null];
    }

    /** 회원: 오늘 나에게 맞는 대상 광고(로그인한 회원만, 서버가 고른다). 동의를 거두면 다음 요청부터 빠진다.
     *  대상이 50명 아래로 줄었거나 보여 줄 사람 수가 다 찼으면 쉰다 */
    public function mine(string $uid): array
    {
        if (!$this->cfg->get('features.adslots') || !$this->cfg->get('features.adtarget')) return ['ads' => []];
        $year = (int) substr(Db::kstDay($this->db->nowMs()), 0, 4);
        $p = $this->db->one('SELECT sex, born, region, interests FROM kg_people WHERE uid = ? AND agreed_ms IS NOT NULL AND born IS NOT NULL AND born <= ?', [$uid, $year - 20]);
        if (!$p) return ['ads' => []];
        $stats = new Stats($this->db, $this->cfg, $this->mall); $out = [];
        foreach ($this->db->all("SELECT * FROM kg_ad_slots WHERE day = ? AND state = 'targeted' AND target IS NOT NULL ORDER BY created_at", [Db::kstDay($this->db->nowMs())]) as $r) {
            $t = self::targetOf($r); if (!$t || !self::fits($t, $p, $year)) continue;
            if ($this->reachOf($t, true) < self::MIN_REACH) continue; // 내보낼 때는 지금 수로 확인하되 가게에는 알리지 않는다. shortcut: 요청마다 센다(하루 3자리라 많지 않다). 회원이 많아지면 하루 한 번 센 값을 둔다
            // 오늘 처음 보는 사람만 센다. 한도는 UPDATE 조건으로 지켜 동시에 와도 넘지 않는다
            // 한 거래에서: 오늘 처음 적힌 사람만 shown을 올리고, 한도가 차서 못 올리면 적은 것도 되돌린다(동시에 여러 번 불러도 한 번)
            try { $this->db->tx(function () use ($stats, $uid, $r, $t) {
                if ($stats->firstToday($uid, 'slot-' . $r['id']) && !$this->db->run('UPDATE kg_ad_slots SET shown = shown + 1 WHERE id = ? AND shown < ?', [$r['id'], (int) ($t['cap'] ?? 4_000_000_000)])->rowCount()) throw new \OverflowException();
            }); } catch (\OverflowException) { continue; }
            $out[] = ['id' => 'slot-' . $r['id'], 'slot' => 'top', 'label' => '광고', 'title' => $r['title'], 'body' => $r['body'], 'href' => '#/mall?shop=' . $r['shop_id'], 'cta' => '가게 보기', 'tone' => 'mint', 'why' => isset($t['interests']) ? '내가 고른 관심사·나이대·지역에 맞춘 광고. 이 광고로 문의하면 가게가 내 관심사를 짐작할 수 있어요' : '내 정보에 맞춘 광고'];
        }
        return ['ads' => $out];
    }

    /** 대상 값 검사. 아무것도 고르지 않았으면 null(모두에게) */
    private function targetOn(mixed $t): ?array
    {
        if ($t === null || $t === []) return null;
        if (!is_array($t)) throw ApiError::badRequest('BAD_TARGET', '대상을 다시 골라 주세요');
        if (!$this->cfg->get('features.adtarget')) throw ApiError::badRequest('BAD_TARGET', '대상 고르기는 아직 쓸 수 없어요');
        $sex = $t['sex'] ?? null; $ages = $t['ages'] ?? []; $regions = $t['regions'] ?? []; $interests = $t['interests'] ?? []; $cap = $t['cap'] ?? null;
        $set = fn ($v, array $ok) => is_array($v) && count($v) <= count($ok) && array_diff($v, $ok) === [] && count(array_unique($v)) === count($v);
        if (!in_array($sex, [null, 'f', 'm'], true) || !$set($ages, self::AGES) || !$set($regions, Stats::REGIONS) || !$set($interests, Stats::INTERESTS) || count($interests) === 1 || !($cap === null || is_int($cap) && $cap >= self::MIN_REACH && $cap <= 10_000_000)) throw ApiError::badRequest('BAD_TARGET', '대상을 다시 골라 주세요. 보여 줄 사람 수는 50명 이상이에요');
        $out = array_filter(['sex' => $sex, 'ages' => array_values($ages), 'regions' => array_values($regions), 'interests' => array_values($interests), 'cap' => $cap], fn ($v) => $v !== null && $v !== []);
        return $out ?: null;
    }
    private static function targetOf(array $r): ?array { $t = isset($r['target']) ? json_decode((string) $r['target'], true) : null; return is_array($t) && $t ? $t : null; }
    private static function list(mixed $v): array { return is_string($v) && $v !== '' ? array_slice(explode(',', $v), 0, 20) : []; }
    /** 어림수: 50명 미만은 숫자 없음, 1,000명까지 50명 단위, 그 위는 100명 단위로 내린다(조건을 바꿔 빼 보기 어렵게) */
    public static function rough(int $n): ?int { return $n < self::MIN_REACH ? null : ($n <= 1000 ? intdiv($n, 50) * 50 : intdiv($n, 100) * 100); }
    private static function fits(array $t, array $p, int $year): bool
    {
        return (!isset($t['sex']) || $p['sex'] === $t['sex']) && (!isset($t['regions']) || in_array($p['region'], $t['regions'], true))
            && (!isset($t['ages']) || in_array(Stats::age($year - (int) $p['born']), $t['ages'], true))
            && (!isset($t['interests']) || array_intersect($t['interests'], explode(',', (string) $p['interests'])) !== []); // 하나라도 맞으면
    }
    /** 대상에 드는 동의한 성인 수. 태어난 해만 알아서 올해 - 태어난 해 ≥ 20인 사람만(만 19세 미만이 섞이지 않게) */
    /** 대상 인원. 가게에 답할 때는 그날 처음 센 값을 쓴다(하루 사이 늘고 준 것을 견줘 한 사람을 알아내지 못하게). $fresh는 승인·내보내기용 */
    private function reachOf(array $t, bool $fresh = false): int
    {
        $day = Db::kstDay($this->db->nowMs()); unset($t['cap']); foreach (['ages', 'regions', 'interests'] as $f) if (isset($t[$f])) { $t[$f] = array_values(array_unique($t[$f])); sort($t[$f]); } ksort($t); $k = hash('sha256', json_encode($t)); // 순서만 바꾼 조건은 같은 값
        if (!$fresh && ($n = $this->db->one('SELECT n FROM kg_ad_reach WHERE day = ? AND k = ?', [$day, $k]))) return (int) $n['n'];
        $n = $this->countReach($t);
        if (!$fresh) { $this->db->outside('DELETE FROM kg_ad_reach WHERE day < ?', [$day]); $this->db->outside('INSERT IGNORE INTO kg_ad_reach (day, k, n) VALUES (?, ?, ?)', [$day, $k, $n]); } // 거래 밖: 신청이 거절돼도 그날 값은 남는다
        return $n;
    }
    /** 하루 30번: 어림 인원 보기와 대상 신청을 함께 센다 */
    private function ask(string $uid): void
    {
        if ($this->db->hit('ar:' . substr(hash('sha256', $uid), 0, 33)) > 30) throw new ApiError(429, 'RATE_LIMITED', '오늘은 더 볼 수 없어요. 내일 다시 봐 주세요', 3_600_000);
    }
    private function countReach(array $t): int
    {
        $y = (int) substr(Db::kstDay($this->db->nowMs()), 0, 4); $w = ['agreed_ms IS NOT NULL', 'born IS NOT NULL', 'born <= ?']; $a = [$y - 20];
        if (isset($t['sex'])) { $w[] = 'sex = ?'; $a[] = $t['sex']; }
        if (isset($t['regions'])) { $w[] = 'region IN (' . implode(',', array_fill(0, count($t['regions']), '?')) . ')'; array_push($a, ...$t['regions']); }
        if (isset($t['interests'])) { $w[] = '(' . implode(' OR ', array_fill(0, count($t['interests']), 'FIND_IN_SET(?, interests)')) . ')'; array_push($a, ...$t['interests']); }
        if (isset($t['ages'])) {
            $or = []; foreach ($t['ages'] as $g) { if ($g === '60+') { $or[] = 'born <= ?'; $a[] = $y - 60; } else { $or[] = 'born BETWEEN ? AND ?'; array_push($a, $y - (int) $g - 9, $y - (int) $g); } }
            $w[] = '(' . implode(' OR ', $or) . ')';
        }
        $n = (int) $this->db->one('SELECT COUNT(*) n FROM kg_people WHERE ' . implode(' AND ', $w), $a)['n'];
        // 비밀 흔들림 ±3명: 그날의 소금과 대상 조건으로 정해진다(같은 날 같은 대상은 같은 값). 조건을 바꿔 빼 보며 한 사람을 알아내지 못하게
        $day = Db::kstDay($this->db->nowMs()); $this->db->run('INSERT IGNORE INTO kg_stat_salt (span, salt) VALUES (?, ?)', [$day, random_bytes(32)]);
        $salt = $this->db->one('SELECT salt FROM kg_stat_salt WHERE span = ?', [$day])['salt'];
        ksort($t); return max(0, $n + hexdec(substr(hash_hmac('sha256', 'reach:' . json_encode($t), $salt), 0, 4)) % 7 - 3);
    }

    private function on(): void { if (!$this->cfg->get('features.adslots')) throw ApiError::notFound(); }
    private function shop(string $uid): string { $this->on(); return $this->db->one("SELECT id FROM kg_mall_shops WHERE owner_id = ? AND status = 'APPROVED'", [$uid])['id'] ?? throw ApiError::notFound('가게가 없어요'); }
    private static function month(mixed $m): array
    {
        if (!is_string($m) || !preg_match('/^20\d{2}-(0[1-9]|1[0-2])$/D', $m)) throw ApiError::badRequest('BAD_MONTH', '달을 YYYY-MM으로 적어 주세요');
        return ["$m-01", date('Y-m-d', strtotime("$m-01 +1 month"))];
    }
    private static function text(mixed $v, int $max): string { return is_string($v) ? mb_substr(trim(preg_replace('/\s+/u', ' ', $v) ?? ''), 0, $max) : ''; }
    private static function view(array $r): array { $t = self::targetOf($r); return ['id' => $r['id'], 'day' => $r['day'], 'title' => $r['title'], 'body' => $r['body'], 'state' => $r['state'], 'target' => $t, 'shown' => $t && $r['day'] < gmdate('Y-m-d', time() + 32400) ? self::rough((int) ($r['shown'] ?? 0)) : null, 'ended' => $r['day'] < gmdate('Y-m-d', time() + 32400)]; } // 대상 광고의 보인 수는 끝난 뒤 어림수로만(적으면 null = 적음)
}
