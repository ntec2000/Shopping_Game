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
            $s['items'] = $this->items($s['id']);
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
    public function addItem(string $userId, string $storeId, mixed $name, mixed $price, mixed $image, mixed $detail=''): array
    {
        $name = self::text($name, 1, 40, '상품 이름은 1~40자로 적어 주세요');
        if (!is_int($price) || $price < 100 || $price > 100_000_000 || $price % 100 !== 0) throw ApiError::badRequest('INVALID_PRICE', '가격은 100원 단위로 100원~1억원 사이예요');
        $detail = self::detail($detail);
        $png = null;
        if ($image !== null && $image !== '') $png = ProductImage::decode($image,$this->cfg);
        return $this->db->tx(function () use ($userId, $storeId, $name, $price, $png, $detail) {
            $s = $this->db->one('SELECT id FROM kg_stores WHERE id = ? AND owner_id = ? FOR UPDATE', [$storeId, $userId]);
            if (!$s) throw ApiError::notFound('매장을 찾을 수 없어요');
            $n = (int) $this->db->one('SELECT COUNT(*) AS n FROM kg_store_items WHERE store_id = ?', [$storeId])['n'];
            if ($n >= (int) $this->cfg->get('stores.maxItems')) throw ApiError::conflict('ITEM_LIMIT', '상품은 ' . $this->cfg->get('stores.maxItems') . '개까지예요');
            $id = $storeId . '-' . bin2hex(random_bytes(3));
            $img = $png ? $this->saveImage($png, $id) : null;
            $this->db->run('INSERT INTO kg_store_items (id, store_id, name, price, img,detail) VALUES (?, ?, ?, ?, ?,?)', [$id, $storeId, $name, $price, $img,$detail]);
            return ['id' => $id, 'img' => $img];
        });
    }

    public function removeItem(string $userId, string $storeId, string $itemId): array
    {
        $this->db->tx(function () use ($userId, $storeId, $itemId) {
            $i = $this->db->one('SELECT i.img,i.photos_json FROM kg_store_items i JOIN kg_stores s ON s.id = i.store_id WHERE i.id = ? AND s.id = ? AND s.owner_id = ? FOR UPDATE', [$itemId, $storeId, $userId]);
            if (!$i) throw ApiError::notFound('상품을 찾을 수 없어요');
            $this->db->run('DELETE FROM kg_store_items WHERE id = ?', [$itemId]);
            if ($this->uploadDir !== '') foreach (self::photos($i) as $file) @unlink($this->uploadDir . '/' . basename($file));
        });
        return ['ok' => true];
    }

    private static function detail(mixed $text): string
    {
        if (!is_string($text) || mb_strlen($text)>500) throw ApiError::badRequest('BAD_DETAIL','상세 설명은 500자까지예요');
        return trim(strip_tags($text));
    }

    public static function photos(array $item): array
    {
        return json_decode($item['photos_json']??'null',true) ?? ($item['img']?[$item['img']]:[]);
    }

    public function items(string $sid): array
    {
        $rows=$this->db->all('SELECT id,name,price,img,photos_json,detail FROM kg_store_items WHERE store_id=? ORDER BY created_at',[$sid]);
        foreach ($rows as &$row) {
            $row['photos']=self::photos($row);
            unset($row['photos_json']);
        }
        return $rows;
    }

    public function updateItem(string $owner,string $sid,string $id,string $op,array $body): array
    {
        return $this->db->tx(function () use ($owner,$sid,$id,$op,$body) {
            $row=$this->db->one('SELECT i.* FROM kg_store_items i JOIN kg_stores s ON s.id=i.store_id WHERE i.store_id=? AND i.id=? AND s.owner_id=? FOR UPDATE',[$sid,$id,$owner]);
            if (!$row) throw ApiError::notFound('상품을 찾을 수 없어요');
            if ($op==='meta') {
                $detail=self::detail($body['detail']??null);
                $this->db->run('UPDATE kg_store_items SET detail=? WHERE id=?',[$detail,$id]);
                return compact('id','detail');
            }
            $photos=self::photos($row);
            if (count($photos)>=8) throw ApiError::conflict('PHOTO_LIMIT','사진은 8장까지예요');
            $file = $this->saveImage(ProductImage::decode($body['image']??null,$this->cfg),'item-'.bin2hex(random_bytes(12)));
            $photos[] = $file;
            try {
                $this->db->run('UPDATE kg_store_items SET img=?,photos_json=? WHERE id=?',[$photos[0],json_encode($photos),$id]);
            } catch (\Throwable $e) {
                @unlink($this->uploadDir.'/'.basename($file));
                throw $e;
            }
            return ['id'=>$id,'img'=>$photos[0],'photos'=>$photos];
        });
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
