<?php
declare(strict_types=1);
// Check SQL policy before the integration suite replaces it with test overrides.
require __DIR__.'/../src/autoload.php';
$db = new Kkb\Db(getenv('KG_DB_DSN'),getenv('KG_DB_USER'),getenv('KG_DB_PASS'));
$row = $db->one("SELECT config_value FROM kg_app_config WHERE config_key='policy'");
$policy = json_decode($row['config_value'],true,512,JSON_THROW_ON_ERROR);
foreach (['daily','attendanceRewards','attendanceWeekBonus','exchange'] as $key) {
    if (($policy[$key]??null) != Kkb\Config::defaults()->get($key)) throw new RuntimeException("v14 policy mismatch: $key");
}
echo "Policy: 4 passed\n";
