<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;

/**
 * 광고·공지 목록 (공개). 기본값은 data/ads.json, 관리자 페이지(5단계)가 kg_ads 표로 덮어쓴다.
 * 링크는 앱 안 경로(#/...) 또는 https 주소만 내보낸다.
 */
final class Ads
{
    public function __construct(private readonly Db $db, private readonly string $path) {}

    /** @param array $extra 오늘 예약된 띠 광고(AdSlots::today). 맨 앞에 붙는다 */
    public function list(array $extra = [], bool $track = false): array
    {
        $rows = null;
        try {
            $rows = $this->db->all("SELECT * FROM kg_ads WHERE active = 1 AND (starts_at IS NULL OR starts_at <= NOW()) AND (ends_at IS NULL OR ends_at > NOW()) ORDER BY sort_order, id");
        } catch (\PDOException) { $rows = null; } // 표가 아직 없으면 기본값
        $own = (bool) $rows; // 관리자가 올린 배너만 노출을 세고 멈춘다
        if (!$rows) {
            $j = is_file($this->path) ? json_decode((string) file_get_contents($this->path), true) : null;
            $rows = is_array($j['ads'] ?? null) ? $j['ads'] : [];
        }
        if ($own) {
            $rows = array_values(array_filter($rows, fn ($r) => empty($r['max_show']) || Stats::adCount($this->db, (string) $r['id'])['show'] < (int) $r['max_show']));
            if ($track) foreach ($rows as &$r) $r['track'] = true;
            unset($r);
        }
        $now = $this->db->nowMs();
        $plans = $this->db->all("SELECT s.id,s.name,s.intro FROM kg_month_plans p JOIN kg_stores s ON s.id=p.store_id
            WHERE p.status='APPROVED' AND s.status='APPROVED' AND p.plan_month=? ORDER BY p.id",[substr(Db::kstDay($now),0,7)]);
        if ($plans) {
            $ad = $plans[intdiv($now,900000)%count($plans)];
            array_unshift($rows,['id'=>'plan-'.$ad['id'],'slot'=>'top','label'=>'광고','title'=>$ad['name'],'body'=>$ad['intro'],
                'href'=>'#/prize?store='.$ad['id'],'cta'=>'무료 응모','tone'=>'mint']);
        }
        $out = [];
        foreach ([...$extra, ...$rows] as $r) {
            $slot = (string) ($r['slot'] ?? '');
            if (!in_array($slot, ['top', 'bottom', 'popup'], true)) continue;
            $href = (string) ($r['href'] ?? '');
            if ($href !== '' && !preg_match('~^(#/[\w\-/?=&]*|https://[^\s"<>]+)$~', $href)) $href = '';
            $tone = in_array($r['tone'] ?? null, ['purple', 'mint', 'ink'], true) ? $r['tone'] : null;
            $out[] = array_filter([
                'id' => (string) $r['id'], 'slot' => $slot, 'label' => self::s($r['label'] ?? null, 12), 'title' => self::s($r['title'] ?? '', 60) ?? '',
                'body' => self::s($r['body'] ?? null, 160), 'href' => $href ?: null, 'cta' => self::s($r['cta'] ?? null, 16), 'tone' => $tone,
                'perDay' => ($r['per_day'] ?? null) === null ? null : (int) $r['per_day'], 'track' => isset($r['track']) ? true : null,
            ], fn ($v) => $v !== null);
        }
        return ['ads' => $out];
    }

    private static function s(mixed $v, int $max): ?string
    {
        if ($v === null || $v === '') return null;
        return mb_substr((string) $v, 0, $max);
    }
}
