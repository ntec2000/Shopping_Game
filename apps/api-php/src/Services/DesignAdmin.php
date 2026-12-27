<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\Db;
use Kkb\Http\ApiError;

/** Routes run only after Admin's existing session and CSRF checks. */
final class DesignAdmin
{
    public function __construct(private Db $db) {}

    public function policy(?array $body=null):array
    {
        if($body!==null){
            $points=$body['points']??null;$limit=$body['dailyLimit']??null;
            if(count($body)!==2||!is_int($points)||$points<0||$points>100||!is_int($limit)||$limit<0||$limit>10)
                throw ApiError::badRequest('POLICY','한 번 0~100점, 하루 0~10회입니다.');
            $this->db->run('UPDATE kg_reward_policy SET points=?,daily_limit=? WHERE id=1',[$points,$limit]);
        }
        return $this->db->one('SELECT points,daily_limit dailyLimit FROM kg_reward_policy WHERE id=1');
    }
    public function issues():array
    {
        $rows=$this->db->all("SELECT CONCAT(LEFT(COALESCE(NULLIF(w.nickname,''),SUBSTRING_INDEX(TRIM(LEADING '@' FROM m.matrix_user_id),':',1),'회원'),2),'***') member,
            e.item_id itemId,e.status,e.created_at FROM kg_coupon_exchange_orders e
            LEFT JOIN kg_reward_wallets w ON e.user_id=w.user_id LEFT JOIN kg_matrix_accounts m ON m.user_id=e.user_id
            WHERE e.coupon_code IS NOT NULL ORDER BY e.created_at DESC,e.id DESC LIMIT 100");
        foreach($rows as &$row){
            $row['at']=Db::dtToMs($row['created_at']);
            unset($row['created_at']);
        }
        return ['issues'=>$rows];
    }
    public function home():array
    {
        $now=$this->db->nowMs();
        $first=(intdiv($now+32400000,86400000)-6)*86400000-32400000;
        $days=[];
        for($i=0;$i<7;$i++){
            $day=Db::kstDay($first+$i*86400000);
            $days[$day]=['day'=>$day,'views'=>0,'points'=>0];
        }
        foreach($this->db->all('SELECT day_kst day,COUNT(*) n,SUM(awarded) pts FROM kg_ad_views WHERE confirmed IS NOT NULL AND day_kst BETWEEN ? AND ? GROUP BY day_kst',
            [Db::kstDay($first),Db::kstDay($now)]) as $r){
            $days[$r['day']]['views']=(int)$r['n'];
            $days[$r['day']]['points']=(int)$r['pts'];
        }
        $channels=$this->db->all('SELECT channel,COUNT(*) AS count FROM kg_shop_orders WHERE created_ms BETWEEN ? AND ? GROUP BY channel',[$first,$now]);
        $total=array_sum(array_column($channels,'count'));
        foreach($channels as &$channel) $channel['percent']=round(100*$channel['count']/$total,1);
        $tasks=$this->db->one("SELECT (SELECT COUNT(*) FROM kg_shop_orders WHERE state='placed') orders,
            (SELECT COUNT(*) FROM kg_shop_orders WHERE state='returning') returns_count,
            (SELECT COUNT(*) FROM kg_campaigns WHERE state='pending') campaigns");
        $tasks['returns']=$tasks['returns_count'];unset($tasks['returns_count']);
        return ['daily'=>array_values($days)]+compact('channels','tasks');
    }
}
