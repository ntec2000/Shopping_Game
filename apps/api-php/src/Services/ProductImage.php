<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Http\ApiError;

final class ProductImage
{
    public static function decode(mixed $data, Config $cfg): \GdImage
    {
        if (!is_string($data) || preg_match('#^data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$#', $data, $m) !== 1) throw ApiError::badRequest('INVALID_IMAGE', '사진은 JPG·PNG·WEBP만 올릴 수 있어요');
        $bin = base64_decode($m[2], true);
        if ($bin === false || strlen($bin) > (int) $cfg->get('stores.maxImageBytes')) throw ApiError::badRequest('IMAGE_TOO_LARGE', '사진이 너무 커요 (3MB까지)');
        if (!function_exists('imagecreatefromstring')) throw new ApiError(503, 'IMAGE_UNSUPPORTED', '서버에서 사진 처리를 지원하지 않아요 (PHP GD 확장 필요)');
        $info = @getimagesizefromstring($bin); // 작은 파일이 큰 그림으로 풀리는 것(메모리 폭탄)을 막으려고 픽셀 수도 본다
        if (!$info || $info[0] > 8000 || $info[1] > 8000 || $info[0] * $info[1] > 24_000_000 || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) throw ApiError::badRequest('INVALID_IMAGE', '사진 파일을 읽을 수 없어요');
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
