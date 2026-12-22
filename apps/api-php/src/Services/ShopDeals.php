<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\Db;
use Kkb\Http\ApiError;

final class ShopDeals
{
    public function __construct(private Db $db) {}

    private static function valid(bool $ok):void
    {
        if (!$ok) throw ApiError::badRequest('DEAL','특가 정보를 확인하세요.');
    }
    private function row(string $id,bool $lock=true):array
    {
        return $this->db->one("SELECT d.*,s.owner_id FROM kg_shop_deals d JOIN kg_talk_shops s ON s.id=d.shop
            WHERE d.id=? AND s.room<>CONCAT('closed-',s.id)".($lock?' FOR UPDATE':''),[$id])??throw ApiError::notFound();
    }
    public function create(string $u,array $b):array
    {
        foreach (['shop','title','area','cat','kind'] as $key)
            self::valid(is_string($b[$key]??null) && trim($b[$key])!=='' && mb_strlen($b[$key])<=40);
        foreach (['was','stock','perPerson','until'] as $key) self::valid(is_int($b[$key]??null)&&$b[$key]>0);
        self::valid(in_array($b['kind'],['sale','group','truck'],true) && $b['stock']<=1000000 &&
            $b['perPerson']<=min($b['stock'],20) && $b['was']<=intdiv(1000000000,$b['perPerson']));
        self::valid(is_array($b['steps']??null)&&array_is_list($b['steps'])&&count($b['steps'])>=1&&count($b['steps'])<=30);
        $goal=0;$price=$b['was'];
        foreach($b['steps'] as $step){
            self::valid(is_array($step)&&count($step)===2&&is_int($step['goal']??null)&&is_int($step['now']??null)
                &&$goal<$step['goal']&&$step['goal']<=$b['stock']&&$step['now']>0&&$step['now']<$price);
            $goal=$step['goal'];$price=$step['now'];
        }
        if(!$this->db->one('SELECT id FROM kg_talk_shops WHERE id=? AND owner_id=? FOR UPDATE',[$b['shop'],$u])) throw ApiError::notFound();
        $now=$this->db->nowMs();
        self::valid($b['until']>$now && $b['until']<=$now+366*86400000);
        $id=bin2hex(random_bytes(16));
        $this->db->run('INSERT INTO kg_shop_deals(id,shop,kind,title,was,steps,stock,cap,ends,area,cat) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
            [$id,$b['shop'],$b['kind'],$b['title'],$b['was'],json_encode($b['steps']),$b['stock'],$b['perPerson'],$b['until'],$b['area'],$b['cat']]);
        return $this->detail($u,$id);
    }
    public function listing(string $u,array $q):array
    {
        $sql="SELECT d.* FROM kg_shop_deals d JOIN kg_talk_shops s ON d.shop=s.id WHERE d.ends>? AND s.room<>CONCAT('closed-',s.id)";
        $args=[$this->db->nowMs()];
        foreach(['area','cat'] as $key) if(($q[$key]??'')!==''){
            self::valid(is_string($q[$key])&&mb_strlen($q[$key])<=40);
            $sql.=" AND d.$key=?";$args[]=$q[$key];
        }
        if(($q['before']??'')!==''){
            self::valid(is_string($q['before'])&&preg_match('/^(\d{1,7})-([a-f0-9]{32})$/D',$q['before'],$m)===1);
            $sql.=' AND (d.joined,d.id)<(?,?)';array_push($args,(int)$m[1],$m[2]);
        }
        $deals=[];$before=null;
        foreach($this->db->all($sql.' ORDER BY d.joined DESC,d.id DESC LIMIT 21',$args) as $r){
            if(count($deals)===20){$before=$cursor;break;}
            $view=$this->view($u,$r);
            if($view['state']==='open') $deals[]=$view;
            $cursor=$r['joined'].'-'.$r['id'];
        }
        return compact('deals','before');
    }
    public function detail(string $u,string $id):array
    {
        return $this->view($u,$this->row($id,false));
    }
    private function view(string $u,array $r):array
    {
        $steps=json_decode($r['steps'],true);
        $goal=$steps[0]['goal'];$now=$steps[0]['now'];$next=null;
        foreach($steps as $step){
            if($step['goal']>$r['joined']){$next=$step;break;}
            $now=$step['now'];
        }
        $until=(int)$r['ends'];$serverNow=$this->db->nowMs();
        $state=$serverNow<$until?'open':($r['joined']<$goal?'failed':'closed');
        // After close joined freezes the price tier. Only active participants appear in the response.
        if($state==='closed')
            $r['joined']=(int)$this->db->one('SELECT COUNT(*) n FROM kg_deal_joins WHERE deal=?',[$r['id']])['n'];
        $left=$r['stock']-$r['reserved'];
        $mine=(int)($this->db->one('SELECT qty FROM kg_deal_joins WHERE deal=? AND uid=?',[$r['id'],$u])['qty']??0);
        $faces=array_column($this->db->all("SELECT LEFT(COALESCE(NULLIF(w.nickname,''),'회원'),1) face FROM kg_deal_joins j
            LEFT JOIN kg_reward_wallets w ON w.user_id=j.uid WHERE j.deal=? ORDER BY j.uid LIMIT 7",[$r['id']]),'face');
        return array_intersect_key($r,array_flip(['id','shop','title','kind','was','joined','area','cat']))+
            compact('state','goal','left','now','next','until','serverNow','faces','mine');
    }
    public function change(string $u,string $id,string $action,array $b):array
    {
        $r=$this->row($id);
        $now=$this->db->nowMs();
        if($r['ends']<=$now) throw ApiError::conflict('CLOSED','마감됐습니다.');
        if($action==='close'){
            if($r['owner_id']!==$u) throw ApiError::notFound();
            $this->db->run('UPDATE kg_shop_deals SET ends=? WHERE id=?',[$now,$id]);
        }else{
            if($r['owner_id']===$u) throw ApiError::conflict('SELF_ORDER','내 가게입니다.');
            $j=$this->db->one('SELECT qty,order_id FROM kg_deal_joins WHERE deal=? AND uid=? FOR UPDATE',[$id,$u]);
            if($action==='join'){
                $qty=$b['qty']??null;
                self::valid(is_int($qty)&&$qty>=1&&$qty<=$r['cap']);
                if($j||$qty+$r['reserved']>$r['stock']) throw ApiError::conflict('FULL','이미 참여했거나 수량이 부족합니다.');
                $this->db->run('INSERT INTO kg_deal_joins(deal,uid,qty) VALUES(?,?,?)',[$id,$u,$qty]);
                $delta=1;
            }else{
                if(!$j) throw ApiError::notFound();
                if($j['order_id']!==null && !$this->db->one("SELECT id FROM kg_shop_orders WHERE id=? AND state='canceled'",[$j['order_id']]))
                    throw ApiError::conflict('DEAL_IN_USE','먼저 주문을 취소하세요.');
                $this->db->run('DELETE FROM kg_deal_joins WHERE deal=? AND uid=?',[$id,$u]);
                $qty=-$j['qty'];$delta=-1;
            }
            $this->db->run('UPDATE kg_shop_deals SET reserved=reserved+?,joined=joined+? WHERE id=?',[$qty,$delta,$id]);
        }
        return $this->detail($u,$id);
    }
    /** Called inside the locked order transition. Never release another reservation. */
    public function releaseReservation(array $order):void
    {
        $id=$order['deal_id'];
        $r=$this->row($id);
        $keys=[$id,$order['buyer_id'],$order['id']];
        $where=' WHERE deal=? AND uid=? AND order_id=?';
        $j=$this->db->one('SELECT qty FROM kg_deal_joins'.$where.' FOR UPDATE',$keys);
        if(!$j || $r['shop']!==$order['shop_id'] || $j['qty']<1 || $r['reserved']<$j['qty'] || $r['joined']<1)
            throw ApiError::conflict('DEAL_UNAVAILABLE','예약 연결을 확인하세요.');
        $delta=$r['ends']>$this->db->nowMs()?1:0;
        $this->db->run('DELETE FROM kg_deal_joins'.$where,$keys);
        $this->db->run('UPDATE kg_shop_deals SET reserved=reserved-?,joined=joined-? WHERE id=?',[$j['qty'],$delta,$id]);
    }
    public function order(string $u,array $b):array
    {
        $channel=$b['channel']??'pickup';
        self::valid(is_string($b['deal'])&&in_array($channel,['pickup','visit'],true));
        $r=$this->row($b['deal']);
        $j=$this->db->one('SELECT qty,order_id FROM kg_deal_joins WHERE deal=? AND uid=? FOR UPDATE',[$r['id'],$u]);
        if(!$j||($b['shop']??null)!==$r['shop']) throw ApiError::notFound();
        $v=$this->view($u,$r);
        $booking=$r['kind']!=='group' && $v['state']==='open';
        if((!$booking && ($v['state']!=='closed'||$channel!=='pickup'))||$j['order_id']) throw ApiError::conflict('DEAL_UNAVAILABLE','주문할 수 없습니다.');
        $line=['goods'=>$r['id'],'name'=>$r['title'],'price'=>$v['now'],'qty'=>(int)$j['qty']];
        $extra=[];
        if($booking){
            $line['goods']=$r['title']; // Bookable slots use the shop's goods name.
            $extra=array_intersect_key($b,array_flip(['at','until','deposit']));
        }
        return [['shop'=>$r['shop'],'channel'=>$channel,'tip'=>0,'lines'=>[$line],'total'=>$v['now']*$j['qty']]+$extra,($r['was']-$v['now'])*$j['qty']];
    }
}
