<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;

/** App::atomicIdempotent holds the caller's wallet lock across writes. */
final class ShopOrders
{
    use ShopOrderReports;
    private const SOURCE = ' FROM kg_shop_orders o JOIN kg_talk_shops s ON s.id=o.shop_id
        LEFT JOIN kg_matrix_accounts m ON m.user_id=o.buyer_id ';
    private const FIELDS = 'SELECT o.*,s.name AS shop_name,s.owner_id,m.matrix_user_id ';
    private const WAITING = "('placed','accepted','cooking','shipped','returning')";

    public function __construct(private readonly Db $db,private readonly ?\Kkb\Config $cfg=null) {}

    public function identity(string $uid): string
    {
        return $this->db->one('SELECT matrix_user_id FROM kg_matrix_accounts WHERE user_id=?', [$uid])['matrix_user_id']
            ?? throw new ApiError(403, 'TALK_LOGIN_REQUIRED', '톡 계정을 연결해 주세요.');
    }

    public function register(string $uid, array $body, TalkRelay $relay): array
    {
        $fields = ['room'=>255, 'name'=>100, 'biz'=>40];
        if (array_diff_key($body, $fields)) throw new ApiError(400, 'BAD_SHOP', '가게 정보를 확인해 주세요.');
        foreach ($fields as $field => $limit) {
            $value = $body[$field] ?? null;
            if (!is_string($value) || trim($value) === '' || mb_strlen($value) > $limit || preg_match('/[[:cntrl:]]/', $value)) {
                throw new ApiError(400, 'BAD_SHOP', '가게 정보를 확인해 주세요.');
            }
        }
        $relay->requireShopCreator($body['room'], $this->identity($uid));
        $this->db->run('INSERT INTO kg_talk_shops (id,room,owner_id,name,biz,created_ms) VALUES (?,?,?,?,?,?)
            ON DUPLICATE KEY UPDATE id=id', [Game::uuid(),$body['room'],$uid,$body['name'],$body['biz'],$this->db->nowMs()]);
        $shop = $this->db->one('SELECT id,owner_id FROM kg_talk_shops WHERE room=?', [$body['room']]);
        if ($shop['owner_id'] !== $uid) throw new ApiError(409, 'SHOP_EXISTS', '이미 등록된 가게예요.');
        return ['shop'=>$shop['id']];
    }

    public function hiddenGifts(mixed $shop): array
    {
        if (!is_string($shop) || !preg_match('/^[a-f0-9-]{36}$/D', $shop)) throw ApiError::notFound();
        return ['goods'=>array_column($this->db->all('SELECT goods FROM kg_hidden_gifts WHERE shop_id=? ORDER BY goods', [$shop]), 'goods')];
    }

    public function visibility(array $body): array
    {
        $shop = $body['shop'] ?? null;
        $goods = $body['goods'] ?? null;
        $hidden = $body['hidden'] ?? null;
        if (count($body)!==3 || !is_string($shop) || !is_string($goods) || !is_bool($hidden)
            || !preg_match('/^[^\p{Cc}]{1,255}$/uD', $goods) || trim($goods)!==$goods || !preg_match('/\S/u',$goods)) {
            throw new ApiError(400, 'BAD_GIFT', '가게와 상품 번호를 확인해 주세요.');
        }
        if (!$this->db->one('SELECT 1 FROM kg_talk_shops WHERE id=? FOR UPDATE', [$shop])) throw ApiError::notFound();
        $this->db->run($hidden
            ? 'INSERT INTO kg_hidden_gifts (shop_id,goods) VALUES (?,?) ON DUPLICATE KEY UPDATE goods=VALUES(goods)'
            : 'DELETE FROM kg_hidden_gifts WHERE shop_id=? AND goods=?', [$shop,$goods]);
        return compact('shop','goods','hidden');
    }

    public function create(string $uid, array $body, bool $pay=false): array
    {
        $deal=null;
        if(array_key_exists('deal',$body)){
            if(!$this->cfg?->get('features.shopdeals')) throw new ApiError(403,'FEATURE_OFF','준비 중입니다.');
            $deal=$body['deal'];
            [$body,$saved]=(new ShopDeals($this->db))->order($uid,$body);
        }
        $deposit=$body['deposit']??0;
        unset($body['deposit']);
        $b = ShopOrderRules::create($body);
        if (!is_int($deposit) || $deposit<0 || $deposit>$b['total'] || ($deposit && !$pay)) throw ApiError::badRequest('DEPOSIT','예약금을 확인하세요.');
        $shop = $this->db->one("SELECT owner_id FROM kg_talk_shops WHERE id=? AND room<>CONCAT('closed-',id) FOR UPDATE", [$b['shop']]);
        if (!$shop) throw ApiError::notFound('가게를 찾을 수 없어요.');
        if ($shop['owner_id'] === $uid) throw new ApiError(409, 'SELF_ORDER', '내 가게에는 주문할 수 없어요.');
        $slotQty=(new ShopSlots($this->db))->reserve($b,(bool)$this->cfg?->get('features.slots'));
        $recipient = null;
        if ($b['gift'] !== null) {
            $goods = array_column($b['lines'], 'goods');
            $marks = implode(',',array_fill(0,count($goods),'?'));
            if ($this->db->one("SELECT 1 FROM kg_hidden_gifts WHERE shop_id=? AND goods IN ($marks) LIMIT 1 FOR UPDATE", [$b['shop'],...$goods])) {
                throw ApiError::conflict('GIFT_HIDDEN', '선물할 수 없는 상품이 있어요.');
            }
            $recipient = $this->db->one('SELECT user_id FROM kg_matrix_accounts WHERE matrix_user_id=?', [$b['gift']])['user_id']
                ?? throw ApiError::notFound('선물 받을 계정을 찾을 수 없어요.');
        }
        $now = $this->db->nowMs();
        $day = intdiv($now + 32400000, 86400000) * 86400000 - 32400000;
        if ($this->db->one('SELECT COUNT(*) n FROM kg_shop_orders WHERE shop_id=? AND created_ms>=?', [$b['shop'],$day])['n'] >= 1000
            || $this->db->one('SELECT COUNT(*) n FROM kg_shop_orders WHERE buyer_id=? AND state IN '.self::WAITING, [$uid])['n'] >= 20) {
            throw new ApiError(429, 'ORDER_LIMIT', '주문 한도에 도달했어요.');
        }
        $this->db->run('INSERT INTO kg_shop_orders
            (shop_id,buyer_id,recipient_id,channel,lines_json,tip,total,at_ms,until_ms,created_ms,updated_ms)
            VALUES (?,?,?,?,?,?,?,?,?,?,?)', [$b['shop'],$uid,$recipient,$b['channel'],json_encode($b['lines'], JSON_THROW_ON_ERROR),
                $b['tip'],$b['total'],$b['at'],$b['until'],$now,$now]);
        $id = $this->db->pdo->lastInsertId();
        if($slotQty) $this->db->run('UPDATE kg_shop_orders SET slot_qty=? WHERE id=?',[$slotQty,$id]);
        if($deal!==null){
            $this->db->run('UPDATE kg_deal_joins SET order_id=? WHERE deal=? AND uid=?',[$id,$deal,$uid]);
            $this->db->run('UPDATE kg_shop_orders SET deal_id=?,saved=? WHERE id=?',[$deal,$saved,$id]);
        }
        if ($deposit) $this->db->run('UPDATE kg_shop_orders SET deposit=? WHERE id=?',[$deposit,$id]);
        $this->record($id,$now,'buyer',$uid,'place');
        return $this->detail($uid,$id);
    }

    private function record(string $id, int $now, string $role, string $uid, string $action, ?string $reason=null): void
    {
        $this->db->run('INSERT INTO kg_shop_order_log (order_id,at_ms,actor,actor_id,action,reason) VALUES (?,?,?,?,?,?)',
            [$id,$now,$role,$uid,$action,$reason]);
    }

    private function find(?string $uid, string $id, bool $lock=false): array
    {
        $sql = self::FIELDS.self::SOURCE.'WHERE o.id=?';
        $args = [$id];
        if ($uid !== null) {
            $sql .= ' AND (o.buyer_id=? OR s.owner_id=?)';
            array_push($args,$uid,$uid);
        }
        return $this->db->one($sql.($lock ? ' FOR UPDATE' : ''), $args) ?? throw ApiError::notFound('주문을 찾을 수 없어요.');
    }

    public function move(string $uid, string $id, string $action, array $body): array
    {
        $r = $this->find($uid,$id,true);
        $role = $r['buyer_id'] === $uid ? 'buyer' : 'seller';
        $now = $this->db->nowMs();
        $change = ShopOrderRules::transition(['state'=>$r['state'],'channel'=>$r['channel'],'at'=>$r['at_ms'],
            'doneAt'=>$r['done_ms'],'total'=>(int)$r['total']], $action,$role,$body,$now);
        $this->db->run('UPDATE kg_shop_orders SET state=?,updated_ms=?,done_ms=?,carrier=?,parcel_no=?,refunded=? WHERE id=?',
            [$change['state'],$now,$change['doneAt'] ?? $r['done_ms'],$change['parcel']['carrier'] ?? $r['carrier'],
                $change['parcel']['no'] ?? $r['parcel_no'],$change['refunded'] ?? $r['refunded'],$id]);
        if(($r['slot_qty']??0)>0 && in_array($change['state'],['canceled','rejected'],true))
            (new ShopSlots($this->db))->release($r);
        if(in_array($change['state'],['rejected','canceled'],true) && ($r['deal_id']??null)!==null)
            (new ShopDeals($this->db))->releaseReservation($r);
        $this->record($id,$now,$role,$uid,$action,$change['reason'] ?? null);
        return $this->detail($uid,$id);
    }

    public function review(string $uid,string $id,array $body):array
    {
        if(!$this->cfg?->get('features.shopreviews')) throw new ApiError(403,'FEATURE_OFF','준비 중입니다.');
        $stars=$body['stars']??null;$text=$body['text']??null;
        if(!is_int($stars)||$stars<1||$stars>5||!is_string($text)||mb_strlen($text)>500||count($body)!==2)
            throw ApiError::badRequest('REVIEW','별점과 내용을 확인하세요.');
        $r=$this->find($uid,$id,true);
        if($uid!==$r['buyer_id']) throw ApiError::notFound();
        if($r['state']!=='done'||$r['review_stars']!==null) throw ApiError::conflict('REVIEW_UNAVAILABLE','후기를 남길 수 없어요.');
        $this->db->run('UPDATE kg_shop_orders SET review_stars=?,review_text=? WHERE id=?',[$stars,$text,$id]);
        return compact('stars','text');
    }

    /** 쓴 손님만 자기 후기를 지운다. 이미 지웠어도 같은 답을 준다 */
    public function removeReview(string $uid,string $id):array
    {
        if(!$this->cfg?->get('features.shopreviews')) throw new ApiError(403,'FEATURE_OFF','준비 중입니다.');
        if($uid!==$this->find($uid,$id,true)['buyer_id']) throw ApiError::notFound();
        $this->db->run('UPDATE kg_shop_orders SET review_stars=NULL,review_text=NULL WHERE id=?',[$id]);
        return ['removed'=>true];
    }

    public function ratings(mixed $ids):array
    {
        if(!$this->cfg?->get('features.shopreviews')) throw new ApiError(403,'FEATURE_OFF','준비 중입니다.');
        if(!is_string($ids)||!preg_match('/^[a-f0-9-]{36}(?:,[a-f0-9-]{36}){0,19}$/D',$ids))
            throw ApiError::badRequest('SHOPS','가게는 20곳까지 조회할 수 있습니다.');
        $args=explode(',',$ids);
        $marks=implode(',',array_fill(0,count($args),'?'));
        $shops=$this->db->all("SELECT s.id shop, COALESCE(ROUND(AVG(o.review_stars),1),0) stars, COUNT(o.review_stars) reviews
            FROM kg_talk_shops s LEFT JOIN kg_shop_orders o ON o.shop_id=s.id AND o.state='done'
            WHERE s.id IN ($marks) AND s.room<>CONCAT('closed-',s.id) GROUP BY s.id",$args);
        foreach($shops as &$s) $s['stars']=(float)$s['stars'];
        return compact('shops');
    }

    private function redeemable(array $r):void
    {
        if(!$this->cfg?->get('features.shopqr')) throw new ApiError(403,'FEATURE_OFF','준비 중입니다.');
        if(!in_array($r['channel'],['pickup','visit','trip','gift'],true)
            || !in_array($r['state'],['accepted','cooking'],true)) throw ApiError::notFound();
    }

    public function issue(string $uid,string $id):array
    {
        $r=$this->db->one('SELECT * FROM kg_shop_orders WHERE id=? AND IF(channel=\'gift\',recipient_id,buyer_id)=? FOR UPDATE',[$id,$uid])??throw ApiError::notFound();
        $this->redeemable($r);
        $code=bin2hex(random_bytes(16));
        $expiresAt=$this->db->nowMs()+120000;
        $this->db->run('UPDATE kg_shop_orders SET qr_hash=?,qr_until=? WHERE id=?',[hash('sha256',$code),$expiresAt,$id]);
        return compact('code','expiresAt');
    }

    public function scan(string $uid,array $body,?string $id=null):array
    {
        $code=$body['code']??null;
        if(!is_string($code)||!preg_match('/^[a-f0-9]{32}$/D',$code)) throw ApiError::notFound();
        $r=$this->db->one('SELECT o.* FROM kg_shop_orders o JOIN kg_talk_shops s ON s.id=o.shop_id
            WHERE o.qr_hash=? AND s.owner_id=? FOR UPDATE',[hash('sha256',$code),$uid])??throw ApiError::notFound();
        if($r['qr_until']<=$this->db->nowMs()) throw ApiError::notFound();
        $this->redeemable($r);
        if($id===null){
            if(($body['shop']??null)!==$r['shop_id']) throw ApiError::notFound();
            return $this->detail($uid,(string)$r['id']);
        }
        if((string)$r['id']!==$id) throw ApiError::notFound();
        $this->db->run('UPDATE kg_shop_orders SET qr_hash=NULL,qr_until=NULL WHERE id=?',[$id]);
        return $this->move($uid,$id,'done',[]);
    }

    private function present(array $r, ?string $uid): array
    {
        $hide = $r['channel'] === 'gift' && $uid === $r['buyer_id'];
        $out = ['id'=>(string)$r['id'],'shop'=>$r['shop_id'],'shopName'=>$r['shop_name'],'channel'=>$r['channel'],
            'state'=>$r['state'],'lines'=>json_decode($r['lines_json'],true,512,JSON_THROW_ON_ERROR),
            'payState'=>$r['pay_state']??null,'deposit'=>(int)($r['deposit']??0),'tip'=>(int)$r['tip'],'total'=>(int)$r['total'],'refunded'=>(int)$r['refunded'],
            'at'=>$r['at_ms'],'until'=>$r['until_ms'],'created'=>$r['created_ms'],'updated'=>$r['updated_ms'],
            'parcel'=>$hide || !$r['carrier'] ? null : ['carrier'=>$r['carrier'],'no'=>$r['parcel_no']]];
        if ($uid === null) $out['buyer'] = substr(explode(':',ltrim($r['matrix_user_id'] ?? '', '@'))[0],0,2).'***';
        return $out;
    }

    public function detail(?string $uid, string $id): array
    {
        $out = $this->present($this->find($uid,$id),$uid);
        $out['log'] = $this->db->all("SELECT at_ms AS 'at',actor AS 'by',action AS 'do' FROM kg_shop_order_log WHERE order_id=? ORDER BY id", [$id]);
        return $out;
    }
}
