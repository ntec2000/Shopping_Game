<?php
declare(strict_types=1);
namespace Kkb\Pay;
use Kkb\{Db,Config};
use Kkb\Http\ApiError;
use Kkb\Services\Mall;

final class Payments
{
    private const TITLES=['membership'=>'월정액','ticket'=>'티켓','deposit'=>'예약금','mall'=>'쇼핑몰','adcharge'=>'광고 충전'];
    public function __construct(private Db $db,private Config $cfg,private Gateway $pg,private Mall $mall) {}

    private function on(): bool { return $this->cfg->get('features.pay') && $this->pg->name()!==''; }
    /** 이 요청에서 받은 결제사 답. 교착으로 거래를 다시 해도 결제사를 다시 부르지 않는다 */
    private array $replies = [];
    /** 이 요청에서 결제사가 돌려주기를 받은 결제 */
    private array $refundedNow = [];

    /** 끝나지 않은 돌려주기(refund_ask 뒤에 refund_done·refund_fail이 없는 것). reason은 '키|사유' */
    private function pendingRefund(string $id): ?array
    {
        $open=[];
        foreach ($this->db->all("SELECT amount, reason, what FROM kg_pay_events WHERE order_id=? AND what IN ('refund_ask','refund_done','refund_fail') ORDER BY id",[$id]) as $e) {
            $key=strtok((string)$e['reason'],'|');
            if ($e['what']==='refund_ask') $open[$key]=['key'=>$key,'amount'=>(int)$e['amount'],'reason'=>substr((string)$e['reason'],strlen($key)+1)]; else unset($open[$key]);
        }
        return $open ? reset($open) : null;
    }

    /**
     * 돌려주기(손님 취소·관리자 환불): 결제사 부르기는 DB 거래 밖에서 한 번.
     * 1) 짧은 거래로 돌려줄 번호를 먼저 저장 2) 결제사에 그 번호로 부탁 3) 받았으면 짧은 거래로 장부 반영.
     * 답을 모르면 번호가 남아 새 돌려주기를 막고, 관리자가 다시 누르면 같은 번호·금액으로 다시 부탁한다(두 번 나가지 않음)
     */
    public function refundFirst(string $uid,string $id,string $action,array $b): void
    {
        if (!$this->on()) return;
        $admin=$action==='refund';
        $p=$this->db->tx(function()use($uid,$id,$admin,$b){
            if ($admin) $this->mall->admin($uid);
            $r=$this->row($id,$admin?null:$uid);
            if (!$admin && $r['state']==='ready') return null; // 결제 전 취소는 change가 한다
            $reason=$b['reason']??'';
            $this->require(is_string($reason) && trim($reason)!=='' && mb_strlen($reason)<=150);
            if ($open=$this->pendingRefund($id)) { if (!$admin) return null; return ['r'=>$r]+$open; }
            $this->require($admin || $this->can($r));
            $amount=$admin?($b['amount']??null):$r['amount'];
            $this->require($r['provider']===$this->pg->name() && in_array($r['state'],['paid','part'],true)
                && is_int($amount) && $amount>0 && $amount<=$r['amount']-$r['refunded']);
            $key=$id.'-r'.bin2hex(random_bytes(6));
            $this->event($id,'refund_ask',$amount,$uid,$key.'|'.$reason);
            return ['r'=>$r,'key'=>$key,'amount'=>$amount,'reason'=>$reason];
        });
        if (!$p) return;
        try { $ok=$this->pg->cancel($p['r'],$p['amount'],$p['key']); } catch (\RuntimeException) { $ok=null; }
        if ($ok===null) return; // 모름: 번호를 남겨 둔다
        $this->db->tx(function()use($id,$p,$ok,$uid){
            $r=$this->row($id,null);
            if (($this->pendingRefund($id)['key']??'')!==$p['key']) return; // 다른 요청이 이미 끝냈다
            if (!$ok) { $this->event($id,'refund_fail',0,$uid,$p['key']); return; }
            $r['refunded']+=$p['amount'];
            $this->state($r,$r['refunded']===$r['amount']?'refunded':'part',$p['amount'],$uid,$p['reason']);
            $this->db->run('UPDATE kg_pay_orders SET refunded=? WHERE id=?',[$r['refunded'],$id]);
            $this->effect($r,-$p['amount']);
            $this->event($id,'refund_done',$p['amount'],$uid,$p['key']);
        });
        if ($ok) $this->refundedNow[$id]=true;
    }
    private function ask(string $key, callable $call): mixed { return array_key_exists($key, $this->replies) ? $this->replies[$key] : ($this->replies[$key] = $call()); }
    private function look(array $r): array { return $this->ask('lookup|'.$r['id'],function()use($r){ try { return $this->pg->lookup($r) ?: []; } catch (\RuntimeException) { return []; } }); }
    /**
     * 결제 승인: 짧은 거래로 주문을 잠가 ready→checking으로 바꾼 요청만 결제사에 승인을 부른다(거래 밖, 한 번).
     * App이 로그인·멱등 키를 확인한 뒤 부른다. checking은 취소·만료되지 않고 settle이나 sweep이 결제사 조회로 맞춘다
     */
    public function claim(string $uid,string $id,array $b): void
    {
        $token=$b['token']??null; if (!$this->on() || !is_string($token) || $token==='' || strlen($token)>2048) return;
        $claimed=false;
        $r=$this->db->tx(function()use($uid,$id,&$claimed){
            $r=$this->db->one('SELECT * FROM kg_pay_orders WHERE id=? FOR UPDATE',[$id]);
            if (!$r || $r['uid']!==$uid || $r['provider']!==$this->pg->name()) return null;
            if ($r['state']==='checking') return $r; // 다른 요청이 승인했다: 조회로 맞춘다
            if ($r['state']!=='ready' || $r['expires_ms']<=$this->db->nowMs()) return null;
            try { if ($this->amount($r['uid'],$r['kind'],$r['ref'],$r['amount'])!==$r['amount']) return null; } catch (ApiError) { return null; }
            $this->state($r,'checking'); $this->mark($id); $claimed=true; return $r;
        });
        if (!$r) return;
        if ($claimed) $this->replies['approve|'.$id]=(function()use($token,$r){ try { return $this->pg->approve($token,$r); } catch (\RuntimeException) { return null; } })();
        $reply=$this->replies['approve|'.$id]??null;
        if (!$reply || in_array($reply['state']??'',['checking','already'],true)) $this->look($r);
        // 답을 멱등 기록을 보기 전에 짧은 거래로 바로 반영한다(같은 키로 겹친 요청이 '확인 중' 답을 먼저 남겨도 돈은 맞춰진다)
        try { $this->db->tx(function()use($id){ $r=$this->row($id,null); $this->settle($r); }); }
        catch (\Throwable $e) { error_log('[kg-api] pay claim '.$id.' '.get_class($e)); }
    }
    /** 돌려준 기록이 있는지. $lock이면 주문을 잠그고 본다(쓸기와 알림이 겹쳐도 한 번만) */
    private function reversed(string $id,bool $lock=false): bool
    {
        if ($lock) $this->db->one('SELECT id FROM kg_pay_orders WHERE id=? FOR UPDATE',[$id]);
        return (bool)$this->db->one("SELECT 1 x FROM kg_pay_events WHERE order_id=? AND what='reversed'",[$id]);
    }
    private function mark(string $id): void { $this->db->run('UPDATE kg_pay_orders SET checked_ms=? WHERE id=?',[$this->db->nowMs(),$id]); }
    /** 돌려주기. 결제사에는 언제나 같은 키(mismatch-번호)로 부탁한다 */
    private function reverse(array $r,array $reply): bool
    {
        return $this->ask('reverse|'.$r['id'],function()use($reply,$r){ try { return $this->pg->cancel(['txn'=>$reply['txn']??null]+$r,(int)($reply['amount']??$r['amount']),'mismatch-'.$r['id']); } catch (\RuntimeException) { return false; } });
    }
    /** 돌려주기를 부탁했으나 끝나지 않은 결제(reversal_pending 뒤에 reversed가 없는 것) */
    private function pending(): array
    {
        $ids=array_column($this->db->all("SELECT order_id, MAX(CASE WHEN what='reversed' THEN id END) done, MAX(CASE WHEN what='reversal_pending' THEN id END) pend FROM kg_pay_events WHERE what IN ('reversed','reversal_pending') GROUP BY order_id HAVING pend IS NOT NULL AND (done IS NULL OR done < pend)"),'order_id');
        if (!$ids) return [];
        return $this->db->all('SELECT * FROM kg_pay_orders WHERE id IN ('.implode(',',array_fill(0,count($ids),'?')).') ORDER BY checked_ms',$ids);
    }
    /**
     * 서버 예약 작업(bin/pay-sweep.php)만 부른다. 화면 요청 안에서는 돌지 않는다.
     * 1) 5분 넘게 조회하지 않은 확인 중 결제를 오래 안 본 것부터 $limit건 조회해 paid로 맞추거나 돌려준다(조회는 거래 밖)
     * 2) 끝나지 않은 돌려주기를 같은 키로 다시 부탁한다
     */
    public function sweep(int $limit=20,float $until=INF): array
    {
        if (!$this->on()) return ['checked'=>0,'retried'=>0];
        $old=$this->db->nowMs()-300_000; $n=0; $m=0;
        foreach ($this->db->all("SELECT * FROM kg_pay_orders WHERE state='checking' AND provider=? AND COALESCE(checked_ms,0)<? ORDER BY checked_ms LIMIT ".max(1,min(100,$limit)),[$this->pg->name(),$old]) as $x) {
            if (microtime(true)>$until) break; // 예약 작업의 시간 안에서만
            $this->look($x); $this->mark($x['id']); $n++;
            try { $this->db->tx(function()use($x){ $r=$this->row($x['id'],null); $this->settle($r,true); }); }
            catch (\Throwable $e) { error_log('[kg-api] pay sweep '.$x['id'].' '.get_class($e)); }
        }
        foreach ($this->pending() as $r) {
            if (microtime(true)>$until) break;
            if ($r['provider']!==$this->pg->name() || (int)$r['checked_ms']>=$old) continue;
            if (!$this->db->tx(fn()=>!$this->reversed($r['id'],true))) continue; // 잠가 보고 이미 돌려줬으면 그만
            $reply=$this->look($r); $this->mark($r['id']); $m++;
            $back=($reply['state']??'')==='canceled' || (($reply['state']??'')==='paid' && $this->reverse($r,$reply)); // '취소됨'이면 돈은 이미 돌아갔다
            if ($back) $this->db->tx(function()use($r){ if (!$this->reversed($r['id'],true)) $this->event($r['id'],'reversed',0); });
        }
        return ['checked'=>$n,'retried'=>$m];
    }
    /** 총관리자 화면: 하루 넘게 확인 중인 결제, 돌려주기가 끝나지 않은 결제 */
    public function problems(string $uid): array
    {
        $this->mall->admin($uid,true);
        $stuck=$this->db->all("SELECT * FROM kg_pay_orders WHERE state='checking' AND created_ms<? ORDER BY created_ms LIMIT 100",[$this->db->nowMs()-86_400_000]);
        return ['stuck'=>array_map($this->view(...),$stuck),'refunding'=>array_map($this->view(...),array_slice($this->pending(),0,100))];
    }
    private function enabled(): void { if (!$this->on()) OffGateway::stop(); }
    private function require(bool $ok): void
    {
        if (!$ok) throw ApiError::conflict('PAY_STATE','결제 상태 또는 금액을 확인하세요.');
    }
    public function info(string $uid): array
    {
        $on=$this->on();
        return ['on'=>$on,'provider'=>$on?$this->pg->name():'','membership'=>$this->membership($uid),'charged'=>$this->cfg->get('features.membership')?(int)$this->db->one('SELECT SUM(remaining) n FROM kg_charged WHERE uid=?',[$uid])['n']:0];
    }
    public function membership(string $uid): array
    {
        $on=(bool)$this->cfg->get('features.membership');
        $row=$on?$this->db->one('SELECT until_ms,quit_ms FROM kg_members WHERE uid=?',[$uid]):null; $until=$row['until_ms']??null;
        return ['on'=>$on,'price'=>9900,'points'=>9900,'active'=>$until>$this->db->nowMs(),'until'=>$until,'status'=>MemberCare::status($row,$this->db->nowMs()),'payPermille'=>['normal'=>100,'member'=>(int)$this->cfg->get('member.winPermille')]];
    }
    private function event(string $id,string $what,int $amount,string $actor='',string $reason=''): void
    {
        $this->db->run('INSERT INTO kg_pay_events(order_id,what,amount,at_ms,actor,reason) VALUES(?,?,?,?,?,?)',
            [$id,$what,$amount,$this->db->nowMs(),$actor,$reason]);
    }
    // 금액은 잠근 원 주문에서 확인한다.
    private function amount(string $uid,string $kind,string $ref,mixed $amount): int
    {
        if ($kind==='membership') {
            $this->require($ref==='' && $this->membership($uid)['on']);
            return 9900;
        }
        if ($kind==='adcharge') {
            if (!$this->db->one("SELECT id FROM kg_mall_shops WHERE id=? AND owner_id=? AND status='APPROVED' FOR UPDATE",[$ref,$uid])) throw ApiError::notFound();
            $this->require(is_int($amount) && $amount>0 && $amount<=100000000);
            return $amount;
        }
        if ($kind==='mall') {
            $r=$this->db->one("SELECT * FROM kg_mall_orders WHERE id=? AND user_id=? FOR UPDATE",[$ref,$uid]);
            if (!$r) throw ApiError::notFound();
            $this->require(in_array($r['status'],['placed','accepted','ready'],true) && !$r['pay_state']);
            return (int)$r['total'];
        }
        $this->require(in_array($kind,['ticket','deposit'],true) && preg_match('/^[1-9][0-9]{0,17}$/D',$ref)===1);
        $r=$this->db->one('SELECT * FROM kg_shop_orders WHERE id=? AND buyer_id=? FOR UPDATE',[$ref,$uid]);
        if (!$r) throw ApiError::notFound();
        $this->require(in_array($r['state'],['placed','accepted'],true) && !$r['pay_state']
            && (!$r['at_ms'] || $r['at_ms']>$this->db->nowMs()) && ($kind==='deposit')===((int)$r['deposit']>0));
        return (int)($r['deposit']?:$r['total']);
    }
    public function create(string $uid,array $b): array
    {
        $this->enabled();
        $kind=$b['kind']??''; $ref=$b['ref']??'';
        $this->require(is_string($kind) && isset(self::TITLES[$kind]) && is_string($ref) && strlen($ref)<=36 && trim($ref)===$ref);
        $amount=$this->amount($uid,$kind,$ref,$b['amount']??null);
        $this->require($amount>0);
        $now=$this->db->nowMs();
        if (!in_array($kind,['membership','adcharge'],true)) {
            $this->require(!$this->db->one("SELECT id FROM kg_pay_orders WHERE kind=? AND ref=? AND (state='checking' OR (state='ready' AND expires_ms>?))",[$kind,$ref,$now]));
        }
        $id=bin2hex(random_bytes(16));
        $this->db->run('INSERT INTO kg_pay_orders(id,uid,kind,ref,amount,provider,created_ms,expires_ms) VALUES(?,?,?,?,?,?,?,?)',[$id,$uid,$kind,$ref,$amount,$this->pg->name(),$now,$now+1800000]);
        $this->event($id,'ready',$amount,$uid);
        $r=$this->row($id,$uid);
        return $this->view($r)+['client'=>$this->pg->client($r)];
    }
    private function row(string $id,?string $uid): array
    {
        $r=$this->db->one('SELECT * FROM kg_pay_orders WHERE id=? FOR UPDATE',[$id]);
        if (!$r || ($uid!==null && $uid!==$r['uid'])) throw ApiError::notFound();
        if ($r['state']==='ready' && $r['expires_ms']<=$this->db->nowMs()) $this->state($r,'expired');
        return $r;
    }
    private function state(array &$r,string $state,int $amount=0,string $actor='',string $reason=''): void
    {
        if ($state===$r['state'] && !$amount) return;
        $this->db->run('UPDATE kg_pay_orders SET state=? WHERE id=?',[$state,$r['id']]);
        $r['state']=$state;
        $this->event($r['id'],$state,$amount,$actor,$reason);
    }
    private function can(array $r): bool
    {
        if ($r['state']==='ready') return true;
        if ($r['state']!=='paid') return false;
        if (in_array($r['kind'],['ticket','deposit'],true)) {
            $s=$this->db->one('SELECT state,at_ms FROM kg_shop_orders WHERE id=?',[$r['ref']]);
            return $s && in_array($s['state'],['placed','accepted','canceled','rejected'],true) && (!$s['at_ms'] || $s['at_ms']>$this->db->nowMs());
        }
        return false;
    }
    private function view(array $r): array
    {
        return ['id'=>$r['id'],'kind'=>$r['kind'],'title'=>self::TITLES[$r['kind']],'amount'=>$r['amount'],
            'refunded'=>$r['refunded'],'state'=>$r['state'],'at'=>$r['created_ms'],'paidAt'=>$r['paid_ms'],
            'expiresAt'=>$r['expires_ms'],'canCancel'=>$this->can($r),
            'events'=>$this->db->all('SELECT at_ms AS `at`,what,amount FROM kg_pay_events WHERE order_id=? ORDER BY id',[$r['id']])];
    }
    public function listing(string $uid,array $q,bool $admin=false): array
    {
        $this->enabled();
        if ($admin) $this->mall->admin($uid);
        $where=$admin?'1':'uid=?';$args=$admin?[]:[$uid];
        if (!empty($q['state'])) { $where.=' AND state=?';$args[]=$q['state']; }
        $limit=(int)($q['before']??PHP_INT_MAX);
        $rows=$this->db->all("SELECT * FROM kg_pay_orders WHERE $where AND created_ms<? ORDER BY created_ms DESC,id DESC LIMIT 30",[...$args,$limit]);
        foreach ($rows as &$r) if ($r['state']==='ready' && $r['expires_ms']<=$this->db->nowMs()) $r['state']='expired';
        return ['orders'=>array_map($this->view(...),$rows)];
    }
    private function effect(array $r,int $delta): void
    {
        $ref=$r['ref'];$id=$r['id'];
        if ($r['kind']==='membership') { Membership::apply($this->db,$r,$delta); return; }
        if ($r['kind']==='adcharge') {
            $this->db->run('SELECT id FROM kg_mall_shops WHERE id=? FOR UPDATE',[$ref]);
            $balance=$this->db->one('SELECT COALESCE(SUM(delta),0) n FROM kg_ad_ledger WHERE store_id=?',[$ref])['n'];
            $this->require($balance+$delta>=0);
            $this->db->run('INSERT INTO kg_ad_ledger(store_id,delta,kind,ref) VALUES(?,?,?,?)',
                [$ref,$delta,$delta>0?'DEPOSIT':'ADJUST',substr(hash('sha256',"pay:$id:".$r['refunded']),0,40)]);
            return;
        }
        $table=$r['kind']==='mall'?'kg_mall_orders':'kg_shop_orders';
        $this->db->run("UPDATE $table SET pay_state=? WHERE id=?",[$r['state'],$ref]);
        if ($r['kind']==='mall') \Kkb\Services\ReferralCash::record($this->db,$this->cfg,$r,$delta); // 소비 % 보상 원장(기록만)
    }
    /**
     * $final: sweep만. 오래 확인 중인 결제를 조회가 '실패'라 하면 그때 failed로. 그 밖의 조회 '실패'는 승인이 아직 도는 중일 수 있어 checking으로 둔다.
     * $hook: 결제사 알림. ready(결제사 쪽에서 승인)도 조회로 맞추고, 만료·취소된 주문에 돈이 들어왔으면 돌려준다
     */
    private function settle(array &$r,bool $final=false,bool $hook=false): void
    {
        $late=in_array($r['state'],['expired','canceled','failed'],true); // failed 뒤에 돈이 확인되어도(알림) 돌려준다
        if (!in_array($r['state'],['ready','checking'],true) && !($hook && $late)) return;
        $this->require($r['provider']===$this->pg->name());
        $reply=$this->replies['approve|'.$r['id']]??null; // 이 요청이 claim으로 승인을 불렀을 때만 있다
        $this->require($hook || $r['state']==='checking'); // ready인데 승인을 부르지 못함: 기한·금액·상태가 맞지 않다
        $fromApprove=$reply && ($reply['state']??'')==='failed';
        if (!$reply || in_array($reply['state']??'',['checking','already'],true)) $reply=$this->look($r); // '이미 처리됨'은 실패가 아니다
        $status=$reply['state']??'checking';
        if ($status==='canceled' && $r['state']==='failed' && !$this->reversed($r['id']) && $this->db->one("SELECT 1 x FROM kg_pay_events WHERE order_id=? AND what='reversal_pending'",[$r['id']])) { $this->event($r['id'],'reversed',0); return; } // 돌려주기 답을 못 받았어도 돈은 돌아갔다
        if ($status!=='paid') { if ($r['state']==='checking') $this->state($r,$status==='canceled' || $status==='failed' && ($fromApprove || $final)?'failed':'checking'); return; } // 결제사에서 취소됐으면 끝내서 다시 결제할 수 있게
        $ok=!$late && ($reply['id']??null)===$r['id'] && ($reply['amount']??null)===$r['amount'] && !empty($reply['txn']);
        try { $ok=$ok && $this->amount($r['uid'],$r['kind'],$r['ref'],$r['amount'])===$r['amount']; }
        catch (ApiError) { $ok=false; }
        if (!$ok) {
            $this->state($r,'failed');
            if ($this->reversed($r['id'])) return; // 이미 돌려줬다(주문은 이 거래에서 잠겨 있다)
            $this->event($r['id'],$this->reverse($r,$reply)?'reversed':'reversal_pending',0);
            return;
        }
        $r['paid_ms']=$this->db->nowMs();
        $this->db->run('UPDATE kg_pay_orders SET txn=?,method=?,paid_ms=? WHERE id=?',[$reply['txn'],$reply['method']??'',$r['paid_ms'],$r['id']]);
        $this->state($r,'paid',$r['amount']);
        $this->effect($r,$r['amount']);
    }
    public function webhook(string $provider,array $headers,string $body): array
    {
        $this->enabled();
        $this->require($this->pg->name()===$provider);
        $id=$this->pg->webhook($headers,$body);
        if ($x=$this->db->one('SELECT * FROM kg_pay_orders WHERE id=?',[$id])) $this->look($x); // 조회는 거래 밖에서
        return $this->db->tx(function()use($id){
            $r=$this->row($id,null);
            $this->settle($r,false,true);
            return ['ok'=>true];
        });
    }
    public function detail(string $uid,string $id): array
    {
        $this->enabled();
        if (($x=$this->db->one('SELECT * FROM kg_pay_orders WHERE id=?',[$id])) && $x['uid']===$uid && $x['state']==='checking') $this->look($x);
        return $this->db->tx(function()use($uid,$id){
            $r=$this->row($id,$uid);
            if ($r['state']==='checking') $this->settle($r);
            return $this->view($r);
        });
    }
    public function change(string $uid,string $id,string $action,array $b): array
    {
        $this->enabled();
        $admin=$action==='refund';
        if ($admin) $this->mall->admin($uid);
        $r=$this->row($id,$admin?null:$uid);
        if ($action==='confirm') {
            $this->require(is_string($b['token']??null) && strlen($b['token'])<=2048);
            $this->settle($r); // 승인은 App이 거래 전에 claim으로 불렀다
        } else {
            $reason=$b['reason']??'';
            $this->require(is_string($reason) && trim($reason)!=='' && mb_strlen($reason)<=200);
            if (!$admin && $r['state']==='ready') $this->state($r,'canceled',0,$uid,$reason);
            else {
                // 돌려주기는 refundFirst가 거래 밖에서 먼저 끝냈다. 여기서는 결과만 알린다
                if (!isset($this->refundedNow[$id])) {
                    if ($this->pendingRefund($id)) throw new ApiError(409,'REFUND_PENDING','결제사에 돌려주기를 확인하고 있어요. 잠시 뒤 다시 확인해 주세요');
                    throw new ApiError(502,'REFUND_FAILED','결제사가 돌려주기를 받지 않았어요. 다시 해 주세요');
                }
            }
        }
        return $this->view($r);
    }
}
