<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 매장 광고 포인트 (1P = 1원). 회원 포인트(kg_reward_ledger)와 완전히 따로 두고, 현금으로 바꾸지 않는다.
 * 온라인 결제는 없다: 관리자가 주문을 적고 → 계좌 입금을 눈으로 확인한 뒤 → "입금 확인"을 눌러야 포인트가 생긴다.
 * 포인트는 매장 홍보 기간(kg_stores.promo_until)을 늘리는 데만 쓴다.
 */
final class AdPoints
{
    /** 입금 계좌 안내 (config.php KG_AD_BANK, 비어 있으면 "준비 중") */
    public string $bank = '';
    public string $contact = '';

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    private function c(string $k): int { return (int) $this->cfg->get("adPoints.$k"); }

    public function info(): array
    {
        return ['company' => '패스파인더랩스', 'pointWon' => $this->c('pointWon'), 'dailyPrice' => $this->c('dailyPrice'),
            'minOrder' => $this->c('minOrder'), 'maxOrder' => $this->c('maxOrder'), 'maxDays' => $this->c('maxDays'),
            'bank' => $this->bank !== '' ? $this->bank : null, 'contact' => $this->contact !== '' ? $this->contact : null];
    }

    public function balance(string $storeId): int
    {
        return (int) ($this->db->one('SELECT COALESCE(SUM(delta), 0) b FROM kg_ad_ledger WHERE store_id = ?', [$storeId])['b'] ?? 0);
    }

    public function adminList(): array
    {
        $stores = $this->db->all("SELECT s.id, s.name, s.promo_until, COALESCE((SELECT SUM(delta) FROM kg_ad_ledger l WHERE l.store_id = s.id), 0) AS balance
            FROM kg_stores s ORDER BY s.created_at");
        foreach ($stores as &$s) $s['balance'] = (int) $s['balance'];
        $orders = $this->db->all('SELECT o.id, o.store_id, s.name AS store_name, o.amount_won, o.points, o.depositor, o.memo, o.status, o.created_at, o.decided_at
            FROM kg_ad_orders o LEFT JOIN kg_stores s ON s.id = o.store_id ORDER BY o.id DESC LIMIT 100');
        foreach ($orders as &$o) { $o['id'] = (int) $o['id']; $o['amount_won'] = (int) $o['amount_won']; $o['points'] = (int) $o['points']; }
        return ['info' => $this->info(), 'stores' => $stores, 'orders' => $orders];
    }

    private static function text(mixed $v, int $max, string $name, bool $required): ?string
    {
        $t = trim(preg_replace('/[\x00-\x1f\x7f]/u', '', is_string($v) ? $v : ''));
        if ($required && $t === '') throw ApiError::badRequest('BAD_AD_ORDER', "$name 을(를) 적어 주세요");
        if (mb_strlen($t) > $max) throw ApiError::badRequest('BAD_AD_ORDER', "$name 은(는) {$max}자까지예요");
        return $t === '' ? null : $t;
    }

    /** 주문 등록 (입금 대기). 포인트는 아직 생기지 않는다 */
    public function order(array $b): array
    {
        $store = is_string($b['storeId'] ?? null) ? $b['storeId'] : '';
        if (!$this->db->one('SELECT 1 FROM kg_stores WHERE id = ?', [$store])) throw ApiError::notFound('없는 매장이에요');
        $amount = $b['amount'] ?? null;
        if (!is_int($amount) || $amount < $this->c('minOrder') || $amount > $this->c('maxOrder') || $amount % 1000)
            throw ApiError::badRequest('BAD_AD_ORDER', sprintf('금액은 %s원~%s원, 1,000원 단위로 적어 주세요', number_format($this->c('minOrder')), number_format($this->c('maxOrder'))));
        $dep = self::text($b['depositor'] ?? null, 40, '입금자 이름', true);
        $memo = self::text($b['memo'] ?? null, 200, '메모', false);
        $points = intdiv($amount, max(1, $this->c('pointWon')));
        $this->db->run('INSERT INTO kg_ad_orders (store_id, amount_won, points, depositor, memo) VALUES (?, ?, ?, ?, ?)', [$store, $amount, $points, $dep, $memo]);
        return ['ok' => true, 'id' => (int) $this->db->one('SELECT LAST_INSERT_ID() i')['i'], 'points' => $points];
    }

    /** 입금 확인 → 광고 포인트 적립 (한 주문에 한 번만) */
    public function confirm(int $id): array
    {
        return $this->db->tx(function () use ($id) {
            $o = $this->db->one('SELECT * FROM kg_ad_orders WHERE id = ? FOR UPDATE', [$id]);
            if (!$o) throw ApiError::notFound('없는 주문이에요');
            if ($o['status'] !== 'REQUESTED') throw ApiError::conflict('AD_ORDER_DONE', '이미 처리한 주문이에요');
            $this->db->run("UPDATE kg_ad_orders SET status = 'PAID', decided_at = UTC_TIMESTAMP(3) WHERE id = ?", [$id]);
            $this->db->run("INSERT INTO kg_ad_ledger (store_id, delta, kind, ref, memo) VALUES (?, ?, 'DEPOSIT', ?, ?)",
                [$o['store_id'], (int) $o['points'], "order:$id", '입금 확인 ' . $o['depositor']]);
            return ['ok' => true, 'storeId' => $o['store_id'], 'balance' => $this->balance($o['store_id'])];
        });
    }

    public function cancel(int $id): array
    {
        $n = $this->db->run("UPDATE kg_ad_orders SET status = 'CANCELLED', decided_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'REQUESTED'", [$id])->rowCount();
        if (!$n) throw ApiError::conflict('AD_ORDER_DONE', '입금 대기 중인 주문만 취소할 수 있어요');
        return ['ok' => true];
    }

    /** 광고 포인트로 홍보 기간 늘리기 (하루 dailyPrice P) */
    public function spend(array $b): array
    {
        $store = is_string($b['storeId'] ?? null) ? $b['storeId'] : '';
        $days = $b['days'] ?? null;
        if (!is_int($days) || $days < 1 || $days > $this->c('maxDays')) throw ApiError::badRequest('BAD_AD_DAYS', sprintf('홍보 기간은 1~%d일이에요', $this->c('maxDays')));
        $cost = $days * $this->c('dailyPrice');
        return $this->db->tx(function () use ($store, $days, $cost) {
            $s = $this->db->one('SELECT id, promo_until FROM kg_stores WHERE id = ? FOR UPDATE', [$store]); // 같은 매장 사용을 한 줄로 세운다
            if (!$s) throw ApiError::notFound('없는 매장이에요');
            $bal = $this->balance($store);
            if ($bal < $cost) throw ApiError::conflict('AD_POINTS_SHORT', sprintf('광고 포인트가 모자라요 (필요 %sP, 남음 %sP)', number_format($cost), number_format($bal)));
            $ref = 'spend:' . bin2hex(random_bytes(8));
            $this->db->run("INSERT INTO kg_ad_ledger (store_id, delta, kind, ref, memo) VALUES (?, ?, 'SPEND', ?, ?)", [$store, -$cost, $ref, "홍보 {$days}일"]);
            $this->db->run('UPDATE kg_stores SET promo_until = GREATEST(COALESCE(promo_until, UTC_TIMESTAMP()), UTC_TIMESTAMP()) + INTERVAL ? DAY WHERE id = ?', [$days, $store]);
            $u = $this->db->one('SELECT promo_until FROM kg_stores WHERE id = ?', [$store]);
            return ['ok' => true, 'balance' => $bal - $cost, 'promoUntil' => $u['promo_until']];
        });
    }
}
