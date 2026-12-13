<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 경매 상품 상세: 기본값은 data/auctions.json, 관리자가 입력한 값(kg_auction_meta)이 있으면 그것이 우선.
 * 사진은 관리자가 올린 것만 저장한다(최대 6장, 긴 변 960px로 줄여 webp). 다른 사이트 사진을 자동으로 가져오지 않는다.
 */
final class AuctionMeta
{
    public const MAX_PHOTOS = 6;
    private const CONDITIONS = ['새상품', '미개봉', '이월 새상품', '전시', '리퍼브', '중고 S급', '중고 A급', '중고 B급'];
    public string $filePath = '';
    public string $uploadDir = '';
    private ?array $cache = null;

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    /** @return array<string, array> id → {emoji, detail, img, photos[], credit, sourceUrl, spec} */
    public function all(): array
    {
        if ($this->cache !== null) return $this->cache;
        $j = $this->filePath !== '' ? json_decode((string) @file_get_contents($this->filePath), true) : null;
        $out = [];
        foreach ((array) ($j['items'] ?? []) as $i) {
            $out[$i['id']] = ['emoji' => $i['emoji'] ?? null, 'detail' => $i['detail'] ?? null, 'spec' => $i['spec'] ?? null,
                'photos' => isset($i['img']) ? [$i['img']] : [], 'credit' => $i['credit'] ?? null, 'sourceUrl' => $i['source'] ?? null];
        }
        try {
            foreach ($this->db->all('SELECT * FROM kg_auction_meta') as $r) {
                $m = $out[$r['auction_id']] ?? ['emoji' => null, 'detail' => null, 'spec' => null, 'photos' => [], 'credit' => null, 'sourceUrl' => null];
                if ($r['detail'] !== null) $m['detail'] = $r['detail'];
                if ($r['spec_json'] !== null) $m['spec'] = json_decode($r['spec_json'], true);
                $photos = json_decode((string) ($r['photos_json'] ?? ''), true);
                if (is_array($photos) && $photos) { $m['photos'] = $photos; $m['credit'] = $r['credit']; }
                elseif ($r['credit'] !== null) $m['credit'] = $r['credit'];
                if ($r['source_url'] !== null) $m['sourceUrl'] = $r['source_url'];
                $out[$r['auction_id']] = $m;
            }
        } catch (\PDOException) { /* 0018 전: 파일 값만 */ }
        return $this->cache = $out;
    }

    /** 화면용 필드 */
    public function view(string $id): array
    {
        $m = $this->all()[$id] ?? null;
        if (!$m) return ['emoji' => null, 'detail' => null];
        return ['emoji' => $m['emoji'], 'detail' => $m['detail'], 'img' => $m['photos'][0] ?? null, 'photos' => $m['photos'], 'credit' => $m['credit'], 'sourceUrl' => $m['sourceUrl'], 'spec' => $m['spec']];
    }

    private function exists(string $id): void
    {
        if (!$this->db->one('SELECT 1 FROM kg_auction_items WHERE id = ?', [$id])) throw ApiError::notFound('없는 경매 상품이에요');
    }
    private function row(string $id): array
    {
        $this->db->run('INSERT IGNORE INTO kg_auction_meta (auction_id) VALUES (?)', [$id]);
        return $this->db->one('SELECT * FROM kg_auction_meta WHERE auction_id = ? FOR UPDATE', [$id]);
    }

    /** 관리자: 상세 저장 */
    public function save(string $id, array $b): array
    {
        $this->exists($id);
        $str = function ($v, int $max, string $name) { if ($v === null || $v === '') return null; if (!is_string($v) || mb_strlen($v) > $max) throw ApiError::badRequest('BAD_META', "$name 은(는) {$max}자까지예요"); return trim($v); };
        $list = function ($v, string $name) { if ($v === null) return []; if (!is_array($v) || count($v) > 12) throw ApiError::badRequest('BAD_META', "$name 은(는) 12개까지예요");
            return array_values(array_filter(array_map(fn ($x) => is_string($x) ? mb_substr(trim($x), 0, 40) : '', $v), fn ($x) => $x !== '')); };
        $s = is_array($b['spec'] ?? null) ? $b['spec'] : [];
        $cond = $s['condition'] ?? '새상품';
        if (!in_array($cond, self::CONDITIONS, true)) throw ApiError::badRequest('BAD_META', '상태는 ' . implode('·', self::CONDITIONS) . ' 중 하나예요');
        $list_price = $s['listPrice'] ?? 0;
        if (!is_int($list_price) || $list_price < 0 || $list_price > 10_000_000_000) throw ApiError::badRequest('BAD_META', '정가는 0~100억 원 숫자예요');
        $spec = ['condition' => $cond, 'listPrice' => $list_price, 'checks' => $list($s['checks'] ?? null, '검수 항목'), 'box' => $list($s['box'] ?? null, '구성품')];
        if (($w = $str($s['warranty'] ?? null, 60, '보증')) !== null) $spec['warranty'] = $w;
        $src = $str($b['sourceUrl'] ?? null, 300, '원문 링크');
        if ($src !== null && !preg_match('~^https://[^\s"<>]{4,290}$~', $src)) throw ApiError::badRequest('BAD_META', '원문 링크는 https:// 주소만 돼요');
        $detail = $str($b['detail'] ?? null, 1000, '설명');
        $credit = $str($b['credit'] ?? null, 120, '사진 제공');
        $this->db->tx(function () use ($id, $detail, $spec, $credit, $src) {
            $this->row($id);
            $this->db->run('UPDATE kg_auction_meta SET detail = ?, spec_json = ?, credit = ?, source_url = ? WHERE auction_id = ?', [$detail, json_encode($spec, JSON_UNESCAPED_UNICODE), $credit, $src, $id]);
        });
        $this->cache = null;
        return ['id' => $id] + $this->view($id);
    }

    /** 관리자: 사진 1장 추가 (data:image/...;base64) */
    public function addPhoto(string $id, mixed $data): array
    {
        $this->exists($id);
        $img = $this->decode($data);
        if ($this->uploadDir === '' || (!is_dir($this->uploadDir) && !@mkdir($this->uploadDir, 0755, true))) throw new ApiError(503, 'UPLOAD_DIR', '사진 저장 폴더를 만들 수 없어요');
        $file = 'auc-' . preg_replace('/[^\w-]/', '', $id) . '-' . bin2hex(random_bytes(4)) . (function_exists('imagewebp') ? '.webp' : '.jpg');
        $ok = function_exists('imagewebp') ? imagewebp($img, "$this->uploadDir/$file", 82) : imagejpeg($img, "$this->uploadDir/$file", 85);
        imagedestroy($img);
        if (!$ok) throw new ApiError(503, 'UPLOAD_FAILED', '사진을 저장하지 못했어요');
        try {
            $this->db->tx(function () use ($id, $file) {
                $r = $this->row($id);
                $p = json_decode((string) ($r['photos_json'] ?? ''), true) ?: [];
                if (count($p) >= self::MAX_PHOTOS) throw ApiError::conflict('TOO_MANY_PHOTOS', '사진은 ' . self::MAX_PHOTOS . '장까지예요');
                $p[] = "uploads/$file";
                $this->db->run('UPDATE kg_auction_meta SET photos_json = ? WHERE auction_id = ?', [json_encode($p), $id]);
            });
        } catch (\Throwable $e) { @unlink("$this->uploadDir/$file"); throw $e; }
        $this->cache = null;
        return ['id' => $id] + $this->view($id);
    }

    public function deletePhoto(string $id, mixed $index): array
    {
        if (!is_int($index) || $index < 0) throw ApiError::badRequest('BAD_INDEX', '사진 번호를 확인해 주세요');
        $gone = $this->db->tx(function () use ($id, $index) {
            $r = $this->row($id);
            $p = json_decode((string) ($r['photos_json'] ?? ''), true) ?: [];
            if (!isset($p[$index])) throw ApiError::notFound('없는 사진이에요');
            $gone = $p[$index];
            array_splice($p, $index, 1);
            $this->db->run('UPDATE kg_auction_meta SET photos_json = ? WHERE auction_id = ?', [$p ? json_encode($p) : null, $id]);
            return $gone;
        });
        if (str_starts_with($gone, 'uploads/auc-') && $this->uploadDir !== '') @unlink($this->uploadDir . '/' . basename($gone));
        $this->cache = null;
        return ['id' => $id] + $this->view($id);
    }

    /** 관리자 목록 */
    public function adminList(): array
    {
        $out = [];
        foreach ($this->db->all('SELECT id, name, category, start_price, status FROM kg_auction_items ORDER BY start_price DESC') as $r)
            $out[] = ['id' => $r['id'], 'name' => $r['name'], 'category' => $r['category'], 'startPrice' => (int) $r['start_price'], 'status' => $r['status']] + $this->view($r['id']);
        return ['items' => $out, 'conditions' => self::CONDITIONS, 'maxPhotos' => self::MAX_PHOTOS];
    }

    private function decode(mixed $data): \GdImage
    {
        if (!is_string($data) || preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#', $data, $m) !== 1) throw ApiError::badRequest('INVALID_IMAGE', '사진은 JPG·PNG·WEBP만 올릴 수 있어요');
        $bin = base64_decode($m[2], true);
        if ($bin === false || strlen($bin) > (int) $this->cfg->get('stores.maxImageBytes')) throw ApiError::badRequest('IMAGE_TOO_LARGE', '사진이 너무 커요 (3MB까지)');
        if (!function_exists('imagecreatefromstring')) throw new ApiError(503, 'IMAGE_UNSUPPORTED', '서버에서 사진 처리를 지원하지 않아요 (PHP GD 확장 필요)');
        $info = @getimagesizefromstring($bin);
        if (!$info || $info[0] > 8000 || $info[1] > 8000 || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) throw ApiError::badRequest('INVALID_IMAGE', '사진 파일을 읽을 수 없어요');
        $src = @imagecreatefromstring($bin);
        if (!$src) throw ApiError::badRequest('INVALID_IMAGE', '사진 파일을 읽을 수 없어요');
        // 긴 변 960px로 줄이고(키우지 않음) 다시 그려 메타데이터(위치 정보 등)를 지운다
        $w = imagesx($src); $h = imagesy($src); $k = min(1, 960 / max($w, $h));
        $dst = imagecreatetruecolor(max(1, (int) round($w * $k)), max(1, (int) round($h * $k)));
        imagefill($dst, 0, 0, imagecolorallocate($dst, 255, 255, 255));
        imagecopyresampled($dst, $src, 0, 0, 0, 0, imagesx($dst), imagesy($dst), $w, $h);
        imagedestroy($src);
        return $dst;
    }
}
