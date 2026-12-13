<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 매장 직접 등록: 매장 정보·상품·사진을 올리면 (승인 후) 게임 카탈로그에 붙는다.
 * 사진은 GD로 다시 그려(재인코딩) 저장한다 → 이미지 안에 숨은 스크립트·메타데이터 제거. 원본 파일은 저장하지 않는다.
 */
final class Stores
{
    public string $uploadDir = '';

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    public function mine(string $userId): array
    {
        $stores = $this->db->all('SELECT id, name, type, intro, hue, status FROM kg_stores WHERE owner_id = ? ORDER BY created_at', [$userId]);
        foreach ($stores as &$s) {
            $s['hue'] = (int) $s['hue'];
            $s['items'] = array_map(fn ($i) => ['id' => $i['id'], 'name' => $i['name'], 'price' => (int) $i['price'], 'img' => $i['img']],
                $this->db->all('SELECT id, name, price, img FROM kg_store_items WHERE store_id = ? ORDER BY created_at', [$s['id']]));
        }
        return ['stores' => $stores, 'minItemsForGames' => (int) $this->cfg->get('stores.minItemsForGames'), 'maxItems' => (int) $this->cfg->get('stores.maxItems')];
    }

    /** $admin: 관리자 등록 (개수 제한 없음, 바로 노출) */
    public function create(string $userId, mixed $name, mixed $type, mixed $intro, bool $admin = false): array
    {
        $name = self::text($name, 2, 40, '매장 이름은 2~40자로 적어 주세요');
        $type = self::text($type, 1, 20, '업종을 적어 주세요');
        $intro = $intro === null || $intro === '' ? null : self::text($intro, 1, 200, '소개는 200자까지예요');
        return $this->db->tx(function () use ($userId, $name, $type, $intro, $admin) {
            $n = (int) $this->db->one('SELECT COUNT(*) AS n FROM kg_stores WHERE owner_id = ? FOR UPDATE', [$userId])['n'];
            if (!$admin && $n >= (int) $this->cfg->get('stores.maxPerUser')) throw ApiError::conflict('STORE_LIMIT', '매장은 ' . $this->cfg->get('stores.maxPerUser') . '곳까지 등록할 수 있어요');
            $id = 'u' . bin2hex(random_bytes(6));
            $status = $admin || $this->cfg->get('stores.autoApprove') ? 'APPROVED' : 'PENDING';
            $this->db->run('INSERT INTO kg_stores (id, owner_id, name, type, intro, hue, status) VALUES (?, ?, ?, ?, ?, ?, ?)', [$id, $userId, $name, $type, $intro, random_int(0, 359), $status]);
            return ['id' => $id, 'status' => $status];
        });
    }

    /** @param mixed $image data:image/(jpeg|png|webp);base64,... (선택) */
    public function addItem(string $userId, string $storeId, mixed $name, mixed $price, mixed $image): array
    {
        $name = self::text($name, 1, 40, '상품 이름은 1~40자로 적어 주세요');
        if (!is_int($price) || $price < 100 || $price > 100_000_000 || $price % 100 !== 0) throw ApiError::badRequest('INVALID_PRICE', '가격은 100원 단위로 100원~1억원 사이예요');
        $png = null;
        if ($image !== null && $image !== '') $png = $this->decodeImage($image);
        return $this->db->tx(function () use ($userId, $storeId, $name, $price, $png) {
            $s = $this->db->one('SELECT id FROM kg_stores WHERE id = ? AND owner_id = ? FOR UPDATE', [$storeId, $userId]);
            if (!$s) throw ApiError::notFound('매장을 찾을 수 없어요');
            $n = (int) $this->db->one('SELECT COUNT(*) AS n FROM kg_store_items WHERE store_id = ?', [$storeId])['n'];
            if ($n >= (int) $this->cfg->get('stores.maxItems')) throw ApiError::conflict('ITEM_LIMIT', '상품은 ' . $this->cfg->get('stores.maxItems') . '개까지예요');
            $id = $storeId . '-' . bin2hex(random_bytes(3));
            $img = $png ? $this->saveImage($png, $id) : null;
            $this->db->run('INSERT INTO kg_store_items (id, store_id, name, price, img) VALUES (?, ?, ?, ?, ?)', [$id, $storeId, $name, $price, $img]);
            return ['id' => $id, 'img' => $img];
        });
    }

    public function removeItem(string $userId, string $storeId, string $itemId): array
    {
        $this->db->tx(function () use ($userId, $storeId, $itemId) {
            $i = $this->db->one('SELECT i.img FROM kg_store_items i JOIN kg_stores s ON s.id = i.store_id WHERE i.id = ? AND s.id = ? AND s.owner_id = ? FOR UPDATE', [$itemId, $storeId, $userId]);
            if (!$i) throw ApiError::notFound('상품을 찾을 수 없어요');
            $this->db->run('DELETE FROM kg_store_items WHERE id = ?', [$itemId]);
            if ($i['img'] && $this->uploadDir !== '') @unlink($this->uploadDir . '/' . basename((string) $i['img']));
        });
        return ['ok' => true];
    }

    private function decodeImage(mixed $data): \GdImage
    {
        if (!is_string($data) || preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#', $data, $m) !== 1) throw ApiError::badRequest('INVALID_IMAGE', '사진은 JPG·PNG·WEBP만 올릴 수 있어요');
        $bin = base64_decode($m[2], true);
        if ($bin === false || strlen($bin) > (int) $this->cfg->get('stores.maxImageBytes')) throw ApiError::badRequest('IMAGE_TOO_LARGE', '사진이 너무 커요 (3MB까지)');
        if (!function_exists('imagecreatefromstring')) throw new ApiError(503, 'IMAGE_UNSUPPORTED', '서버에서 사진 처리를 지원하지 않아요 (PHP GD 확장 필요)');
        $info = @getimagesizefromstring($bin);
        if (!$info || $info[0] > 6000 || $info[1] > 6000 || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) throw ApiError::badRequest('INVALID_IMAGE', '사진 파일을 읽을 수 없어요');
        $src = @imagecreatefromstring($bin);
        if (!$src) throw ApiError::badRequest('INVALID_IMAGE', '사진 파일을 읽을 수 없어요');
        // 가운데를 정사각형으로 잘라 384px로 다시 그린다
        $w = imagesx($src); $h = imagesy($src); $side = min($w, $h);
        $dst = imagecreatetruecolor(384, 384);
        imagecopyresampled($dst, $src, 0, 0, intdiv($w - $side, 2), intdiv($h - $side, 2), 384, 384, $side, $side);
        imagedestroy($src);
        return $dst;
    }

    private function saveImage(\GdImage $img, string $id): string
    {
        if ($this->uploadDir === '' || (!is_dir($this->uploadDir) && !@mkdir($this->uploadDir, 0755, true))) throw new ApiError(503, 'UPLOAD_DIR', '사진 저장 폴더를 만들 수 없어요');
        $webp = function_exists('imagewebp');
        $file = $id . ($webp ? '.webp' : '.jpg');
        $ok = $webp ? imagewebp($img, $this->uploadDir . '/' . $file, 82) : imagejpeg($img, $this->uploadDir . '/' . $file, 85);
        imagedestroy($img);
        if (!$ok) throw new ApiError(503, 'UPLOAD_FAILED', '사진을 저장하지 못했어요');
        return 'uploads/' . $file;
    }

    private static function text(mixed $v, int $min, int $max, string $msg): string
    {
        if (!is_string($v)) throw ApiError::badRequest('INVALID_TEXT', $msg);
        $v = trim(preg_replace('/[\x00-\x1F\x7F]/u', '', $v) ?? '');
        $len = mb_strlen($v);
        if ($len < $min || $len > $max) throw ApiError::badRequest('INVALID_TEXT', $msg);
        return $v;
    }
}
