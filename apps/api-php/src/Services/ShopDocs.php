<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 가게 사업자등록증 사진 (스위치 features.shopdocs, 기본 꺼짐).
 * - 가게 주인만 올리고 지운다. 다른 사람의 가게와 없는 가게는 똑같이 404.
 * - 사진은 AES-256-GCM으로 암호화해 웹 폴더 밖(KG_SHOP_DOC_DIR)에 둔다. 가게 번호와 사진 번호를 함께 묶어(AAD) 다른 가게 파일로 바꿔 끼울 수 없다.
 * - 열쇠 파일(KG_SHOP_DOC_KEY)은 32바이트를 base64로 적은 한 줄. 없거나 길이가 틀리면 503이고 새로 만들지 않는다.
 * - 보관: 관리자가 확인한 날부터 30일, 확인하지 않으면 올린 날부터 90일(설정 shopDocs.*). 지난 사진은 파일이 남아 있어도 바로 404.
 * - 지우기: 줄을 지우고 커밋한 뒤 파일을 지운다. 파일만 남은 것(고아)은 하루 지나 지운다.
 */
final class ShopDocs
{
    public static string $dir = '';
    public static string $keyFile = '';
    private const MAX_BYTES = 3 * 1024 * 1024, MAX_PIXELS = 12_000_000, DAY_UPLOADS = 5, DAY_VIEWS = 100, SWEEP = 20;
    private const MIME = ['jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    /** 보관 날짜 (설정값, 범위를 벗어나면 기본값) */
    public function days(): array
    {
        $d = fn (string $k, int $def) => ($v = (int) ($this->cfg->get("shopDocs.$k") ?? $def)) >= 1 && $v <= 365 ? $v : $def;
        return ['checkedDays' => $d('checkedDays', 30), 'uncheckedDays' => $d('uncheckedDays', 90)];
    }

    /** 내 가게의 등록증 상태 (사진은 돌려주지 않는다) */
    public function mine(string $uid, mixed $shopId): array
    {
        $shop = $this->ownShop($uid, $shopId);
        $row = $this->live('SELECT id, created_ms, checked_ms, expires_ms FROM kg_shop_docs WHERE shop_id = ?', [$shop]);
        return ['doc' => $row ? ['id' => $row['id'], 'createdMs' => (int) $row['created_ms'], 'checked' => $row['checked_ms'] !== null, 'expiresMs' => (int) $row['expires_ms']] : null, 'retention' => $this->days()];
    }

    public function upload(string $uid, array $body): array
    {
        ContextCards::only($body, ['shopId', 'photo', 'consent']);
        if (($body['consent'] ?? null) !== true) throw ApiError::badRequest('CONSENT_REQUIRED', '보관 기간과 쓰는 곳을 읽고 동의해 주세요');
        $shop = $this->ownShop($uid, $body['shopId'] ?? null);
        $this->limit('sd:' . substr(hash('sha256', $uid), 0, 33), self::DAY_UPLOADS, '등록증은 하루 5번까지 올릴 수 있어요. 내일 다시 해 주세요');
        [$bytes, $kind] = self::image($body['photo'] ?? null);
        $key = self::key(); $dir = self::folder();
        $id = bin2hex(random_bytes(16)); $file = $id . '.bin';
        $lock = 'kgdoc:' . $shop;
        if ((int) ($this->db->one('SELECT GET_LOCK(?, 5) l', [$lock])['l'] ?? 0) !== 1) throw new ApiError(409, 'BUSY', '다른 등록증을 올리는 중이에요. 잠시 뒤 다시 해 주세요');
        try {
            self::write($dir . '/' . $file, self::seal($key, $id, $shop, $kind . "\n" . $bytes));
            $now = $this->db->nowMs(); $exp = $now + $this->days()['uncheckedDays'] * 86_400_000; $old = null;
            try {
                $this->db->tx(function () use (&$old, $id, $shop, $uid, $file, $now, $exp) {
                    $old = $this->db->one('SELECT file FROM kg_shop_docs WHERE shop_id = ? FOR UPDATE', [$shop])['file'] ?? null;
                    $this->db->run('DELETE FROM kg_shop_docs WHERE shop_id = ?', [$shop]);
                    $this->db->run('INSERT INTO kg_shop_docs (id, shop_id, owner_id, file, created_ms, expires_ms) VALUES (?, ?, ?, ?, ?, ?)', [$id, $shop, $uid, $file, $now, $exp]);
                });
            } catch (\Throwable $e) { @unlink($dir . '/' . $file); throw $e; }
            if ($old !== null) self::unlink([$old]); // 새 사진이 들어간 뒤 옛 파일을 지운다
        } finally { $this->db->one('SELECT RELEASE_LOCK(?) r', [$lock]); }
        return ['id' => $id, 'expiresMs' => $exp];
    }

    public function remove(string $uid, string $id): array
    {
        $row = $this->db->one('SELECT d.file FROM kg_shop_docs d JOIN kg_talk_shops s ON s.id = d.shop_id WHERE d.id = ? AND s.owner_id = ?', [$id, $uid]) ?? throw ApiError::notFound();
        $this->db->run('DELETE FROM kg_shop_docs WHERE id = ?', [$id]);
        self::unlink([$row['file']]);
        return ['ok' => true];
    }

    /** 관리자 목록: 가게 이름과 날짜만 */
    public function adminList(): array
    {
        $now = $this->db->nowMs();
        return ['items' => array_map(fn ($r) => ['id' => $r['id'], 'shop' => $r['name'], 'createdMs' => (int) $r['created_ms'], 'checked' => $r['checked_ms'] !== null, 'expiresMs' => (int) $r['expires_ms']],
            $this->db->all('SELECT d.id, s.name, d.created_ms, d.checked_ms, d.expires_ms FROM kg_shop_docs d JOIN kg_talk_shops s ON s.id = d.shop_id WHERE d.expires_ms > ? ORDER BY d.checked_ms IS NOT NULL, d.created_ms DESC LIMIT 200', [$now])),
            'retention' => $this->days()];
    }

    /** 관리자 보기: 하루 100번까지, 사진은 응답에만 담고 어디에도 남기지 않는다 */
    public function adminView(string $id, string $admin): array
    {
        $this->limit('sv:' . substr(hash('sha256', $admin), 0, 33), self::DAY_VIEWS, '오늘 볼 수 있는 등록증 수(100)를 넘었어요');
        $row = $this->live('SELECT id, shop_id, file, expires_ms FROM kg_shop_docs WHERE id = ?', [$id]) ?? throw ApiError::notFound();
        $raw = @file_get_contents(self::folder() . '/' . $row['file']);
        $plain = is_string($raw) ? self::open(self::key(), $row['id'], $row['shop_id'], $raw) : null;
        if ($plain === null || !str_contains($plain, "\n")) { error_log('[kg-api] shop-doc unreadable ' . $row['id']); throw ApiError::notFound(); }
        [$kind, $bytes] = explode("\n", $plain, 2);
        return ['shopId' => $row['shop_id'], 'mime' => self::MIME[$kind] ?? 'image/jpeg', 'data' => base64_encode($bytes)];
    }

    public function adminCheck(string $id): array
    {
        $row = $this->live('SELECT id, shop_id, expires_ms FROM kg_shop_docs WHERE id = ?', [$id]) ?? throw ApiError::notFound();
        $now = $this->db->nowMs(); $exp = min((int) $row['expires_ms'], $now + $this->days()['checkedDays'] * 86_400_000);
        $this->db->run('UPDATE kg_shop_docs SET checked_ms = ?, expires_ms = ? WHERE id = ?', [$now, $exp, $id]);
        return ['shopId' => $row['shop_id'], 'expiresMs' => $exp];
    }

    public function adminRemove(string $id): array
    {
        $row = $this->db->one('SELECT shop_id, file FROM kg_shop_docs WHERE id = ?', [$id]) ?? throw ApiError::notFound();
        $this->db->run('DELETE FROM kg_shop_docs WHERE id = ?', [$id]);
        self::unlink([$row['file']]);
        return ['shopId' => $row['shop_id']];
    }

    /**
     * 기한이 지난 사진과 고아 파일 지우기. 한 시간에 한 번, 한 요청만, 한 번에 20개까지.
     * 자주 불리는 요청에서 부르고, 실패하면 줄을 남겨 다음에 다시 한다.
     */
    public function sweep(bool $force = false): int
    {
        $dir = self::$dir; $mark = $dir . '/.sweep';
        if ($dir === '' || !is_dir($dir) || (!$force && is_file($mark) && filemtime($mark) > time() - 3600)) return 0;
        if ((int) ($this->db->one("SELECT GET_LOCK('kgdoc-sweep', 0) l")['l'] ?? 0) !== 1) return 0;
        try {
            @touch($mark); $n = 0;
            foreach ($this->db->all('SELECT id, file FROM kg_shop_docs WHERE expires_ms <= ? ORDER BY expires_ms LIMIT ' . self::SWEEP, [$this->db->nowMs()]) as $r) {
                $path = $dir . '/' . $r['file'];
                if (is_file($path) && !@unlink($path)) { error_log('[kg-api] shop-doc delete failed ' . $r['id']); continue; }
                $this->db->run('DELETE FROM kg_shop_docs WHERE id = ?', [$r['id']]); $n++;
            }
            $left = self::SWEEP;
            foreach (glob($dir . '/*.bin') ?: [] as $path) {
                if ($left-- <= 0) break;
                $f = basename($path);
                if (!preg_match('/^[a-f0-9]{32}\.bin$/D', $f) || filemtime($path) > time() - 86_400) continue;
                if (!$this->db->one('SELECT 1 FROM kg_shop_docs WHERE file = ?', [$f]) && @unlink($path)) $n++;
            }
            return $n;
        } finally { $this->db->one("SELECT RELEASE_LOCK('kgdoc-sweep') r"); }
    }

    /** 커밋한 뒤 파일 지우기 (탈퇴·바꾸기·지우기). 실패하면 하루 뒤 고아 정리가 지운다 */
    public static function unlink(array $files): void
    {
        foreach ($files as $f) if (is_string($f) && preg_match('/^[a-f0-9]{32}\.bin$/D', $f) && self::$dir !== '') @unlink(self::$dir . '/' . $f);
    }

    private function ownShop(string $uid, mixed $shopId): string
    {
        if (!is_string($shopId) || !preg_match('/^[A-Za-z0-9-]{1,36}$/D', $shopId)) throw ApiError::notFound();
        return $this->db->one('SELECT id FROM kg_talk_shops WHERE id = ? AND owner_id = ?', [$shopId, $uid])['id'] ?? throw ApiError::notFound();
    }

    /** 기한이 지난 줄은 없는 것으로 (쿼리는 expires_ms를 함께 읽는다) */
    private function live(string $sql, array $p): ?array
    {
        $row = $this->db->one($sql, $p);
        return $row && (int) $row['expires_ms'] > $this->db->nowMs() ? $row : null;
    }

    private function limit(string $key, int $max, string $msg): void
    {
        $this->db->run('INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES (?, UTC_DATE(), 1) ON DUPLICATE KEY UPDATE hits = hits + 1', [$key]);
        if ((int) $this->db->one('SELECT hits FROM kg_rate_limits WHERE user_id = ? AND window_start = UTC_DATE()', [$key])['hits'] > $max) throw new ApiError(429, 'RATE_LIMITED', $msg, 3_600_000);
    }

    /** base64 사진 → [바이트, 종류]. 픽셀 수는 그림을 풀기 전에 머리글로만 잰다 */
    public static function image(mixed $b64): array
    {
        if (!is_string($b64) || $b64 === '' || strlen($b64) > intdiv(self::MAX_BYTES * 4, 3) + 8) throw ApiError::badRequest('BAD_PHOTO', '사진은 3MB까지예요');
        $bytes = base64_decode($b64, true);
        if (!is_string($bytes) || strlen($bytes) > self::MAX_BYTES || strlen($bytes) < 100) throw ApiError::badRequest('BAD_PHOTO', '사진을 다시 골라 주세요');
        $kind = str_starts_with($bytes, "\xFF\xD8\xFF") ? 'jpeg' : (str_starts_with($bytes, "\x89PNG\r\n\x1A\n") ? 'png' : (substr($bytes, 0, 4) === 'RIFF' && substr($bytes, 8, 4) === 'WEBP' ? 'webp' : ''));
        $size = $kind !== '' ? @getimagesizefromstring($bytes) : false;
        if (!$size || $size[0] < 100 || $size[1] < 100) throw ApiError::badRequest('BAD_PHOTO', 'JPG, PNG, WEBP 사진만 올릴 수 있어요');
        if ($size[0] * $size[1] > self::MAX_PIXELS) throw ApiError::badRequest('BAD_PHOTO', '사진이 너무 커요. 줄여서 다시 올려 주세요');
        return [$bytes, $kind];
    }

    public static function key(): string
    {
        $raw = self::$keyFile !== '' && is_file(self::$keyFile) ? @file_get_contents(self::$keyFile) : false;
        $key = is_string($raw) ? base64_decode(trim($raw), true) : false;
        if (!is_string($key) || strlen($key) !== 32) { error_log('[kg-api] shop-doc key missing or wrong length'); throw new ApiError(503, 'DOCS_UNAVAILABLE', '등록증 보관 설정이 아직 끝나지 않았어요'); }
        return $key;
    }

    private static function folder(): string
    {
        if (self::$dir === '' || !is_dir(self::$dir) || !is_writable(self::$dir)) { error_log('[kg-api] shop-doc folder not writable'); throw new ApiError(503, 'DOCS_UNAVAILABLE', '등록증 보관 설정이 아직 끝나지 않았어요'); }
        return self::$dir;
    }

    /** nonce(12) + tag(16) + 암호문. AAD에 사진 번호와 가게 번호 */
    public static function seal(string $key, string $id, string $shop, string $plain): string
    {
        $nonce = random_bytes(12); $tag = '';
        $ct = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $nonce, $tag, "kgdoc|$id|$shop", 16);
        if (!is_string($ct)) throw new ApiError(503, 'DOCS_UNAVAILABLE', '등록증을 보관하지 못했어요');
        return $nonce . $tag . $ct;
    }

    public static function open(string $key, string $id, string $shop, string $blob): ?string
    {
        if (strlen($blob) < 29) return null;
        $out = openssl_decrypt(substr($blob, 28), 'aes-256-gcm', $key, OPENSSL_RAW_DATA, substr($blob, 0, 12), substr($blob, 12, 16), "kgdoc|$id|$shop");
        return is_string($out) ? $out : null;
    }

    private static function write(string $path, string $data): void
    {
        $tmp = $path . '.tmp';
        if (@file_put_contents($tmp, $data, LOCK_EX) !== strlen($data) || !@rename($tmp, $path)) { @unlink($tmp); throw new ApiError(503, 'DOCS_UNAVAILABLE', '등록증을 보관하지 못했어요'); }
    }
}
