<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;

final class ReportSanctions
{
    /** 후기 신고는 기존 Market::report(관리자 후기 화면)가 맡는다. */
    public const KINDS = ['user', 'message', 'room', 'post', 'listing', 'live', 'groupbuy', 'goods'];
    public const REASONS = ['spam', 'abuse', 'sexual', 'scam', 'illegal', 'minor', 'privacy', 'other'];
    /** 굿즈 상품 신고 사유: 가짜, 상표·로고 무단, 초상 무단, 비공식을 공식처럼, 사기 */
    public const GOODS_REASONS = ['fake', 'brand', 'likeness', 'unofficial', 'scam'];
    /** 서로 다른 회원이 이만큼 신고하면 상품을 먼저 숨긴다 */
    public const GOODS_HIDE = 3;

    public function __construct(private readonly Db $db) {}

    private static function text(mixed $value, int $max, bool $required = false): string
    {
        if (!is_string($value)) throw ApiError::badRequest('BAD_TEXT', '문자열로 보내 주세요');
        $value = trim(preg_replace('/\p{Cc}/u', '', $value) ?? '');
        if (mb_strlen($value) > $max || ($required && $value === '')) throw ApiError::badRequest('BAD_TEXT', "내용은 " . ($required ? '1' : '0') . "~{$max}자예요");
        return $value;
    }

    /** App의 멱등 트랜잭션·회원 지갑 잠금 안에서 호출한다. */
    public function report(string $uid, array $body): array
    {
        ContextCards::only($body, ['kind', 'targetId', 'reason', 'detail']);
        $kind = $body['kind'] ?? null; $reason = $body['reason'] ?? null;
        if (!in_array($kind, self::KINDS, true) || !in_array($reason, $kind === 'goods' ? self::GOODS_REASONS : self::REASONS, true)) throw ApiError::badRequest('BAD_REPORT', '신고 종류와 사유를 확인해 주세요');
        $target = self::text($body['targetId'] ?? null, 255, true);
        $detail = self::text($body['detail'] ?? '', 300);
        if ($this->db->one('SELECT 1 FROM kg_community_reports WHERE user_id = ? AND kind = ? AND target_id = ?', [$uid, $kind, $target])) return ['ok' => true, 'accepted' => 0];
        if ($kind === 'goods') $this->goodsItem($uid, $target);
        $day = Db::kstDay($this->db->nowMs());
        $count = (int) $this->db->one('SELECT COUNT(*) n FROM kg_community_reports WHERE user_id = ? AND kst_date = ?', [$uid, $day])['n'];
        if ($count >= 20) throw new ApiError(429, 'REPORT_LIMIT', '신고는 하루 20건까지예요');
        $this->db->run('INSERT INTO kg_community_reports (user_id, kind, target_id, kst_date, reason, detail) VALUES (?, ?, ?, ?, ?, ?)', [$uid, $kind, $target, $day, $reason, $detail]);
        if ($kind === 'goods' && self::goodsHeld($this->db, $target)) $this->hideGoods($target);
        return ['ok' => true, 'accepted' => 1];
    }

    /** 신고할 수 있는 굿즈인지. 상품 줄을 잠가 동시에 들어온 신고도 빠짐없이 센다 */
    private function goodsItem(string $uid, string $id): void
    {
        $row = $this->db->one("SELECT i.data, s.owner_id FROM kg_mall_items i JOIN kg_mall_shops s ON s.id = i.shop_id AND s.status = 'APPROVED' WHERE i.id = ? AND i.status = 'open' FOR UPDATE", [$id]);
        if (!$row || (json_decode($row['data'], true)['category'] ?? '') !== MallRules::GOODS) throw ApiError::notFound('없는 상품이에요');
        if ($row['owner_id'] === $uid) throw ApiError::badRequest('OWN_ITEM', '내 상품은 신고할 수 없어요');
    }

    private function hideGoods(string $id): void { $this->db->run("UPDATE kg_mall_items SET status = 'hidden' WHERE id = ? AND status = 'open'", [$id]); }

    /** 신고로 막힌 상품인지: 처리 전 신고가 모였거나 관리자가 숨김·조치로 끝냈다. 관리자가 '문제없음'으로 닫으면 풀린다 */
    public static function goodsHeld(Db $db, string $id): bool
    {
        $n = $db->all("SELECT status FROM kg_community_reports WHERE kind = 'goods' AND target_id = ? AND status <> 'dismissed' LOCK IN SHARE MODE", [$id]);
        $open = 0;
        foreach ($n as $r) { if ($r['status'] !== 'open') return true; $open++; }
        return $open >= self::GOODS_HIDE;
    }

    public function reports(mixed $status): array
    {
        if (!in_array($status, ['open', 'hidden', 'actioned', 'dismissed'], true)) throw ApiError::badRequest('BAD_STATUS', '신고 상태를 확인해 주세요');
        $rows = $this->db->all('SELECT r.id, r.kind, r.target_id AS targetId, r.reason, g.n AS count, r.detail, r.status, r.created_at AS createdAt
            FROM kg_community_reports r JOIN (SELECT MIN(id) id, COUNT(*) n FROM kg_community_reports WHERE status = ? GROUP BY kind, target_id) g ON g.id = r.id
            ORDER BY r.created_at DESC, r.id DESC LIMIT 200', [$status]);
        foreach ($rows as &$row) {
            $row['id'] = (int) $row['id']; $row['count'] = (int) $row['count'];
            $row['createdAt'] = Db::iso(Db::dtToMs($row['createdAt']));
        }
        return ['rows' => $rows];
    }

    /** 관리자 트랜잭션 안에서 변경·감사를 함께 확정한다. */
    public function decide(int $id, string $action, array $body): array
    {
        ContextCards::only($body, ['memo']);
        $memo = self::text($body['memo'] ?? '', 200);
        $status = match ($action) { 'hide' => 'hidden', 'action' => 'actioned', 'dismiss' => 'dismissed' };
        $row = $this->db->one('SELECT status, kind, target_id FROM kg_community_reports WHERE id = ? FOR UPDATE', [$id]);
        if (!$row) throw ApiError::notFound('없는 신고예요');
        if ($row['status'] !== 'open') throw ApiError::conflict('REPORT_CLOSED', '이미 처리한 신고예요');
        $this->db->run("UPDATE kg_community_reports SET status = ?, memo = ?, handled_at = UTC_TIMESTAMP(3) WHERE kind = ? AND target_id = ? AND status = 'open'", [$status, $memo, $row['kind'], $row['target_id']]);
        if ($row['kind'] === 'goods' && $action !== 'dismiss') $this->hideGoods($row['target_id']);
        return ['ok' => true, 'id' => $id, 'status' => $status];
    }

    public function sanction(string $user, array $body): array
    {
        ContextCards::only($body, ['kind', 'days', 'reason']);
        $kind = $body['kind'] ?? null; $days = $body['days'] ?? null;
        if (!in_array($kind, ['warn', 'mute', 'suspend', 'ban'], true) || !in_array($days, [0, 1, 3, 7, 30], true)) throw ApiError::badRequest('BAD_SANCTION', '제재 종류와 기간을 확인해 주세요');
        $reason = self::text($body['reason'] ?? null, 200, true);
        if (str_starts_with($user, '@')) {
            $row = $this->db->one('SELECT user_id FROM kg_matrix_accounts WHERE matrix_user_id = ?', [$user]);
        } else {
            $row = $this->db->one('SELECT user_id FROM kg_accounts WHERE user_id = ?', [$user]);
        }
        if (!$row) throw ApiError::notFound('없는 회원이에요');
        $uid = $row['user_id'];
        $now = $this->db->nowMs();
        $until = $kind === 'ban' || $days === 0 ? null : Db::msToDt($now + $days * 86_400_000);
        $this->db->run('INSERT INTO kg_sanctions (user_id, kind, reason, created_at, until_at) VALUES (?, ?, ?, ?, ?)', [$uid, $kind, $reason, Db::msToDt($now), $until]);
        return ['ok' => true, 'id' => (int) $this->db->pdo->lastInsertId(), 'userId' => $uid, 'kind' => $kind, 'reason' => $reason, 'until' => Db::iso(Db::dtToMs($until))];
    }

    public function sanctions(mixed $active): array
    {
        if (!in_array($active, ['0', '1'], true)) throw ApiError::badRequest('BAD_ACTIVE', 'active는 0 또는 1이에요');
        $rows = $this->db->all('SELECT id, user_id AS userId, kind, reason, created_at AS createdAt, until_at AS `until` FROM kg_sanctions'
            . ($active === '1' ? ' WHERE lifted_at IS NULL AND (until_at IS NULL OR until_at > UTC_TIMESTAMP(3))' : '') . ' ORDER BY id DESC LIMIT 200');
        foreach ($rows as &$row) {
            $row['id'] = (int) $row['id'];
            $row['createdAt'] = Db::iso(Db::dtToMs($row['createdAt']));
            $row['until'] = Db::iso(Db::dtToMs($row['until']));
        }
        return ['rows' => $rows];
    }

    public function lift(int $id, array $body): array
    {
        ContextCards::only($body, []);
        if (!$this->db->one('SELECT id FROM kg_sanctions WHERE id = ? FOR UPDATE', [$id])) throw ApiError::notFound('없는 제재예요');
        $this->db->run('UPDATE kg_sanctions SET lifted_at = UTC_TIMESTAMP(3) WHERE id = ? AND lifted_at IS NULL', [$id]);
        return ['ok' => true, 'id' => $id];
    }

    /** 제재 조회는 요청당 한 번. Matrix 로그인은 합치기 전 두 계정을 함께 검사한다. */
    public function assertAllowed(string ...$users): void
    {
        if (!$users) return;
        $marks = implode(',', array_fill(0, count($users), '?'));
        try {
            $row = $this->db->one("SELECT reason, until_at FROM kg_sanctions WHERE user_id IN ($marks)
                AND kind IN ('suspend','ban') AND lifted_at IS NULL AND (until_at IS NULL OR until_at > UTC_TIMESTAMP(3))
                ORDER BY until_at IS NULL DESC, until_at DESC LIMIT 1", $users);
        } catch (\PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) !== 1146) throw $e;
            return;
        }
        if ($row) throw new ApiError(403, 'SUSPENDED', '이용 정지: ' . $row['reason'] . ' / 끝나는 날: '
            . ($row['until_at'] === null ? '기한 없음' : (new \DateTimeImmutable($row['until_at'], new \DateTimeZone('UTC')))->setTimezone(new \DateTimeZone('Asia/Seoul'))->format('Y-m-d H:i:s') . ' (한국 시간)'));
    }
}
