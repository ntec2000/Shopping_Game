<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 앱 관리자 화면의 '포인트 설정'. 보기는 관리자, 바꾸기는 총괄 관리자만. 바꾼 값은 kg_app_config 'policy'에 겹쳐 쓰고
 * 누가 언제 무엇을 얼마로 바꿨는지 kg_admin_audit(ip_hash='points')에 남긴다.
 * 한도 값의 null은 '한도 없음'이다(활동 한도는 0, 하루 전체 한도는 아주 큰 값으로 저장).
 */
final class PointsPolicy
{
    public const NONE_TOTAL = 1_000_000_000;
    /** 키 => [최소, 최대, 한도 없음을 고를 수 있는지] */
    public const KEYS = [
        'talk.msgPoints' => [0, 100, false], 'video.adPoints' => [0, 5000, false], 'video.points' => [0, 5000, false], 'video.dailyLimit' => [0, 100, false], 'daily.caps.video' => [0, 100_000, false], 'ctxAd.viewPoints' => [0, 1000, false],
        'daily.caps.activity' => [10_000, 100_000, false], 'daily.total' => [1, 1_000_000, true], 'daily.caps.ctxad' => [0, 100_000, false],
        'welcome.points' => [0, 100_000, false], 'invite.points' => [0, 100_000, false], 'invite.max' => [0, 1000, false],
        'referral.points' => [0, 100_000, false], 'referral.slots' => [0, 2, false], 'referral.secondDays' => [0, 3650, false], 'referral.minDays' => [0, 365, false], 'referral.perDay' => [0, 100, false],
        'referralcash.pct1' => [0, 30, false], 'referralcash.pct2' => [0, 30, false], 'referralcash.holdDays' => [0, 90, false], // 소비 % 보상: 두 비율의 합은 30% 이하
        'kkbcoupon.rate' => [100, 100_000, false], 'kkbcoupon.dayPoints' => [10_000, 100_000, false], 'kkbcoupon.monthPoints' => [0, 3_000_000, false], 'kkbcoupon.allDayPoints' => [0, 100_000_000, false],
        // 계급별 진급 기준(누적 포인트)과 진급 축하 포인트
        'rank.at.1' => [1, 10_000_000, false], 'rank.at.2' => [1, 10_000_000, false], 'rank.at.3' => [1, 10_000_000, false], 'rank.at.4' => [1, 10_000_000, false], 'rank.at.5' => [1, 10_000_000, false], 'rank.at.6' => [1, 10_000_000, false], 'rank.at.7' => [1, 10_000_000, false], 'rank.at.8' => [1, 10_000_000, false], 'rank.at.9' => [1, 10_000_000, false], 'rank.at.10' => [1, 10_000_000, false], 'rank.at.11' => [1, 10_000_000, false], 'rank.at.12' => [1, 10_000_000, false], 'rank.at.13' => [1, 10_000_000, false], 'rank.at.14' => [1, 10_000_000, false], 'rank.at.15' => [1, 10_000_000, false], 'rank.at.16' => [1, 10_000_000, false], 'rank.at.17' => [1, 10_000_000, false], 'rank.at.18' => [1, 10_000_000, false],
        'rank.bonus.1' => [0, 100_000, false], 'rank.bonus.2' => [0, 100_000, false], 'rank.bonus.3' => [0, 100_000, false], 'rank.bonus.4' => [0, 100_000, false], 'rank.bonus.5' => [0, 100_000, false], 'rank.bonus.6' => [0, 100_000, false], 'rank.bonus.7' => [0, 100_000, false], 'rank.bonus.8' => [0, 100_000, false], 'rank.bonus.9' => [0, 100_000, false], 'rank.bonus.10' => [0, 100_000, false], 'rank.bonus.11' => [0, 100_000, false], 'rank.bonus.12' => [0, 100_000, false], 'rank.bonus.13' => [0, 100_000, false], 'rank.bonus.14' => [0, 100_000, false], 'rank.bonus.15' => [0, 100_000, false], 'rank.bonus.16' => [0, 100_000, false], 'rank.bonus.17' => [0, 100_000, false], 'rank.bonus.18' => [0, 100_000, false],
        'todayGames.min' => [1, 1000, false], 'todayGames.max' => [1, 1000, false], 'todayGames.count' => [0, 10, false],
    ];

    /** 1만 단위로만 고르는 하루 한도(사용자 12-23: 10,000P~100,000P, 처음 50,000P) */
    public const STEPS = ['daily.caps.activity' => 10_000, 'kkbcoupon.dayPoints' => 10_000];
    public static function step(string $k, int $v): void
    {
        $s = self::STEPS[$k] ?? 0;
        if ($s && ($v < 10_000 || $v > 100_000 || $v % $s)) throw ApiError::badRequest('BAD_POLICY', "$k 는 10,000~100,000 사이 10,000 단위예요");
    }
    /** 활동 한도를 하루 전체 한도보다 크게 바꾸면 전체 한도도 함께 올린다(서로 막아 못 쌓이는 일이 없게). 전체 한도를 활동 한도보다 작게 적으면 거절 */
    public static function raiseTotal(Config $cfg, array &$vals): void
    {
        $act = $vals['daily.caps.activity'] ?? (int) $cfg->get('daily.caps.activity');
        $tot = array_key_exists('daily.total', $vals) ? ($vals['daily.total'] ?? self::NONE_TOTAL) : (int) $cfg->get('daily.total');
        if ($act <= 0 || $tot >= $act) return;
        if (array_key_exists('daily.total', $vals)) throw ApiError::badRequest('BAD_POLICY', '하루 전체 한도는 활동 한도보다 작을 수 없어요');
        $vals['daily.total'] = $act;
    }

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Mall $mall) {}

    public function get(string $uid): array
    {
        $this->mall->admin($uid);
        $out = [];
        foreach (self::KEYS as $k => [$min, $max, $none]) {
            $v = (int) $this->cfg->get($k);
            $out[$k] = $none && ($k === 'daily.total' ? $v >= self::NONE_TOTAL : $v <= 0) ? null : $v;
        }
        $keys = []; foreach (self::KEYS as $k => $x) $keys[$k] = ['min' => $x[0], 'max' => $x[1], 'none' => $x[2]] + (isset(self::STEPS[$k]) ? ['step' => self::STEPS[$k]] : []);
        return ['values' => $out, 'keys' => $keys, 'log' => $this->log()];
    }

    /** 최근 바꾼 기록 20개: 누가 언제 무엇을 얼마에서 얼마로 */
    private function log(): array
    {
        $out = [];
        foreach ($this->db->all("SELECT detail, at FROM kg_admin_audit WHERE ip_hash = 'points' AND action = 'points.policy' ORDER BY id DESC LIMIT 20") as $r) {
            $d = json_decode((string) $r['detail'], true); if (!is_array($d)) continue;
            $diff = [];
            foreach ((array) ($d['to'] ?? []) as $k => $v) if (isset(self::KEYS[$k]) && ($d['from'][$k] ?? null) !== $v) $diff[] = ['key' => $k, 'from' => $d['from'][$k] ?? null, 'to' => $v];
            if ($diff) $out[] = ['by' => (string) ($d['by'] ?? ''), 'at' => Db::dtToMs($r['at']), 'diff' => $diff];
        }
        return $out;
    }

    public function save(string $uid, array $b): array
    {
        $me = $this->mall->admin($uid, true);
        ContextCards::only($b, ['values']);
        $vals = $b['values'] ?? null;
        if (!is_array($vals) || !$vals || array_is_list($vals)) throw ApiError::badRequest('BAD_POLICY', '바꿀 값을 보내 주세요');
        $store = [];
        foreach ($vals as $k => $v) {
            if (!isset(self::KEYS[$k])) throw ApiError::badRequest('BAD_POLICY', "바꿀 수 없는 값이에요: $k");
            [$min, $max, $none] = self::KEYS[$k];
            if ($v === null && $none) { $store[$k] = $k === 'daily.total' ? self::NONE_TOTAL : 0; continue; }
            if (!is_int($v) || $v < $min || $v > $max) throw ApiError::badRequest('BAD_POLICY', "$k 는 {$min}~{$max} 사이 정수예요");
            self::step($k, $v);
            $store[$k] = $v;
        }
        $had = array_key_exists('daily.total', $store); self::raiseTotal($this->cfg, $store); if (!$had && isset($store['daily.total'])) $vals['daily.total'] = $store['daily.total'];
        $gMin = $store['todayGames.min'] ?? (int) $this->cfg->get('todayGames.min'); $gMax = $store['todayGames.max'] ?? (int) $this->cfg->get('todayGames.max');
        for ($i = 1, $last = 0; $i <= Ranks::TOP; $i++, $last = $n) if (($n = $store["rank.at.$i"] ?? (int) $this->cfg->get("rank.at.$i")) <= $last) throw ApiError::badRequest('BAD_POLICY', '진급 기준은 계급이 오를수록 커야 해요');
        if ($gMin > $gMax) throw ApiError::badRequest('BAD_POLICY', '게임 포인트 최소가 최대보다 커요');
        if (($store['referralcash.pct1'] ?? (int) ($this->cfg->get('referralcash.pct1') ?? 10)) + ($store['referralcash.pct2'] ?? (int) ($this->cfg->get('referralcash.pct2') ?? 10)) > 30) throw ApiError::badRequest('BAD_POLICY', '소비 보상 두 비율의 합은 30%를 넘을 수 없어요');
        return $this->db->tx(function () use ($store, $vals, $me) {
            $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'policy' FOR UPDATE");
            $cur = $row ? (json_decode((string) $row['config_value'], true) ?: []) : [];
            $old = [];
            foreach ($store as $k => $v) {
                $old[$k] = $this->cfg->get($k);
                $parts = explode('.', $k); $last = array_pop($parts); $ref = &$cur;
                foreach ($parts as $part) { if (!isset($ref[$part]) || !is_array($ref[$part])) $ref[$part] = []; $ref = &$ref[$part]; }
                $ref[$last] = $v; unset($ref);
            }
            $ver = 'points-' . gmdate('Ymd-His');
            $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', ?, ?)", [json_encode($cur), $ver]);
            $this->db->run("INSERT INTO kg_admin_audit (ip_hash, action, ok, detail) VALUES ('points', 'points.policy', 1, ?)", [json_encode(['by' => $me, 'from' => $old, 'to' => $vals], JSON_UNESCAPED_UNICODE)]);
            return ['ok' => true, 'version' => $ver];
        });
    }
}
