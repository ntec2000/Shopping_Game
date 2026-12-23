<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Http\Request;

final class ContextCards
{
    public const ID = '/^[a-z0-9-]{1,40}$/D';
    public const ROUTE = '~^\#/(live|bid|haggle|results|mybox|play|game|stores|events|nearby|perks|prize|videos|g/[a-z0-9-]{1,40}|store/[a-z0-9-]{1,40}|mall\?shop=[a-z0-9]{1,40})(\?q=[^&\#]{1,90})?$~uD';

    public function __construct(private readonly Db $db, private readonly ?\Kkb\Config $cfg = null) {}

    public static function only(array $body, array $keys): void
    {
        if (array_diff(array_keys($body), $keys)) throw ApiError::badRequest('UNKNOWN_FIELD', '허용되지 않은 항목이 있어요');
    }

    public static function entry(mixed $e, int $now): ?array
    {
        if (!is_array($e)) return null;
        foreach (['id', 'topic'] as $k) if (!is_string($e[$k] ?? null) || !preg_match(self::ID, $e[$k])) return null;
        if (!in_array($e['kind'] ?? null, ['ad', 'info'], true) || !is_string($e['title'] ?? null) || trim($e['title']) === ''
            || !is_string($e['route'] ?? null) || !preg_match(self::ROUTE, $e['route']) || !is_array($e['words'] ?? null)) return null;
        $words = [];
        foreach ($e['words'] as $word) {
            if (!is_string($word)) continue;
            if (class_exists(\Normalizer::class)) $word = \Normalizer::normalize($word, \Normalizer::FORM_KC);
            $word = trim(preg_replace('/\s+/u', ' ', mb_strtolower($word)) ?? '');
            $len = strlen(mb_convert_encoding($word, 'UTF-16LE', 'UTF-8')) / 2;
            if ($len >= 2 && $len <= 20 && !in_array($word, $words, true)) $words[] = $word;
            if (count($words) === 30) break;
        }
        if (!$words) return null;
        $until = $e['until'] ?? null;
        if (is_numeric($until) && !is_string($until) && $until <= $now) return null;
        $out = ['id' => $e['id'], 'kind' => $e['kind'], 'topic' => $e['topic'], 'words' => $words,
            'title' => self::slice($e['title'], 40), 'route' => $e['route'], 'adultOnly' => ($e['adultOnly'] ?? false) === true,
            'weight' => is_int($e['weight'] ?? null) || is_float($e['weight'] ?? null) ? max(1, min(3, (int) floor($e['weight'] + 0.5))) : 1];
        if (is_string($e['sub'] ?? null)) $out['sub'] = self::slice($e['sub'], 60);
        if (is_string($e['emoji'] ?? null)) $out['emoji'] = mb_substr($e['emoji'], 0, 2);
        if (is_string($e['pair'] ?? null) && preg_match('/^[a-f0-9]{32}:[01]$/D', $e['pair'])) $out['pair'] = $e['pair']; // 광고 두 개 비교: 기기가 한쪽만 보인다
        if (is_int($until) || is_float($until)) $out['until'] = $until;
        return $out;
    }

    private static function slice(string $s, int $length): string
    {
        return mb_convert_encoding(mb_strcut(mb_convert_encoding($s, 'UTF-16LE', 'UTF-8'), 0, $length * 2, 'UTF-16LE'), 'UTF-8', 'UTF-16LE');
    }

    public function items(): array
    {
        $now = $this->db->nowMs(); $items = [];
        foreach ($this->db->all('SELECT id, entry FROM kg_ctx_catalog ORDER BY id LIMIT 2000') as $row) {
            $entry = self::entry(json_decode($row['entry'], true), $now);
            if ($entry !== null && $entry['id'] === $row['id']) $items[] = $entry;
        }
        if ($this->cfg && ($this->cfg->get('features.chatads') || $this->cfg->get('features.adcpc'))) try { foreach (Campaigns::chatAds($this->db, Stats::split($this->db, $this->cfg)) as $e) if (($entry = self::entry($e, $now)) !== null) $items[] = $entry; } // 판매자가 신청하고 관리자가 승인한 키워드 광고
        catch (\PDOException) { /* 광고 표가 아직 없는 서버 */ }
        return $items;
    }

    public function catalog(Request $req): array
    {
        $body = ['items' => $this->items()];
        $etag = '"' . hash('sha256', json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)) . '"';
        $headers = ['ETag' => $etag, 'Cache-Control' => 'public, max-age=86400'];
        foreach (explode(',', $req->header('if-none-match') ?? '') as $tag) {
            $tag = trim($tag);
            if ($tag === '*' || preg_replace('~^W/~', '', $tag) === $etag) return [304, null, $headers];
        }
        return [200, $body, $headers];
    }

    public static function rows(array $body, array $ids, int $now): array
    {
        self::only($body, ['rows']);
        $rows = $body['rows'] ?? null;
        if (!is_array($rows) || !array_is_list($rows) || count($rows) > 100) throw ApiError::badRequest('BAD_ROWS', '집계는 100개까지 보낼 수 있어요');
        $day = Db::kstDay($now - 86_400_000); $seen = []; $shown = 0; $clickRoom = 30;
        foreach ($rows as &$r) {
            if (!is_array($r)) throw ApiError::badRequest('BAD_ROWS', '집계 형식이 올바르지 않아요');
            self::only($r, ['id', 'day', 'shown', 'clicked']);
            if (!is_string($r['id'] ?? null) || !in_array($r['id'], $ids, true)) throw ApiError::badRequest('BAD_CARD', '목록에 없는 카드예요');
            if (($r['day'] ?? null) !== $day) throw ApiError::badRequest('BAD_DAY', '어제 집계만 보낼 수 있어요');
            foreach (['shown', 'clicked'] as $k) if (!is_int($r[$k] ?? null) || $r[$k] < 0) throw ApiError::badRequest('BAD_COUNT', '집계 숫자는 0 이상 정수여야 해요');
            if ($r['shown'] > 30 - $shown) throw ApiError::badRequest('BAD_COUNT', '하루 표시 상한은 30이에요');
            $shown += $r['shown'];
            $r['clicked'] = min($r['clicked'], $clickRoom);
            $clickRoom -= $r['clicked'];
            $key = $r['id'] . ':' . $r['day'];
            if (isset($seen[$key])) throw ApiError::badRequest('DUPLICATE_ROW', '같은 카드와 날짜가 두 번 있어요');
            $seen[$key] = true;
        }
        return $rows;
    }

    /** 전송 날짜와 익명 합계를 같은 트랜잭션으로 저장한다. 본문 해시는 남기지 않는다. */
    public function impressions(string $uid, array $body): array
    {
        $rows = self::rows($body, array_column($this->items(), 'id'), $this->db->nowMs());
        if (!$rows) return ['accepted' => 0];
        return $this->db->tx(function () use ($uid, $rows) {
            if ($this->db->run('INSERT IGNORE INTO kg_ctx_sent (user_id, kst_date) VALUES (?, ?)', [$uid, $rows[0]['day']])->rowCount() === 0) return ['accepted' => 0];
            // 같은 카드들을 같은 순서로 잠가 서로 다른 회원의 집계 교착을 줄인다.
            usort($rows, fn ($a, $b) => strcmp($a['id'], $b['id']));
            foreach ($rows as $r) $this->db->run('INSERT INTO kg_ctx_impressions (card_id, kst_date, shown, clicked) VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE shown = shown + VALUES(shown), clicked = clicked + VALUES(clicked)', [$r['id'], $r['day'], $r['shown'], $r['clicked']]);
            return ['accepted' => count($rows)];
        });
    }
}
