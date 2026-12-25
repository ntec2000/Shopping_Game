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
    /** 이 요청에서 끝난 돌려주기 금액(결제 번호별) */
    private array $refundedNow = [];

    /** 돌려주기 기록. reason은 '번호|사유'. 끝나지 않은 것(refund_ask 뒤에 refund_done·refund_fail이 없는 것)과 끝난 번호 */
    private function refunds(string $id): array
    {
        $open=[]; $closed=[];
        foreach ($this->db->all("SELECT amount, reason, what FROM kg_pay_events WHERE order_id=? AND what IN ('refund_ask','refund_snap','refund_done','refund_fail') ORDER BY id",[$id]) as $e) {
            $key=(string)strtok((string)$e['reason'],'|'); $rest=substr((string)$e['reason'],strlen($key)+1);
            if ($e['what']==='refund_ask') $open[$key]=['key'=>$key,'amount'=>(int)$e['amount'],'reason'=>$rest,'snap'=>null];
            elseif ($e['what']==='refund_snap') { if (isset($open[$key])) $open[$key]['snap']=json_decode($rest,true); }
            else { $closed[$key]=$e['what']; unset($open[$key]); }
        }
        return [$open?reset($open):null,$closed];
    }
    private function pendingRefund(string $id): ?array { return $this->refunds($id)[0]; }

    /**
     * 돌려주기(손님 취소·관리자 환불). 결제사는 DB 거래 밖에서, 같은 결제는 한 번에 한 요청만(GET_LOCK) 부른다.
     * 1) 짧은 거래: 장부를 먼저 반영하고(이용권·충전금을 먼저 빼서 그사이 쓰지 못하게, 안 되면 결제사를 부르지 않음) 번호를 저장.
     *    번호는 회원·요청 키로 만든다: 같은 요청이 다시 오면 같은 번호라 결제사가 두 번 돌려주지 않는다.
     * 2) 거래 밖: 그 번호로 결제사에 부탁. 거절·오류는 결제사 조회(refundState)로 확인한 뒤에만 닫는다. 모르면 열어 두고 sweep이 잇는다.
     * 3) 결제사가 돌려주지 않은 것이 확인되면 먼저 뺀 장부를 되돌린다.
     */
    public function refundFirst(string $uid,string $id,string $action,array $b,string $idem=''): void
    {
        if (!$this->on()) return;
        $admin=$action==='refund';
        if ((int)($this->db->one('SELECT GET_LOCK(?,0) g',['kg-refund-'.$id])['g']??0)!==1) return; // 다른 요청이 묻는 중: change가 '확인 중'으로 답한다
        try {
            $p=$this->db->tx(function()use($uid,$id,$admin,$b,$idem){
                if ($admin) $this->mall->admin($uid);
                $r=$this->row($id,$admin?null:$uid);
                if (!$admin && $r['state']==='ready') return null; // 결제 전 취소는 change가 한다
                $reason=$b['reason']??'';
                $this->require(is_string($reason) && trim($reason)!=='' && mb_strlen($reason)<=150);
                $key=$id.'-r'.substr(hash('sha256',$uid.'|'.$idem),0,12);
                [$open,$closed]=$this->refunds($id);
                if (($closed[$key]??'')==='refund_done') { $this->refundedNow[$id]=(int)$this->db->one("SELECT amount FROM kg_pay_events WHERE order_id=? AND what='refund_done' AND reason=?",[$id,$key])['amount']; return null; } // 같은 요청이 이미 끝남
                if ($open) return ($open['key']===$key || $admin) ? ['r'=>$r]+$open : null; // 같은 요청이나 관리자: 같은 번호·금액으로 다시 묻기
                if (isset($closed[$key])) return null; // 같은 요청이 거절로 끝남
                $this->require($admin || $this->can($r));
                $amount=$admin?($b['amount']??null):$r['amount'];
                $this->require($r['provider']===$this->pg->name() && in_array($r['state'],['paid','part'],true)
                    && is_int($amount) && $amount>0 && $amount<=$r['amount']-$r['refunded']);
                if ($r['kind']==='membership' && in_array('checking',$this->lockMemberships($r['uid']),true)) throw new ApiError(409,'PAY_CHECKING','이용권 결제를 확인하고 있어요. 끝난 뒤 다시 환불해 주세요');
                $snap=$this->snap($r);
                $this->apply($r,-$amount,$uid,$reason,'|refund|'.$key); // 안 되면(이미 쓴 이용권 등) 여기서 거래째 멈추고 결제사는 부르지 않는다
                $this->event($id,'refund_ask',$amount,$uid,$key.'|'.$reason);
                if ($snap) $this->event($id,'refund_snap',0,$uid,$key.'|'.json_encode($snap));
                return ['r'=>$r,'key'=>$key,'amount'=>$amount,'reason'=>$reason,'snap'=>$snap];
            });
            if ($p) $this->askRefund($id,$p,$uid,true);
        } finally { $this->db->one('SELECT RELEASE_LOCK(?) r',['kg-refund-'.$id]); }
    }
    /** 결제사에 묻고 답으로 닫는다. $call=false면 먼저 조회만 하고 돌려주지 않은 것이 확인될 때만 다시 부탁한다(sweep) */
    private function askRefund(string $id,array $p,string $actor,bool $call): void
    {
        $look=function()use($p){ try { return $this->pg->refundState($p['r'],$p['key']); } catch (\RuntimeException) { return null; } };
        $st=$call?null:$look();
        if ($st===null && !$call) return;
        if ($st!=='done') {
            try { $ok=$this->pg->cancel($p['r'],$p['amount'],$p['key']); } catch (\RuntimeException) { $ok=null; }
            $st=$ok===true?'done':$look(); // 거절·'처리 중'·오류는 조회로 확인한다
            if ($st==='none' && $ok!==false) $st=null; // 시간 초과·오류 뒤의 '없음'은 아직 처리 중일 수 있다: 결제사가 분명히 거절했을 때만 닫는다
        }
        if ($st===null) return; // 모름: 열어 두고 sweep이 같은 번호로 다시 묻는다
        $this->db->tx(function()use($id,$p,$st,$actor){
            $r=$this->row($id,null);
            if (($this->pendingRefund($id)['key']??'')!==$p['key']) return; // 다른 요청이 이미 닫았다
            if ($st==='done') { $this->event($id,'refund_done',$p['amount'],$actor,$p['key']); $this->refundedNow[$id]=$p['amount']; return; }
            $this->undo($r,$p); $this->event($id,'refund_fail',0,$actor,$p['key']);
        });
    }
    private function apply(array &$r,int $delta,string $actor,string $reason,string $tag=''): void
    {
        $r['refunded']-=$delta;
        if ($delta<0) $this->state($r,$r['refunded']===$r['amount']?'refunded':'part',-$delta,$actor,$reason);
        else { $this->db->run('UPDATE kg_pay_orders SET state=? WHERE id=?',[$r['refunded']>0?'part':'paid',$r['id']]); $r['state']=$r['refunded']>0?'part':'paid'; }
        $this->db->run('UPDATE kg_pay_orders SET refunded=? WHERE id=?',[$r['refunded'],$r['id']]);
        if ($delta<0 || $r['kind']!=='membership') $this->effect($r,$delta,$tag);
    }
    /** 이용권은 되돌릴 때 원래 기간이 필요하다 */
    private function snap(array $r): ?array
    {
        if ($r['kind']!=='membership') return null;
        $lot=$this->db->one('SELECT remaining,ends FROM kg_charged WHERE order_id=?',[$r['id']]);
        return $lot ? ['ends'=>(int)$lot['ends'],'until'=>(int)($this->db->one('SELECT until_ms FROM kg_members WHERE uid=?',[$r['uid']])['until_ms']??0)] : null;
    }
    /** 결제사가 돌려주지 않은 것이 확인됨: 먼저 뺀 장부를 되돌린다 */
    private function undo(array $r,array $p): void
    {
        $this->apply($r,$p['amount'],'','refund_failed','|undo|'.$p['key']);
        if ($r['kind']==='membership' && $p['snap']) {
            $this->db->run('UPDATE kg_charged SET remaining=remaining+?,ends=? WHERE order_id=?',[$p['amount'],$p['snap']['ends'],$r['id']]);
            $this->db->run('UPDATE kg_members SET until_ms=GREATEST(COALESCE(until_ms,0),?) WHERE uid=?',[$p['snap']['until'],$r['uid']]);
        }
    }
    /** 서버가 꺼지거나 답을 몰라 남은 돌려주기를 잇는다(조회 먼저) */
    /** 이용권 환불을 확인하는 동안 새 이용권은 만들지도 승인하지도 않는다(기간이 겹치지 않게) */
    /** 한 회원의 이용권 결제 줄을 모두 잠근다: 승인과 환불이 동시에 시작하지 못한다. 겹치면 tx가 다시 한다 */
    private function lockMemberships(string $uid): array
    {
        return array_column($this->db->all("SELECT state FROM kg_pay_orders WHERE uid=? AND kind='membership' FOR UPDATE",[$uid]),'state');
    }
    private function membershipRefundOpen(string $uid): bool
    {
        foreach ($this->openAsks(500) as $oid) if ($this->db->one("SELECT 1 x FROM kg_pay_orders WHERE id=? AND uid=? AND kind='membership'",[$oid,$uid])) return true;
        return false;
    }
    /** 끝나지 않은 돌려주기(refund_ask에 같은 번호의 refund_done·refund_fail이 없는 것)가 있는 결제. 기한 없이 */
    private function openAsks(int $limit): array
    {
        return array_column($this->db->all("SELECT DISTINCT a.order_id FROM kg_pay_events a WHERE a.what='refund_ask' AND a.at_ms<?
            AND NOT EXISTS (SELECT 1 FROM kg_pay_events b WHERE b.order_id=a.order_id AND b.what IN ('refund_done','refund_fail') AND b.reason=SUBSTRING_INDEX(a.reason,'|',1))
            ORDER BY a.order_id LIMIT ".max(1,$limit),[$this->db->nowMs()]),'order_id');
    }
    /** 서버가 꺼지거나 답을 몰라 남은 돌려주기를 잇는다(조회 먼저). 한 건이 실패해도 다음 건으로 */
    private function resumeRefunds(float $until): int
    {
        $n=0; $old=$this->db->nowMs()-60_000;
        foreach ($this->openAsks(200) as $id) {
            if (microtime(true)>$until) break;
            if ((int)($this->db->one('SELECT GET_LOCK(?,0) g',['kg-refund-'.$id])['g']??0)!==1) continue;
            try {
                $open=$this->pendingRefund($id);
                $at=(int)($this->db->one("SELECT MAX(at_ms) t FROM kg_pay_events WHERE order_id=? AND what='refund_ask'",[$id])['t']??0);
                if ($open && $at<$old) { $this->askRefund($id,['r'=>$this->db->one('SELECT * FROM kg_pay_orders WHERE id=?',[$id])]+$open,'sweep',false); $n++; }
            } catch (\Throwable $e) { error_log('[kg-api] refund resume '.$id.' '.get_class($e)); }
            finally { $this->db->one('SELECT RELEASE_LOCK(?) r',['kg-refund-'.$id]); }
        }
        return $n;
    }
    /** 총관리자가 결제사 화면을 확인한 뒤 끝나지 않은 돌려주기를 닫는다. 이유와 누가 했는지 남긴다 */
    /** App이 거래 밖에서 resolveRefund를 먼저 부른 결과(주소의 답) */
    private array $resolved = [];
    public function resolved(string $id): array { return $this->resolved[$id] ?? throw new ApiError(409,'NOT_OPEN','끝나지 않은 돌려주기가 없어요'); }
    /** 거래 밖에서 부른다(App 훅): 잠금 안에서 결제사 조회와 저장을 끝낸다 */
    public function resolveRefund(string $uid,string $id,array $b): array
    {
        $me=$this->mall->admin($uid,true);
        $done=$b['result']??''; $why=$b['reason']??'';
        $this->require(in_array($done,['done','none'],true) && is_string($why) && trim($why)!=='' && mb_strlen($why)<=150);
        if ((int)($this->db->one('SELECT GET_LOCK(?,5) g',['kg-refund-'.$id])['g']??0)!==1) throw new ApiError(409,'BUSY','다른 요청이 확인하고 있어요. 잠시 뒤 다시 해 주세요');
        try {
            $open=$this->pendingRefund($id); if (!$open) throw new ApiError(409,'NOT_OPEN','끝나지 않은 돌려주기가 없어요');
            if ($done==='none') { // 결제사가 돌려줬다고 하면 '안 돌려줌'으로 닫지 않는다. 부탁한 지 하루가 지나야 닫는다
                $at=(int)($this->db->one("SELECT MAX(at_ms) t FROM kg_pay_events WHERE order_id=? AND what='refund_ask' AND reason LIKE ?",[$id,$open['key'].'|%'])['t']??0);
                if ($at>$this->db->nowMs()-86_400_000) throw new ApiError(409,'TOO_SOON','부탁한 지 하루가 지나야 "안 돌려줌"으로 닫을 수 있어요');
            }
            $r0=$this->db->one('SELECT * FROM kg_pay_orders WHERE id=?',[$id]);
            try { $st=$this->pg->refundState($r0,$open['key']); } catch (\RuntimeException) { $st=null; }
            if ($done==='none' && $st==='done') throw new ApiError(409,'PG_DONE','결제사는 돌려줬다고 해요. "돌려줌"으로 닫아 주세요');
            if ($done==='done' && $st!=='done' && ($b['sure']??false)!==true) throw new ApiError(409,$st==='none'?'PG_NONE':'PG_UNKNOWN',$st==='none'?'결제사에는 돌려준 기록이 없어요. 결제사 화면을 다시 확인해 주세요':'결제사가 답하지 않아 확인하지 못했어요. 결제사 화면을 다시 확인해 주세요');
            return $this->resolved[$id]=$this->db->tx(function()use($id,$done,$why,$me,$uid,$st){
                $r=$this->row($id,null);
                $open=$this->pendingRefund($id);
                if (!$open) throw new ApiError(409,'NOT_OPEN','끝나지 않은 돌려주기가 없어요');
                $this->event($id,'refund_manual',0,$uid,mb_substr($open['key'].'|'.$done.'|pg='.($st??'unknown').($done==='done' && $st!=='done'?',sure':'').'|'.$me.'|'.$why,0,200)); // 결제사 답과 다시 확인하고 닫았는지도 남긴다. reason은 200자까지
                if ($done==='done') $this->event($id,'refund_done',$open['amount'],$uid,$open['key']);
                else { $this->undo($r,$open); $this->event($id,'refund_fail',0,$uid,$open['key']); }
                return $this->view($this->row($id,null));
            });
        } finally { $this->db->one('SELECT RELEASE_LOCK(?) r',['kg-refund-'.$id]); }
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
            if ($r['kind']==='membership') $this->lockMemberships($uid);
            if ($r['kind']==='membership' && $this->membershipRefundOpen($uid)) throw new ApiError(409,'REFUND_PENDING','이용권 환불을 확인하고 있어요. 끝난 뒤 다시 결제해 주세요');
            try { if ($this->amount($r['uid'],$r['kind'],$r['ref'],$r['amount'],true)!==$r['amount']) return null; } catch (ApiError) { return null; }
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
        return ['checked'=>$n,'retried'=>$m,'refunds'=>$this->resumeRefunds($until)];
    }
    /** 총관리자 화면: 하루 넘게 확인 중인 결제, 돌려주기가 끝나지 않은 결제 */
    public function problems(string $uid): array
    {
        $this->mall->admin($uid,true);
        $stuck=$this->db->all("SELECT * FROM kg_pay_orders WHERE state='checking' AND created_ms<? ORDER BY created_ms LIMIT 100",[$this->db->nowMs()-86_400_000]);
        $asks=$this->openAsks(200);
        $asking=$asks?$this->db->all('SELECT * FROM kg_pay_orders WHERE id IN ('.implode(',',array_fill(0,count($asks),'?')).')',array_values($asks)):[];
        return ['stuck'=>array_map($this->view(...),$stuck),'refunding'=>array_map($this->view(...),array_slice($this->pending(),0,100)),'refundAsking'=>array_map($this->view(...),$asking)];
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
        return ['on'=>$on,'price'=>$price=(int)$this->cfg->get('member.price'),'points'=>$price,'active'=>$until>$this->db->nowMs(),'until'=>$until,'status'=>MemberCare::status($row,$this->db->nowMs()),'payPermille'=>['normal'=>100,'member'=>(int)$this->cfg->get('member.winPermille')]];
    }
    private function event(string $id,string $what,int $amount,string $actor='',string $reason=''): void
    {
        $this->db->run('INSERT INTO kg_pay_events(order_id,what,amount,at_ms,actor,reason) VALUES(?,?,?,?,?,?)',
            [$id,$what,$amount,$this->db->nowMs(),$actor,$reason]);
    }
    // 금액은 잠근 원 주문에서 확인한다.
    /** $made: 이미 만든 결제를 확인한다. 이용권은 만든 뒤 관리자가 값을 바꿔도 만들 때 값으로 끝낸다 */
    private function amount(string $uid,string $kind,string $ref,mixed $amount,bool $made=false): int
    {
        if ($kind==='membership') {
            $this->require($ref==='' && $this->membership($uid)['on']);
            return $made ? (int)$amount : (int)$this->cfg->get('member.price');
        }
        if ($kind==='adcharge') {
            if (!$this->db->one("SELECT id FROM kg_mall_shops WHERE id=? AND owner_id=? AND status='APPROVED' FOR UPDATE",[$ref,$uid])) throw ApiError::notFound();
            $this->require(is_int($amount) && $amount>0 && $amount<=100000000);
            return $amount;
        }
        if ($kind==='mall') {
            $r=$this->db->one("SELECT * FROM kg_mall_orders WHERE id=? AND user_id=? FOR UPDATE",[$ref,$uid]);
            if (!$r) throw ApiError::notFound();
            $this->require(in_array($r['status'],['placed','accepted','ready'],true) && !$r['pay_state'] && !isset($r['gift_id'])); // 선물은 받는 사람이 내지 않는다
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
        if ($kind==='membership' && $this->membershipRefundOpen($uid)) throw new ApiError(409,'REFUND_PENDING','이용권 환불을 확인하고 있어요. 끝난 뒤 다시 결제해 주세요');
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
    private function effect(array $r,int $delta,string $tag=''): void
    {
        $ref=$r['ref'];$id=$r['id'];
        if ($r['kind']==='membership') { Membership::apply($this->db,$r,$delta); return; }
        if ($r['kind']==='adcharge') {
            $this->db->run('SELECT id FROM kg_mall_shops WHERE id=? FOR UPDATE',[$ref]);
            $balance=$this->db->one('SELECT COALESCE(SUM(delta),0) n FROM kg_ad_ledger WHERE store_id=?',[$ref])['n'];
            $this->require($balance+$delta>=0);
            $this->db->run('INSERT INTO kg_ad_ledger(store_id,delta,kind,ref) VALUES(?,?,?,?)',
                [$ref,$delta,$delta>0?'DEPOSIT':'ADJUST',substr(hash('sha256',"pay:$id:".$r['refunded'].$tag),0,40)]); // 환불·되돌림은 번호를 붙여 처음 충전과 겹치지 않게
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
        try { $ok=$ok && $this->amount($r['uid'],$r['kind'],$r['ref'],$r['amount'],true)===$r['amount']; }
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
                    if ($open=$this->pendingRefund($id)) throw new ApiError(409,'REFUND_PENDING',number_format($open['amount']).'원 돌려주기를 결제사에 확인하고 있어요. 잠시 뒤 다시 확인해 주세요');
                    throw new ApiError(502,'REFUND_FAILED','결제사가 돌려주기를 받지 않았어요. 장부는 그대로예요. 다시 해 주세요');
                }
                $r=$this->row($id,null);
                return $this->view($r)+['refundedNow'=>$this->refundedNow[$id]]; // 실제로 돌려준 금액(앞서 끝나지 않은 것을 이어 마쳤으면 그 금액)
            }
        }
        return $this->view($r);
    }
}
