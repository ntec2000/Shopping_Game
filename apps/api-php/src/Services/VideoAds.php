<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 영상 광고의 덧붙임(누르면 갈 곳, 톡 팝업 자리)과 까까바 공식 SNS 영상 목록. kg_app_config 'videoads' 한 줄에 둔다.
 * SNS 영상을 본 것에는 포인트를 주지 않는다(유튜브는 시청 보상을 금지한다). 링크마다 적은 까까바 광고 글을 10초 본 것에만 준다. 영상을 틀었는지는 받지도 보지도 않는다.
 */
final class VideoAds
{
    private const HOSTS = '#^https://(?:(?:www\.|m\.)?youtube\.com|youtu\.be|(?:www\.)?tiktok\.com|(?:www\.)?instagram\.com|(?:www\.)?threads\.(?:com|net)|(?:m\.)?blog\.naver\.com)/[^\s<>"\'\\\\]{1,250}$#D';
    private const LINK = '#^(\#/[A-Za-z0-9/_?=&-]*|https://[A-Za-z0-9.-]+(/[^\s<>"\'\\\\]*)?)$#D';
    public const SPOTS = ['', 'guest', 'owner', 'partner'];
    private const YT = [
        ['I7fpN-Fjt7E', '결제 후 다음 이용 할인권 안내', '결제하고 받은 할인권을 다음에 어떻게 쓰는지 알려 드려요.'],
        ['XppwKyP3_Ok', '할인받고, 결제 후에 또 할인권까지', '할인받아 결제하고, 결제한 뒤에 할인권도 받아 보세요.'],
        ['FMKX3ish2jA', '까까바 이용자들의 혜택', '까까바를 쓰는 분들이 받는 혜택을 모았어요.'],
        ['MPPiDvcal38', '까까바 제휴점 혜택', '우리 가게가 까까바 제휴점이 되면 받는 혜택을 소개해요.'],
        ['oTEhWTMz_tM', '제휴점 입점 안내, 회원가입과 매장 등록', '회원가입부터 매장 등록까지 입점 순서를 보여 드려요.'],
        ['KV8H3iMV8QU', '까까바 사장님 활용 방법', '사장님이 가게에서 까까바를 쓰는 방법을 알려 드려요.'],
        ['HF2DYjcrrGY', '가게 폰 준비, 직원 추가와 계산대 모드', '가게 폰을 준비하고 직원과 함께 쓰는 방법이에요.'],
    ];

    public function __construct(private readonly Db $db) {}

    private function read(): array
    {
        $x = json_decode((string) ($this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'videoads'")['config_value'] ?? 'null'), true);
        return ['links' => is_array($x['links'] ?? null) ? $x['links'] : [], 'sns' => is_array($x['sns'] ?? null) ? $x['sns']
            : array_map(fn ($v) => ['url' => "https://www.youtube.com/watch?v=$v[0]", 'title' => $v[1], 'text' => $v[2], 'on' => true], self::YT)];
    }

    /** @return array<string,array{href:string,spot:string}> */
    public function links(): array { return $this->read()['links']; }
    /** id는 주소로 정해져 제목이나 글을 고쳐도 같다(한 사람이 한 링크에서 한 번만 받는다) */
    public function sns(bool $all = false): array
    {
        $out = [];
        foreach ($this->read()['sns'] as $x) if ($all || $x['on']) $out[] = ['id' => 'sns-' . substr(hash('sha256', $x['url']), 0, 16), 'text' => (string) ($x['text'] ?? '')] + $x;
        return $out;
    }

    /** 읽고 고치고 쓰기를 한 번에: 두 관리자의 저장이 서로를 지우지 않는다 */
    private function change(string $me, string $action, callable $fn): array
    {
        return $this->db->tx(function () use ($me, $action, $fn) {
            $this->db->run("INSERT IGNORE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('videoads', 'null', 'videoads')");
            $this->db->one("SELECT config_key FROM kg_app_config WHERE config_key = 'videoads' FOR UPDATE");
            $next = $fn($this->read());
            $this->db->run("UPDATE kg_app_config SET config_value = ? WHERE config_key = 'videoads'", [json_encode($next, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
            self::log($this->db, $me, $action);
            return $next;
        });
    }
    public static function log(Db $db, string $me, string $action, array $more = []): void
    {
        $db->run('INSERT INTO kg_admin_audit (ip_hash, action, ok, detail) VALUES (?, ?, 1, ?)', ['videoads', $action, json_encode(['by' => $me] + $more, JSON_UNESCAPED_UNICODE)]);
    }

    public static function checkLink(mixed $href, mixed $spot): array
    {
        if (!is_string($href) || strlen($href) > 300 || ($href !== '' && preg_match(self::LINK, $href) !== 1)) throw ApiError::badRequest('BAD_VIDEO', '링크는 앱 안 주소(#/)나 https 주소만 쓸 수 있어요');
        if (!in_array($spot, self::SPOTS, true)) throw ApiError::badRequest('BAD_VIDEO', '톡 팝업 자리를 골라 주세요');
        return ['href' => $href, 'spot' => $spot];
    }

    /** 톡 팝업 한 자리에는 영상 하나: 새로 고르면 예전 영상은 자리에서 빠진다 */
    public function setLink(string $me, string $id, array $link): void
    {
        $this->change($me, 'video.link', function (array $x) use ($id, $link) {
            if ($link['spot'] !== '') foreach ($x['links'] as $k => $v) if (($v['spot'] ?? '') === $link['spot']) $x['links'][$k]['spot'] = '';
            $x['links'][$id] = $link;
            return $x;
        });
    }

    /** 지운 영상의 갈 곳과 팝업 자리도 뺀다 */
    public function dropLink(string $me, string $id): void
    {
        $this->change($me, 'video.delete', function (array $x) use ($id) { unset($x['links'][$id]); return $x; });
    }

    public function setSns(string $me, mixed $list): array
    {
        if (!is_array($list) || !array_is_list($list) || count($list) > 60) throw ApiError::badRequest('BAD_SNS', '영상 링크는 60개까지예요');
        $out = [];
        foreach ($list as $x) {
            $url = is_array($x) ? ($x['url'] ?? null) : null; $title = is_array($x) ? ($x['title'] ?? null) : null;
            if (!is_string($url) || preg_match(self::HOSTS, $url) !== 1) throw ApiError::badRequest('BAD_SNS', '유튜브, 틱톡, 인스타그램, 스레드, 네이버 블로그의 https 주소만 쓸 수 있어요');
            if (!is_string($title) || trim($title) === '' || mb_strlen(trim($title)) > 60) throw ApiError::badRequest('BAD_SNS', '영상 제목은 1~60자예요');
            $text = $x['text'] ?? '';
            if (!is_string($text) || mb_strlen(trim($text)) > 120) throw ApiError::badRequest('BAD_SNS', '광고 문구는 120자까지예요');
            if (!is_bool($x['on'] ?? null) || isset($out[$url])) throw ApiError::badRequest('BAD_SNS', isset($out[$url]) ? '같은 주소가 두 번 있어요' : '보이기 값을 확인해 주세요');
            $out[$url] = ['url' => $url, 'title' => trim($title), 'text' => trim($text), 'on' => $x['on']];
        }
        return $this->change($me, 'video.sns', fn (array $x) => ['sns' => array_values($out)] + $x)['sns'];
    }
}
