<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 한 줄 공지 티커 (공개 GET /v1/news, 관리자 GET·POST /v1/admin/news).
 * 관리자가 직접 쓴 긴급 공지·소식만 보여 준다. 외부 뉴스 연동은 보류(docs/news-ticker/README.md).
 * 설정은 kg_app_config 의 'news' 행(JSON). 표를 새로 만들 필요 없음. 기능이 꺼져 있으면 빈 목록.
 */
final class News
{
    public const DEFAULTS = ['speed' => 'normal', 'manual' => []]; // manual: [{text, href?, urgent?, until?}]

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    public function feed(): array
    {
        if ((int) ($this->cfg->get('features')['news'] ?? 0) !== 1) return ['on' => false, 'items' => []];
        $s = $this->settings();
        $items = [];
        foreach ($s['manual'] as $m) {
            $until = !empty($m['until']) ? strtotime((string) $m['until']) : false;
            if ($until !== false && $until < time()) continue; // 끝난 공지는 빼기
            $items[] = ['title' => (string) $m['text'], 'href' => $m['href'] ?? null, 'source' => '', 'urgent' => (bool) ($m['urgent'] ?? false)];
        }
        usort($items, fn ($a, $b) => $b['urgent'] <=> $a['urgent']); // 긴급 먼저 (나머지는 쓴 순서)
        return ['on' => true, 'speed' => $s['speed'], 'items' => $items];
    }

    public function settings(): array
    {
        try { $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'news'"); }
        catch (\PDOException) { $row = null; }
        $v = $row ? json_decode((string) $row['config_value'], true) : null;
        return array_replace(self::DEFAULTS, is_array($v) ? $v : []);
    }

    /** 관리자 저장: 문구 80자, 링크는 앱 경로(#/)·https만, 끝나는 때(한국 시간) 선택. 최대 10줄 */
    public function save(array $b): array
    {
        $speed = in_array($b['speed'] ?? null, ['slow', 'normal', 'fast'], true) ? $b['speed'] : 'normal';
        $manual = [];
        foreach (array_slice(is_array($b['manual'] ?? null) ? $b['manual'] : [], 0, 10) as $m) {
            $t = trim(preg_replace('/[\x00-\x1F\x7F\s]+/u', ' ', strip_tags((string) ($m['text'] ?? ''))) ?? '');
            if ($t === '') continue;
            if (mb_strlen($t) > 80) throw ApiError::badRequest('BAD_NEWS', '공지는 80자까지예요');
            $href = trim((string) ($m['href'] ?? ''));
            if ($href !== '' && !preg_match('~^(#/[\w\-/?=&]*|https://[^\s"<>]{4,400})$~', $href)) throw ApiError::badRequest('BAD_NEWS', '링크는 #/로 시작하는 앱 주소나 https:// 주소만 돼요');
            $until = (string) ($m['until'] ?? '');
            $manual[] = array_filter(['text' => $t, 'href' => $href ?: null, 'urgent' => (bool) ($m['urgent'] ?? false),
                'until' => preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/', $until) ? substr($until, 0, 16) . '+09:00' : null], fn ($x) => $x !== null);
        }
        $v = ['speed' => $speed, 'manual' => $manual];
        $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('news', ?, ?)", [json_encode($v, JSON_UNESCAPED_UNICODE), 'news-' . gmdate('Ymd-His')]);
        return ['ok' => true] + $v;
    }
}
