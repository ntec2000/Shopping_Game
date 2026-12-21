<?php
declare(strict_types=1);
(function () use ($db,$user,$r,$cart,$id,$route,$check,$stock,$app,$buyerId) {
    if (!preg_match('/^kg_test_[a-z0-9_]+$/D',$db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
    $body=['lines'=>[['id'=>$id,'key'=>'큼','qty'=>1]]]+$cart;
    $count=fn()=>(int)$db->one('SELECT COUNT(*) n FROM kg_mall_orders WHERE shop_id=?',[$cart['shopId']])['n'];
    $before=$count();
    $workers=[];
    for ($i=0;$i<50;$i++) {
        [$uid,$cookie]=$user('race');
        $p=proc_open([PHP_BINARY,__DIR__.'/MallTest.php','--worker'],[['pipe','r'],['pipe','w'],STDERR],$io);
        if (!$p || trim((string)fgets($io[1]))!=='ready') throw new RuntimeException('worker');
        $workers[]=[$p,$io,$cookie,'race-'.bin2hex(random_bytes(12))];
    }
    foreach ($workers as [,$io,$cookie,$key]) {
        fwrite($io[0],json_encode([$cookie,$body,$key]));
        fclose($io[0]);
    }
    $counts=[];
    foreach ($workers as [$p,$io,$cookie,$key]) {
        [$status,$result]=json_decode(stream_get_contents($io[1]),true,flags:JSON_THROW_ON_ERROR);
        fclose($io[1]);
        if (proc_close($p)!==0) throw new RuntimeException('worker exit');
        $label=$status===200?'ok':"$status $result";
        $counts[$label]=($counts[$label]??0)+1;
        if ($status===200) $winner=[$cookie,$key,$result];
    }
    echo 'race '.json_encode($counts)."\n";
    $check(($counts['ok']??0)===1 && ($counts['409 SOLD_OUT']??0)===49 && $stock()['큼']===0,'50 buyers');
    if (isset($winner)) {
        [$cookie,$key,$oid]=$winner;
        $check(($r($cookie,'POST',$route,$body,$key)[1]['id']??null)===$oid,'race replay');
        $check($count()===$before+1,'single persisted order');
        $check($r($cookie,'POST',"$route/$oid/cancel",[])[0]===200 && $stock()['큼']===1,'release');
    }
    $db->pdo->beginTransaction();
    try {
        $db->run("INSERT INTO kg_mall_items(id,shop_id,status,data,page)
            SELECT CONCAT('load',seq),shop_id,'open',JSON_SET(data,'$.name',CONCAT('Load',seq)),page
            FROM kg_mall_items CROSS JOIN seq_1_to_2000 WHERE id=?",[$id]);
        foreach ([[],['q'=>'Load18']] as $query) {
            $times=[];
            for ($i=0;$i<11;$i++) {
                $start=hrtime(true);
                $products=$app->mall->front($buyerId,$query)['products'];
                json_encode($products,JSON_THROW_ON_ERROR);
                $times[]=(hrtime(true)-$start)/1e6;
            }
            sort($times);
            $check(count($products)===($query?111:500),'load results');
            printf("%s median %.2f max %.2f ms\n",$query?'search':'list',$times[5],max($times));
        }
    } finally { $db->pdo->rollBack(); }
})();
