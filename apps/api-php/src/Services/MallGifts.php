<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 기프트 샵(스위치 giftshop, docs/API-MALL.md). 잠그는 순서는 늘 가게 → 선물 → 상품이다.
 * 돈은 앱이 받지 않는다: 받는 사람이 받은 뒤 보낸 사람이 가게와 직접 셈하고, 가게가 확인한 다음 주문을 받는다.
 */
final class MallGifts
{
    public const WAIT_MS = 14 * 86_400_000;
    /** 선물할 수 없는 분류: 이용권과 사람이 가는 서비스 */
    public const NOT_GIFT = ['서비스·이용권', '재능과 생활 서비스'];
    private const CONTACT = '~https?://|www\.|\.(com|net|kr|io|me)\b|open\.kakao|\d{2,4}[\s.\-]?\d{3,4}[\s.\-]?\d{4}~iu';

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    public function send(string $uid, array $b): array
    {
        ContextCards::only($b, ['to', 'itemId', 'key', 'qty', 'card', 'expectTotal']);
        // 결제가 켜지면 보내는 사람이 낼 길을 이어야 한다. 그 전에는 두 길이 섞이지 않게 막는다
        if ($this->cfg->get('features.pay')) throw ApiError::conflict('GIFT_PAY', '선물 결제를 준비하고 있어요.');
        $this->linked($uid);
        $to = $b['to'] ?? null; $key = $b['key'] ?? ''; $qty = $b['qty'] ?? 1; $item = $b['itemId'] ?? null; $card = MallRules::line($b['card'] ?? '', 81);
        if (!is_string($to) || strlen($to) > 255 || !is_string($item) || !is_string($key) || !is_int($qty) || $qty < 1 || $qty > 10 || !is_int($b['expectTotal'] ?? null)) throw ApiError::badRequest('BAD_GIFT', '선물 내용을 확인해 주세요.');
        if (mb_strlen($card) > 80) throw ApiError::badRequest('CARD_LONG', '카드 글은 80자까지예요.');
        if (preg_match(self::CONTACT, $card)) throw ApiError::badRequest('CARD_CONTACT', '카드 글에는 연락처와 링크를 넣을 수 없어요.');
        $who = $this->db->one('SELECT user_id FROM kg_matrix_accounts WHERE matrix_user_id = ?', [$to])['user_id'] ?? null;
        if ($who === $uid) throw ApiError::badRequest('GIFT_SELF', '나에게는 선물할 수 없어요.');
        if ($who === null || $this->db->one('SELECT 1 FROM kg_mall_gift_off WHERE user_id = ?', [$who])) throw ApiError::conflict('GIFT_CLOSED', '이 회원은 지금 선물을 받을 수 없어요.');
        $now = $this->db->nowMs();
        if ($this->sentToday($uid, $now) >= $this->cfg->rule('mallGiftsDay')) throw new ApiError(429, 'GIFT_LIMIT', '선물은 하루 ' . $this->cfg->rule('mallGiftsDay') . '번까지 보낼 수 있어요.');
        $at = $this->db->one('SELECT shop_id FROM kg_mall_items WHERE id = ?', [$item])['shop_id'] ?? throw ApiError::notFound('없는 상품이에요');
        $shop = $this->db->one("SELECT * FROM kg_mall_shops WHERE id = ? AND status = 'APPROVED' FOR UPDATE", [$at]) ?? throw ApiError::notFound('없는 상품이에요');
        $row = $this->db->one("SELECT * FROM kg_mall_items WHERE id = ? AND status = 'open' FOR UPDATE", [$item]) ?? throw ApiError::notFound('없는 상품이에요');
        $s = json_decode($shop['data'], true); $p = json_decode($row['data'], true);
        if (($p['gift'] ?? false) !== true || empty($s['shipping']) || ($p['category'] === MallRules::GOODS && !$this->cfg->get('features.goodsshop'))) throw ApiError::conflict('NOT_GIFT', '선물할 수 없는 상품이에요.');
        if ($shop['owner_id'] === $who) throw ApiError::badRequest('GIFT_OWNER', '이 상품을 파는 사람에게는 선물할 수 없어요.');
        $add = Mall::take($p, $key, $qty, null, (bool) $this->cfg->get('features.placestock')) ?? throw ApiError::conflict('SOLD_OUT', '재고가 모자란 상품이에요.');
        $unit = MallRules::price($p, $add, $now, $this->cfg->get('features.bulkprice') ? $qty : 1); $goods = $unit * $qty;
        $ship = $s['shipping']['freeFrom'] > 0 && $goods >= $s['shipping']['freeFrom'] ? 0 : $s['shipping']['base'];
        if ($goods + $ship !== $b['expectTotal']) throw ApiError::conflict('PRICE_CHANGED', '값이 바뀌었어요. 다시 확인해 주세요.');
        $this->db->run('UPDATE kg_mall_items SET data = ?, sold = sold + ? WHERE id = ?', [self::json($p), $qty, $item]);
        $id = bin2hex(random_bytes(16)); $line = ['itemId' => $item, 'key' => $key, 'name' => $p['name'] . ($key === '' ? '' : " ($key)"), 'unit' => $unit, 'qty' => $qty, 'sum' => $goods, 'photo' => $p['photos'][0] ?? ''];
        $this->db->run('INSERT INTO kg_mall_gifts (id, sender, recipient, shop_id, shop_name, item_id, line_json, goods, ship, card, created_ms, until_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$id, $uid, $who, $shop['id'], $s['name'], $item, self::json($line), $goods, $ship, $card, $now, $now + self::WAIT_MS]);
        return $this->view($this->row($id), $uid);
    }

    /** 받은 선물과 보낸 선물. 서로에게 보이면 안 되는 것은 view에서 뺀다 */
    public function box(string $uid): array
    {
        $this->linked($uid); $now = $this->db->nowMs();
        $list = fn (string $side) => array_map(fn ($r) => $this->view($r, $uid), $this->db->all($this->sql("g.$side = ?") . ' ORDER BY g.created_ms DESC LIMIT 50', [$uid]));
        return ['got' => $list('recipient'), 'sent' => $list('sender'), 'left' => max(0, $this->cfg->rule('mallGiftsDay') - $this->sentToday($uid, $now)), 'off' => (bool) $this->db->one('SELECT 1 FROM kg_mall_gift_off WHERE user_id = ?', [$uid])];
    }

    public function receiving(string $uid, array $b): array
    {
        ContextCards::only($b, ['off']); $this->linked($uid);
        if (!is_bool($b['off'] ?? null)) throw ApiError::badRequest('BAD_REQUEST', '요청을 확인해 주세요');
        $this->db->run($b['off'] ? 'INSERT IGNORE INTO kg_mall_gift_off (user_id) VALUES (?)' : 'DELETE FROM kg_mall_gift_off WHERE user_id = ?', [$uid]);
        return ['off' => $b['off']];
    }

    /** 받는 사람은 받기·거절, 보낸 사람은 취소 */
    public function act(string $uid, string $id, string $action, array $b): array
    {
        $g = $this->db->one('SELECT sender, recipient, shop_id FROM kg_mall_gifts WHERE id = ?', [$id]);
        if (!$g || $g[$action === 'cancel' ? 'sender' : 'recipient'] !== $uid) throw ApiError::notFound('없는 선물이에요');
        ContextCards::only($b, $action === 'accept' ? ['zip'] : []);
        if ($action === 'accept') $this->accept($id, $g['shop_id'], $b['zip'] ?? null);
        elseif (!self::end($this->db, $id, $g['shop_id'], $action === 'cancel' ? 'canceled' : 'declined')) throw ApiError::conflict('GIFT_DONE', '이미 끝났거나 받은 선물이에요.');
        return $this->view($this->row($id), $uid);
    }

    private function accept(string $id, string $sid, mixed $zip): void
    {
        $shop = $this->db->one('SELECT * FROM kg_mall_shops WHERE id = ? FOR UPDATE', [$sid]);
        $g = $this->db->one('SELECT * FROM kg_mall_gifts WHERE id = ? FOR UPDATE', [$id]); $now = $this->db->nowMs();
        if ($g['state'] !== 'waiting' || $g['until_ms'] <= $now) throw ApiError::conflict('GIFT_DONE', '이미 끝났거나 받은 선물이에요.');
        if (!$shop || $shop['status'] !== 'APPROVED') throw ApiError::conflict('GIFT_SHOP', '가게가 쉬고 있어 지금은 받을 수 없어요.');
        $s = json_decode($shop['data'], true);
        $q = MallShipping::quote($s['shipping'] ?? null, ['zip' => $zip], (int) $g['goods']);
        // 배송비는 보낼 때 정한 값 그대로다. 제주·도서 추가 배송비는 받는 사람에게 묻지 않는다
        $q = ['base' => (int) $g['ship'], 'surcharge' => 0, 'total' => (int) $g['ship']] + $q;
        $line = json_decode($g['line_json'], true); unset($line['photo']); $oid = bin2hex(random_bytes(16));
        $this->db->run('INSERT INTO kg_mall_orders (id, user_id, shop_id, shop_name, lines_json, total, off, memo, log_json, created_at, shipping_json, pricing_json, gift_id) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)',
            [$oid, $g['recipient'], $sid, $s['name'], self::json([$line]), $g['goods'] + $g['ship'], '', self::json([['by' => 'user', 'to' => 'placed', 'at' => $now]]), Db::msToDt($now), self::json($q), self::json(['coupon' => null, 'at' => $now, 'base' => $s['shipping']['base'], 'freeFrom' => $s['shipping']['freeFrom']]), $id]);
        $this->db->run("UPDATE kg_mall_gifts SET state = 'accepted', order_id = ?, done_ms = ? WHERE id = ?", [$oid, $now, $id]);
    }

    /** 받지 않은 선물을 끝내고 재고를 되돌린다. waiting에서 바꾼 쪽만 되돌리므로 두 번 돌아오지 않는다 */
    private static function end(Db $db, string $id, string $sid, string $state): bool
    {
        $db->one('SELECT 1 FROM kg_mall_shops WHERE id = ? FOR UPDATE', [$sid]);
        if ($db->run("UPDATE kg_mall_gifts SET state = ?, done_ms = ? WHERE id = ? AND state = 'waiting'", [$state, $db->nowMs(), $id])->rowCount() !== 1) return false;
        $l = json_decode($db->one('SELECT line_json FROM kg_mall_gifts WHERE id = ?', [$id])['line_json'], true);
        $row = $db->one('SELECT data FROM kg_mall_items WHERE id = ? FOR UPDATE', [$l['itemId']]);
        if ($row) {
            $p = json_decode($row['data'], true); Mall::take($p, $l['key'], -$l['qty']);
            $db->run('UPDATE kg_mall_items SET data = ?, sold = GREATEST(CAST(sold AS SIGNED) - ?, 0) WHERE id = ?', [self::json($p), $l['qty'], $l['itemId']]);
        }
        return true;
    }

    /** 14일이 지난 선물 (bin/db-tidy.php). 스위치를 꺼도 돌아 재고가 묶이지 않는다 */
    public static function expire(Db $db, float $until = INF): int
    {
        $n = 0;
        foreach ($db->all("SELECT id, shop_id FROM kg_mall_gifts WHERE state = 'waiting' AND until_ms <= ? ORDER BY until_ms LIMIT 2000", [$db->nowMs()]) as $g) {
            if (microtime(true) >= $until) break;
            if ($db->tx(fn () => self::end($db, $g['id'], $g['shop_id'], 'expired'))) $n++;
        }
        return $n;
    }

    /** 탈퇴: 기다리는 선물은 끝내고, 보낸 선물이 가게에서 처리 중이면 탈퇴를 막는다(셈이 남아 있다) */
    public static function leave(Db $db, string $uid): void
    {
        if ($db->one("SELECT 1 FROM kg_mall_gifts g JOIN kg_mall_orders o ON o.id = g.order_id WHERE g.sender = ? AND o.status IN ('placed','accepted','ready','shipped','returning','exchanging') LIMIT 1", [$uid]))
            throw ApiError::conflict('ACTIVE_GIFT', '보낸 선물이 아직 배송 중이에요. 끝난 뒤 탈퇴해 주세요.');
        foreach ($db->all("SELECT g.id, g.shop_id, g.recipient FROM kg_mall_gifts g LEFT JOIN kg_mall_shops s ON s.id = g.shop_id WHERE g.state = 'waiting' AND (g.sender = ? OR g.recipient = ? OR s.owner_id = ?) ORDER BY g.shop_id, g.id", [$uid, $uid, $uid]) as $g)
            self::end($db, $g['id'], $g['shop_id'], $g['recipient'] === $uid ? 'declined' : 'canceled');
        $anon = Game::uuid();
        $db->run("UPDATE kg_mall_gifts SET sender = ?, card = '' WHERE sender = ?", [$anon, $uid]);
        $db->run("UPDATE kg_mall_gifts SET recipient = ?, card = '' WHERE recipient = ?", [$anon, $uid]);
    }

    private function sentToday(string $uid, int $now): int
    {
        $day = strtotime(Db::kstDay($now) . 'T00:00:00+09:00') * 1000;
        return (int) $this->db->one('SELECT COUNT(*) n FROM kg_mall_gifts WHERE sender = ? AND created_ms >= ?', [$uid, $day])['n'];
    }

    private function linked(string $uid): void
    {
        if (!$this->db->one('SELECT 1 FROM kg_matrix_accounts WHERE user_id = ?', [$uid])) throw new ApiError(401, 'MATRIX_LINK_REQUIRED', '톡 계정으로 로그인해 주세요');
    }

    private function sql(string $where): string
    {
        return "SELECT g.*, a.matrix_user_id from_mx, b.matrix_user_id to_mx, o.status order_status, w.matrix_user_id shop_mx FROM kg_mall_gifts g
            LEFT JOIN kg_matrix_accounts a ON a.user_id = g.sender LEFT JOIN kg_matrix_accounts b ON b.user_id = g.recipient
            LEFT JOIN kg_mall_orders o ON o.id = g.order_id LEFT JOIN kg_mall_shops s ON s.id = g.shop_id LEFT JOIN kg_matrix_accounts w ON w.user_id = s.owner_id WHERE $where";
    }
    private function row(string $id): array { return $this->db->one($this->sql('g.id = ?'), [$id]); }

    /** 보낸 사람: 값과 큰 단계만(우편번호·송장·주문 번호 없음). 받는 사람: 값 없이, 받은 뒤에는 주문 번호로 배송을 본다 */
    private function view(array $g, string $uid): array
    {
        $l = json_decode($g['line_json'], true); $mine = $g['sender'] === $uid;
        $step = $g['state'] !== 'accepted' ? $g['state'] : match ($g['order_status']) {
            'placed' => 'accepted', 'accepted', 'ready' => 'packing', 'shipped', 'exchanging' => 'shipped', 'delivered', 'picked' => 'arrived', 'returning' => 'arrived', 'returned' => 'returned', default => 'stopped',
        };
        return ['id' => $g['id'], 'state' => $step, 'shopId' => $g['shop_id'], 'shopName' => $g['shop_name'], 'itemId' => $g['item_id'], 'name' => $l['name'], 'photo' => $l['photo'], 'qty' => $l['qty'], 'card' => $g['card'], 'at' => (int) $g['created_ms'], 'until' => (int) $g['until_ms']]
            + ($mine ? ['to' => $g['to_mx'] ?? '', 'total' => $g['goods'] + $g['ship'], 'ship' => (int) $g['ship']] + ($g['state'] === 'accepted' && $g['shop_mx'] ? ['shopTalk' => $g['shop_mx']] : [])
                : ['from' => $g['from_mx'] ?? '', 'orderId' => $g['order_id']]);
    }

    private static function json(array $v): string { return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR); }
}
