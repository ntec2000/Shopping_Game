<?php
declare(strict_types=1);
if (PHP_SAPI!=='cli') exit(1);
require_once __DIR__.'/../src/autoload.php';
$db = new Kkb\Db((string)getenv('KG_DB_DSN'),(string)getenv('KG_DB_USER'),(string)getenv('KG_DB_PASS'));
$last='';
while ($shops=$db->all('SELECT id,data FROM kg_mall_shops WHERE id>? ORDER BY id LIMIT 100',[$last])) {
    foreach ($shops as $shop) {
        $last=$shop['id'];
        foreach (json_decode($shop['data'],true,64,JSON_THROW_ON_ERROR)['coupons'] ?? [] as $coupon) {
            $db->run('INSERT INTO kg_coupon_names(coupon_id,shop_id,title) VALUES (?,?,?) ON DUPLICATE KEY UPDATE coupon_id=coupon_id',[$coupon['id'],$last,$coupon['title']]);
        }
    }
}
