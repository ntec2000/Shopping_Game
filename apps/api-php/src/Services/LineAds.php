<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\{Db,Config};
use Kkb\Http\ApiError;

/**
 * 메시지 아래 광고줄(스위치 lineads). 까까바가 직접 내는 광고 둘만: 문구·그림·링크는 kg_app_config의 'lineads' 한 줄.
 * 회원 기기가 자기가 보낸 글 아래에 그리고, 누르면 앱 안 광고 페이지에서 10초를 본 뒤 기존 광고 포인트(Campaigns::reward)를 받는다.
 * 대화 내용은 서버로 오지 않는다.
 */
final class LineAds
{
    public const WAIT_MS = 10_000;
    private const IDS = ['line-talk', 'line-app'];
    private const DEFAULTS = [
        ['id' => 'line-talk', 'on' => true, 'title' => '까까바톡', 'body' => '톡하고 게임하고 포인트 모아요', 'img' => '', 'href' => ''],
        ['id' => 'line-app', 'on' => true, 'title' => '까까바 앱', 'body' => '동네 가게 할인을 한곳에서', 'img' => '', 'href' => ''],
    ];

    public function __construct(private Db $db, private Config $cfg) {}

    public static function isLine(string $id): bool { return in_array($id, self::IDS, true); }

    /** 저장된 광고(관리자용 전체) */
    public function all(): array
    {
        $j = json_decode((string) ($this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'lineads'")['config_value'] ?? 'null'), true);
        $byId = [];
        foreach (is_array($j) ? $j : [] as $a) if (is_array($a) && self::isLine((string) ($a['id'] ?? ''))) $byId[$a['id']] = $a;
        return array_map(fn ($d) => array_merge($d, array_intersect_key($byId[$d['id']] ?? [], $d)), self::DEFAULTS);
    }

    /** 회원에게: 켜진 광고만. 스위치가 꺼져 있으면 빈 목록. 회원이면 오늘 이미 받은 광고와 남은 횟수도(누르기 전에 알리려고) */
    public function live(?string $uid = null): array
    {
        if (!$this->cfg->get('features.lineads')) return ['ads' => []];
        $ads = array_values(array_map(fn ($a) => array_diff_key($a, ['on' => 1]), array_filter($this->all(), fn ($a) => $a['on'])));
        $out = ['ads' => $ads, 'waitMs' => self::WAIT_MS];
        if ($uid !== null) {
            $day = Db::kstDay($this->db->nowMs());
            $policy = $this->cfg->get('features.designadmin') ? (new DesignAdmin($this->db))->policy() : ['dailyLimit' => 10, 'points' => 10];
            $n = (int) ($this->db->one('SELECT COUNT(confirmed) n FROM kg_ad_views WHERE uid = ? AND day_kst = ?', [$uid, $day])['n'] ?? 0);
            $done = array_column($this->db->all('SELECT ad FROM kg_ad_views WHERE uid = ? AND day_kst = ? AND confirmed IS NOT NULL', [$uid, $day]), 'ad');
            $out['got'] = array_values(array_map(fn ($a) => $a['id'], array_filter($ads, fn ($a) => in_array(hash('sha256', $a['id']), $done, true))));
            $out['left'] = max(0, (int) $policy['dailyLimit'] - $n); $out['points'] = (int) $policy['points'];
        }
        return $out;
    }

    /** 관리자 보기: 광고마다 오늘 끝까지 본 사람과 최근 7일 합계(날마다 센 사람을 더한 값). 누가 봤는지는 주지 않는다 */
    public function adminGet(string $uid, Mall $mall): array
    {
        $mall->admin($uid);
        $now = $this->db->nowMs(); $today = Db::kstDay($now); $from = Db::kstDay($now - 6 * 86_400_000);
        $ads = $this->all(); $hash = array_combine(array_map(fn ($a) => hash('sha256', $a['id']), $ads), array_column($ads, 'id'));
        $marks = implode(',', array_fill(0, count($hash), '?'));
        $n = [];
        foreach ($this->db->all("SELECT ad, SUM(day_kst = ?) today, COUNT(*) week FROM kg_ad_views WHERE ad IN ($marks) AND day_kst >= ? AND confirmed IS NOT NULL GROUP BY ad", [$today, ...array_keys($hash), $from]) as $r)
            $n[$hash[$r['ad']]] = ['today' => (int) $r['today'], 'week' => (int) $r['week']];
        return ['ads' => array_map(fn ($a) => $a + ['done' => $n[$a['id']] ?? ['today' => 0, 'week' => 0]], $ads)];
    }

    /** 관리자 저장: 할 일별 서명표(톡 서버 2단계 인증) 필요. 보낸 광고만 바꾸고 빠진 광고는 지금 값 그대로. 그림은 앱 안 경로, 링크는 앱 안 주소(#/) 또는 https만 */
    public function adminSave(string $uid, Mall $mall, array $body): array
    {
        $me = $mall->admin($uid);
        if (!ShopDocs::ticket($this->db, $body['ticket'] ?? null, $me, 'lineads', 'save')) throw new ApiError(403, 'TICKET_REQUIRED', '2단계 인증을 다시 확인해 주세요');
        $in = $body['ads'] ?? null;
        if (!is_array($in) || count($in) > count(self::IDS)) throw ApiError::badRequest('BAD_ADS', '광고 목록을 확인해 주세요');
        $out = [];
        foreach ($this->all() as $cur) $out[$cur['id']] = $cur;
        $seen = [];
        foreach ($in as $a) {
            $id = is_array($a) ? ($a['id'] ?? null) : null;
            if (!is_string($id) || !self::isLine($id) || isset($seen[$id])) throw ApiError::badRequest('BAD_ADS', '광고 번호를 확인해 주세요');
            $seen[$id] = true;
            if (!is_bool($a['on'] ?? null)) throw ApiError::badRequest('BAD_ADS', '켜기 값을 확인해 주세요');
            $s = fn (string $k, int $max) => is_string($a[$k] ?? '') && mb_strlen(trim($a[$k] ?? '')) <= $max ? trim($a[$k] ?? '') : throw ApiError::badRequest('BAD_ADS', '글이 너무 길어요');
            $title = $s('title', 20); $text = $s('body', 40); $img = $s('img', 200); $href = $s('href', 300);
            if ($title === '') throw ApiError::badRequest('BAD_ADS', '광고 이름을 적어 주세요');
            // 그림은 이 앱 안 파일만: //다른주소(바깥 사이트로 접속 주소가 넘어감)와 ..(폴더 벗어나기)를 막는다
            if ($img !== '' && (preg_match('#^/[A-Za-z0-9._/-]+\.(webp|png|jpe?g|svg)$#D', $img) !== 1 || str_starts_with($img, '//') || str_contains($img, '..'))) throw ApiError::badRequest('BAD_ADS', '그림은 앱 안 그림 주소만 쓸 수 있어요');
            if ($href !== '' && preg_match('#^(\#/[A-Za-z0-9/_?=&-]*|https://[A-Za-z0-9.-]+(/[^\s<>"\']*)?)$#D', $href) !== 1) throw ApiError::badRequest('BAD_ADS', '링크는 앱 안 주소나 https 주소만 쓸 수 있어요');
            $out[$id] = ['id' => $id, 'on' => $a['on'], 'title' => $title, 'body' => $text, 'img' => $img, 'href' => $href];
        }
        $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('lineads', ?, 'lineads')", [json_encode(array_values($out), JSON_UNESCAPED_UNICODE)]);
        $this->db->run('INSERT INTO kg_admin_audit (ip_hash, action, ok, detail) VALUES (?, ?, 1, ?)', [substr(hash('sha256', 'talk:' . $me), 0, 16), 'lineads.save', json_encode(['admin' => $me], JSON_UNESCAPED_UNICODE)]);
        return ['ads' => $this->all()];
    }
}
