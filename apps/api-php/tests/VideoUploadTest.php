<?php
require __DIR__.'/../src/autoload.php';
use Kkb\Services\VideoUpload;
use Kkb\Http\ApiError;
$d=sys_get_temp_dir().'/kg-'.bin2hex(random_bytes(10));mkdir($d,0700);
function check9($val){if(!$val)throw new Exception('video check');}
function bad9($code,$fn){try{$fn();}catch(ApiError $e){check9($e->status===$code);return;}throw new Exception('expected error');}
try{
 $v=new VideoUpload($d);
 bad9(422,fn()=>$v->handle('','start',['size'=>104857601]));
 foreach(['mp4'=>'libx264','webm'=>'libvpx-vp9','fake'=>null] as $ext=>$codec){
    $bytes='invalid!';
    if($codec){
        $f="$d/input.$ext";
        $p=proc_open(['ffmpeg','-v','error','-f','lavfi','-i','color=size=64x64:duration=1','-c:v',$codec,$f],[],$pipes);
        check9(proc_close($p)===0);$bytes=file_get_contents($f);
    }
    $id=$v->handle('','start',['size'=>strlen($bytes)])['id'];
    $chunk=['offset'=>0,'data'=>base64_encode(substr($bytes,0,4))];
    $v->handle($id,'append',$chunk);
    bad9(409,fn()=>$v->handle($id,'append',$chunk));
    bad9(409,fn()=>$v->handle($id,'finish',[]));
    check9($v->handle($id,'status',[])['offset']===4);
    $v->handle($id,'append',['offset'=>4,'data'=>base64_encode(substr($bytes,4))]);
    if(!$codec){bad9(422,fn()=>$v->handle($id,'finish',[]));continue;}
    $out=$v->handle($id,'finish',[]);
    check9($out['file']==="$id.$ext" && $out['size']>0);
 }
 $stale=glob("$d/.parts/*.part")[0];touch($stale,time()-90000);
 $v->handle('','start',['size'=>1]);check9(!file_exists($stale));
 echo "VideoUpload OK\n";
}finally{
 foreach(glob("$d/.parts/*") as $p)unlink($p);
 rmdir("$d/.parts");foreach(glob("$d/*") as $p)unlink($p);rmdir($d);
}
