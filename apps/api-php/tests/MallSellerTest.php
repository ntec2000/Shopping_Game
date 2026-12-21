<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';

use Kkb\Http\ApiError;
use Kkb\Services\Mall;
use Kkb\Services\MallRules;

$count = 0;
$check = function(bool $ok) use (&$count) {
    if (!$ok) throw new RuntimeException('Seller check failed at ' . ($count + 1));
    ++$count;
};
$base = ['name'=>'Test Shop','address'=>'Private home','phone'=>'01000000000','owner'=>'Owner'];
$business = ['bizNo'=>'123-45-67891','mailOrderNo'=>'Test123'] + $base;
$check(MallRules::shop($business)['sellerType'] === 'business');
$check(MallRules::shop(['sellerType'=>'business','bizNo'=>'1234567891'] + $base)['bizNo'] === '1234567891');
foreach ([$base, ['sellerType'=>null]+$business, ['sellerType'=>[]]+$business,
          ['sellerType'=>'other']+$business, ['bizNo'=>'123-45-67891x']+$base, ['bizNo'=>'1234567890']+$base] as $invalid) {
    try { MallRules::shop($invalid); $check(false); }
    catch (ApiError $e) { $check($e->codeName === 'BAD_SHOP'); }
}
$personal = MallRules::shop(['sellerType'=>'personal'] + $base);
$check($personal === MallRules::shop(['sellerType'=>'personal'] + $business));
$check($personal['bizNo'] === '' && $personal['mailOrderNo'] === '');
$row = ['id'=>'s1','status'=>'APPROVED','data'=>json_encode($personal)];
$view = Closure::bind(static fn($r)=>Mall::publicShop($r), null, Mall::class);
$public = $view($row);
$check($public['sellerType'] === 'personal' && $public['owner'] === '' && $public['phone'] === '' && $public['address'] === '');
$row['data'] = json_encode($business);
$check($view($row)['sellerType'] === 'business' && $view($row)['bizNo'] === $business['bizNo']);
echo "Mall sellers: $count checks passed\n";
