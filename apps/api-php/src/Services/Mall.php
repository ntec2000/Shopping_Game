<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 입점 쇼핑몰 (docs/API-MALL.md). 돈은 매장에서 내고 앱은 받지 않는다.
 * 어느 가게인지는 언제나 로그인한 사람으로 정한다. 재고, 할인권, 주문 상태는 가게 행을 잠근 뒤에만 바꾼다.
 */
final class Mall
{
    public const SKINS = ['basic', 'food', 'cafe', 'fashion', 'beauty', 'market'];
    private const NEXT = ['placed' => ['accept' => 'accepted', 'cancel' => 'canceled'], 'accepted' => ['ready' => 'ready', 'cancel' => 'canceled'], 'ready' => ['picked' => 'picked', 'noshow' => 'noshow']];
    /** 바뀌면 관리자가 다시 확인하는 칸 */
    private const LEGAL = ['sellerType', 'name', 'owner', 'bizNo', 'mailOrderNo', 'address'];
    private const PHOTOS_A_DAY = 200;
    private const ITEMS = 200;
    private const ITEM = 'SELECT i.*, (SELECT COUNT(*) FROM kg_mall_reviews WHERE item_id = i.id AND hidden = 0) reviews, (SELECT AVG(stars) FROM kg_mall_reviews WHERE item_id = i.id AND hidden = 0) stars FROM kg_mall_items i';
    /** 톡 앱의 관리자 목록 파일 (talk-handles/admins.json). 비우면 아무도 입점을 승인하지 못한다 */
    public string $adminsFile = '';

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Stores $stores) {}

    /* ── 손님 ── */

    /** shortcut: 새 상품 500개까지 한 번에 준다. 그보다 많아지면 쪽을 나눠 부른다 */
    public function front(string $uid, array $query = []): array
    {
        $this->talkId($uid); $now = $this->db->nowMs();
        $filter = '';
        $args = [];
        foreach (['category','middle','small'] as $i => $key) {
            if (!array_key_exists($key, $query)) continue;
            if (count($args) !== $i) throw ApiError::badRequest('BAD_CATEGORY', '상위 분류가 필요해요');
            $args[] = $query[$key];
            $field = $i === 0 ? '$.category' : '$.categoryPath[' . $i . ']';
            $filter .= " AND JSON_UNQUOTE(JSON_EXTRACT(i.data, '$field')) = ?";
        }
        if ($args) MallRules::path($args);
        if (!$this->goodsOn()) $filter .= " AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(i.data, '$.category')), '') <> '" . MallRules::GOODS . "'";
        $sort = $query['sort'] ?? 'new';
        $stars = $query['minStars'] ?? '0';
        if (!in_array($sort,['new','sold'],true) || !is_numeric($stars) || $stars<0 || $stars>5)
            throw ApiError::badRequest('BAD_FILTER','정렬과 별점을 확인해 주세요');
        $order = ($sort === 'sold' ? 'i.sold DESC, ' : '') . 'i.created_at DESC, i.id DESC';
        if ($stars>0) { $filter .= ' AND r.s >= ?'; $args[] = $stars; }
        $q = self::searchText($query['q'] ?? '');
        if ($q !== '') {
            $filter .= " AND LOCATE(LOWER(?),LOWER(JSON_UNQUOTE(JSON_EXTRACT(i.data,'$.name'))))>0";
            $args[] = $q;
        }
        $option = self::searchText($query['option'] ?? '');
        $sql = "SELECT i.id, i.shop_id, i.status, i.data, '[]' page, i.sold, i.created_at, r.n reviews, r.s stars FROM kg_mall_items i JOIN kg_mall_shops s ON s.id = i.shop_id AND s.status = 'APPROVED'
            LEFT JOIN (SELECT item_id, COUNT(*) n, AVG(stars) s FROM kg_mall_reviews WHERE hidden = 0 GROUP BY item_id) r ON r.item_id = i.id WHERE i.status = 'open' $filter ORDER BY $order LIMIT 500";
        $items = [];
        // MariaDB 10.4. Check option and stock on the same variant before limiting results.
        for ($offset=0; count($items)<500; $offset+=500) {
            $page=$this->db->all($sql." OFFSET $offset",$args);
            if ($option==='') { $items=$page; break; }
            foreach ($page as $row) {
                $data=json_decode($row['data'],true,64,JSON_THROW_ON_ERROR);
                foreach ($data['variants'] ?? [] as $variant) {
                    $key=$variant['key'] ?? '';
                    if (($variant['stock'] ?? 0)>0 && ($key===$option || in_array($option,explode(' / ',$key),true))) {
                        $items[]=$row;
                        if (count($items)===500) break 3;
                        break;
                    }
                }
            }
            if (count($page)<500) break;
        }
        return ['now' => $now, 'shops' => array_map($this->customerShop(...), $this->db->all("SELECT * FROM kg_mall_shops WHERE status = 'APPROVED'")), 'products' => array_map($this->publicItem(...), $items),
            'coupons' => array_column($this->db->all('SELECT coupon_id FROM kg_mall_claims WHERE user_id = ? AND order_id IS NULL', [$uid]), 'coupon_id')];
    }

    public function item(string $uid, string $id): array
    {
        $this->talkId($uid);
        [$row, $shop] = $this->seen($uid, $id); $owner = $shop['owner_id'] === $uid;
        $reviews = $this->db->all('SELECT r.*, w.nickname FROM kg_mall_reviews r LEFT JOIN kg_reward_wallets w ON w.user_id = r.user_id WHERE r.item_id = ? AND r.hidden = 0 ORDER BY r.created_at DESC LIMIT 100', [$id]);
        return ['product' => $this->publicItem($row), 'shop' => $this->customerShop($shop),
            'reviews' => array_map(fn ($r) => ['id' => hash('crc32b', $r['order_id']), 'name' => $r['nickname'] ?? '손님', 'stars' => (int) $r['stars'], 'text' => $r['text'], 'photos' => json_decode($r['photos_json'] ?? '[]', true), 'option' => $r['opt'], 'at' => Db::dtToMs($r['created_at']), 'mine' => $r['user_id'] === $uid], $reviews),
            'asks' => $this->asks('a.item_id = ?', $id, $uid, $owner), 'canReview' => !$owner && $this->reviewable($uid, $id) !== null];
    }

    public function claim(string $uid, string $id): array
    {
        $this->talkId($uid);
        $s = $this->db->one("SELECT id, data FROM kg_mall_shops WHERE status = 'APPROVED' AND data LIKE ?", ['%"id":"' . $id . '"%']);
        $c = $s ? self::find(self::data($s)['coupons'], $id) : null;
        if (!$c || $c['until'] <= $this->db->nowMs()) throw ApiError::notFound('지금은 받을 수 없는 할인권이에요');
        if (($c['kind'] ?? '') === 'partner' && !$this->partnerOk($uid, $c, (string) $s['id'])) throw ApiError::conflict('NOT_PARTNER_BUYER', '제휴 가게에서 산 적이 있어야 받을 수 있어요');
        if (!$this->entitled($uid, $c, (string) $s['id'])) throw ApiError::conflict('NOT_FOR_YOU', '이 할인권의 조건에 아직 맞지 않아요');
        if ($this->db->run('INSERT IGNORE INTO kg_mall_claims (coupon_id, user_id) VALUES (?, ?)', [$id, $uid])->rowCount() === 0
            && $this->db->one('SELECT 1 FROM kg_mall_claims WHERE coupon_id = ? AND user_id = ? AND order_id IS NOT NULL', [$id, $uid])) throw ApiError::conflict('COUPON_USED', '이미 쓴 할인권이에요');
        return ['ok' => true];
    }

    public function ask(string $uid, string $id, array $b): array
    {
        ContextCards::only($b, ['text', 'secret']);
        $this->talkId($uid); $this->seen($uid, $id); $text = self::said($b['text'] ?? null);
        if ((int) $this->db->one("SELECT COUNT(*) n FROM kg_mall_asks WHERE user_id = ? AND item_id = ? AND answer = ''", [$uid, $id])['n'] >= 5) throw ApiError::conflict('ASK_LIMIT', '답을 기다리는 문의가 많아요. 답을 받은 뒤 다시 물어봐 주세요.');
        $this->db->run('INSERT INTO kg_mall_asks (id, item_id, user_id, text, secret) VALUES (?, ?, ?, ?, ?)', [self::id('q', 20), $id, $uid, $text, ($b['secret'] ?? null) === true ? 1 : 0]);
        return ['ok' => true];
    }

    public function review(string $uid, string $id, array $b): array
    {
        ContextCards::only($b, ['stars', 'text', 'photos']);
        $this->talkId($uid); [, $shop] = $this->seen($uid, $id); $text = self::said($b['text'] ?? null); $stars = $b['stars'] ?? null;
        if (!is_int($stars) || $stars < 1 || $stars > 5) throw ApiError::badRequest('BAD_STARS', '별점은 1점부터 5점까지예요');
        $from = $shop['owner_id'] === $uid ? null : $this->reviewable($uid, $id);
        if (!$from) throw new ApiError(403, 'NOT_BUYER', '물건을 찾아간 사람만 주문마다 한 번 쓸 수 있어요');
        $photos = $b['photos'] ?? [];
        if (!is_array($photos) || !array_is_list($photos) || count($photos) > 5) throw ApiError::badRequest('BAD_PHOTOS', '사진은 5장까지 가능해요');
        foreach ($photos as $i => $src) {
            if (!MallRules::photo($src) || array_search($src, $photos, true) !== $i
                || !$this->db->one('SELECT 1 FROM kg_mall_photos WHERE user_id=? AND file=?', [$uid, basename($src)])) {
                throw ApiError::badRequest('BAD_PHOTOS', '직접 올린 사진을 확인해 주세요');
            }
        }
        $this->db->run('INSERT INTO kg_mall_reviews (order_id, item_id, user_id, stars, text, opt, photos_json) VALUES (?, ?, ?, ?, ?, ?, ?)', [$from[0], $id, $uid, $stars, $text, $from[1], self::json($photos)]);
        return ['ok' => true];
    }

    /** 내가 쓴 후기 지우기. id는 화면에 보인 후기 번호 */
    public function removeReview(string $uid, string $item, string $rid): array
    {
        foreach ($this->db->all('SELECT order_id, hidden, photos_json FROM kg_mall_reviews WHERE item_id = ? AND user_id = ?', [$item, $uid]) as $r) {
            if (hash('crc32b', $r['order_id']) !== $rid) continue;
            $k = [$r['order_id'], $item, $uid];
            // 관리자가 숨긴 후기는 줄과 숨김을 남기고 내용만 비운다(같은 주문으로 다시 써서 숨김을 푸는 것을 막는다)
            if ((int) $r['hidden']) $this->db->run("UPDATE kg_mall_reviews SET text = '', photos_json = '[]' WHERE order_id = ? AND item_id = ? AND user_id = ?", $k);
            else $this->db->run('DELETE FROM kg_mall_reviews WHERE order_id = ? AND item_id = ? AND user_id = ?', $k);
            foreach (json_decode($r['photos_json'] ?? '[]', true) ?: [] as $f) if (is_string($f) && !$this->photoInUse(basename($f))) {
                @unlink($this->stores->uploadDir . '/' . basename($f)); $this->db->run('DELETE FROM kg_mall_photos WHERE user_id = ? AND file = ?', [$uid, basename($f)]);
            }
            return ['ok' => true];
        }
        throw ApiError::notFound('후기를 찾지 못했어요');
    }
    /** 이 사진 파일을 아직 쓰는 곳이 있는지(다른 후기, 상품 정보·상세·임시·옛 상세, 가게 로고·표지) */
    private function photoInUse(string $file): bool { return self::photoUsed($this->db, $file); }

    /** 새벽 정리(bin/db-tidy.php): 하루 지난 사진 중 어디에도 쓰이지 않는 것만 지운다(사진 올리기 안에서는 하지 않음). 지운 수를 돌려준다 */
    public static function sweepOrphans(Db $db, string $dir, float $until = INF): int
    {
        $n = 0;
        foreach ($db->all("SELECT file FROM kg_mall_photos WHERE created_at < UTC_TIMESTAMP(3) - INTERVAL 1 DAY ORDER BY created_at LIMIT 2000") as ['file' => $f]) {
            if (microtime(true) >= $until) break;
            if (self::photoUsed($db, $f)) continue;
            @unlink($dir . '/' . basename($f)); $db->run('DELETE FROM kg_mall_photos WHERE file = ?', [$f]); $n++;
        }
        return $n;
    }

    /** 새벽 정리(bin/db-tidy.php)도 같은 확인을 쓴다 */
    public static function photoUsed(Db $db, string $file): bool
    {
        $like = '%' . addcslashes($file, '%_\\') . '%';
        return (bool) $db->one('SELECT 1 FROM kg_mall_reviews WHERE photos_json LIKE ? UNION ALL SELECT 1 FROM kg_mall_items WHERE data LIKE ? OR page LIKE ? OR draft_page LIKE ?
            UNION ALL SELECT 1 FROM kg_mall_pages WHERE page LIKE ? UNION ALL SELECT 1 FROM kg_mall_shops WHERE data LIKE ? LIMIT 1', array_fill(0, 6, $like));
    }

    /** 관리자: 후기 숨기기·다시 보이기(지우지 않는다). 숨긴 후기 목록도 본다 */
    public function hideReview(string $uid, string $item, string $rid, bool $hide, array $b = []): array
    {
        $this->admin($uid);
        ContextCards::only($b, ['reason']);
        $why = is_string($b['reason'] ?? null) ? trim($b['reason']) : '';
        if ($why === '' || mb_strlen($why) > 200) throw ApiError::badRequest('BAD_REASON', '까닭을 200자 안으로 적어 주세요');
        foreach ($this->db->all('SELECT order_id, text FROM kg_mall_reviews WHERE item_id = ?', [$item]) as $r)
            if (hash('crc32b', $r['order_id']) === $rid) {
                if (!$hide && $r['text'] === '') throw ApiError::conflict('REVIEW_EMPTIED', '쓴 사람이 지운 후기라 다시 보이게 할 수 없어요');
                $this->db->run('UPDATE kg_mall_reviews SET hidden = ? WHERE order_id = ? AND item_id = ?', [(int) $hide, $r['order_id'], $item]);
                // 누가 언제 왜 숨겼는지(되돌릴 수 없는 관리 기록)
                $this->db->run("INSERT INTO kg_admin_audit (ip_hash, action, ok, detail) VALUES ('mall-review', ?, 1, ?)", [$hide ? 'review.hide' : 'review.show', json_encode(['by' => $uid, 'item' => $item, 'review' => $rid, 'reason' => $why], JSON_UNESCAPED_UNICODE)]);
                return ['ok' => true];
            }
        throw ApiError::notFound('후기를 찾지 못했어요');
    }
    public function hiddenReviews(string $uid): array
    {
        $this->admin($uid);
        return ['rows' => array_map(fn ($r) => ['item' => $r['item_id'], 'id' => hash('crc32b', $r['order_id']), 'stars' => (int) $r['stars'], 'text' => $r['text'], 'at' => Db::dtToMs($r['created_at'])],
            $this->db->all('SELECT item_id, order_id, stars, text, created_at FROM kg_mall_reviews WHERE hidden = 1 ORDER BY created_at DESC LIMIT 200'))];
    }

    /** 매장에서 돈을 내는 주문. App의 지갑 잠금(멱등 트랜잭션) 안에서 부른다 */
    public function order(string $uid, array $b): array
    {
        ContextCards::only($b, ['shopId', 'lines', 'couponId', 'expectTotal', 'pickupAt', 'memo', 'shipping', 'table', 'tableKey', 'place']);
        // 받을 매장(장소별 재고): 가서 받는 주문만. 그 장소 재고에서 뺀다
        $place = $b['place'] ?? null;
        if ($place !== null && (!$this->cfg->get('features.placestock') || !is_string($place) || mb_strlen($place) > 20 || trim($place) === '' || array_key_exists('shipping', $b))) throw ApiError::badRequest('BAD_PLACE', '받을 매장을 다시 골라 주세요');
        $ps = (bool) $this->cfg->get('features.placestock');
        // 테이블 QR 주문: 매장 안에서 바로 먹는 주문. 결제는 매장에서, 픽업 시각·배송 없음
        $table = $b['table'] ?? null;
        if ($table !== null && (!$this->cfg->get('features.tableorder') || !is_string($table) || !preg_match('/^[0-9]{1,3}$/D', $table) || array_key_exists('shipping', $b) || isset($b['pickupAt']))) throw ApiError::badRequest('BAD_TABLE', '테이블 번호를 확인해 주세요.');
        $this->talkId($uid);
        $sid = $b['shopId'] ?? null; $in = $b['lines'] ?? null;
        if (!is_string($sid) || !is_array($in) || !array_is_list($in) || !$in || count($in) > 50 || !is_int($b['expectTotal'] ?? null)) throw ApiError::badRequest('BAD_ORDER', '상품과 금액을 확인해 주세요');
        $want = [];
        foreach ($in as $l) {
            if (!is_array($l) || !is_string($l['id'] ?? null) || !is_string($l['key'] ?? null) || !is_int($l['qty'] ?? null) || $l['qty'] < 1 || $l['qty'] > 99 || isset($want[$l['id']][$l['key']])) throw ApiError::badRequest('BAD_LINES', '상품과 수량을 확인해 주세요');
            $want[$l['id']][$l['key']] = $l['qty'];
        }
        if ((int) $this->db->one("SELECT COUNT(*) n FROM kg_mall_orders WHERE user_id = ? AND status IN ('placed','accepted','ready')", [$uid])['n'] >= 5) throw ApiError::conflict('ORDER_LIMIT', '진행 중인 주문은 5건까지예요');
        $shop = $this->db->one("SELECT * FROM kg_mall_shops WHERE id = ? AND status = 'APPROVED' FOR UPDATE", [$sid]) ?? throw ApiError::notFound('주문할 수 없는 가게예요');
        $s = self::data($shop); $now = $this->db->nowMs(); $lines = []; $total = 0; $prep = 0;
        foreach ($want as $id => $keys) {
            $row = $this->db->one("SELECT * FROM kg_mall_items WHERE id = ? AND shop_id = ? AND status = 'open' FOR UPDATE", [(string) $id, $sid]) ?? throw ApiError::conflict('SOLD_OUT', '팔지 않게 된 상품이 있어요. 장바구니를 확인해 주세요.');
            $p = self::data($row); $this->goodsOpen($p); $n = 0; $prep = max($prep, $p['prep']);
            foreach ($keys as $key => $qty) {
                $key = (string) $key; $at = $place !== null && !empty($p['places']) ? $place : null; $add = self::take($p, $key, $qty, $at, $ps) ?? throw ApiError::conflict('SOLD_OUT', '재고가 모자란 상품이 있어요.');
                $unit = MallRules::price($p, $add, $now, $this->cfg->get('features.bulkprice') ? $qty : 1); $n += $qty; $total += $unit * $qty;
                $lines[] = ['itemId' => $row['id'], 'key' => $key, 'name' => $p['name'] . ($key === '' ? '' : " ($key)"), 'unit' => $unit, 'qty' => $qty, 'sum' => $unit * $qty] + ($at === null ? [] : ['place' => $at]);
            }
            $this->db->run('UPDATE kg_mall_items SET data = ?, sold = sold + ? WHERE id = ?', [self::json($p), $n, $row['id']]);
        }
        $cid = $b['couponId'] ?? ''; $off = 0; $c = null; $freeShip = false;
        if ($cid !== '') {
            $c = is_string($cid) ? self::find($s['coupons'], $cid) : null;
            $invalid = ApiError::conflict('COUPON_CHANGED', '이 할인권은 지금 쓸 수 없어요. 다시 골라 주세요.');
            if (!$c || $now >= $c['until'] || $total < $c['min']
                || !$this->db->one('SELECT 1 FROM kg_mall_claims WHERE coupon_id = ? AND user_id = ? AND order_id IS NULL FOR UPDATE', [$cid, $uid])) throw $invalid;
            $kind = $c['kind'] ?? 'regular';
            if ($kind === 'first' && !$this->benefits($uid,$sid)['first']) throw $invalid;
            if ($kind === 'tier' && $this->benefits($uid,$sid)['spent'] < $c['spendFrom']) throw $invalid;
            if ($kind === 'partner' && !$this->partnerOk($uid, $c, $sid)) throw $invalid;
            if ($kind === 'member' && !($this->entitled($uid, $c, $sid) && \Kkb\Pay\Membership::use($this->db, $uid))) throw $invalid; // 받아 둔 뒤 기간이 끝났으면 못 쓴다
            $freeShip = $kind === 'shipping';
            if (!$freeShip && ($off = MallRules::couponOff($c,$total,$now)) < 1) throw $invalid;
        }
        // 테이블 번호만 바꾼 주문은 막는다: QR에 든 열쇠가 맞아야 한다
        if ($table !== null && (!is_string($b['tableKey'] ?? null) || !hash_equals(self::tableKey((string) ($s['tableSecret'] ?? ''), (int) $table), $b['tableKey']) || ($s['tableSecret'] ?? '') === '')) throw ApiError::conflict('TABLE_CLOSED', '테이블 QR을 다시 찍어 주세요.');
        if ($table !== null && ((int) $table < 1 || (int) $table > (int) ($s['tables'] ?? 0) || !MallRules::openAt($s, $now))) throw ApiError::conflict('TABLE_CLOSED', '지금은 이 테이블에서 주문할 수 없어요. 직원에게 말해 주세요.');
        $shipping = null;
        if (array_key_exists('shipping', $b)) {
            if (isset($b['pickupAt']) || $uid === $shop['owner_id']) throw ApiError::badRequest('BAD_SHIPPING','배송 주문을 확인해 주세요.');
            $shipping = MallShipping::quote($s['shipping'] ?? null, $b['shipping'], $total - $off);
            $total += $shipping['total'];
        }
        if ($freeShip) {
            $off = $shipping['total'] ?? 0;
            if ($off < 1) throw $invalid;
        }
        if ($total - $off !== $b['expectTotal']) throw ApiError::conflict('PRICE_CHANGED', '값이 바뀌었어요. 다시 확인해 주세요.');
        $at = $code = null;
        if ($shipping === null && $table !== null) {
            $at = $now; // 매장 안 주문은 번호표 없이 테이블 번호로 찾는다
        } elseif ($shipping === null) {
            $at = Orders::pickupTime($b['pickupAt'] ?? null, $now);
            if ($at < (MallRules::pickupFrom($s, $prep, $now) ?? PHP_INT_MAX) - 600_000 || !MallRules::openAt($s, $at)) throw ApiError::badRequest('BAD_PICKUP_TIME', '가게가 여는 시간에 맞춰 찾으러 갈 시각을 다시 골라 주세요.');
            $used = array_flip(array_column($this->db->all('SELECT active_code FROM kg_mall_orders WHERE shop_id = ? AND active_code IS NOT NULL', [$sid]), 'active_code'));
            for ($i = 0; isset($used[$code = sprintf('%04d', random_int(0, 9999))]); $i++) if ($i > 200) throw ApiError::conflict('STORE_BUSY', '가게 주문이 가득 찼어요');
        }
        $oid = bin2hex(random_bytes(16));
        $this->db->run('INSERT INTO kg_mall_orders (id, user_id, shop_id, shop_name, lines_json, total, off, pickup_at, pickup_code, memo, log_json, created_at, shipping_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$oid, $uid, $sid, $s['name'], self::json($lines), $total - $off, $off, $at === null ? null : Db::msToDt($at), $code, MallRules::line($b['memo'] ?? '', 100), self::json([['by' => 'user', 'to' => 'placed', 'at' => $now]]), Db::msToDt($now), $shipping ? self::json($shipping) : null]);
        $pricing = ['coupon'=>$c,'at'=>$now,'base'=>$s['shipping']['base'] ?? 0,'freeFrom'=>$s['shipping']['freeFrom'] ?? 0] + ($table === null ? [] : ['table'=>(int) $table]) + ($place === null ? [] : ['place'=>$place]);
        $this->db->run('UPDATE kg_mall_orders SET pricing_json=? WHERE id=?', [self::json($pricing),$oid]);
        if ($off && ($c['kind'] ?? '') === 'member') \Kkb\Pay\MemberCare::record($this->db, $uid, 'coupon', $oid, $s['name'] . ' 회원 전용 할인권', $off);
        if ($off) $this->db->run('UPDATE kg_mall_claims SET order_id = ? WHERE coupon_id = ? AND user_id = ?', [$oid, $cid, $uid]);
        return self::orderView($this->db->one('SELECT * FROM kg_mall_orders WHERE id = ?', [$oid]));
    }

    public function myOrders(string $uid): array
    {
        return array_map(fn ($o) => self::giftHide(self::orderView($o)), $this->db->all('SELECT o.*, m.matrix_user_id AS counterpart
            FROM kg_mall_orders o
            LEFT JOIN kg_mall_shops s ON s.id = o.shop_id
            LEFT JOIN kg_matrix_accounts m ON m.user_id = s.owner_id
            WHERE o.user_id = ? ORDER BY o.created_at DESC LIMIT 50', [$uid]));
    }
    /** 선물로 받은 주문은 받는 사람에게 값을 보이지 않는다 */
    private static function giftHide(array $v): array
    {
        if (empty($v['gift'])) return $v;
        foreach ($v['lines'] as &$l) $l['unit'] = $l['sum'] = 0;
        unset($l); $v['total'] = 0;
        if ($v['shipping']) $v['shipping'] = ['base' => 0, 'surcharge' => 0, 'total' => 0] + $v['shipping'];
        return $v;
    }
    public function has(string $orderId): bool { return (bool) $this->db->one('SELECT 1 FROM kg_mall_orders WHERE id = ?', [$orderId]); }

    /** 가게는 모든 단계, 손님은 준비가 끝나기 전 취소만 */
    public function move(string $uid, string $id, string $action, array $body = []): array
    {
        $o = $this->db->one('SELECT o.user_id, o.shop_id, s.owner_id FROM kg_mall_orders o LEFT JOIN kg_mall_shops s ON s.id = o.shop_id WHERE o.id = ?', [$id]);
        $by = !$o ? null : ($o['owner_id'] === $uid ? 'shop' : ($o['user_id'] === $uid && in_array($action, ['cancel','receive','wait','return','exchange'], true) ? 'user' : null));
        $staff = null; // 가게 직원은 접수·준비·건넴·안 옴·발송만, 한 일은 기록에 남는다
        if ($by === null && $o && in_array($action, MallStaff::ACTIONS, true) && ($ms = new MallStaff($this->db, $this->cfg))->is($uid, $o['shop_id'])) { $by = 'shop'; $staff = $ms; }
        if ($by === null) throw ApiError::notFound('없는 주문이에요');
        $view = self::orderView(self::step($this->db, $id, $o['shop_id'], $action, $by, false, $body));
        $staff?->log($uid, $o['shop_id'], $id, $action);
        return $by === 'user' ? self::giftHide($view) : $view;
    }

    /* ── 가게 주인 ── */

    public function mine(string $uid): array
    {
        $this->talkId($uid); $shop = $this->own($uid);
        $features = ['can' => ['personal', 'shipping']];
        if (!$shop) return $features + ['shop' => null, 'products' => [], 'orders' => [], 'asks' => []];
        return $features + ['shop' => self::shopView($shop) + ['note' => $shop['note']], 'products' => array_map(function ($r) { $v = self::itemView($r); return $v + ($v['status'] === 'hidden' && $v['category'] === MallRules::GOODS && ReportSanctions::goodsHeld($this->db, $v['id']) ? ['held' => true] : []); }, $this->db->all(self::ITEM . ' WHERE i.shop_id = ? ORDER BY i.created_at DESC', [$shop['id']])),
            'orders' => array_map(fn ($o) => self::orderView($o) + ($o['payer'] ? ['payer' => $o['payer']] : []), $this->db->all('SELECT o.*, m.matrix_user_id AS counterpart, y.matrix_user_id AS payer
                FROM kg_mall_orders o
                LEFT JOIN kg_matrix_accounts m ON m.user_id = o.user_id
                LEFT JOIN kg_mall_gifts g ON g.id = o.gift_id LEFT JOIN kg_matrix_accounts y ON y.user_id = g.sender
                WHERE o.shop_id = ? ORDER BY o.created_at DESC LIMIT 200', [$shop['id']])),
            'asks' => $this->asks('i.shop_id = ?', $shop['id'], $uid, true)];
    }

    public function saveShop(string $uid, array $b): array
    {
        $this->talkId($uid); $s = MallRules::shop($b);
        return $this->db->tx(function () use ($uid, $b, $s) {
            $old = $this->own($uid, true); $was = $old ? self::shopView($old) : null;
            $s['shipping'] = array_key_exists('shipping', $b) ? MallShipping::policy($b['shipping']) : ($was['shipping'] ?? null);
            $s['staff'] = array_key_exists('staff', $b) ? (is_array($b['staff']) && count($b['staff']) <= 10 && array_filter($b['staff'], fn ($m) => !is_string($m) || strlen($m) > 255 || !preg_match('/^@[a-z0-9._=\/+-]+:[A-Za-z0-9.-]+(:\d{1,5})?$/D', $m)) === [] ? array_values(array_diff(array_unique($b['staff']), [$this->talkId($uid)])) : throw ApiError::badRequest('BAD_SHOP', '직원은 톡 아이디로 10명까지예요')) : ($was['staff'] ?? []);
            // 업종과 첫 화면 모양: 식당·카페는 메뉴판, 옷·꾸밈은 큰 사진, 생활·잡화는 목록, 그 밖은 바둑판
            $s['biz'] = array_key_exists('biz', $b) ? (in_array($b['biz'], ['', 'food', 'cafe', 'fashion', 'beauty', 'goods', 'etc'], true) ? $b['biz'] : throw ApiError::badRequest('BAD_SHOP', '업종을 다시 골라 주세요.')) : ($was['biz'] ?? '');
            $s['layout'] = array_key_exists('layout', $b) ? (in_array($b['layout'], ['grid', 'menu', 'gallery', 'list'], true) ? $b['layout'] : throw ApiError::badRequest('BAD_SHOP', '첫 화면 모양을 다시 골라 주세요.')) : ($was['layout'] ?? 'grid');
            // 매장 스킨: 정해진 이름만 받는다(판매자가 CSS·HTML을 넣는 길은 없다)
            $s['skin'] = array_key_exists('skin', $b) ? (in_array($b['skin'], self::SKINS, true) ? $b['skin'] : throw ApiError::badRequest('BAD_SHOP', '매장 스킨을 다시 골라 주세요.')) : ($was['skin'] ?? 'basic');
            $s['queue'] = array_key_exists('queue', $b) ? $b['queue'] === true : ($was['queue'] ?? false);
            $s['talkAsk'] = array_key_exists('talkAsk', $b) ? $b['talkAsk'] === true : ($was['talkAsk'] ?? false); // 매장 톡: 상품 페이지에서 톡 문의 받기
            $s['partners'] = array_key_exists('partners', $b) ? (is_array($b['partners']) && count($b['partners']) <= 10 && array_filter($b['partners'], fn ($p) => !is_string($p) || !preg_match('/^s[a-f0-9]{15}$/D', $p)) === [] ? array_values(array_unique($b['partners'])) : throw ApiError::badRequest('BAD_SHOP', '제휴 가게는 10곳까지예요')) : ($was['partners'] ?? []);
            $s['tables'] = array_key_exists('tables', $b) ? (is_int($b['tables']) && $b['tables'] >= 0 && $b['tables'] <= 100 ? $b['tables'] : throw ApiError::badRequest('BAD_SHOP', '테이블 수는 0~100이에요.')) : (int) ($was['tables'] ?? 0);
            // 테이블 QR 비밀값: 가게만 알고, QR마다 이 값으로 만든 열쇠가 들어간다. 새로 만들면 예전 QR은 못 쓴다
            $oldKey = $old ? (string) (self::data($old)['tableSecret'] ?? '') : '';
            $s['tableSecret'] = !empty($b['newTableKeys']) || !preg_match('/^[a-f0-9]{32}$/D', $oldKey) ? bin2hex(random_bytes(16)) : $oldKey;
            $s['coupons'] = MallRules::coupons($b['coupons'] ?? [], $was['coupons'] ?? [], $this->db->nowMs(), fn () => self::id('c', 20));
            if (!$old) {
                try { $this->db->run('INSERT INTO kg_mall_shops (id, owner_id, data) VALUES (?, ?, ?)', [self::id('s', 16), $uid, self::json($s)]); }
                catch (\PDOException $e) { if ((int) ($e->errorInfo[1] ?? 0) === 1062) throw ApiError::conflict('HAS_SHOP', '이미 가게가 있어요. 화면을 다시 열어 주세요.'); throw $e; }
            } else {
                $again = $old['status'] === 'REJECTED' || array_filter(self::LEGAL, fn ($k) => $s[$k] !== $was[$k]);
                $this->db->run('UPDATE kg_mall_shops SET data = ?, status = ?, rev = rev + 1 WHERE id = ?', [self::json($s), $again ? 'PENDING' : $old['status'], $old['id']]);
            }
            $row = $this->own($uid);
            foreach ($s['coupons'] as $coupon) {
                $this->db->run('INSERT INTO kg_coupon_names(coupon_id,shop_id,title) VALUES (?,?,?) ON DUPLICATE KEY UPDATE title=VALUES(title)',[$coupon['id'],$row['id'],$coupon['title']]);
            }
            return self::shopView($row) + ['note' => $row['note']];
        });
    }

    public function saveItem(string $uid, array $b): array
    {
        $this->talkId($uid);
        // 스위치가 꺼진 기능의 칸은 받지 않는다(많이 살 때 할인, 장소별 재고)
        if (!$this->cfg->get('features.bulkprice')) unset($b['bulk']);
        if (!$this->cfg->get('features.placestock')) unset($b['places'], $b['hold']);
        if (!$this->cfg->get('features.giftshop')) unset($b['gift']);
        $p = MallRules::product($b); $page = (new RichContent($this->db))->pageNames(MallRules::page($b['page'] ?? [])); $status = in_array($b['status'] ?? null, ['open', 'hidden'], true) ? $b['status'] : 'draft';
        if ($status === 'open') { $this->goodsOpen($p); MallRules::checkOpen($p, $page); }
        $save = function () use ($uid, $b, $p, $page, $status) {
            $shop = $this->own($uid, true) ?? throw ApiError::conflict('NO_SHOP', '가게를 먼저 만들어 주세요.'); $id = $b['id'] ?? '';
            if ($id === '') {
                if ((int) $this->db->one('SELECT COUNT(*) n FROM kg_mall_items WHERE shop_id = ?', [$shop['id']])['n'] >= self::ITEMS) throw ApiError::conflict('ITEM_LIMIT', '상품은 ' . self::ITEMS . '개까지예요.');
                $id = self::id('i', 20);
                $this->db->run('INSERT INTO kg_mall_items (id, shop_id, status, data, page) VALUES (?, ?, ?, ?, ?)', [$id, $shop['id'], $status, self::json($p), self::json($page)]);
            } else {
                $old = is_string($id) ? $this->db->one('SELECT sold,page FROM kg_mall_items WHERE id = ? AND shop_id = ? FOR UPDATE', [$id, $shop['id']]) : null;
                if (!$old) throw ApiError::notFound('없는 상품이에요');
                // 고치는 사이 주문이나 취소가 있었으면 화면의 재고가 옛 값이다. 덮어쓰면 없는 물건을 판다
                if ((int) $old['sold'] !== ($b['sold'] ?? null)) throw ApiError::conflict('STOCK_CHANGED', '그사이 주문이 들어와 재고가 바뀌었어요. 화면을 다시 열고 고쳐 주세요.');
                if ($status === 'open') $this->notHeld($id);
                if ($old['page']!==self::json($page)) $this->snapshotPage($id,$old['page']);
                $this->db->run('UPDATE kg_mall_items SET status = ?, data = ?, page = ?, draft_page = IF(draft_page = ?, NULL, draft_page) WHERE id = ?', [$status, self::json($p), self::json($page), self::json($page), $id]);
            }
            return self::itemView($this->db->one(self::ITEM . ' WHERE i.id = ?', [$id]));
        };
        return $this->db->pdo->inTransaction() ? $save() : $this->db->tx($save);
    }

    private function snapshotPage(string $id,string $page):void
    {
        $this->db->run('INSERT INTO kg_mall_pages(item_id,page) VALUES(?,?)',[$id,$page]);
        $cut=$this->db->one('SELECT id FROM kg_mall_pages WHERE item_id=? ORDER BY id DESC LIMIT 1 OFFSET 20',[$id]);
        if ($cut) $this->db->run('DELETE FROM kg_mall_pages WHERE item_id=? AND id<=?',[$id,$cut['id']]);
    }

    public function pages(string $uid,string $id,?array $body):array
    {
        $this->talkId($uid);
        $write=$body!==null;
        $shop=$this->own($uid,$write)??throw ApiError::notFound();
        $item=$this->db->one('SELECT status,data,page,draft_page FROM kg_mall_items WHERE id=? AND shop_id=?'.($write?' FOR UPDATE':''),
            [$id,$shop['id']])??throw ApiError::notFound();
        if (!$write) {
            return ['versions'=>$this->db->all('SELECT id,created_at FROM kg_mall_pages WHERE item_id=? ORDER BY id DESC LIMIT 20',[$id]),
                'draft'=>$item['draft_page']===null?null:json_decode($item['draft_page'],true)];
        }
        if (count($body)===1 && is_array($body['draft']??null) && array_is_list($body['draft'])) {
            $draft=(new RichContent($this->db))->pageNames(MallRules::page($body['draft']));
            $this->db->run('UPDATE kg_mall_items SET draft_page=? WHERE id=?',[self::json($draft),$id]);
            return compact('draft');
        }
        if (count($body)!==1 || !is_int($body['restore']??null) || $body['restore']<1)
            throw ApiError::badRequest('PAGE_INPUT','판 번호나 임시 저장 내용을 확인하세요.');
        $old=$this->db->one('SELECT page FROM kg_mall_pages WHERE item_id=? AND id=?',[$id,$body['restore']])??throw ApiError::notFound();
        $page=MallRules::page(json_decode($old['page'],true));
        if ($item['status']==='open') MallRules::checkOpen(json_decode($item['data'],true),$page);
        $this->snapshotPage($id,$item['page']);
        $this->db->run('UPDATE kg_mall_items SET page=? WHERE id=?',[self::json($page),$id]);
        return compact('page');
    }

    public function removeItem(string $uid, string $id): array
    {
        $this->talkId($uid);
        return $this->db->tx(function () use ($uid, $id) {
            $shop = $this->own($uid, true);
            if ($shop) $this->notHeld($id);
            if (!$shop || $this->db->run('DELETE FROM kg_mall_items WHERE id = ? AND shop_id = ?', [$id, $shop['id']])->rowCount() === 0) throw ApiError::notFound('없는 상품이에요');
            return ['ok' => true];
        });
    }

    public function answer(string $uid, string $id, array $b): array
    {
        ContextCards::only($b, ['text']);
        $this->talkId($uid); $text = self::said($b['text'] ?? null);
        if (!$this->db->one('SELECT 1 FROM kg_mall_asks a JOIN kg_mall_items i ON i.id = a.item_id JOIN kg_mall_shops s ON s.id = i.shop_id WHERE a.id = ? AND s.owner_id = ?', [$id, $uid])) throw ApiError::notFound('없는 문의예요');
        $this->db->run('UPDATE kg_mall_asks SET answer = ? WHERE id = ?', [$text, $id]);
        return ['ok' => true];
    }

    /** 사진을 다시 그려 저장한다. 올린 지 하루가 지나도 쓰지 않는 사진은 이때 지운다 */
    public function photo(string $uid, array $b): array
    {
        ContextCards::only($b, ['image']);
        $this->talkId($uid);
        if ((int) $this->db->one('SELECT COUNT(*) n FROM kg_mall_photos WHERE user_id = ? AND created_at > UTC_TIMESTAMP(3) - INTERVAL 1 DAY', [$uid])['n'] >= self::PHOTOS_A_DAY) throw ApiError::conflict('PHOTO_LIMIT', '사진은 하루에 ' . self::PHOTOS_A_DAY . '장까지 올릴 수 있어요.');
        $src = $this->stores->saveImage(ProductImage::decode($b['image'] ?? null, $this->cfg), 'm' . bin2hex(random_bytes(12)));
        $this->db->run('INSERT INTO kg_mall_photos (file, user_id) VALUES (?, ?)', [basename($src), $uid]);
        return ['src' => $src];
    }

    /* ── 톡 관리자: 입점 승인 ── */

    public function waiting(string $uid): array
    {
        $this->admin($uid);
        return ['shops' => array_map(fn ($s) => self::shopView($s) + ['note' => $s['note'], 'rev' => (int) $s['rev']],
            $this->db->all("SELECT * FROM kg_mall_shops ORDER BY status = 'PENDING' DESC, created_at DESC LIMIT 300"))];
    }
    /** rev: 관리자가 본 뒤 사장님이 내용을 바꿨으면 승인하지 않는다 */
    public function decide(string $uid, string $id, array $b): array
    {
        $who = $this->admin($uid);
        ContextCards::only($b, ['ok', 'note', 'rev']);
        if (!is_bool($b['ok'] ?? null) || !is_int($b['rev'] ?? null)) throw ApiError::badRequest('BAD_REQUEST', '요청을 확인해 주세요');
        $n = $this->db->run('UPDATE kg_mall_shops SET status = ?, note = ?, rev = rev + 1, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP(3) WHERE id = ? AND rev = ?', [$b['ok'] ? 'APPROVED' : 'REJECTED', MallRules::line($b['note'] ?? '', 200), $who, $id, $b['rev']])->rowCount();
        if ($n === 0) throw ApiError::conflict('SHOP_CHANGED', '그사이 가게 정보가 바뀌었어요. 다시 보고 정해 주세요.');
        return ['ok' => true];
    }
    public function showcase(string $uid, bool $manage, ?array $body = null): array
    {
        if ($manage) $this->admin($uid);
        else $this->talkId($uid);
        $saved = $this->db->one('SELECT content FROM kg_mall_showcase WHERE id=1');
        $data = $body ?? ($saved ? json_decode($saved['content'], true, 8, JSON_THROW_ON_ERROR) : ['banners'=>[], 'events'=>[]]);
        $result = ['banners'=>[], 'events'=>[]];
        $ids = [];
        foreach ($result as $kind => $_) {
            $rows = $data[$kind] ?? null;
            if (!is_array($rows) || !array_is_list($rows) || count($rows)>10) throw ApiError::badRequest('BAD_SHOWCASE','목록을 확인해 주세요');
            foreach ($rows as $row) {
                $title = $row['title'] ?? null;
                $list = $kind === 'banners' ? [$row['itemId'] ?? null] : ($row['itemIds'] ?? []);
                if (!is_string($title) || !trim($title) || mb_strlen($title)>40 || !is_array($list) || !array_is_list($list) || !$list || count($list)>50)
                    throw ApiError::badRequest('BAD_SHOWCASE','제목과 상품을 확인해 주세요');
                foreach ($list as $id) {
                    if (!is_string($id) || !preg_match('/^i[a-f0-9]{19}$/D',$id)) throw ApiError::badRequest('BAD_ITEM','상품 번호를 확인해 주세요');
                    $ids[$id] = true;
                }
                $title = MallRules::line($title,40);
                if ($kind === 'banners') {
                    $image = MallRules::photo($row['image'] ?? '');
                    if (!$image) throw ApiError::badRequest('BAD_IMAGE','사진을 확인해 주세요');
                    $result[$kind][] = ['title'=>$title,'image'=>$image,'itemId'=>$list[0]];
                } else $result[$kind][] = ['title'=>$title,'itemIds'=>array_values(array_unique($list))];
            }
        }
        if ($ids && (!$manage || $body !== null)) {
            $marks = implode(',',array_fill(0,count($ids),'?'));
            $active = array_column($this->db->all("SELECT i.id FROM kg_mall_items i JOIN kg_mall_shops s ON i.shop_id=s.id
                WHERE s.status='APPROVED' AND i.status='open' AND i.id IN ($marks)",array_keys($ids)),'id');
            if ($body !== null && count($active)!==count($ids)) throw ApiError::badRequest('BAD_ITEM','공개 상품을 골라 주세요');
            $result['banners'] = array_values(array_filter($result['banners'],fn($v)=>in_array($v['itemId'],$active,true)));
            foreach ($result['events'] as &$event) $event['itemIds'] = array_values(array_intersect($event['itemIds'],$active));
            unset($event);
            $result['events'] = array_values(array_filter($result['events'],fn($v)=>$v['itemIds']));
        }
        if ($manage && $body !== null) {
            $this->db->run('INSERT INTO kg_mall_showcase (id,content) VALUES (1,?) ON DUPLICATE KEY UPDATE content=VALUES(content)',[self::json($result)]);
        }
        return $result;
    }

    private static function searchText(mixed $value): string
    {
        if (!is_string($value) || mb_strlen($value)>40) throw ApiError::badRequest('BAD_SEARCH','검색어를 확인해 주세요');
        return trim($value);
    }

    public function suggest(string $uid, array $query): array
    {
        $this->talkId($uid);
        $q = self::searchText($query['q'] ?? '');
        if ($q === '') return ['rows'=>[]];
        $prefix = strtr($q, ['!'=>'!!','%'=>'!%','_'=>'!_']).'%';
        $rows = $this->db->all("SELECT DISTINCT i.suggest_name AS label
            FROM kg_mall_items i JOIN kg_mall_shops s ON s.id=i.shop_id
            WHERE s.status='APPROVED' AND i.status='open'
            " . ($this->goodsOn() ? '' : "AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(i.data, '$.category')), '') <> '" . MallRules::GOODS . "' ") . "AND i.suggest_name LIKE ? ESCAPE '!' AND LOCATE(LOWER(?),LOWER(i.suggest_name))=1
            ORDER BY label LIMIT 10",[$prefix,$q]);
        return ['rows'=>array_column($rows,'label')];
    }

    /** 제휴 할인권: 스위치가 켜져 있고, 상대 가게도 이 가게를 제휴로 올려 두었고(서로 동의), 손님이 상대 가게에서 받아 간 주문이 있어야 한다 */
    private function partnerOk(string $uid, array $c, string $sid): bool
    {
        if (!$this->cfg->get('features.partnercoupon')) return false;
        $p = $this->db->one("SELECT data FROM kg_mall_shops WHERE id = ? AND status = 'APPROVED'", [$c['partner'] ?? '']);
        if (!$p || !in_array($sid, self::data($p)['partners'] ?? [], true)) return false;
        return (bool) $this->db->one("SELECT 1 FROM kg_mall_orders WHERE user_id = ? AND shop_id = ? AND gift_id IS NULL AND status IN ('picked','delivered') LIMIT 1", [$uid, $c['partner']]);
    }

    /** 단골·생일·월정액 회원 할인권의 조건. 다른 종류는 늘 참 */
    private function entitled(string $uid, array $c, string $sid): bool
    {
        $kind = $c['kind'] ?? 'regular';
        if ($kind === 'member') return $this->cfg->get('features.membership') && \Kkb\Pay\Membership::active($this->db, $uid);
        if (!in_array($kind, ['again', 'birthday'], true)) return true;
        if (!$this->cfg->get('features.regulars')) return false;
        // 생일이 든 달 내내 받을 수 있다: 할인권을 쓴 날로 가게가 생일을 짐작하지 못하게 날짜를 좁히지 않는다
        if ($kind === 'birthday') {
            $p = $this->db->one('SELECT bday, bday_set_ms FROM kg_people WHERE uid = ? AND bday_ms IS NOT NULL', [$uid]); $today = Db::kstDay($this->db->nowMs());
            if (!$p || substr($p['bday'], 0, 2) !== substr($today, 5, 2)) return false;
            // 할인권을 받으려고 생일을 이번 달로 바꾸지 못하게, 넣거나 바꾼 달과 다음 달에는 주지 않는다
            $month = fn (string $d) => (int) substr($d, 0, 4) * 12 + (int) substr($d, 5, 2);
            return $month($today) - $month(Db::kstDay((int) $p['bday_set_ms'])) > 1;
        }
        return (int) $this->db->one("SELECT COUNT(*) n FROM kg_mall_orders WHERE user_id = ? AND shop_id = ? AND gift_id IS NULL AND status IN ('picked','delivered') AND created_at >= ?", [$uid, $sid, Db::msToDt($this->db->nowMs() - 90 * 86_400_000)])['n'] >= $c['visits'];
    }

    /** 조건에 맞는 단골·생일·회원 할인권을 할인권함에 넣고, 이번에 새로 넣은 것을 알려 준다. 가게에는 누가 받았는지 알리지 않는다 */
    public function offers(string $uid): array
    {
        $this->talkId($uid); $now = $this->db->nowMs(); $new = [];
        foreach ($this->db->all("SELECT * FROM kg_mall_shops WHERE status = 'APPROVED' AND owner_id <> ? AND (data LIKE '%\"kind\":\"again\"%' OR data LIKE '%\"kind\":\"birthday\"%' OR data LIKE '%\"kind\":\"member\"%') ORDER BY id LIMIT 500", [$uid]) as $r) {
            $s = self::data($r);
            foreach ($s['coupons'] as $c) {
                if (!in_array($c['kind'] ?? '', ['again', 'birthday', 'member'], true) || $c['until'] <= $now || !$this->entitled($uid, $c, $r['id'])) continue;
                if ($c['kind'] === 'birthday' && !$this->db->one("SELECT 1 FROM kg_mall_orders WHERE user_id = ? AND shop_id = ? AND gift_id IS NULL AND status IN ('picked','delivered') LIMIT 1", [$uid, $r['id']])) continue; // 가 본 적 있는 가게 것만 저절로 넣는다
                if ($this->db->run('INSERT IGNORE INTO kg_mall_claims (coupon_id, user_id) VALUES (?, ?)', [$c['id'], $uid])->rowCount()) $new[] = ['id' => $c['id'], 'kind' => $c['kind'], 'title' => $c['title'], 'shopId' => $r['id'], 'shopName' => $s['name'], 'until' => $c['until']];
            }
        }
        return ['new' => $new];
    }

    public function benefits(string $uid, mixed $shop): array
    {
        $this->talkId($uid);
        if (!is_string($shop) || !preg_match('/^s[a-f0-9]{15}$/D',$shop))
            throw ApiError::badRequest('BAD_SHOP','가게를 골라 주세요');
        $row = $this->db->one("SELECT COUNT(*) n,
            COALESCE(SUM(IF(status IN ('picked','delivered'),total,0)),0) spent
            FROM kg_mall_orders WHERE user_id=? AND shop_id=? AND gift_id IS NULL AND status NOT IN ('canceled','returned','noshow')",[$uid,$shop]);
        return ['first'=>(int)$row['n']===0,'spent'=>(int)$row['spent']];
    }

    public function sellerShop(string $uid, bool $lock = false): string
    {
        $this->talkId($uid);
        return $this->own($uid, $lock)['id'] ?? throw ApiError::notFound();
    }

    public function bulk(string $uid, string $type, array $body): array
    {
        ContextCards::only($body, ['rows']);
        $rows = $body['rows'] ?? null;
        if (!is_array($rows) || !array_is_list($rows) || !$rows || count($rows) > 200) {
            throw ApiError::badRequest('BAD_ROWS', '한 번에 1~200줄을 보내 주세요.');
        }
        return ['rows'=>$this->bulkRows($uid, $this->sellerShop($uid, true), $type, $rows, 0)];
    }

    /** 표의 줄들을 하나씩 넣는다. 줄마다 따로 되돌리므로 틀린 줄만 빠진다. $base: 앞서 처리한 줄 수(일 줄에서 이어 할 때) */
    public function bulkRows(string $uid, string $shop, string $type, array $rows, int $base): array
    {
        $result = [];
        foreach ($rows as $j => $row) { $i = $base + $j;
            $this->db->run('SAVEPOINT mall_row');
            try {
                if (!is_array($row)) throw ApiError::badRequest('BAD_ROW', '입력 형식을 확인해 주세요.');
                if ($type === 'items') {
                    if (MallRules::line($row['name'] ?? '', 80) === '') throw ApiError::badRequest('BAD_NAME', '상품 이름을 입력해 주세요.');
                    $id = $this->saveItem($uid, $row)['id'];
                } else {
                    ContextCards::only($row, ['id','carrier','no']);
                    $id = $row['id'] ?? null;
                    if (!is_string($id) || !preg_match('/^[a-f0-9]{32}$/D', $id)) throw ApiError::notFound();
                    unset($row['id']);
                    self::step($this->db, $id, $shop, 'ship', 'shop', false, $row);
                }
                $result[] = ['row'=>$i+1, 'ok'=>true, 'id'=>$id];
            } catch (ApiError $e) {
                if ($e->status >= 500) throw $e;
                $this->db->run('ROLLBACK TO SAVEPOINT mall_row');
                $result[] = ['row'=>$i+1, 'ok'=>false, 'code'=>$e->codeName];
            }
            $this->db->run('RELEASE SAVEPOINT mall_row');
        }
        return $result;
    }

    public function alerts(string $uid, array $query): array
    {
        $shop = $this->sellerShop($uid);
        $limit = filter_var($query['threshold'] ?? 5, FILTER_VALIDATE_INT, ['options'=>['min_range'=>0,'max_range'=>100]]);
        if ($limit === false) throw ApiError::badRequest('BAD_THRESHOLD', '재고 기준은 0~100 사이예요.');
        $orders = $this->db->all("SELECT id FROM kg_mall_orders WHERE shop_id=? AND status='placed' ORDER BY created_at,id", [$shop]);
        $stock = [];
        foreach ($this->db->all("SELECT id,data FROM kg_mall_items WHERE shop_id=? AND status='open' ORDER BY id", [$shop]) as $row) {
            $p = self::data($row);
            foreach ($p['variants'] ?: [['key'=>'','stock'=>$p['stock']]] as $v) {
                if ($v['stock'] <= $limit) $stock[] = ['itemId'=>$row['id'],'key'=>$v['key'],'stock'=>$v['stock']];
            }
        }
        return ['orders'=>array_column($orders, 'id'), 'stock'=>$stock];
    }

    public function sales(string $uid, array $query): array
    {
        $shop = $this->sellerShop($uid);
        $bad = ApiError::badRequest('BAD_RANGE', '조회 기간은 최대 92일이에요.');
        $dates = [];
        foreach (['from','to'] as $key) {
            $v = $query[$key] ?? null;
            if (!is_string($v) || !preg_match('/^[1-9]\d{3}-\d\d-\d\d$/D', $v)) throw $bad;
            $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $v, new \DateTimeZone('Asia/Seoul'));
            if (!$date || $date->format('Y-m-d') !== $v) throw $bad;
            $dates[] = $date;
        }
        [$from,$to] = $dates;
        if ($from > $to || $from->diff($to)->days >= 92) throw $bad;
        $rows = $this->db->all("SELECT DATE(DATE_ADD(created_at, INTERVAL 9 HOUR)) AS day_kst, COUNT(*) AS n, SUM(total) AS amount
            FROM kg_mall_orders WHERE shop_id=? AND status IN ('picked','delivered') AND created_at>=? AND created_at<?
            GROUP BY day_kst ORDER BY day_kst", [$shop, Db::msToDt($from->getTimestamp()*1000), Db::msToDt($to->modify('+1 day')->getTimestamp()*1000)]);
        return ['rows'=>array_map(fn($r)=>['date'=>$r['day_kst'],'count'=>(int)$r['n'],'total'=>(int)$r['amount']], $rows)];
    }

    public function preview(string $uid, string $id, array $query): array
    {
        ContextCards::only($query,['itemId','key','qty']);
        $query['qty']=filter_var($query['qty'] ?? null,FILTER_VALIDATE_INT);
        return $this->partial($uid,$id,$query,true);
    }

    public function partial(string $uid, string $id, array $body, bool $preview=false): array
    {
        $shop = $this->sellerShop($uid, !$preview);
        $lock = $preview ? '' : ' FOR UPDATE';
        $o = $this->db->one('SELECT * FROM kg_mall_orders WHERE id=? AND shop_id=?'.$lock, [$id,$shop]) ?? throw ApiError::notFound();
        ContextCards::only($body, ['itemId','key','qty','expectTotal']);
        $qty = $body['qty'] ?? null;
        $item = $body['itemId'] ?? null;
        $key = $body['key'] ?? null;
        if (!is_int($qty) || $qty < 1 || !is_string($item) || !is_string($key) || (!$preview && !is_int($body['expectTotal'] ?? null))) {
            if ($preview) throw ApiError::conflict('PARTIAL_UNAVAILABLE','수량과 옵션을 확인해 주세요.');
            throw ApiError::badRequest('BAD_LINES', '상품과 수량, 금액을 확인해 주세요.');
        }
        $bad = ApiError::conflict('PARTIAL_UNAVAILABLE', '부분 취소 조건과 남은 주문 금액을 확인해 주세요.');
        if (!isset($o['pricing_json']) || isset($o['gift_id']) || !in_array($o['status'], ['placed','accepted'], true)) throw $bad; // 선물은 통째로만 취소한다
        $lines = json_decode($o['lines_json'], true, 16, JSON_THROW_ON_ERROR);
        $index = null;
        foreach ($lines as $i => $line) {
            if ($line['itemId'] === $item && $line['key'] === $key) { $index = $i; break; }
        }
        if ($index === null || $lines[$index]['qty'] < $qty) throw $bad;
        $placeBack = $lines[$index]['place'] ?? null;
        $lines[$index]['qty'] -= $qty;
        $lines[$index]['sum'] -= $qty * $lines[$index]['unit'];
        if (!$lines[$index]['qty']) array_splice($lines, $index, 1);
        if (!$lines) throw $bad;

        $pricing = json_decode($o['pricing_json'], true, 16, JSON_THROW_ON_ERROR);
        $subtotal = array_sum(array_column($lines, 'sum'));
        $coupon = $pricing['coupon'];
        $free = ($coupon['kind'] ?? '') === 'shipping';
        $off = $coupon && !$free ? MallRules::couponOff($coupon, $subtotal, $pricing['at']) : 0;
        $fee = 0;
        if (isset($o['shipping_json'])) {
            $ship = json_decode($o['shipping_json'], true, 16, JSON_THROW_ON_ERROR);
            $ship['base'] = $pricing['freeFrom'] > 0 && $subtotal-$off >= $pricing['freeFrom'] ? 0 : $pricing['base'];
            $fee = $ship['total'] = $ship['base'] + $ship['surcharge'];
            $o['shipping_json'] = self::json($ship);
        }
        if ($free) $off = $fee;
        if ($coupon && ($subtotal < $coupon['min'] || !$off)) throw $bad;
        $total = $subtotal + $fee - $off;
        if ($total > (int)$o['total'] || (!$preview && $total !== $body['expectTotal'])) throw $bad;

        $row = $this->db->one('SELECT data,sold FROM kg_mall_items WHERE id=? AND shop_id=?'.$lock, [$item,$shop]) ?? throw $bad;
        $p = self::data($row);
        $stock = $p['variants'] ? (self::find($p['variants'], $key, 'key')['stock'] ?? null) : $p['stock'];
        if ($stock === null || $stock+$qty > 99999 || (int)$row['sold'] < $qty || self::take($p,$key,-$qty,$placeBack,(bool) $this->cfg->get('features.placestock')) === null) throw $bad;
        if ($preview) return ['total'=>$total];
        $this->db->run('UPDATE kg_mall_items SET data=?, sold=sold-? WHERE id=?', [self::json($p),$qty,$item]);
        $log = json_decode($o['log_json'], true, 16, JSON_THROW_ON_ERROR);
        $log[] = ['by'=>'shop','to'=>$o['status'],'action'=>'partial','at'=>$this->db->nowMs(),'itemId'=>$item,'key'=>$key,'qty'=>$qty];
        $this->db->run('UPDATE kg_mall_orders SET lines_json=?,log_json=?,shipping_json=?,total=?,off=? WHERE id=?',
            [self::json($lines),self::json($log),$o['shipping_json'],$total,$off,$id]);
        return self::orderView($this->db->one('SELECT * FROM kg_mall_orders WHERE id=?', [$id]));
    }

    public function reviewTools(string $uid, string $action, array $input, Videos $videos): array
    {
        $this->admin($uid);
        return match ($action) {
            'gift-visibility'=>(new ShopOrders($this->db))->visibility($input),
            'reward-blocks'=>$videos->blocks(),
            'coupons'=>$this->couponStats(),
            'settlement'=>$this->settlement($input['month'] ?? null),
            'returns'=>['rows'=>$this->db->all("SELECT source,order_ref AS id,'processing' AS status,at_ms AS at FROM kg_return_reviews ORDER BY seq DESC LIMIT 100")],
            'process'=>$this->processReturn($uid,$input),
            default=>throw ApiError::notFound(),
        };
    }

    private function couponStats(): array
    {
        $rows = $this->db->all("SELECT c.coupon_id AS couponId, COALESCE(k.shop_id,o.shop_id) shop,
            JSON_UNQUOTE(JSON_EXTRACT(s.data,'$.name')) shopName,k.title,COUNT(*) issued,
            COUNT(o.id) used,COALESCE(SUM(o.off),0) discount
            FROM kg_mall_claims c LEFT JOIN kg_mall_orders o ON o.id=c.order_id
            LEFT JOIN kg_coupon_names k ON k.coupon_id=c.coupon_id
            LEFT JOIN kg_mall_shops s ON s.id=COALESCE(k.shop_id,o.shop_id)
            GROUP BY c.coupon_id,shop,shopName,k.title ORDER BY shop,c.coupon_id");
        foreach ($rows as &$r) foreach (['issued','used','discount'] as $f) $r[$f]=(int)$r[$f];
        return ['rows'=>$rows];
    }

    private function processReturn(string $uid, array $b): array
    {
        ContextCards::only($b,['source','id','reason']);
        $source=$b['source'] ?? ''; $id=$b['id'] ?? '';
        $reason=MallRules::line($b['reason'] ?? '',201);
        if (!in_array($source,['talk','mall'],true) || !is_string($id) || $reason==='' || mb_strlen($reason)>200
            || !preg_match($source==='talk'?'/^[1-9][0-9]{0,18}$/D':'/^[a-f0-9]{32}$/D',$id)) {
            throw ApiError::badRequest('BAD_RETURN','반품 번호와 처리 사유를 확인해 주세요.');
        }
        if ($source==='talk') {
            $order=$this->db->one('SELECT state FROM kg_shop_orders WHERE id=? FOR UPDATE',[$id]);
            $cycle=$this->db->one('SELECT MAX(id) n FROM kg_shop_order_log WHERE order_id=?',[$id])['n'];
        } else {
            $order=$this->db->one('SELECT status AS state,JSON_LENGTH(log_json) n FROM kg_mall_orders WHERE id=? FOR UPDATE',[$id]);
            $cycle=$order['n'] ?? null;
        }
        if (!$order) throw ApiError::notFound();
        if ($order['state']!=='returning' || !$cycle || $this->db->one('SELECT seq FROM kg_return_reviews WHERE source=? AND order_ref=? AND cycle=? FOR UPDATE',[$source,$id,$cycle])) {
            throw ApiError::conflict('BAD_STATE','처리할 수 없는 요청이에요.');
        }
        $at=$this->db->nowMs();
        $this->db->run('INSERT INTO kg_return_reviews(source,order_ref,cycle,actor,reason,at_ms) VALUES (?,?,?,?,?,?)',[$source,$id,$cycle,$uid,$reason,$at]);
        return compact('source','id','at')+['status'=>'processing'];
    }

    private function settlement(mixed $month): array
    {
        if (!is_string($month) || !preg_match('/^20\d\d(0[1-9]|1[012])$/D',$month)) throw ApiError::badRequest('BAD_MONTH','연월을 확인해 주세요.');
        $start=\DateTimeImmutable::createFromFormat('!Ym',$month,new \DateTimeZone('Asia/Seoul'));
        $a=$start->getTimestamp()*1000; $b=$start->modify('+1 month')->getTimestamp()*1000;
        $policy=dirname($this->adminsFile).'/desk.json';
        $rates=is_file($policy)?json_decode(file_get_contents($policy),true,16,JSON_THROW_ON_ERROR)['fee'] ?? []:[];
        $rows=$this->db->all("SELECT 'talk' source,shop_id shop,MAX(t.name) shopName,channel,SUM(state='done') AS n,
            SUM(IF(state='done',total,0)) total,SUM(IF(state='refunded',refunded,0)) refund
            FROM kg_shop_orders o JOIN kg_talk_shops t ON t.id=o.shop_id WHERE o.created_ms>=? AND o.created_ms<? AND state IN ('done','refunded') GROUP BY shop_id,channel
            UNION ALL SELECT 'mall',shop_id,MAX(shop_name),IF(pickup_at IS NULL,'parcel','pickup'),SUM(status<>'returned'),
            SUM(IF(status='returned',0,total)),SUM(IF(status='returned',total,0))
            FROM kg_mall_orders WHERE created_at>=? AND created_at<? AND status IN ('picked','delivered','returned')
            GROUP BY shop_id,IF(pickup_at IS NULL,'parcel','pickup') ORDER BY source,shop,channel",[$a,$b,Db::msToDt($a),Db::msToDt($b)]);
        foreach ($rows as &$r) {
            $k=match($r['channel']){'parcel','quote'=>'market','pickup','visit'=>'offline','trip'=>'travel',default=>$r['channel']};
            $r['rate']=$rates[$k] ?? 0;
            if ($r['source']==='mall' && $this->cfg->get('features.adcpc')) {
                $spent=$this->db->one("SELECT 1 FROM kg_ad_ledger WHERE store_id=? AND kind='SPEND' AND delta<0 AND created_at>=? AND created_at<? LIMIT 1",
                    [$r['shop'],Db::msToDt($a),Db::msToDt($b)]);
                $r['rate']=$spent?5:10;
            }
            $r['count']=(int)$r['n']; unset($r['n']);
            $r['total']=(int)$r['total']; $r['refund']=(int)$r['refund'];
            $r['fee']=(int)round($r['total']*$r['rate']/100);
        }
        return compact('month','rows');
    }

    public function reviewOrders(string $uid, array $query): array
    {
        $this->admin($uid);
        return AdminOrderList::page($this->db, $query);
    }

    public function admin(string $uid,bool $ownerOnly=false): string
    {
        $me = $this->talkId($uid); $x = $this->adminsFile !== '' && is_file($this->adminsFile) ? json_decode((string) file_get_contents($this->adminsFile), true) : null;
        if (!is_array($x) || (($x['owner'] ?? null) !== $me && ($ownerOnly || !isset($x['admins'][$me])))) throw new ApiError(403, 'NOT_ADMIN', '관리자만 쓸 수 있어요');
        return $me;
    }

    /** 탈퇴: 진행 중인 내 주문은 취소해 재고를 돌려준다. 내 가게와 상품은 Withdraw가 지운다 */
    public static function leave(Db $db, string $uid): void
    {
        foreach ($db->all("SELECT id, shop_id FROM kg_mall_orders WHERE user_id = ? AND status IN ('placed','accepted','ready') ORDER BY shop_id, id", [$uid]) as $o) self::step($db, $o['id'], $o['shop_id'], 'cancel', 'user', true);
        if ($db->one("SELECT 1 FROM kg_mall_orders WHERE user_id=? AND status IN ('shipped','returning','exchanging') LIMIT 1 FOR UPDATE", [$uid])) {
            throw ApiError::conflict('ACTIVE_SHIPMENT','배송과 교환·반품을 마친 뒤 탈퇴해 주세요.');
        }
        $db->run("UPDATE kg_mall_orders SET shipping_json=NULL WHERE user_id=? AND shipping_json IS NOT NULL", [$uid]);
        $db->run("UPDATE kg_mall_orders SET user_id = ?, memo = '' WHERE user_id = ?", [Game::uuid(), $uid]);
        $db->run("UPDATE kg_mall_photos SET user_id = '' WHERE user_id = ?", [$uid]);
    }
    public static function busy(Db $db, string $uid): bool
    {
        return (bool) $db->one("SELECT 1 FROM kg_mall_orders o JOIN kg_mall_shops s ON s.id = o.shop_id WHERE s.owner_id = ? AND o.user_id <> ? AND o.status IN ('placed','accepted','ready','shipped','returning','exchanging') LIMIT 1", [$uid, $uid]);
    }

    /* ── 안쪽 ── */

    /** 톡 계정으로 로그인한 사람만. 게스트 쿠키로는 쓰지 못한다 */
    /** 매장 톡 서명 키(KG_SECRET). 32자보다 짧으면 매장 톡을 쓰지 않는다 */
    public string $secret = '';

    /** 매장 톡(스위치 shoptalk): '톡 문의 받기'를 켠 승인된 가게의 톡 아이디를 톡으로 로그인한 회원에게만.
     *  판매자 아이디는 입점 때 연결된 계정에서 찾고, 가게·판매자·손님을 서명한 표를 함께 준다(방 상태에 넣어 두고 확인 때 쓴다) */
    public function talkTo(string $uid, string $shop): array
    {
        $me = $this->talkId($uid); $x = $this->talkShop($uid, $shop);
        if (!$x['on'] || $x['mx'] === $me) throw ApiError::notFound();
        return ['mx' => $x['mx'], 'name' => $x['name'], 'logo' => $x['logo'], 'ticket' => $this->talkTicket($shop, $x['mx'], $me)];
    }

    /** 이미 연 문의 방이 진짜인지: 서버가 준 표가 맞고, 묻는 사람이 그 방의 손님이나 판매자이고, 판매자가 아직 그 가게 주인일 때만 match.
     *  표 없이 아이디만으로는 아무것도 알려 주지 않는다(판매자 맞혀 보기 막기). on은 지금 새 문의를 받는지 */
    public function talkCheck(string $uid, string $shop, array $b): array
    {
        [$mx, $buyer, $t] = [$b['mx'] ?? null, $b['buyer'] ?? null, $b['ticket'] ?? null];
        if (!is_string($mx) || !is_string($buyer) || !is_string($t) || strlen($mx) > 255 || strlen($buyer) > 255) throw ApiError::badRequest('BAD_TICKET', '확인 정보를 다시 받아 주세요');
        $me = $this->talkId($uid);
        if (strlen($this->secret) < 32 || !in_array($me, [$mx, $buyer], true) || !hash_equals($this->talkTicket($shop, $mx, $buyer), $t)) throw ApiError::notFound();
        $x = $this->talkShop($uid, $shop, 'mc:', 1000); // 확인은 방마다 묻으니 새 문의(하루 100번)와 한도를 따로 둔다
        if (!hash_equals($x['mx'], $mx)) throw ApiError::notFound(); // 가게 주인이 바뀌었거나 판매자가 탈퇴했다
        return ['match' => true, 'on' => $x['on'], 'name' => $x['name'], 'logo' => $x['logo']];
    }

    private function talkTicket(string $shop, string $mx, string $buyer): string
    {
        if (strlen($this->secret) < 32) throw ApiError::notFound();
        return rtrim(strtr(base64_encode(hash_hmac('sha256', "shoptalk|$shop|$mx|$buyer", $this->secret, true)), '+/', '-_'), '=');
    }

    private function talkShop(string $uid, string $shop, string $kind = 'mt:', int $max = 100): array
    {
        // 칸이 36자라 회원 번호를 줄여 넣는다
        if ($this->db->hit($kind . substr(hash('sha256', $uid), 0, 33)) > $max) throw new ApiError(429, 'RATE_LIMITED', '잠시 후 다시 시도해 주세요', 3_600_000);
        $r = $this->db->one("SELECT s.data, s.status, m.matrix_user_id mx, EXISTS (SELECT 1 FROM kg_sanctions b WHERE b.user_id = s.owner_id AND b.kind IN ('suspend','ban') AND b.lifted_at IS NULL AND (b.until_at IS NULL OR b.until_at > UTC_TIMESTAMP(3))) banned FROM kg_mall_shops s LEFT JOIN kg_matrix_accounts m ON m.user_id = s.owner_id WHERE s.id = ?", [$shop]);
        if (!$r) throw ApiError::notFound();
        $d = self::data($r);
        return ['mx' => (string) ($r['mx'] ?? ''), 'on' => $r['status'] === 'APPROVED' && ($d['talkAsk'] ?? false) === true && ($r['mx'] ?? null) !== null && !(int) $r['banned'], 'name' => (string) ($d['name'] ?? ''), 'logo' => (string) ($d['logo'] ?? '')];
    }

    private function talkId(string $uid): string
    {
        return $this->db->one('SELECT matrix_user_id m FROM kg_matrix_accounts WHERE user_id = ?', [$uid])['m'] ?? throw new ApiError(401, 'MATRIX_LINK_REQUIRED', '톡 계정으로 로그인해 주세요');
    }
    private function own(string $uid, bool $lock = false): ?array { return $this->db->one('SELECT * FROM kg_mall_shops WHERE owner_id = ?' . ($lock ? ' FOR UPDATE' : ''), [$uid]); }

    /** 손님에게 보이는 상품, 또는 내 상품 @return array{0:array,1:array} */
    private function seen(string $uid, string $id): array
    {
        $row = $this->db->one(self::ITEM . ' WHERE i.id = ?', [$id]);
        $shop = $row ? $this->db->one('SELECT * FROM kg_mall_shops WHERE id = ?', [$row['shop_id']]) : null;
        if (!$shop || ($shop['owner_id'] !== $uid && ($row['status'] !== 'open' || $shop['status'] !== 'APPROVED'))) throw ApiError::notFound('없는 상품이에요');
        if ($shop['owner_id'] !== $uid && !$this->goodsOn() && (self::data($row)['category'] ?? '') === MallRules::GOODS) throw ApiError::notFound('없는 상품이에요');
        return [$row, $shop];
    }

    private function goodsOn(): bool { return (bool) $this->cfg->get('features.goodsshop'); }
    /** 스위치가 꺼져 있으면 굿즈는 팔 수 없다(임시 저장과 숨기기는 된다) */
    private function goodsOpen(array $p): void { if (($p['category'] ?? '') === MallRules::GOODS && !$this->goodsOn()) throw ApiError::conflict('GOODS_OFF', '굿즈 샵은 아직 열리지 않았어요.'); }
    /** 신고로 막힌 상품은 관리자가 확인하기 전에는 다시 팔거나 지울 수 없다 */
    private function notHeld(string $id): void { if (ReportSanctions::goodsHeld($this->db, $id)) throw ApiError::conflict('GOODS_HELD', '신고가 들어와 확인하고 있는 상품이에요. 고객센터로 문의해 주세요.'); }

    /** 비밀 문의는 쓴 사람과 가게 주인에게만 글을 준다 */
    private function asks(string $where, string $arg, string $uid, bool $owner): array
    {
        return array_map(function ($a) use ($uid, $owner) {
            $mine = $a['user_id'] === $uid; $show = !$a['secret'] || $mine || $owner;
            return ['id' => $a['id'], 'productId' => $a['item_id'], 'name' => ($show ? $a['nickname'] : null) ?? '손님', 'text' => $show ? $a['text'] : '', 'secret' => (bool) $a['secret'], 'mine' => $mine, 'at' => Db::dtToMs($a['created_at']), 'answer' => $show ? $a['answer'] : ''];
        }, $this->db->all("SELECT a.*, w.nickname FROM kg_mall_asks a JOIN kg_mall_items i ON i.id = a.item_id LEFT JOIN kg_reward_wallets w ON w.user_id = a.user_id WHERE $where ORDER BY a.created_at DESC LIMIT 200", [$arg]));
    }

    /** 이 상품을 받아 갔고 아직 후기를 쓰지 않은 주문 @return ?array{0:string,1:string} [주문, 옵션] */
    private function reviewable(string $uid, string $item): ?array
    {
        $o = $this->db->one("SELECT o.id, o.lines_json FROM kg_mall_orders o LEFT JOIN kg_mall_reviews r ON r.order_id = o.id AND r.item_id = ? WHERE o.user_id = ? AND o.status IN ('picked','delivered') AND o.lines_json LIKE ? AND r.order_id IS NULL ORDER BY o.created_at DESC LIMIT 1", [$item, $uid, '%"itemId":"' . $item . '"%']);
        return $o ? [$o['id'], self::find(json_decode($o['lines_json'], true), $item, 'itemId')['key'] ?? ''] : null;
    }

    /** 새벽 작업: 기한이 지나도 손님이 누르지 않은 택배를 받은 것으로 바꾼다. 기한(autoAt)이 적히지 않은 옛 주문은 두고 본다 @return int 바꾼 수 */
    public static function autoReceive(Db $db, float $until = INF): int
    {
        $n = 0;
        foreach ($db->all("SELECT id, shop_id FROM kg_mall_orders WHERE status = 'shipped' AND CAST(JSON_VALUE(shipping_json, '$.autoAt') AS UNSIGNED) BETWEEN 1 AND ? ORDER BY created_at LIMIT 2000", [$db->nowMs()]) as $o) {
            if (microtime(true) >= $until) break;
            try { $db->tx(fn () => self::step($db, $o['id'], $o['shop_id'], 'receive', 'system')); $n++; }
            catch (ApiError) {} // 그 사이 손님이 눌렀거나 기한을 미뤘다
        }
        return $n;
    }

    /** 상태 바꾸기: 가게 행 → 주문 행 순서로 잠근다. 취소하면 재고와 할인권을 되돌린다. force: 탈퇴할 때는 준비된 주문도 취소 */
    private static function step(Db $db, string $id, string $shop, string $action, string $by, bool $force = false, array $body = []): array
    {
        $db->one('SELECT 1 FROM kg_mall_shops WHERE id = ? FOR UPDATE', [$shop]);
        $o = $db->one('SELECT * FROM kg_mall_orders WHERE id = ? FOR UPDATE', [$id]);
        if (!$o || $o['shop_id'] !== $shop) throw ApiError::notFound();
        if (isset($o['shipping_json'])) {
            $shipping = json_decode($o['shipping_json'], true, 16, JSON_THROW_ON_ERROR);
            $to = MallShipping::transition($shipping, $o['status'], $action, $by, $body, $db->nowMs());
            $o['shipping_json'] = self::json($shipping);
            $db->run('UPDATE kg_mall_orders SET shipping_json=? WHERE id=?', [$o['shipping_json'],$id]);
        } else $to = self::NEXT[$o['status']][$action] ?? ($force && $o['status'] === 'ready' ? 'canceled' : throw ApiError::conflict('BAD_STATUS', '이 상태에서는 처리할 수 없어요'));
        $log = json_decode($o['log_json'], true);
        $log[] = ['by' => $by, 'to' => $to, 'action' => $action, 'at' => $db->nowMs()];
        $o['log_json'] = self::json($log);
        $db->run('UPDATE kg_mall_orders SET status = ?, log_json = ? WHERE id = ?', [$to, self::json($log), $id]);
        if ($to === 'canceled' || $to === 'returned') {
            foreach (json_decode($o['lines_json'], true) as $l) {
                $row = $db->one('SELECT data FROM kg_mall_items WHERE id = ? FOR UPDATE', [$l['itemId']]);
                if (!$row) continue;
                $p = self::data($row); self::take($p, $l['key'], -$l['qty'], $l['place'] ?? null);
                $db->run('UPDATE kg_mall_items SET data = ?, sold = GREATEST(CAST(sold AS SIGNED) - ?, 0) WHERE id = ?', [self::json($p), $l['qty'], $l['itemId']]);
            }
            $db->run('UPDATE kg_mall_claims SET order_id = NULL WHERE order_id = ?', [$id]);
            \Kkb\Pay\MemberCare::undo($db, $id); // 취소한 주문의 혜택은 받은 것이 아니다
        }
        return ['status' => $to] + $o;
    }

    /** 재고를 뺀다 (음수면 돌려놓는다). 없는 옵션이거나 모자라면 null, 되면 옵션 추가 금액 */
    /** $place: 그 장소에서만 빼거나(주문) 그 장소로 돌려놓는다(취소). 없으면 앞 장소부터 빼고 첫 장소로 돌려놓는다 */
    /** $hold: 묶어 둔 수를 빼고 볼지(장소별 재고 스위치). 장소별 수는 스위치와 상관없이 늘 함께 빼고 더해 재고와 어긋나지 않는다 */
    public static function take(array &$p, string $key, int $qty, ?string $place = null, bool $hold = true): ?int
    {
        if (!$p['variants']) {
            if ($key !== '' || $p['stock'] - ($qty > 0 && $hold ? (int) ($p['hold'] ?? 0) : 0) < $qty) return null;
            if (!empty($p['places'])) { // 판 것은 앞 장소부터 빼고, 돌려받은 것은 첫 장소에 넣는다(받을 매장을 고른 주문은 그 매장)
                $i = $place === null ? null : array_search($place, array_column($p['places'], 'name'), true);
                if ($place !== null && $i === false) { if ($qty > 0) return null; $i = 0; }
                if ($i !== null) { if ($qty > 0 && $p['places'][$i]['qty'] < $qty) return null; $p['places'][$i]['qty'] = min(99_999, $p['places'][$i]['qty'] - $qty); }
                elseif ($qty < 0) $p['places'][0]['qty'] = min(99_999, $p['places'][0]['qty'] - $qty);
                else { $left = $qty; foreach ($p['places'] as &$pl) { $d = min($pl['qty'], $left); $pl['qty'] -= $d; $left -= $d; } unset($pl); }
            }
            $p['stock'] = min(99_999, $p['stock'] - $qty);
            return 0;
        }
        foreach ($p['variants'] as &$v) if ($v['key'] === $key) { if ($v['stock'] < $qty) return null; $v['stock'] = min(99_999, $v['stock'] - $qty); return $v['add']; }
        return null;
    }

    private static function said(mixed $v): string
    {
        $t = trim(MallRules::text($v, 500));
        return $t !== '' ? $t : throw ApiError::badRequest('EMPTY_TEXT', '글을 적어 주세요.');
    }
    private static function find(array $list, string $id, string $key = 'id'): ?array { foreach ($list as $x) if ($x[$key] === $id) return $x; return null; }
    private static function id(string $head, int $len): string { return $head . substr(bin2hex(random_bytes(10)), 0, $len - 1); }
    private static function json(array $v): string { return json_encode($v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR); }
    private static function data(array $row): array { return json_decode($row['data'], true, 16, JSON_THROW_ON_ERROR); }
    private static function shopView(array $r): array
    {
        $data=self::data($r)+['sellerType'=>'business']; $secret=(string)($data['tableSecret']??''); unset($data['tableSecret']);
        if ($secret!=='' && ($data['tables']??0)>0) $data['tableKeys']=array_map(fn($t)=>self::tableKey($secret,$t),range(1,(int)$data['tables']));
        return ['id'=>$r['id'],'status'=>$r['status'],'seller'=>$data['sellerType']] + $data;
    }
    private static function tableKey(string $secret, int $table): string { return substr(hash_hmac('sha256', (string) $table, $secret), 0, 12); }

    /** 손님에게 보이는 상품: 장소별 수량·묶어 둔 수는 빼고, 꺼진 기능의 칸도 뺀다 */
    private function publicItem(array $row): array
    {
        $p = self::itemView($row); unset($p['places'], $p['hold']);
        if (!$this->cfg->get('features.bulkprice')) unset($p['bulk']);
        return $p;
    }
    /** 손님에게 보이는 가게: 직원 톡 아이디는 빼고, 업종·첫 화면 모양은 그 기능을 켰을 때만 */
    private function customerShop(array $row): array
    {
        $shop = self::publicShop($row); unset($shop['staff']);
        if (!$this->cfg->get('features.shoplayout')) unset($shop['biz'], $shop['layout'], $shop['skin']);
        return $shop;
    }
    private static function publicShop(array $row): array
    {
        $shop = self::shopView($row); unset($shop['tableKeys']);
        if ($shop['sellerType'] === 'personal') {
            foreach (['owner', 'address', 'phone', 'bizNo', 'mailOrderNo'] as $field) $shop[$field] = '';
        }
        return $shop;
    }

    private static function itemView(array $r): array
    {
        $data = self::data($r);
        $data['categoryPath'] ??= [$data['category'] ?? '생활'];
        return ['id' => $r['id'], 'shopId' => $r['shop_id'], 'status' => $r['status'], 'page' => json_decode($r['page'], true), 'at' => Db::dtToMs($r['created_at']), 'sold' => (int) $r['sold'], 'stars' => round((float) ($r['stars'] ?? 0), 2), 'reviews' => (int) ($r['reviews'] ?? 0)] + $data;
    }
    private static function orderView(array $o): array
    {
        $contact = isset($o['shipping_json'], $o['counterpart']) && $o['counterpart'] !== '' && $o['status'] !== 'canceled'
            ? ['talk' => $o['counterpart']] : [];
        return $contact + (isset($o['gift_id']) ? ['gift' => true] : []) + ['log'=>json_decode($o['log_json'], true), 'id' => $o['id'], 'shopId' => $o['shop_id'], 'storeId' => '', 'storeName' => $o['shop_name'], 'lines' => json_decode($o['lines_json'], true), 'total' => (int) $o['total'], 'off' => (int) $o['off'],
            'shipping' => isset($o['shipping_json']) ? json_decode($o['shipping_json'], true) : null,
            'table'=>isset($o['pricing_json']) ? (json_decode((string) $o['pricing_json'], true)['table'] ?? null) : null, 'place'=>isset($o['pricing_json']) ? (json_decode((string) $o['pricing_json'], true)['place'] ?? null) : null, 'payState'=>$o['pay_state']??null, 'pickupAt' => $o['pickup_at'] === null ? null : Db::iso(Db::dtToMs($o['pickup_at'])), 'pickupCode' => $o['pickup_code'], 'status' => $o['status'], 'createdAt' => Db::iso(Db::dtToMs($o['created_at'])), 'memo' => $o['memo']];
    }
}
