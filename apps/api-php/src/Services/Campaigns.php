<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\{Db,Ledger,Config};
use Kkb\Http\ApiError;

final class Campaigns
{
    public function __construct(private Db $db,private Config $cfg,private Mall $mall,private Ads $ads) {}

    public function reward(string $uid,array $body,bool $confirm): array
    {
        $id=$body['id']??null;
        if (!is_string($id) || !in_array($id,array_column($this->ads->list()['ads'],'id'),true)) throw ApiError::notFound();
        $now=$this->db->nowMs(); $day=Db::kstDay($now);
        $args=[$uid,$day,hash('sha256',$id)];
        $view=$this->db->one('SELECT * FROM kg_ad_views WHERE uid=? AND day_kst=? AND ad=? FOR UPDATE',$args);
        if (!$confirm) {
            if (!$view) $this->db->run('INSERT INTO kg_ad_views(uid,day_kst,ad,started) VALUES(?,?,?,?)',[...$args,$now]);
            return ['startedAt'=>$view['started']??$now];
        }
        $row=$this->db->one('SELECT COUNT(confirmed) n,MAX(confirmed) recent FROM kg_ad_views WHERE uid=? AND day_kst=?',[$uid,$day]);
        $policy=$this->cfg->get('features.designadmin')?(new DesignAdmin($this->db))->policy():['dailyLimit'=>10,'points'=>10];
        $left=max(0,$policy['dailyLimit']-$row['n']);
        if(!$policy['points']) return ['awarded'=>0,'left'=>0];
        if (!$left || isset($view['confirmed'])) return ['awarded'=>0,'left'=>$left];
        if (!$view || $now-$view['started']<5000 || $now-$row['recent']<5000)
            throw new ApiError(429,'AD_WAIT','5초 이상 확인해 주세요.');
        $awarded=(new Ledger($this->db,$this->cfg))->credit($uid,$policy['points'],'광고 확인',"ad:$day:".$args[2],$now);
        if ($awarded>0) {
            $this->db->run('UPDATE kg_ad_views SET confirmed=?,awarded=? WHERE uid=? AND day_kst=? AND ad=?',[$now,$awarded,...$args]);
            --$left;
        }
        return compact('awarded','left');
    }

    private function enabled(): void
    {
        if (!$this->cfg->get('features.adcpc')) throw ApiError::notFound();
    }
    public function mine(string $uid,?array $body=null): array
    {
        $this->enabled();
        $shop=$this->db->one("SELECT id FROM kg_mall_shops WHERE owner_id=? AND status='APPROVED'",[$uid])['id']??throw ApiError::notFound();
        return $this->save($shop,$body);
    }
    public function manage(string $uid,?array $body=null,?string $id=null,?string $action=null):array
    {
        $this->enabled();
        if(!$this->cfg->get('features.designadmin')) throw ApiError::notFound();
        $this->mall->admin($uid,true);
        if($body!==null){
            $shop=$body['shop']??null;
            if(!is_string($shop)||!$this->db->one("SELECT id FROM kg_mall_shops WHERE id=? AND status='APPROVED' FOR UPDATE",[$shop])) throw ApiError::notFound();
            return $this->save($shop,$body);
        }
        if($id!==null){
            if(!$this->db->one('SELECT id FROM kg_campaigns WHERE id=? FOR UPDATE',[$id])) throw ApiError::notFound();
            $this->db->run('UPDATE kg_campaigns SET state=? WHERE id=?',[$action==='enable'?'active':'paused',$id]);
        }
        return $this->listing(null,true);
    }
    private function save(string $shop,?array $body):array
    {
        if ($body!==null) {
            $title=$body['title']??null;$url=$body['url']??null;$words=$body['keywords']??null;
            $cpc=$body['cpc']??null;$limit=$body['dailyLimit']??null;
            if (!is_string($title)||!trim($title)||mb_strlen($title)>40||!is_string($url)||strlen($url)>240
                || !preg_match('~^#/[a-zA-Z0-9_-][a-zA-Z0-9_/?=&-]*$~D',$url)
                || !is_array($words)||!array_is_list($words)||!count($words)||count($words)>10
                || !is_int($cpc)||$cpc<1||!is_int($limit)||$limit<$cpc||$limit>100000000)
                throw ApiError::badRequest('CAMPAIGN','광고 정보를 확인하세요.');
            foreach ($words as $word) if (!is_string($word)||!trim($word)||mb_strlen($word)>30) throw ApiError::badRequest('KEYWORD','검색어를 확인하세요.');
            $this->db->run('INSERT INTO kg_campaigns(id,shop,title,url,keywords,cpc,daily_limit) VALUES(?,?,?,?,?,?,?)',
                [bin2hex(random_bytes(16)),$shop,$title,$url,json_encode(array_map('trim',$words),JSON_UNESCAPED_UNICODE),$cpc,$limit]);
        }
        return $this->listing($shop);
    }
    private function listing(?string $shop,bool $all=false): array
    {
        $rows=$this->db->all('SELECT id,shop,title,url,keywords,cpc,daily_limit dailyLimit,state FROM kg_campaigns WHERE '.($shop?'shop=?':($all?'1=1':"state='pending'")),$shop?[$shop]:[]);
        foreach ($rows as &$r) $r['keywords']=json_decode($r['keywords'],true);
        return ['campaigns'=>$rows];
    }
    public function review(string $uid,?string $id=null): array
    {
        $this->enabled();$this->mall->admin($uid);
        if ($id && !$this->db->run("UPDATE kg_campaigns SET state='active' WHERE id=? AND state='pending'",[$id])->rowCount()) throw ApiError::notFound();
        return $this->listing(null);
    }
    public function pause(string $uid,string $id): array
    {
        $this->enabled();
        if (!$this->db->run("UPDATE kg_campaigns c JOIN kg_mall_shops s ON s.id=c.shop SET c.state='paused' WHERE c.id=? AND s.owner_id=?",[$id,$uid])->rowCount()) throw ApiError::notFound();
        return ['state'=>'paused'];
    }
    private function funded(array $r,string $day): bool
    {
        $balance=$this->db->one('SELECT SUM(delta) n FROM kg_ad_ledger WHERE store_id=?',[$r['shop']])['n']??0;
        $used=$this->db->one('SELECT SUM(cost) n FROM kg_clicks WHERE campaign=? AND day_kst=?',[$r['id'],$day])['n']??0;
        return $balance>=$r['cpc'] && $used+$r['cpc']<=$r['daily_limit'];
    }
    public function search(mixed $query): array
    {
        $this->enabled();
        $ads=[];$day=Db::kstDay($this->db->nowMs());
        if (is_string($query) && trim($query)!=='' && mb_strlen($query)<=30) {
            $rows=$this->db->run("SELECT c.* FROM kg_campaigns c JOIN kg_mall_shops s ON s.id=c.shop WHERE c.state='active' AND s.status='APPROVED' AND LOCATE(?,c.keywords)>0",[trim($query)]);
            while (count($ads)<2 && $r=$rows->fetch()) {
                if (!in_array(mb_strtolower(trim($query)),array_map('mb_strtolower',json_decode($r['keywords'],true)),true) || !$this->funded($r,$day)) continue;
                $ads[]=['id'=>$r['id'],'label'=>'광고','title'=>$r['title'],'url'=>$r['url']];
            }
        }
        return compact('ads');
    }
    public function click(string $uid,array $b): array
    {
        $this->enabled();
        $id=$b['id']??null;
        if (!is_string($id)) throw ApiError::notFound();
        $r=$this->db->one("SELECT * FROM kg_campaigns WHERE id=? AND state='active' FOR UPDATE",[$id])??throw ApiError::notFound();
        $s=$this->db->one("SELECT owner_id FROM kg_mall_shops WHERE id=? AND status='APPROVED' FOR UPDATE",[$r['shop']]);
        $day=Db::kstDay($this->db->nowMs());
        if (!$s || $s['owner_id']===$uid || !$this->funded($r,$day) ||
            $this->db->one('SELECT 1 FROM kg_clicks WHERE campaign=? AND day_kst=? AND uid=?',[$id,$day,$uid])) return ['charged'=>0];
        $this->db->run('INSERT INTO kg_clicks(campaign,day_kst,uid,cost) VALUES(?,?,?,?)',[$id,$day,$uid,$r['cpc']]);
        $ref='cpc-'.substr(hash('sha256',"$id:$uid:$day"),0,36);
        $this->db->run("INSERT INTO kg_ad_ledger(store_id,delta,kind,ref) VALUES(?,?,'SPEND',?)",[$r['shop'],-$r['cpc'],$ref]);
        return ['charged'=>$r['cpc']];
    }
}
