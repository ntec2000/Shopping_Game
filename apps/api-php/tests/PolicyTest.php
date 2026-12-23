<?php
declare(strict_types=1);
// Check SQL policy before the integration suite replaces it with test overrides.
require __DIR__.'/../src/autoload.php';
$db = new Kkb\Db(getenv('KG_DB_DSN'),getenv('KG_DB_USER'),getenv('KG_DB_PASS'));
$row = $db->one("SELECT config_value FROM kg_app_config WHERE config_key='policy'");
$policy = json_decode($row['config_value'],true,512,JSON_THROW_ON_ERROR);
foreach (['daily','attendanceRewards','attendanceWeekBonus'] as $key) {
    // 0025 뒤에 생긴 상한(goals)은 저장된 정책에 없고 기본값이 채운다
    $want = Kkb\Config::defaults()->get($key);
    if (!isset($policy[$key]) || (is_array($want) ? array_replace_recursive($want, $policy[$key]) : $policy[$key]) != $want) throw new RuntimeException("v14 policy mismatch: $key");
}
// 저장된 옛 정책에 남아 있는 원 금액 할인권은 목록에 나오지 않는다
$items = (new ReflectionClass(Kkb\Services\Rewards::class))->newInstanceWithoutConstructor();
(new ReflectionProperty($items, 'cfg'))->setValue($items, Kkb\Config::load($db));
if (!str_contains($row['config_value'], 'cp-1000') || array_column($items->catalog(), 'id') !== ['item-coupon']) throw new RuntimeException('old won coupon is still exchangeable');
echo "Policy: 4 passed\n";
