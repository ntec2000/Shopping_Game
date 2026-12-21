<?php
declare(strict_types=1);
// Apache RewriteMap 전용. 등록된 입장권만 통과시키고 JWT 원문은 남기지 않는다.
if (PHP_SAPI !== 'cli') exit;
$file = $argv[1] ?? '';
while (($line=fgets(STDIN))!==false) {
    $ok=false;
    $jwt=trim($line);
    if (preg_match('/^[A-Za-z0-9_-]+\\.([A-Za-z0-9_-]+)\\.[A-Za-z0-9_-]+$/D',$jwt,$m)) {
        $claims=json_decode((string)base64_decode(strtr($m[1],'-_','+/'),true),true);
        $db=json_decode((string)@file_get_contents($file),true);
        $p=$db[$claims['video']['room']??'']['people'][$claims['sub']??'']??[];
        $ok=($claims['exp']??0)>time() && !empty($p['admitted']) && empty($p['banned'])
            && hash_equals($p['hash']??'',hash('sha256',$jwt));
    }
    echo $ok?"yes\n":"no\n";
    fflush(STDOUT);
}
