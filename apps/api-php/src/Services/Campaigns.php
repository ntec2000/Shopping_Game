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
        $line=is_string($id) && LineAds::isLine($id);
        if (!is_string($id) || !in_array($id,$line?array_column((new LineAds($this->db,$this->cfg))->live()['ads'],'id'):array_column($this->ads->list()['ads'],'id'),true)) throw ApiError::notFound();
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
        $wait=$line?LineAds::WAIT_MS:5000; // 메시지 아래 광고줄은 10초
        if (!$view || $now-$view['started']<$wait || $now-$row['recent']<5000)
            throw new ApiError(429,'AD_WAIT',$line?'10초 동안 광고를 봐 주세요.':'5초 이상 확인해 주세요.');
        $awarded=(new Ledger($this->db,$this->cfg))->credit($uid,$policy['points'],'광고 확인',"ad:$day:".$args[2],$now);
        if ($awarded>0) {
            $this->db->run('UPDATE kg_ad_views SET confirmed=?,awarded=? WHERE uid=? AND day_kst=? AND ad=?',[$now,$awarded,...$args]);
            --$left;
        }
        return compact('awarded','left');
    }

    /** adcpc: 검색 광고 클릭 과금·광고비. chatads: 돈이 오가지 않는 키워드 신청·승인·대화 광고만 (기본 꺼짐) */
    private function enabled(bool $chat = false): void
    {
        if (!$this->cfg->get('features.adcpc') && !($chat && $this->cfg->get('features.chatads'))) throw ApiError::notFound();
    }
    public function mine(string $uid,?array $body=null): array
    {
        $this->enabled(true);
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
            if (self::sensitive($title.' '.implode(' ',$words))) throw ApiError::badRequest('SENSITIVE','광고할 수 없는 말이 들어 있어요. 도박, 대출, 성인, 약물 같은 말은 쓸 수 없어요.');
            $this->db->run('INSERT INTO kg_campaigns(id,shop,title,url,keywords,cpc,daily_limit) VALUES(?,?,?,?,?,?,?)',
                [bin2hex(random_bytes(16)),$shop,$title,$url,json_encode(array_map('trim',$words),JSON_UNESCAPED_UNICODE),$cpc,$limit]);
        }
        return $this->listing($shop);
    }
    /** 광고로 쓸 수 없는 말(대화 속 광고와 검색 광고 모두). 띄어쓰기를 빼고 본다 */
    private const SENSITIVE=['도박','카지노','까지노','바카라','토토','파워볼','슬롯','배팅','베팅','대출','사채','급전','대부','코인리딩','리딩방','주식리딩','성인용품','성인영상','성인사이트','성인방송','성인만화','성인물','야동','조건만남','마약','대마','필로폰','비아그라','시알리스','처방전없','담배','전자담배','술','주류','총기','불법','자살','다이어트약','환전','상품권매입','카드깡'];
    /** 금지어 안에 든 보통 낱말: 먼저 지우고 본다('미술'의 술, '대부분'의 대부) */
    private const ALLOW=['미술','기술','예술','수술','마술','학술','무술','술래','상술','전술','화술','요술','검술','의술','저술','서술','논술','진술','시술','입술','대부분','대부도','대마도','토토로'];
    private const SENSITIVE_EN=['casino','gambl','betting','baccarat','slot','loan','porn','xxx','viagra','cialis','weed','cannabis','marijuana','escort'];
    public static function sensitive(string $text): bool
    {
        $t=preg_replace('/[^\p{L}\p{N}]+/u','',mb_strtolower(mb_convert_kana($text,'a')))??''; // 전각 글자를 반각으로, 띄어쓰기·점·기호로 쪼갠 말('카.지.노')도 잡는다
        if (preg_match('/19금|19세/u',$t)) return true; // 18금은 금 순도(목걸이)라 막지 않는다
        foreach ([$t, preg_replace('/\p{N}+/u','',$t)??''] as $v) { // 숫자를 끼운 말('카1지1노')도 본다
            $v=str_replace(self::ALLOW,'',$v);
            foreach ([...self::SENSITIVE,...self::SENSITIVE_EN] as $w) if (str_contains($v,$w)) return true;
        }
        return false;
    }
    /** 승인된 광고를 대화 속 광고 목록에 넣는다: 가게 화면으로만 간다(밖으로 가는 주소는 쓰지 않음) */
    public static function chatAds(Db $db, array $pairs = []): array
    {
        $out=[];
        foreach ($db->all("SELECT c.id,c.shop,c.title,c.keywords FROM kg_campaigns c JOIN kg_mall_shops s ON s.id=c.shop WHERE c.state='active' AND s.status='APPROVED' ORDER BY c.id LIMIT 500") as $r) {
            $words=json_decode($r['keywords'],true);
            if (!is_array($words)||self::sensitive($r['title'].' '.implode(' ',array_filter($words,'is_string')))||!preg_match('/^[a-z0-9]{1,40}$/D',$r['shop'])) continue;
            $out[]=['id'=>'c-'.substr($r['id'],0,30),'kind'=>'ad','topic'=>'shop','words'=>$words,'title'=>$r['title'],'route'=>'#/mall?shop='.$r['shop'],'weight'=>1]+(isset($pairs[$r['id']])?['pair'=>$pairs[$r['id']][0].':'.$pairs[$r['id']][1]]:[]);
        }
        return $out;
    }
    private function listing(?string $shop,bool $all=false): array
    {
        $rows=$this->db->all('SELECT id,shop,title,url,keywords,cpc,daily_limit dailyLimit,state FROM kg_campaigns WHERE '.($shop?'shop=?':($all?'1=1':"state='pending'")),$shop?[$shop]:[]);
        foreach ($rows as &$r) $r['keywords']=json_decode($r['keywords'],true);
        return ['campaigns'=>$rows];
    }
    public function review(string $uid,?string $id=null,bool $ok=true): array
    {
        $this->enabled(true);$this->mall->admin($uid);
        if ($id && !$this->db->run('UPDATE kg_campaigns SET state=? WHERE id=? AND state=\'pending\'',[$ok?'active':'rejected',$id])->rowCount()) throw ApiError::notFound();
        return $this->listing(null);
    }
    /** 내 광고 보고서: 최근 days일 광고별·날짜별 클릭 수와 쓴 광고비 */
    public function report(string $uid,mixed $days): array
    {
        $this->enabled(true);
        $shop=$this->db->one("SELECT id FROM kg_mall_shops WHERE owner_id=? AND status='APPROVED'",[$uid])['id']??throw ApiError::notFound();
        $n=is_string($days)&&ctype_digit($days)?max(1,min(90,(int)$days)):30; $from=Db::kstDay($this->db->nowMs()-($n-1)*86400000);
        $rows=$this->db->all('SELECT c.id campaign,c.title,k.day_kst day,COUNT(*) clicks,SUM(k.cost) cost FROM kg_clicks k JOIN kg_campaigns c ON c.id=k.campaign COLLATE utf8mb4_unicode_ci WHERE c.shop=? AND k.day_kst>=? GROUP BY c.id,c.title,k.day_kst ORDER BY k.day_kst DESC,c.title',[$shop,$from]);
        return ['from'=>$from,'rows'=>array_map(fn($r)=>['campaign'=>$r['campaign'],'title'=>$r['title'],'day'=>$r['day'],'clicks'=>(int)$r['clicks'],'cost'=>(int)$r['cost']],$rows)];
    }
    /** 관리자 정산표: 한 달 동안 가게별 클릭·쓴 광고비·충전. 셈만 보여 주고 청구·지급은 하지 않는다 */
    public function sheet(string $uid,mixed $month): array
    {
        $this->enabled(true);$this->mall->admin($uid);
        if(!is_string($month)||!preg_match('/^(20\d{2})-(0[1-9]|1[0-2])$/D',$month)) throw ApiError::badRequest('BAD_MONTH','달을 YYYY-MM으로 적어 주세요');
        $from="$month-01"; $to=date('Y-m-d',strtotime("$from +1 month"));
        $rows=$this->db->all("SELECT s.id shop,JSON_UNQUOTE(JSON_EXTRACT(s.data,'$.name')) name,COUNT(k.uid) clicks,COALESCE(SUM(k.cost),0) cost FROM kg_clicks k JOIN kg_campaigns c ON c.id=k.campaign COLLATE utf8mb4_unicode_ci JOIN kg_mall_shops s ON s.id=c.shop WHERE k.day_kst>=? AND k.day_kst<? GROUP BY s.id,name ORDER BY cost DESC",[$from,$to]);
        $dep=[]; foreach($this->db->all("SELECT store_id,SUM(delta) n FROM kg_ad_ledger WHERE kind='DEPOSIT' AND created_at>=? AND created_at<? GROUP BY store_id",[$from,$to]) as $d) $dep[$d['store_id']]=(int)$d['n'];
        $out=array_map(fn($r)=>['shop'=>$r['shop'],'name'=>(string)$r['name'],'clicks'=>(int)$r['clicks'],'cost'=>(int)$r['cost'],'deposit'=>$dep[$r['shop']]??0],$rows);
        return ['month'=>$month,'rows'=>$out,'total'=>['clicks'=>array_sum(array_column($out,'clicks')),'cost'=>array_sum(array_column($out,'cost'))],'note'=>'셈만 보여 줘요. 이 표로 돈을 청구하거나 보내지 않아요.'];
    }
    public function pause(string $uid,string $id): array
    {
        $this->enabled(true);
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
