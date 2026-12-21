<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\{Db,Config};
use Kkb\Http\ApiError;

final class StreamSale
{
    public function __construct(private Db $db,Config $cfg)
    {
        if (!$cfg->get('features.liveauction')) throw ApiError::notFound();
    }
    public function create(string $uid,array $b): array
    {
        $shop=$this->db->one("SELECT id FROM kg_mall_shops WHERE owner_id=? AND status='APPROVED' FOR UPDATE",[$uid]);
        if (!$shop) throw new ApiError(403,'SELLER','승인된 가게만 열 수 있어요.');
        $title=$b['title']??null;$image=$b['image']??'';
        if (!is_string($title)||!trim($title)||mb_strlen($title)>80||!is_string($image)||strlen($image)>512
            || ($image!=='' && !preg_match('~^uploads/[a-zA-Z0-9_-]+\.(webp|png|jpg)$~D',$image)))
            throw ApiError::badRequest('BAD_ITEM','상품을 확인하세요.');
        foreach (['startPrice'=>[1,1000000000],'step'=>[2,100000000],'seconds'=>[30,600]] as $k=>[$min,$max])
            if (!is_int($b[$k]??null)||$b[$k]<$min||$b[$k]>$max) throw ApiError::badRequest('BAD_SALE','금액과 시간을 확인하세요.');
        $id=bin2hex(random_bytes(16));$key=bin2hex(random_bytes(32));
        $this->db->run('INSERT INTO kg_stream_sales(id,access_hash,owner_id,shop_id,title,image,price,step,ends) VALUES(?,?,?,?,?,?,?,?,?)',
            [$id,hash('sha256',$key),$uid,$shop['id'],$title,$image,$b['startPrice'],$b['step'],$this->db->nowMs()+1000*$b['seconds']]);
        return compact('id','key');
    }
    public function handle(string $uid,string $id,string $action,array $b): array
    {
        if ($action==='read') return $this->db->tx(fn()=>$this->run($uid,$id,$action,$b));
        return $this->run($uid,$id,$action,$b);
    }
    private function run(string $uid,string $id,string $action,array $b): array
    {
        $sql='SELECT * FROM kg_stream_sales WHERE id=?';
        $r=$this->db->one($sql.($action==='read'?'':' FOR UPDATE'),[$id]);
        if (!$r || !is_string($b['key']??null) || !hash_equals($r['access_hash'],hash('sha256',$b['key']))) throw ApiError::notFound();
        $now=$this->db->nowMs();
        if ($action==='read' && $r['state']==='open' && $now>=$r['ends']) $r=$this->db->one($sql.' FOR UPDATE',[$id]);
        if ($action==='bids') {
            $price=$b['price']??null;
            if ($r['owner_id']===$uid) throw new ApiError(403,'SELF_BID','내 상품이에요.');
            if ($r['state']!=='open'||$now>=$r['ends']||$r['leader']===$uid||!is_int($price)||$price<$r['price']+$r['step']||$price>2000000000)
                throw ApiError::conflict('BID_REJECTED','입찰할 수 없어요.');
            if ($r['ends']-$now<=10000 && $r['extensions']<10) { $r['ends']+=10000; ++$r['extensions']; }
            $this->db->run('INSERT INTO kg_stream_bids(sale,bidder,price,at_ms) VALUES(?,?,?,?)',[$id,$uid,$price,$now]);
            $r['leader']=$uid;$r['price']=$price;
            $this->db->run('UPDATE kg_stream_sales SET leader=?,price=?,extensions=?,ends=? WHERE id=?',[$uid,$price,$r['extensions'],$r['ends'],$id]);
        }
        if (in_array($action,['close','cancel'],true)) {
            if ($uid!==$r['owner_id']) throw new ApiError(403,'OWNER','진행 가게만 가능해요.');
            if ($r['leader'] || $now>=$r['ends'] || $r['state']!=='open') throw ApiError::conflict('HAS_BIDS','취소할 수 없어요.');
            $r['state']=$action==='close'?'closed':'canceled';
            $this->db->run('UPDATE kg_stream_sales SET state=? WHERE id=?',[$r['state'],$id]);
        }
        if ($r['state']==='open' && $now>=$r['ends']) {
            $order=$r['leader']?$this->order($r,$now):null;
            $r['state']='closed';
            $this->db->run("UPDATE kg_stream_sales SET state='closed',order_id=? WHERE id=?",[$order,$id]);
        }
        $last=$this->db->all("SELECT w.nickname nick,b.price,b.at_ms FROM kg_stream_bids b LEFT JOIN kg_reward_wallets w ON w.user_id=b.bidder WHERE sale=? ORDER BY b.id DESC LIMIT 5",[$id]);
        foreach ($last as &$v) {
            $name=$v['nick']?:'회원';
            $v=['nick'=>mb_substr($name,0,1).'**'.(mb_strlen($name)>2?mb_substr($name,-1):''),'price'=>$v['price'],'at'=>$v['at_ms']];
        }
        return ['state'=>$r['state'],'title'=>$r['title'],'image'=>$r['image'],'price'=>$r['price'],'next'=>$r['price']+$r['step'],
            'endsAt'=>$r['ends'],'serverNow'=>$now,'mine'=>$r['leader']===$uid,'last'=>$last,
            'bidders'=>$this->db->one('SELECT COUNT(DISTINCT bidder) n FROM kg_stream_bids WHERE sale=?',[$id])['n']];
    }
    private function order(array $r,int $now): string
    {
        $id=bin2hex(random_bytes(16));$price=$r['price'];
        $shop=$this->db->one('SELECT data FROM kg_mall_shops WHERE id=? FOR UPDATE',[$r['shop_id']]);
        $name=json_decode($shop['data'],true)['name']??'라이브';
        $lines=[['itemId'=>'live-'.$r['id'],'key'=>'','name'=>$r['title'],'unit'=>$price,'qty'=>1,'sum'=>$price]];
        for ($i=0;$i<20;$i++) {
            $code=(string)random_int(1000,9999);
            if ($this->db->one('SELECT id FROM kg_mall_orders WHERE shop_id=? AND active_code=?',[$r['shop_id'],$code])) continue;
            $this->db->run("INSERT INTO kg_mall_orders(id,user_id,shop_id,shop_name,lines_json,total,pickup_at,pickup_code,log_json,created_at,pay_state)
                VALUES(?,?,?,?,?,?,?,?,?,?,'pending')",[$id,$r['leader'],$r['shop_id'],$name,json_encode($lines),$price,Db::msToDt($now+86400000),$code,
                json_encode([['by'=>'user','to'=>'placed','at'=>$now]]),Db::msToDt($now)]);
            return $id;
        }
        throw ApiError::conflict('PICKUP_CODE','다시 시도하세요.');
    }
}
