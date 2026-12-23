<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\Db;
use Kkb\Http\ApiError;

final class RichContent
{
    public function __construct(private Db $db) {}

    private static function valid(bool $ok):void
    {
        if (!$ok) throw ApiError::badRequest('RICH_FORMAT','지원하지 않는 글 형식입니다.');
    }

    public static function clean(mixed $paragraphs):array
    {
        self::valid(is_array($paragraphs) && array_is_list($paragraphs) && count($paragraphs)>=1 && count($paragraphs)<=100);
        $out=[];
        foreach ($paragraphs as $p) {
            self::valid(is_array($p));
            ContextCards::only($p,['align','kind','runs','lh','deco','drop','rows','card']);
            $align=$p['align']??'left';
            $kind=$p['kind']??'p';
            self::valid(in_array($align,['left','right','center','justify'],true) && in_array($kind,['p','quote','ul','ol','h','code','hr','table','math','card'],true));
            // 우리 앱 카드: 카드 문단에만, 종류·아이디·이름만
            self::valid(($kind==='card')===array_key_exists('card',$p));
            if ($kind==='card') { $c=$p['card']; self::valid(is_array($c) && count($c)===3 && in_array($c['t']??null,['shop','item','event','song'],true) && is_string($c['id']??null) && preg_match('/^[\w.:-]{1,80}$/D',$c['id'])===1 && is_string($c['name']??null) && trim($c['name'])!=='' && mb_strlen($c['name'])<=60 && !preg_match('/[<>\x00-\x1f]/u',$c['name'])); }
            // 줄 간격·모양은 1~3, 첫 글자 크게는 true, 표 칸은 표에만(10줄×6칸, 칸마다 200자, 꺾쇠 없음)
            foreach (['lh','deco'] as $k) self::valid(!array_key_exists($k,$p) || in_array($p[$k],[1,2,3],true));
            self::valid(!array_key_exists('drop',$p) || $p['drop']===true);
            if (array_key_exists('rows',$p)) { self::valid($kind==='table' && is_array($p['rows']) && array_is_list($p['rows']) && count($p['rows'])>=1 && count($p['rows'])<=10);
                foreach ($p['rows'] as $row) { self::valid(is_array($row) && array_is_list($row) && count($row)>=1 && count($row)<=6); foreach ($row as $c) self::valid(is_string($c) && mb_strlen($c)<=200 && !preg_match('/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/u',$c)); } }
            self::valid(is_array($p['runs']??null) && array_is_list($p['runs']) && count($p['runs'])>0 && count($p['runs'])<=100);
            $runs=[];
            foreach ($p['runs'] as $r) {
                self::valid(is_array($r) && is_string($r['text']??null) && mb_strlen($r['text'])<=4000
                    && !preg_match('/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/u',$r['text']));
                foreach ($r as $key=>$v) self::valid(match($key) {
                    'text'=>true,
                    'bold','italic','underline','strike'=>is_bool($v),
                    'script'=>$v==='sup'||$v==='sub',
                    'size'=>is_int($v)&&$v>=10&&$v<=48,
                    'color','highlight'=>is_string($v)&&preg_match('/^#[a-fA-F0-9]{6}$/D',$v)===1,
                    'link'=>is_string($v)&&strlen($v)<=1024&&str_starts_with($v,'https://')
                        && !strpbrk($v,"\\<>\"'") && filter_var($v,FILTER_VALIDATE_URL)!==false && parse_url($v,PHP_URL_USER)===null,
                    default=>false,
                });
                $runs[]=$r;
            }
            $out[]=compact('align','kind','runs')+array_intersect_key($p,array_flip(['lh','deco','drop','rows','card']));
        }
        self::valid(strlen(json_encode($out,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR))<=48000);
        return $out;
    }

    public function create(string $uid,array $b):array
    {
        ContextCards::only($b,['paragraphs']);
        $paragraphs=self::clean($b['paragraphs']??null);
        $id=bin2hex(random_bytes(16));
        $this->db->run('INSERT INTO kg_rich_posts(id,user_id,body) VALUES(?,?,?)',[$id,$uid,json_encode($paragraphs,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)]);
        return compact('id','paragraphs');
    }

    public function read(string $id):array
    {
        $row=$this->db->one('SELECT body FROM kg_rich_posts WHERE id=?',[$id])??throw ApiError::notFound();
        return ['id'=>$id,'paragraphs'=>json_decode($row['body'],true)];
    }

    public function remove(string $uid,string $id):array
    {
        if (!$this->db->run('DELETE FROM kg_rich_posts WHERE user_id=? AND id=?',[$uid,$id])->rowCount()) throw ApiError::notFound();
        return ['deleted'=>true];
    }
}
