<?php
declare(strict_types=1);
// DB에 연결하기 전, 배포 경로를 별도 임시 폴더에서 검사한다.
$d = sys_get_temp_dir().'/mall-path-'.bin2hex(random_bytes(6));
mkdir("$d/www/api",0700,true);
mkdir("$d/www/src");
mkdir("$d/kg-api/src",0700,true);
copy(__DIR__.'/../public/index.php',"$d/www/api/index.php");
file_put_contents("$d/kg-api/src/autoload.php","<?php echo 'FOUND';exit;");
try {
    $run = static function (string $expected, string $root='') use ($d) {
        $p=proc_open([PHP_BINARY,'-n',"$d/www/api/index.php"],[1=>['pipe','w'],2=>['pipe','w']],$pipes,$d,['KG_ROOT'=>$root]);
        $out=stream_get_contents($pipes[1]);
        if(proc_close($p)!==0 || !str_contains($out,$expected)) throw new RuntimeException($expected);
    };
    $run('CODE_NOT_FOUND');
    touch("$d/kg-api/src/App.php");
    $run('FOUND');
    $run('CODE_NOT_FOUND',"$d/www");
    $run('FOUND',"$d/kg-api");
    echo "배포 경로 4건 통과\n";
} finally {
    foreach(new RecursiveIteratorIterator(new RecursiveDirectoryIterator($d,FilesystemIterator::SKIP_DOTS),RecursiveIteratorIterator::CHILD_FIRST) as $f)
        $f->isDir()?rmdir($f->getPathname()):unlink($f->getPathname());
    rmdir($d);
}
