<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\Db;
use Kkb\Http\ApiError;

final class ShopSlots
{
    public function __construct(private Db $db) {}

    private static function check(bool $ok):void
    {
        if(!$ok) throw ApiError::badRequest('SLOT','시간과 자리 수를 확인하세요.');
    }
    private static function period(string $unit):int
    {
        return $unit==='hour'?3600000:86400000;
    }
    private static function keys(array $b):array
    {
        foreach(['shop','goods'] as $k) self::check(is_string($b[$k]??null)&&trim($b[$k])!==''&&trim($b[$k])===$b[$k]&&mb_strlen($b[$k])<=255);
        return [$b['shop'],$b['goods']];
    }
    public function put(string $u,array $b):array
    {
        [$shop,$goods]=self::keys($b);
        $at=$b['at']??null;$unit=$b['unit']??null;$capacity=$b['capacity']??null;
        self::check(in_array($unit,['hour','day','night'],true)&&is_int($at)&&$at>0&&$at<253402300799999
            && ($at+32400000)%self::period($unit)===0 && is_int($capacity)&&$capacity>=0&&$capacity<=100000);
        if(!$this->db->one('SELECT id FROM kg_talk_shops WHERE id=? AND owner_id=? FOR UPDATE',[$shop,$u])) throw ApiError::notFound();
        $r=$this->db->one('SELECT unit FROM kg_shop_slots WHERE shop=? AND goods=? LIMIT 1 FOR UPDATE',[$shop,$goods]);
        self::check(!$r||$r['unit']===$unit);
        $taken=(int)($this->db->one('SELECT taken FROM kg_shop_slots WHERE shop=? AND goods=? AND at_ms=? FOR UPDATE',[$shop,$goods,$at])['taken']??0);
        self::check($capacity>=$taken);
        $this->db->run('INSERT INTO kg_shop_slots(shop,goods,at_ms,unit,capacity) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE capacity=VALUES(capacity)',[$shop,$goods,$at,$unit,$capacity]);
        return compact('shop','goods','unit','at','capacity')+['left'=>$capacity-$taken];
    }
    public function listing(array $q):array
    {
        [$shop,$goods]=self::keys($q);
        foreach(['from','to'] as $k) self::check(is_string($q[$k]??null)&&preg_match('/^[0-9]{1,15}$/D',$q[$k])===1);
        self::check($q['to']>$q['from']&&$q['to']-$q['from']<=93*86400000);
        return ['slots'=>$this->db->all('SELECT shop,goods,unit,at_ms AS `at`,capacity,capacity-taken AS `left` FROM kg_shop_slots WHERE shop=? AND goods=? AND at_ms>=? AND at_ms<? ORDER BY at_ms',[$shop,$goods,$q['from'],$q['to']])];
    }
    // Caller already holds the shop lock. A missing interval rolls back the whole order.
    public function reserve(array $b,bool $enabled):int
    {
        if(!in_array($b['channel'],['visit','trip'],true)) return 0;
        foreach($b['lines'] as $line){
            $keys=[$b['shop'],$line['goods']];
            $row=$this->db->one('SELECT unit FROM kg_shop_slots WHERE shop=? AND goods=? LIMIT 1 FOR UPDATE',$keys);
            if(!$row) continue;
            if(!$enabled) throw new ApiError(403,'FEATURE_OFF','예약 준비 중입니다.');
            $step=self::period($row['unit']);$at=$b['at'];$end=$b['until'];$qty=$line['qty'];
            self::check(count($b['lines'])===1&&$at&&$end&&($row['unit']==='hour'?$at:$at+$step)>$this->db->nowMs()
                &&($at+32400000)%$step===0&&($end-$at)%$step===0&&$end-$at<=93*86400000);
            $n=$this->db->run('UPDATE kg_shop_slots SET taken=taken+? WHERE shop=? AND goods=? AND at_ms>=? AND at_ms<? AND taken+?<=capacity',
                [$qty,...$keys,$at,$end,$qty])->rowCount();
            if($n!==intdiv($end-$at,$step)) throw ApiError::conflict('FULL','예약 가능한 자리가 없습니다.');
            return $qty;
        }
        return 0;
    }
    public function release(array $r):void
    {
        $goods=json_decode($r['lines_json'],true,512,JSON_THROW_ON_ERROR)[0]['goods'];
        $this->db->run('UPDATE kg_shop_slots SET taken=taken-? WHERE shop=? AND goods=? AND at_ms>=? AND at_ms<?',
            [$r['slot_qty'],$r['shop_id'],$goods,$r['at_ms'],$r['until_ms']]);
    }
}
