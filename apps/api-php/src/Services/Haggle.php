<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

final class Haggle
{
    // 모집 중에는 범위 확장만 유료이고 한 사람당 한 번이다.
    private function settleEnrollment(int $through): void
    {
        $pending=$this->db->all("SELECT id,entries,min_players FROM kg_haggle WHERE enrollment='pending' AND id<=? ORDER BY id FOR UPDATE",[$through]);
        foreach ($pending as $r) {
            $entries=json_decode($r['entries'],true,16,JSON_THROW_ON_ERROR);
            $people=array_filter($entries,fn($k)=>!str_starts_with((string)$k,'bot'),ARRAY_FILTER_USE_KEY);
            $cancel=count($people)<$r['min_players'];
            if ($cancel) {
                $day=Db::kstDay($r['id']*300000);
                foreach ($people as $user=>$entry) if ($entry['wide']) {
                    $this->db->run("UPDATE kg_daily_reward_counters SET value=value-1 WHERE user_id=? AND kst_date=? AND counter='hg_used' AND value>0",[$user,$day]);
                }
            }
            $this->db->run('UPDATE kg_haggle SET enrollment=? WHERE id=?',[$cancel?'cancelled':'started',$r['id']]);
        }
    }
    private const ITEMS = [
        ['한우 불고기 600g','🥩',36000], ['제철 과일 바구니','🧺',28000],
        ['수제 케이크 1호','🎂',32000], ['프리미엄 커피 원두 1kg','☕',30000]
    ];

    public function __construct(private Db $db, private Config $cfg, private Ledger $ledger, private ?\Closure $clock=null) {}

    private function start(int $id,int $start,int $floor): void
    {
        $prices = [$start];
        for ($i=1; $i<=79 && end($prices)>$floor; $i++) {
            $prices[] = max($floor,intdiv(end($prices)*(1000-random_int(5,30)),100000)*100);
        }
        $entries = [];
        for ($i=1; $i<=(int)$this->cfg->get('haggle.bots'); $i++) {
            $entries["bot$i"] = ['nick'=>"테스트$i",'at'=>$id*300000+random_int(0,59999),
                'target'=>random_int(intdiv($floor,100),intdiv($start,100)-1)*100,'wide'=>false,'out'=>false,'changed'=>false];
        }
        $this->db->run("INSERT IGNORE INTO kg_haggle(id,prices,entries,min_players,enrollment) VALUES(?,?,?,?,'pending')",[$id,json_encode($prices),json_encode($entries),max(1,(int)$this->cfg->get('haggle.minPlayers'))]);
    }

    // Resolve only new ticks under the round lock. Editing an aim never rewrites an earlier result.
    private static function resolve(array &$entries,int $price,int $time): ?string
    {
        $winner = null;
        $best = null;
        foreach ($entries as $key=>&$e) {
            if ($e['out'] || $e['at']>$time) continue;
            $delta = $price-$e['target'];
            $t = intdiv($e['target']*($e['wide']?20:5),1000);
            $rank = [abs($delta),$e['at']];
            if (abs($delta)<=$t && ($best===null || $rank<$best)) {
                $winner = $key;
                $best = $rank;
            }
        }
        unset($e);
        if (!$winner) foreach ($entries as &$e) {
            if ($e['at']<=$time && $price<$e['target']-intdiv($e['target']*($e['wide']?20:5),1000)) $e['out']=true;
        }
        return $winner;
    }

    public function state(string $uid,string $action='state',array $body=[]): array
    {
        return $this->db->tx(function () use ($uid,$action,$body) {
            $now = $this->clock ? ($this->clock)() : $this->db->nowMs();
            $id = intdiv($now,300000);
            $starts = $id*300000;
            $drop = $starts+60000;
            [$name,$emoji,$start] = self::ITEMS[$id%4];
            $floor = intdiv($start*3,1000)*100;
            if (!$this->db->one('SELECT id FROM kg_haggle WHERE id=?',[$id])) $this->start($id,$start,$floor);
            $this->settleEnrollment($now >= $drop ? $id : $id-1);
            $row = $this->db->one('SELECT * FROM kg_haggle WHERE id=? FOR UPDATE',[$id]);
            $prices = json_decode($row['prices'],true);
            $entries = json_decode($row['entries'],true);
            $winner = $row['winner'];
            $tick = (int)$row['tick'];
            $until = min(count($prices)-1,intdiv($now-$drop,3000));
            // Only real accounts enrolled before the first price drop count.
            $real=count(array_filter(array_keys($entries),fn($key)=>!str_starts_with((string)$key,'bot')));
            $cancelled=$row['enrollment']==='cancelled' || ($row['enrollment']==='legacy' && $now >= $drop && $real < $row['min_players'] && $tick===0 && !$winner);
            while (!$cancelled && !$winner && $tick<$until) {
                $tick++;
                $winner = self::resolve($entries,$prices[$tick],$drop+$tick*3000);
            }
            $price = $prices[$tick];
            $phase = $cancelled || $winner || $tick>=79 || $price<=$floor ? 'done' : ($now<$drop?'aim':'drop');
            $day = Db::kstDay($now);
            $left = max(0,3-$this->ledger->counter($uid,$day,'hg_used'));
            $me = $entries[$uid]??null;
            if ($action!=='state') {
                if ($phase==='done') throw ApiError::badRequest('HG_DONE','이번 회차는 끝났어요');
                $pay = $action==='wide' || ($me && $phase==='drop');
                if ($action==='wide') {
                    if (!$me) throw ApiError::badRequest('HG_JOIN','먼저 목표가를 정해요');
                    if ($me['wide']) throw ApiError::badRequest('HG_USED','이미 범위를 넓혔어요');
                    $me['wide']=true;
                } else {
                    $target = is_int($body['target']??null) ? intdiv($body['target'],100)*100 : 0;
                    if ($target<$floor || $target>=$start) throw ApiError::badRequest('HG_RANGE','목표가 범위를 확인해 주세요');
                    if ($pay && $me['changed']) throw ApiError::badRequest('HG_CHANGED','목표 바꾸기는 한 번만 돼요');
                    if ($pay && !$left) throw ApiError::badRequest('HG_NO_ITEM','오늘 아이템을 다 썼어요');
                    if ($phase==='drop' && $target>=$price) throw ApiError::badRequest('HG_LOW','지금 가격보다 낮게 정해요');
                    $nick = $this->db->one('SELECT nickname FROM kg_reward_wallets WHERE user_id=?',[$uid])['nickname']??'회원';
                    $me = ['nick'=>$nick,'at'=>$pay?$now:($me['at']??$now),'target'=>$target,'wide'=>$me['wide']??false,'out'=>false,'changed'=>$pay];
                }
                if ($pay) {
                    if (!$left) throw ApiError::badRequest('HG_NO_ITEM','오늘 아이템을 다 썼어요');
                    $this->ledger->bump($uid,$day,'hg_used');
                    $left--;
                }
                $entries[$uid]=$me;
            }
            if ($tick!==(int)$row['tick'] || $action!=='state')
                $this->db->run('UPDATE kg_haggle SET entries=?,tick=?,winner=? WHERE id=?',[json_encode($entries),$tick,$winner,$id]);
            $history=[];
            for ($i=0;$i<=$tick;$i++) $history[]=[$drop+$i*3000,$prices[$i]];
            $players = array_filter($entries,fn($e,$key)=>!str_starts_with((string)$key,'bot') && $e['at']<=$now,ARRAY_FILTER_USE_BOTH);
            $changed = $me['changed']??false;
            if ($me) { unset($me['changed']); $me['me']=true; }
            return ['id'=>$id,'item'=>compact('name','emoji'),'startPrice'=>$start,'floor'=>$floor,'phase'=>$phase,
                'startsAt'=>$starts,'dropAt'=>$drop,'endsAt'=>$starts+300000,'price'=>$price,'history'=>$history,
                'players'=>count($players),'minPlayers'=>(int)$row['min_players'],'cancelled'=>$cancelled,'alive'=>count(array_filter($players,fn($e)=>!$e['out'])),'me'=>$me,
                'winner'=>$winner?['nick'=>$entries[$winner]['nick'],'price'=>$price,'me'=>$winner===$uid]:null,
                'itemsLeft'=>$left,'changed'=>$changed];
        });
    }
}
