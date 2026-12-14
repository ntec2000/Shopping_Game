<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

final class Plans
{
    public function __construct(private Db $db,private Config $cfg,private ?MiniGames $catalog=null,private ?\Closure $random=null) {}

    public function apply(string $sid,array $body): array
    {
        $month = $body['month']??null;
        if (!is_string($month) || !preg_match('/^\d{4}-(0[1-9]|1[0-2])$/D',$month) || $month<substr(Db::kstDay($this->db->nowMs()),0,7))
            throw ApiError::badRequest('BAD_MONTH','신청 월을 확인해 주세요');
        $name = Market::clean($body['depositor']??null,40,'입금자');
        $prizes = Market::clean($body['prizes']??null,500,'경품');
        try {
            $this->db->run('INSERT INTO kg_month_plans(store_id,plan_month,depositor,prizes,amount_won) VALUES(?,?,?,?,?)',
                [$sid,$month,$name,$prizes,$this->cfg->get('plan.price')]);
        } catch (\PDOException $e) {
            if (($e->errorInfo[1]??0)!==1062) throw $e;
            throw ApiError::conflict('PLAN_EXISTS','이미 신청한 달이에요');
        }
        return ['note'=>'월정액 신청을 받았어요. 관리자 입금 확인 후 광고와 무료 응모가 시작돼요.'];
    }

    public function pending(): array
    {
        return ['plans'=>$this->db->all("SELECT p.id,p.store_id storeId,s.name storeName,p.plan_month month,p.depositor,p.prizes,p.amount_won amountWon,p.status
            FROM kg_month_plans p JOIN kg_stores s ON s.id=p.store_id WHERE p.status='PENDING' ORDER BY p.id")];
    }

    public function decide(int $id,bool $approve): array
    {
        return $this->db->tx(function () use ($id,$approve) {
            $p = $this->db->one('SELECT * FROM kg_month_plans WHERE id=? FOR UPDATE',[$id]);
            if (!$p) throw ApiError::notFound('신청 내역이 없어요');
            if ($p['status']!=='PENDING') throw ApiError::conflict('PLAN_DONE','이미 처리했어요');
            if ($approve) {
                // Require an explicit quantity. A comma inside a currency amount is not a delimiter.
                foreach (preg_split('/\s*[,;\n]\s*(?!\d{3}(?:원|,))/u',$p['prizes']) as $line) {
                    if (!preg_match('/^(.{1,40}?)\s*([1-9]\d{0,4})\s*(?:장|개|매)$/u',trim($line),$m))
                        throw ApiError::badRequest('PLAN_STOCK','경품마다 이름과 수량을 적어 주세요. 예) 시식권 10장');
                    $title = trim($m[1]);
                    $kind = match(true) {
                        str_contains($title,'시식'),str_contains($title,'맛보기')=>'taste',
                        str_contains($title,'할인')=>'discount',
                        str_contains($title,'상품권'),str_contains($title,'상품교환권')=>'voucher',
                        default=>'item'
                    };
                    $this->db->run('INSERT INTO kg_plan_stock(plan_id,title,kind,remaining) VALUES(?,?,?,?)',[$id,$title,$kind,(int)$m[2]]);
                }
            }
            $status = $approve?'APPROVED':'REJECTED';
            $this->db->run('UPDATE kg_month_plans SET status=?,decided_at=UTC_TIMESTAMP(3) WHERE id=?',[$status,$id]);
            return compact('id','status');
        });
    }

    private function board(string $sid,string $day,bool $lock): array
    {
        $p = $this->db->one("SELECT p.id,s.name FROM kg_month_plans p JOIN kg_stores s ON s.id=p.store_id
            WHERE p.store_id=? AND p.plan_month=? AND p.status='APPROVED' AND s.status='APPROVED'".($lock?' FOR UPDATE':''),[$sid,substr($day,0,7)]);
        if (!$p) throw ApiError::notFound('이번 달 응모 매장이 아니에요');
        $stock = $this->db->all('SELECT * FROM kg_plan_stock WHERE plan_id=? ORDER BY id'.($lock?' FOR UPDATE':''),[$p['id']]);
        $items = $this->db->all('SELECT id,name,img FROM kg_store_items WHERE store_id=? ORDER BY id',[$sid]);
        $slices = [['id'=>'miss','kind'=>'miss','label'=>'꽝','img'=>null,'weight'=>30]];
        $available = ['miss'=>true];
        foreach ($stock as $s) {
            $id = 'p'.$s['id'];
            $kind = $s['kind'];
            $slice = ['id'=>$id,'kind'=>$kind,'label'=>$s['title'],'img'=>null,
                'weight'=>['taste'=>10,'item'=>5,'voucher'=>7,'discount'=>16][$kind]];
            if ($items && in_array($kind,['taste','item'],true)) {
                $item = $items[hexdec(substr(hash('sha256',"$sid:$day:$id"),0,7))%count($items)];
                foreach ($items as $candidate) if (str_contains($s['title'],$candidate['name'])) { $item=$candidate; break; }
                if (in_array($slice['label'],['무료 시식권','시식권','상품','교환권','맛보기'],true))
                    $slice['label']=mb_substr($item['name'],0,39-mb_strlen($slice['label'])).' '.$slice['label'];
                $slice['img']=$item['img'];
                $slice['itemId']=$item['id'];
            }
            $slices[]=$slice;
            if ($s['remaining']>0) $available[$id]=true;
        }
        return [$p['name'],$slices,$available];
    }

    public function wheel(string $uid,string $sid): array
    {
        $day = Db::kstDay($this->db->nowMs());
        try {
            [$name,$slices]=$this->board($sid,$day,false);
        } catch (ApiError $e) {
            // The client loads the first catalog entry before rendering its store selector.
            foreach ($this->catalog?->stores()['stores']??[] as $store) {
                if ($store['id']!==$sid) continue;
                return ['storeId'=>$sid,'storeName'=>$store['name'],'slices'=>[
                    ['id'=>'closed','kind'=>'miss','label'=>'응모 준비 중','img'=>null,'weight'=>1]
                ],'entered'=>false,'resultId'=>null,'plan'=>'이번 달 응모 대상이 아니에요'];
            }
            throw $e;
        }
        $row = $this->db->one('SELECT slice_id FROM kg_wheel_entries WHERE store_id=? AND kst_date=? AND user_id=?',[$sid,$day,$uid]);
        return ['storeId'=>$sid,'storeName'=>$name,'slices'=>$slices,'entered'=>(bool)$row,'resultId'=>$row['slice_id']??null,'plan'=>'월정액 광고 매장'];
    }

    public function draw(string $uid,array $body): array
    {
        $sid=$body['storeId']??null;
        if (!is_string($sid) || !in_array($body['mode']??null,['spin','bow'],true))
            throw ApiError::badRequest('BAD_DRAW','매장과 응모 방식을 확인해 주세요');
        return $this->db->tx(function () use ($uid,$sid) {
            $day=Db::kstDay($this->db->nowMs());
            [$name,$slices,$available]=$this->board($sid,$day,true);
            if ($this->db->one('SELECT 1 FROM kg_wheel_entries WHERE store_id=? AND kst_date=? AND user_id=?',[$sid,$day,$uid]))
                throw ApiError::conflict('PRIZE_DONE','오늘 이미 응모했어요');
            $pool=array_filter($slices,fn($s)=>isset($available[$s['id']]));
            $total = array_sum(array_column($pool,'weight'));
            $n = $this->random ? ($this->random)(1,$total) : random_int(1,$total);
            foreach ($pool as $hit) if (($n-=$hit['weight'])<=0) break;
            $prize=null;
            $coupon=null;
            if ($hit['kind']!=='miss') {
                $this->db->run('UPDATE kg_plan_stock SET remaining=remaining-1 WHERE id=?',[substr($hit['id'],1)]);
                $valid=(new \DateTimeImmutable($day))->modify('+14 days')->format('Y-m-d');
                // A closed v10 prize per win permits repeat winners on different days without a second claim path.
                $this->db->run("INSERT INTO kg_store_prizes(store_id,title,value_won,qty,mode,valid_until,status) VALUES(?,?,0,1,'RAFFLE',?,'CLOSED')",[$sid,$hit['label'],$valid]);
                $prize=$this->db->pdo->lastInsertId();
                $code=Market::code();
                $this->db->run('INSERT INTO kg_prize_claims(prize_id,user_id,code,won) VALUES(?,?,?,1)',[$prize,$uid,$code]);
                $coupon=['code'=>$code,'storeId'=>$sid,'storeName'=>$name,'title'=>$hit['label'],'kind'=>$hit['kind'],'img'=>$hit['img'],'validUntil'=>$valid,'status'=>'ready'];
            }
            $this->db->run('INSERT INTO kg_wheel_entries(store_id,kst_date,user_id,slice_id,prize_id,kind,img) VALUES(?,?,?,?,?,?,?)',
                [$sid,$day,$uid,$hit['id'],$prize,$hit['kind'],$hit['img']]);
            return ['sliceId'=>$hit['id'],'win'=>$coupon!==null,'coupon'=>$coupon];
        });
    }

    public function wallet(string $uid): array
    {
        return ['coupons'=>$this->db->all("SELECT c.code,p.store_id storeId,s.name storeName,p.title,COALESCE(e.kind,'voucher') kind,
            e.img,p.valid_until validUntil,'ready' status FROM kg_prize_claims c JOIN kg_store_prizes p ON p.id=c.prize_id
            JOIN kg_stores s ON s.id=p.store_id LEFT JOIN kg_wheel_entries e ON e.prize_id=p.id
            WHERE c.user_id=? AND c.won=1 AND c.code IS NOT NULL AND c.used_at IS NULL AND p.valid_until>=? ORDER BY c.created_at DESC",
            [$uid,Db::kstDay($this->db->nowMs())])];
    }
}
