<?php
declare(strict_types=1);
(function () use ($db,$S,$r,$buyer,$other,$route,$cutId,$check,$user) {
    foreach (['GET'=>['showcase','reward-blocks','coupons','returns','settlement','orders'],
              'POST'=>['showcase','gift-visibility','returns',$S['id']]] as $method=>$paths) {
        foreach ($paths as $path) {
            $url="/v1/mall/review/$path";
            $body=$method==='POST'?['reason'=>'test']:null;
            $check($r(null,$method,$url,$body)[0]===401,"anonymous $method $url");
            $check($r($buyer,$method,$url,$body)[0]===403,"member $method $url");
        }
    }
    foreach (['GET'=>['categories','suggest','showcase','benefits','sales','alerts','mine',"orders/$cutId/partial"],
              'POST'=>['bulk/items','bulk/shipments','orders',"orders/$cutId/partial"]] as $method=>$paths)
        foreach ($paths as $path) $check($r(null,$method,"/v1/mall/$path",['test'=>1])[0]===401,"anonymous $path");
    foreach (['accept','ready','picked','noshow','cancel','ship','receive','exchange','return','approve','deny','reship','partial'] as $action) {
        $status=$r($other,'POST',"$route/$cutId/$action",['test'=>1])[0];
        $check(in_array($status,[403,404],true),"foreign $action $status");
    }
    foreach (['sales','alerts',"orders/$cutId/partial"] as $path)
        $check($r($other,'GET',"/v1/mall/$path")[0]===404,"non-owner $path");
    foreach (['items','shipments'] as $path)
        $check($r($other,'POST',"/v1/mall/bulk/$path",['rows'=>[['id'=>$cutId]]])[0]===404,"non-owner bulk $path");
    [$uid,$limited]=$user('limited');
    foreach ([0,60] as $sec) $db->run('INSERT INTO kg_rate_limits(user_id,window_start,hits) VALUES (?,?,10000)',[$uid,gmdate('Y-m-d H:i:00',time()+$sec)]);
    $check($r($limited,'POST',$route,['test'=>1])[0]===429,'order limit');
})();
