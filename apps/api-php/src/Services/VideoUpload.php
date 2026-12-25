<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\Http\ApiError;

final class VideoUpload
{
    private const MAX = 104857600;
    private string $dir;

    public function __construct(string $dir)
    {
        $real = $dir === '' ? false : realpath($dir);
        $root = realpath($_SERVER['DOCUMENT_ROOT'] ?? '') ?: '';
        if (!$real || !is_dir($real) || ($root && str_starts_with(strtolower($real.DIRECTORY_SEPARATOR), strtolower($root.DIRECTORY_SEPARATOR))))
            throw new ApiError(503,'VIDEO_DIR','웹 밖의 영상 폴더를 지정하세요.');
        $this->dir = $real;
    }

    public function handle(string $id, string $action, array $body): array
    {
        $parts = $this->dir.'/.parts';
        if (!is_dir($parts) && !@mkdir($parts,0700) && !is_dir($parts)) throw self::io();
        $lock = fopen($parts.'/lock','c');
        if (!$lock || !flock($lock, LOCK_EX|LOCK_NB)) throw new ApiError(429,'BUSY','잠시 뒤 다시 시도하세요.');
        try {
            clearstatcache();
            if ($action==='start') {
                $size=$body['size']??null;
                if (!is_int($size) || $size<1 || $size>self::MAX) throw self::invalid();
                $count=0;
                foreach (glob($parts.'/*.part') ?: [] as $path) {
                    if (filemtime($path)<time()-86400) unlink($path);
                    else ++$count;
                }
                if ($count>=10) throw new ApiError(429,'UPLOAD_LIMIT','기존 업로드를 완료하세요.');
                $id=bin2hex(random_bytes(16));
                if (file_put_contents("$parts/$id-$size.part",'')!==0) throw self::io();
                return ['id'=>$id,'offset'=>0,'size'=>$size];
            }
            if (!preg_match('/^[a-f0-9]{32}$/D',$id)) throw ApiError::notFound();
            $path=(glob("$parts/$id-*.part")?:[])[0]??throw ApiError::notFound();
            if (is_link($path) || filemtime($path)<time()-86400) throw ApiError::notFound();
            $size=(int)substr(basename($path),33);
            $offset=filesize($path);
            if ($action==='append') {
                if (($body['offset']??null)!==$offset) throw ApiError::conflict('OFFSET','다음 위치를 조회하세요.');
                $raw=$body['data']??null;
                $bytes=is_string($raw)?base64_decode($raw,true):false;
                if ($bytes===false || $bytes==='' || strlen($bytes)>1048576 || $offset+strlen($bytes)>$size) throw self::invalid();
                if (file_put_contents($path,$bytes,FILE_APPEND)!==strlen($bytes)) throw self::io();
                $offset+=strlen($bytes);
            }
            if ($action==='finish') {
                if ($offset!==$size) throw ApiError::conflict('INCOMPLETE','조각이 남아 있습니다.');
                $file=$this->publish($path,$id);
                unlink($path);
                return ['file'=>$file,'size'=>filesize($this->dir.'/'.$file)];
            }
            return compact('id','offset','size');
        } finally { fclose($lock); }
    }

    private static function io(): ApiError { return new ApiError(503,'VIDEO_IO','영상 저장소를 확인하세요.'); }
    private static function invalid(): ApiError { return ApiError::badRequest('VIDEO_INVALID','영상 형식과 크기를 확인하세요.'); }

    private static function tool(array $command):string
    {
        $p=@proc_open($command,[0=>['pipe','r'],1=>['pipe','w'],2=>['file',PHP_OS_FAMILY==='Windows'?'NUL':'/dev/null','a']],$pipes);
        if (!$p) throw self::io();
        fclose($pipes[0]);
        $start=microtime(true);
        while (($state=proc_get_status($p))['running']) {
            if (microtime(true)-$start>25) {
                proc_terminate($p);fclose($pipes[1]);proc_close($p);throw self::invalid();
            }
            usleep(20000);
        }
        $result=stream_get_contents($pipes[1]);fclose($pipes[1]);proc_close($p);
        if ($state['exitcode']!==0) throw self::invalid();
        return $result;
    }

    private function publish(string $path,string $id): string
    {
        $head=file_get_contents($path,false,null,0,4096);
        if (substr($head,4,4)==='ftyp' && !str_starts_with(substr($head,8,4),'qt')) $ext='mp4';
        elseif (str_starts_with($head,"\x1a\x45\xdf\xa3") && str_contains($head,"\x42\x82\x84webm")) $ext='webm';
        else throw self::invalid();
        // 서버에 ffmpeg가 없으면 형식만 보고 그대로 쓴다. 올리는 사람은 총관리자뿐이고, 내보낼 때 형식을 영상으로 못박는다.
        try { self::tool(['ffprobe','-version']); } catch (ApiError) {
            if (!copy($path,"$this->dir/$id.$ext")) throw self::io();
            return "$id.$ext";
        }
        $opts=['-v','error','-protocol_whitelist','file','-f',$ext==='mp4'?'mov':'matroska'];
        $info=json_decode(self::tool(['ffprobe',...$opts,'-select_streams','v:0','-show_entries','stream=width,height,codec_name:format=duration','-of','json',$path]),true);
        $s=$info['streams'][0]??[];$duration=(float)($info['format']['duration']??0);
        if ($duration<=0 || $duration>600 || empty($s['width']) || empty($s['height']) || $s['width']*$s['height']>8294400
            || !in_array($s['codec_name']??'', $ext==='mp4'?['h264','hevc','av1']:['vp8','vp9','av1'],true)) throw self::invalid();
        $file="$id.$ext";
        $tmp="$path.$ext";
        try {
            // 영상과 음성만 새 컨테이너로 옮기고 사용자 메타데이터와 첨부물을 뺀다.
            self::tool(['ffmpeg','-nostdin','-y','-xerror',...$opts,'-i',$path,'-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1','-c','copy',$tmp]);
            if (!is_file($tmp) || filesize($tmp)>self::MAX) throw self::invalid();
            self::tool(['ffmpeg','-nostdin','-xerror',...$opts,'-i',$tmp,'-frames:v','1','-f','null','-']);
            if (!rename($tmp,$this->dir.'/'.$file)) throw self::io();
        } finally { if (is_file($tmp)) unlink($tmp); }
        return $file;
    }
}
