<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;

trait ShopOrderReports
{
    public function home(string $uid):array
    {
        $now=$this->db->nowMs();
        $start=(new \DateTimeImmutable(substr(\Kkb\Db::kstDay($now),0,7).'-01',new \DateTimeZone('Asia/Seoul')))->getTimestamp()*1000;
        $points=(int)($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id=?',[$uid])['balance']??0);
        $coupons=(int)$this->db->one("SELECT COUNT(*) n FROM kg_coupon_exchange_orders WHERE user_id=? AND coupon_code IS NOT NULL AND status IN ('HELD','ISSUED')",[$uid])['n'];
        $savedMonth=(int)$this->db->one("SELECT SUM(saved) n FROM kg_shop_orders WHERE buyer_id=? AND state='done' AND done_ms BETWEEN ? AND ?",[$uid,$start,$now])['n'];
        // A completion can belong to a different month from the order.
        foreach($this->db->all("SELECT off,log_json FROM kg_mall_orders WHERE user_id=? AND off>0 AND status IN ('picked','delivered')",[$uid]) as $r){
            foreach(json_decode($r['log_json'],true)??[] as $event){
                if(!in_array($event['to']??'', ['picked','delivered'],true)) continue;
                if(($event['at']??0)>=$start && $event['at']<=$now) $savedMonth+=(int)$r['off'];
                break;
            }
        }
        $openOrders=(int)$this->db->one("SELECT
            (SELECT COUNT(*) FROM kg_shop_orders WHERE buyer_id=? AND state IN ".self::WAITING.")+
            (SELECT COUNT(*) FROM kg_store_orders WHERE user_id=? AND status IN ('placed','accepted','ready'))+
            (SELECT COUNT(*) FROM kg_mall_orders WHERE user_id=? AND status IN ('placed','accepted','ready','shipped','returning','exchanging')) n",[$uid,$uid,$uid])['n'];
        $giftsWaiting=(int)$this->db->one("SELECT COUNT(*) n FROM kg_shop_orders WHERE recipient_id=? AND channel='gift' AND state IN ('placed','accepted','shipped')",[$uid])['n'];
        return compact('points','coupons','savedMonth','openOrders','giftsWaiting');
    }

    private static function queryValue(array $q, string $key): string
    {
        $value = $q[$key] ?? '';
        if (!is_string($value) || strlen($value) > 255) {
            throw ApiError::badRequest('BAD_QUERY', '조회 조건을 확인해 주세요');
        }
        return $value;
    }

    /** A null uid is reserved for the authenticated admin routes. */
    public function listing(?string $uid, array $q): array
    {
        $where = [];
        $args = [];
        if ($uid !== null) {
            $where[] = match (self::queryValue($q, 'as')) {
                '', 'buyer' => 'o.buyer_id = ?',
                'seller' => 's.owner_id = ?',
                default => throw ApiError::badRequest('BAD_QUERY', '주문 조회 대상을 확인해 주세요'),
            };
            $args[] = $uid;
        }
        foreach (['shop' => 'o.shop_id', 'channel' => 'o.channel', 'state' => 'o.state'] as $key => $column) {
            $value = self::queryValue($q, $key);
            if ($value === '') continue;
            $where[] = "$column = ?";
            $args[] = $value;
        }
        $before = self::queryValue($q, 'before');
        if ($before !== '') {
            if (!preg_match('/^[1-9][0-9]{0,19}$/D', $before)) {
                throw ApiError::badRequest('BAD_QUERY', '주문 번호를 확인해 주세요');
            }
            $where[] = 'o.id < CAST(? AS UNSIGNED)';
            $args[] = $before;
        }
        $sql = self::FIELDS . self::SOURCE . ($where ? ' WHERE ' . implode(' AND ', $where) : '');
        $rows = $this->db->all($sql . ' ORDER BY o.id DESC LIMIT 51', $args);
        $next = count($rows) > 50 ? (string)$rows[49]['id'] : null;
        $orders = array_map(fn(array $row) => $this->present($row, $uid), array_slice($rows, 0, 50));
        return ['orders' => $orders, 'before' => $next];
    }

    public function summary(?string $uid, array $q): array
    {
        $month = self::queryValue($q, 'month');
        if (!preg_match('/^[0-9]{4}(0[1-9]|1[0-2])$/D', $month)) {
            throw ApiError::badRequest('BAD_QUERY', '조회 월을 확인해 주세요');
        }
        $start = \DateTimeImmutable::createFromFormat('!Ym', $month, new \DateTimeZone('Asia/Seoul'));
        $args = [$start->getTimestamp() * 1000, $start->modify('+1 month')->getTimestamp() * 1000];
        $sql = "SELECT s.id, s.name, m.matrix_user_id, o.channel,
                       SUM(o.state = 'done') AS n,
                       SUM(IF(o.state = 'done', o.total, 0)) AS won,
                       SUM(IF(o.state = 'refunded', o.refunded, 0)) AS back_won,
                       SUM(o.state IN " . self::WAITING . ") AS waiting
                FROM kg_shop_orders o JOIN kg_talk_shops s ON s.id = o.shop_id
                LEFT JOIN kg_matrix_accounts m ON m.user_id = s.owner_id
                WHERE o.created_ms >= ? AND o.created_ms < ?";
        if ($uid !== null) {
            $sql .= ' AND s.owner_id = ?';
            $args[] = $uid;
        }
        $shop = self::queryValue($q, 'shop');
        if ($shop !== '') {
            $sql .= ' AND s.id = ?';
            $args[] = $shop;
        }
        $rows = [];
        foreach ($this->db->all($sql . ' GROUP BY s.id, s.name, m.matrix_user_id, o.channel ORDER BY s.id, o.channel', $args) as $r) {
            $id = $r['id'];
            $rows[$id] ??= ['shop' => $id, 'shopName' => $r['name'], 'owner' => (string)$r['matrix_user_id'],
                'channels' => [], 'waiting' => 0];
            $rows[$id]['waiting'] += (int)$r['waiting'];
            $rows[$id]['channels'][$r['channel']] = ['n' => (int)$r['n'], 'won' => (int)$r['won'], 'back' => (int)$r['back_won']];
        }
        $base=['rows'=>array_values($rows)];
        if($uid===null || !$this->cfg?->get('features.shopdashboard')) return $base;
        $scope=' FROM kg_shop_orders o JOIN kg_talk_shops s ON s.id=o.shop_id WHERE s.owner_id=?';
        $params=[$uid];
        if($shop!==''){
            $scope.=' AND s.id=?';
            $params[]=$shop;
        }
        $now=$this->db->nowMs();
        $first=(intdiv($now+32400000,86400000)-6)*86400000-32400000;
        $daily=[];
        for($i=0;$i<7;$i++) $daily[]=['day'=>\Kkb\Db::kstDay($first+$i*86400000),'won'=>0];
        foreach($this->db->all("SELECT FLOOR((o.done_ms-?)/86400000) idx,SUM(o.total) won".$scope.
            " AND o.state='done' AND o.done_ms BETWEEN ? AND ? GROUP BY idx",[$first,...$params,$first,$now]) as $day)
            $daily[(int)$day['idx']]['won']=(int)$day['won'];
        $today=$daily[6]['won'];
        $tasks=array_map('intval',$this->db->one("SELECT
            SUM(o.channel='delivery' AND o.state='placed') delivery,
            SUM(o.channel='parcel' AND o.state='accepted') parcel,
            SUM(o.channel='gift' AND o.state IN ('placed','accepted')) gift,
            SUM(o.channel IN ('visit','trip') AND o.state='placed') trip,
            SUM(o.state='returning') AS returns_count".$scope,$params));
        $tasks['returns']=$tasks['returns_count'];
        unset($tasks['returns_count']);
        $repeatRate=(float)$this->db->one("SELECT ROUND(100*AVG(n>1),1) rate FROM (SELECT COUNT(*) n".$scope.
            " AND o.state='done' GROUP BY o.buyer_id) t",$params)['rate'];
        return $base+compact('daily','today','tasks','repeatRate');
    }
}
