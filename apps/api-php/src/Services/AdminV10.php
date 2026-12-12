<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * v10 관리자 승인 큐: 팝업 광고(입금 확인 + 내용 검토), 경품, 구인, 내림 경매, 타임세일, 보증금, 구독 회원,
 * 실물 경매 수령 보상(광고 1주), 신고·임시조치(정보통신망법 제44조의2), 시즌 이벤트, 매장 코드.
 */
final class AdminV10
{
    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Owner $owner) {}

    private function v(string $k): int { return (int) $this->cfg->get("v10.$k"); }
    private function now(): string { return Db::msToDt($this->db->nowMs()); }

    public function queues(): array
    {
        $now = $this->now();
        return [
            'popups' => $this->db->all("SELECT p.id, p.store_id, s.name AS store_name, p.week_start, p.title, p.body, p.status, p.views, p.clicks, o.depositor, o.status AS order_status, o.amount_won
                FROM kg_popup_ads p JOIN kg_stores s ON s.id = p.store_id LEFT JOIN kg_ad_orders o ON o.id = p.order_id WHERE p.status IN ('PENDING_PAY','PENDING_REVIEW','SCHEDULED') ORDER BY p.week_start, p.id LIMIT 100"),
            'prizes' => $this->db->all("SELECT p.id, p.store_id, s.name AS store_name, p.title, p.terms, p.value_won, p.qty, p.mode, p.valid_until, p.status,
                (SELECT COUNT(*) FROM kg_prize_claims c WHERE c.prize_id = p.id) AS claims FROM kg_store_prizes p JOIN kg_stores s ON s.id = p.store_id WHERE p.status IN ('PENDING','OPEN') ORDER BY p.id DESC LIMIT 100"),
            'jobs' => $this->db->all("SELECT j.id, j.store_id, s.name AS store_name, j.title, j.pay_hour, j.days, j.hours, j.detail, j.status, (SELECT COUNT(*) FROM kg_reports r WHERE r.kind = 'job' AND r.ref = j.id) AS reports
                FROM kg_store_jobs j JOIN kg_stores s ON s.id = j.store_id WHERE j.status IN ('PENDING','HIDDEN') ORDER BY j.id DESC LIMIT 100"),
            'deals' => $this->db->all("SELECT d.id, d.store_id, s.name AS store_name, d.title, d.detail, d.normal_price, d.start_price, d.floor_price, d.starts_at, d.ends_at, d.status, d.pickup_user, d.pickup_store, d.barter_given
                FROM kg_deals d JOIN kg_stores s ON s.id = d.store_id WHERE d.status = 'PENDING' OR (d.status = 'SOLD' AND d.pickup_store IS NOT NULL AND d.pickup_user IS NOT NULL AND d.barter_given = 0) ORDER BY d.id DESC LIMIT 100"),
            'timesales' => $this->db->all("SELECT t.id, t.store_id, s.name AS store_name, t.title, t.normal_price, t.sale_price, t.starts_at, t.ends_at FROM kg_timesales t JOIN kg_stores s ON s.id = t.store_id WHERE t.status = 'PENDING' AND t.ends_at > ? ORDER BY t.starts_at LIMIT 100", [$now]),
            'deposits' => $this->db->all("SELECT x.id, x.deal_id, d.title, x.amount_won, x.depositor, x.status, x.created_at FROM kg_deposits x JOIN kg_deals d ON d.id = x.deal_id WHERE x.status IN ('REQUESTED','REFUND_DUE') ORDER BY x.id LIMIT 200"),
            'memberships' => $this->db->all("SELECT id, price_won, depositor, status, created_at FROM kg_memberships WHERE status = 'REQUESTED' ORDER BY id LIMIT 200"),
            'reported' => $this->db->all("SELECT r.kind, r.ref, COUNT(*) AS n, GROUP_CONCAT(DISTINCT r.reason) AS reasons,
                COALESCE((SELECT body FROM kg_posts WHERE r.kind = 'post' AND id = r.ref), (SELECT body FROM kg_comments WHERE r.kind = 'comment' AND id = r.ref), (SELECT body FROM kg_reviews WHERE r.kind = 'review' AND id = r.ref)) AS body
                FROM kg_reports r WHERE r.kind IN ('post','comment','review') GROUP BY r.kind, r.ref ORDER BY n DESC LIMIT 100"),
            'takedowns' => $this->db->all('SELECT kind, ref, action, memo, created_at FROM kg_takedowns ORDER BY id DESC LIMIT 50'),
            'season' => json_decode((string) ($this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'season'")['config_value'] ?? 'null'), true),
            'membershipPrice' => (int) $this->cfg->get('membership.priceWon'), 'popupPrice' => $this->v('popupPrice'),
        ];
    }

    /** POST /v1/admin/v10/{kind}/{id}/{action} */
    public function act(string $kind, int $id, string $action, array $b): array
    {
        return match ("$kind.$action") {
            'popup.approve' => $this->popupApprove($id),
            'popup.reject' => $this->set('kg_popup_ads', $id, "'PENDING_PAY','PENDING_REVIEW'", 'REJECTED'),
            'prize.approve' => $this->set('kg_store_prizes', $id, "'PENDING'", 'OPEN'),
            'prize.reject' => $this->set('kg_store_prizes', $id, "'PENDING'", 'REJECTED'),
            'prize.draw' => $this->draw($id),
            'job.approve' => $this->db->run("UPDATE kg_store_jobs SET status = 'OPEN', expires_at = ? WHERE id = ? AND status IN ('PENDING','HIDDEN')", [Db::msToDt($this->db->nowMs() + 30 * 86_400_000), $id])->rowCount() ? ['ok' => true] : throw ApiError::conflict('DONE', '이미 처리했어요'),
            'job.reject' => $this->set('kg_store_jobs', $id, "'PENDING','HIDDEN','OPEN'", 'REJECTED'),
            'deal.approve' => $this->set('kg_deals', $id, "'PENDING'", 'OPEN'),
            'deal.reject' => $this->set('kg_deals', $id, "'PENDING'", 'REJECTED'),
            'deal.barter' => $this->barter($id),
            'timesale.approve' => $this->set('kg_timesales', $id, "'PENDING'", 'OPEN'),
            'timesale.reject' => $this->set('kg_timesales', $id, "'PENDING'", 'REJECTED'),
            'deposit.confirm' => $this->set('kg_deposits', $id, "'REQUESTED'", 'HELD', true),
            'deposit.refunded' => $this->set('kg_deposits', $id, "'REFUND_DUE'", 'REFUNDED', true),
            'deposit.cancel' => $this->set('kg_deposits', $id, "'REQUESTED'", 'CANCELLED', true),
            'membership.confirm' => $this->member($id),
            'membership.reject' => $this->set('kg_memberships', $id, "'REQUESTED'", 'REJECTED'),
            'post.hide30', 'comment.hide30', 'review.hide30', 'post.restore', 'comment.restore', 'review.restore', 'post.delete', 'comment.delete', 'review.delete' => $this->takedown($kind, $id, $action, $b['memo'] ?? null),
            default => throw ApiError::notFound('없는 작업이에요'),
        };
    }

    private function set(string $table, int $id, string $from, string $to, bool $decided = false): array
    {
        $n = $this->db->run("UPDATE $table SET status = ?" . ($decided ? ', decided_at = UTC_TIMESTAMP(3)' : '') . " WHERE id = ? AND status IN ($from)", [$to, $id])->rowCount();
        if (!$n) throw ApiError::conflict('DONE', '이미 처리했거나 없는 항목이에요');
        return ['ok' => true, 'status' => $to];
    }

    /** 팝업: 입금 확인(광고 포인트 적립) → 광고비 사용 → 예약. 한 번에 처리 */
    private function popupApprove(int $id): array
    {
        return $this->db->tx(function () use ($id) {
            $p = $this->db->one('SELECT * FROM kg_popup_ads WHERE id = ? FOR UPDATE', [$id]);
            if (!$p || !in_array($p['status'], ['PENDING_PAY', 'PENDING_REVIEW'], true)) throw ApiError::conflict('DONE', '이미 처리했거나 없는 광고예요');
            $price = $this->v('popupPrice');
            if ($p['order_id']) {
                $o = $this->db->one('SELECT * FROM kg_ad_orders WHERE id = ? FOR UPDATE', [$p['order_id']]);
                if ($o && $o['status'] === 'REQUESTED') {
                    $this->db->run("UPDATE kg_ad_orders SET status = 'PAID', decided_at = UTC_TIMESTAMP(3) WHERE id = ?", [$o['id']]);
                    $this->db->run("INSERT INTO kg_ad_ledger (store_id, delta, kind, ref, memo) VALUES (?, ?, 'DEPOSIT', ?, ?)", [$p['store_id'], (int) $o['points'], "order:{$o['id']}", '입금 확인 ' . $o['depositor']]);
                }
            }
            $bal = (int) ($this->db->one('SELECT COALESCE(SUM(delta),0) b FROM kg_ad_ledger WHERE store_id = ?', [$p['store_id']])['b'] ?? 0);
            if ($bal < $price) throw ApiError::conflict('AD_POINTS_SHORT', '광고 포인트가 모자라요 (입금 확인 전인지 봐 주세요)');
            $this->db->run("INSERT IGNORE INTO kg_ad_ledger (store_id, delta, kind, ref, memo) VALUES (?, ?, 'SPEND', ?, ?)", [$p['store_id'], -$price, "popup:$id", "팝업 광고 {$p['week_start']}"]);
            $this->db->run("UPDATE kg_popup_ads SET status = 'SCHEDULED' WHERE id = ?", [$id]);
            return ['ok' => true, 'status' => 'SCHEDULED'];
        });
    }

    /** 무료 응모 추첨: 응모자 중 수량만큼 무작위(random_int), 당첨자에게만 쿠폰 코드 */
    private function draw(int $id): array
    {
        return $this->db->tx(function () use ($id) {
            $p = $this->db->one("SELECT * FROM kg_store_prizes WHERE id = ? AND mode = 'RAFFLE' FOR UPDATE", [$id]);
            if (!$p || $p['status'] !== 'OPEN') throw ApiError::conflict('DONE', '추첨할 수 있는 응모가 아니에요');
            $users = array_column($this->db->all('SELECT user_id FROM kg_prize_claims WHERE prize_id = ?', [$id]), 'user_id');
            for ($i = count($users) - 1; $i > 0; $i--) { $j = random_int(0, $i); [$users[$i], $users[$j]] = [$users[$j], $users[$i]]; }
            $win = array_slice($users, 0, (int) $p['qty']);
            foreach ($win as $u) $this->db->run('UPDATE kg_prize_claims SET won = 1, code = ? WHERE prize_id = ? AND user_id = ?', [Market::code(), $id, $u]);
            $this->db->run("UPDATE kg_store_prizes SET status = 'DRAWN' WHERE id = ?", [$id]);
            return ['ok' => true, 'entries' => count($users), 'winners' => count($win)];
        });
    }

    /** 실물 경매를 낙찰자·매장 둘 다 "수령 완료" → 팝업 광고 1주 무료(광고 포인트, 한 번만) */
    private function barter(int $id): array
    {
        return $this->db->tx(function () use ($id) {
            $d = $this->db->one('SELECT * FROM kg_deals WHERE id = ? FOR UPDATE', [$id]);
            if (!$d || $d['status'] !== 'SOLD' || !$d['pickup_user'] || !$d['pickup_store']) throw ApiError::conflict('NOT_PICKED', '낙찰자와 매장이 모두 수령 완료를 눌러야 해요');
            if ($d['barter_given']) throw ApiError::conflict('DONE', '이미 보상했어요');
            $this->db->run("INSERT INTO kg_ad_ledger (store_id, delta, kind, ref, memo) VALUES (?, ?, 'BARTER', ?, ?)", [$d['store_id'], $this->v('popupPrice'), "barter:$id", "실물 경매 수령 보상 (팝업 1주)"]);
            $this->db->run('UPDATE kg_deals SET barter_given = 1 WHERE id = ?', [$id]);
            return ['ok' => true, 'points' => $this->v('popupPrice')];
        });
    }

    private function member(int $id): array
    {
        $days = (int) $this->cfg->get('membership.days');
        $n = $this->db->run("UPDATE kg_memberships SET status = 'ACTIVE', starts_at = UTC_TIMESTAMP(3), until_at = UTC_TIMESTAMP(3) + INTERVAL ? DAY WHERE id = ? AND status = 'REQUESTED'", [$days, $id])->rowCount();
        if (!$n) throw ApiError::conflict('DONE', '이미 처리했어요');
        return ['ok' => true, 'status' => 'ACTIVE'];
    }

    /** 임시조치 30일 / 되돌리기 / 삭제 + 처리 기록 */
    private function takedown(string $kind, int $id, string $action, mixed $memo): array
    {
        $table = ['post' => 'kg_posts', 'comment' => 'kg_comments', 'review' => 'kg_reviews'][$kind];
        $memo = Market::clean($memo, 200, '메모', false);
        if ($action === 'hide30') $this->db->run("UPDATE $table SET hidden_until = ? WHERE id = ?", [Db::msToDt($this->db->nowMs() + 30 * 86_400_000), $id]);
        elseif ($action === 'restore') { $this->db->run("UPDATE $table SET hidden_until = NULL WHERE id = ?", [$id]); $this->db->run('DELETE FROM kg_reports WHERE kind = ? AND ref = ?', [$kind, $id]); }
        elseif ($kind === 'review') $this->db->run('DELETE FROM kg_reviews WHERE id = ?', [$id]);
        else $this->db->run("UPDATE $table SET deleted = 1 WHERE id = ?", [$id]);
        $this->db->run('INSERT INTO kg_takedowns (kind, ref, action, memo) VALUES (?, ?, ?, ?)', [$kind, $id, ['hide30' => 'HIDE30', 'restore' => 'RESTORE', 'delete' => 'DELETE'][$action], $memo]);
        return ['ok' => true];
    }

    public function saveSeason(array $b): array
    {
        if (!empty($b['off'])) { $this->db->run("DELETE FROM kg_app_config WHERE config_key = 'season'"); return ['ok' => true, 'season' => null]; }
        $from = $b['from'] ?? null; $to = $b['to'] ?? null;
        foreach ([$from, $to] as $d) if (!is_string($d) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $d)) throw ApiError::badRequest('BAD_DATE', '기간을 확인해 주세요');
        if ($to < $from) throw ApiError::badRequest('BAD_DATE', '끝나는 날이 시작보다 빨라요');
        $href = (string) ($b['href'] ?? '');
        if ($href !== '' && !preg_match('#^\#/[\w/-]{0,40}$#', $href)) throw ApiError::badRequest('BAD_HREF', '링크는 앱 안 주소(#/...)만 돼요');
        $s = ['title' => Market::clean($b['title'] ?? null, 30, '제목'), 'body' => Market::clean($b['body'] ?? null, 80, '설명', false), 'emoji' => mb_substr((string) ($b['emoji'] ?? '🎉'), 0, 2),
            'tone' => in_array($b['tone'] ?? '', ['purple', 'mint', 'red', 'gold'], true) ? $b['tone'] : 'purple', 'from' => $from, 'to' => $to, 'href' => $href ?: null];
        $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('season', ?, 'admin')", [json_encode($s, JSON_UNESCAPED_UNICODE)]);
        return ['ok' => true, 'season' => $s];
    }

    /** 매장 신원정보·동네·지도 링크 */
    public function storeBiz(string $id, array $b): array
    {
        if (!$this->db->one('SELECT 1 FROM kg_stores WHERE id = ?', [$id])) throw ApiError::notFound('없는 매장이에요');
        $biz = preg_replace('/\D/', '', (string) ($b['bizNo'] ?? ''));
        if ($biz !== '' && strlen($biz) !== 10) throw ApiError::badRequest('BAD_BIZ', '사업자등록번호 10자리를 확인해 주세요');
        $map = trim((string) ($b['mapUrl'] ?? ''));
        if ($map !== '' && (!preg_match('#^https://#', $map) || strlen($map) > 300)) throw ApiError::badRequest('BAD_URL', '지도 링크는 https 주소만 돼요');
        $area = $b['area'] ?? '';
        if ($area !== '' && !in_array($area, Community::AREAS, true)) throw ApiError::badRequest('BAD_AREA', '동네(시·도)를 골라 주세요');
        $this->db->run('UPDATE kg_stores SET ceo_name = ?, biz_no = ?, closed_days = ?, parking = ?, map_url = ?, area = ? WHERE id = ?', [
            Market::clean($b['ceo'] ?? null, 20, '대표자', false), $biz === '' ? null : substr($biz, 0, 3) . '-' . substr($biz, 3, 2) . '-' . substr($biz, 5),
            Market::clean($b['closedDays'] ?? null, 40, '휴무일', false), Market::clean($b['parking'] ?? null, 40, '주차', false), $map ?: null, $area ?: null, $id]);
        return ['ok' => true];
    }
}
