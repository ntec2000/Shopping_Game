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
    private function ask(string $key, callable $call): mixed { return array_key_exists($key, $this->replies) ? $this->replies[$key] : ($this->replies[$key] = $call()); }
    /** 결제 승인은 요청의 거래 밖에서 한 번만 부른다(App이 거래 전에 부름). 거래 안의 settle은 이 답을 쓴다 */
    public function prepare(string $uid, string $id, array $b): void
    {
        $token = $b['token'] ?? null; if (!$this->on() || !is_string($token) || strlen($token) > 2048) return;
        $r = $this->db->one('SELECT * FROM kg_pay_orders WHERE id=?', [$id]);
        if (!$r || $r['uid'] !== $uid || $r['state'] !== 'ready' || $r['provider'] !== $this->pg->name() || $r['expires_ms'] <= $this->db->nowMs()) return;
        try { if ($this->amount($r['uid'], $r['kind'], $r['ref'], $r['amount']) !== (int) $r['amount']) return; } catch (ApiError) { return; }
        $this->ask("approve|$id|" . hash('sha256', $token), function () use ($token, $r) { try { return $this->pg->approve($token, $r); } catch (\RuntimeException) { return null; } });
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
    private function settle(array &$r,?string $token): void
    {
        if (!in_array($r['state'],['ready','checking'],true)) return;
        $this->require($r['provider']===$this->pg->name());
        $reply=null;
        if ($token!==null && $r['state']==='ready') {
            $this->require($this->amount($r['uid'],$r['kind'],$r['ref'],$r['amount'])===$r['amount']);
            $reply=$this->ask('approve|'.$r['id'].'|'.hash('sha256',$token),function()use($token,$r){ try { return $this->pg->approve($token,$r); } catch (\RuntimeException) { return null; } });
        }
        if (!$reply || ($reply['state']??'')==='checking') {
            $reply=$this->ask('lookup|'.$r['id'],function()use($r){ try { return $this->pg->lookup($r); } catch (\RuntimeException) { return []; } });
        }
        $status=$reply['state']??'checking';
        if ($status!=='paid') { $this->state($r,$status==='failed'?'failed':'checking');return; }
        $ok=($reply['id']??null)===$r['id'] && ($reply['amount']??null)===$r['amount'] && !empty($reply['txn']);
        try { $ok=$ok && $this->amount($r['uid'],$r['kind'],$r['ref'],$r['amount'])===$r['amount']; }
        catch (ApiError) { $ok=false; }
        if (!$ok) {
            $this->state($r,'failed');
            try { $done=$this->pg->cancel(['txn'=>$reply['txn']??null]+$r,(int)($reply['amount']??$r['amount']),'mismatch-'.$r['id']); }
            catch (\RuntimeException) { $done=false; }
            $this->event($r['id'],$done?'reversed':'reversal_pending',0);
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
        return $this->db->tx(function()use($id){
            $r=$this->row($id,null);
            $this->settle($r,null);
            return ['ok'=>true];
        });
    }
    public function detail(string $uid,string $id): array
    {
        $this->enabled();
        return $this->db->tx(function()use($uid,$id){
            $r=$this->row($id,$uid);
            if ($r['state']==='checking') $this->settle($r,null);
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
            $this->settle($r,$b['token']);
        } else {
            $reason=$b['reason']??'';
            $this->require(is_string($reason) && trim($reason)!=='' && mb_strlen($reason)<=200);
            if (!$admin && $r['state']==='ready') $this->state($r,'canceled',0,$uid,$reason);
            else {
                $this->require($admin || $this->can($r));
                $amount=$admin?($b['amount']??null):$r['amount'];
                $this->require($r['provider']===$this->pg->name() && in_array($r['state'],['paid','part'],true)
                    && is_int($amount) && $amount>0 && $amount<=$r['amount']-$r['refunded']);
                $r['refunded']+=$amount;
                $state=$r['refunded']===$r['amount']?'refunded':'part';
                $this->state($r,$state,$amount,$uid,$reason);
                $this->db->run('UPDATE kg_pay_orders SET refunded=? WHERE id=?',[$r['refunded'],$id]);
                $this->effect($r,-$amount);
                $this->require($this->ask('cancel|'.$id.'-'.$r['refunded'],fn()=>$this->pg->cancel($r,$amount,$id.'-'.$r['refunded'])));
            }
        }
        return $this->view($r);
    }
}
