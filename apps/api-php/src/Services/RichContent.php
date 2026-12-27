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
            ContextCards::only($p,['align','kind','runs']);
            $align=$p['align']??'left';
            $kind=$p['kind']??'p';
            self::valid(in_array($align,['left','right','center','justify'],true) && in_array($kind,['p','quote','ul','ol'],true));
            self::valid(is_array($p['runs']??null) && array_is_list($p['runs']) && count($p['runs'])>0 && count($p['runs'])<=100);
            $runs=[];
            foreach ($p['runs'] as $r) {
                self::valid(is_array($r) && is_string($r['text']??null) && mb_strlen($r['text'])<=4000
                    && !preg_match('/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/u',$r['text']));
                foreach ($r as $key=>$v) self::valid(match($key) {
                    'text'=>true,
                    'bold','italic','underline'=>is_bool($v),
                    'size'=>is_int($v)&&$v>=10&&$v<=48,
                    'color','highlight'=>is_string($v)&&preg_match('/^#[a-fA-F0-9]{6}$/D',$v)===1,
                    'link'=>is_string($v)&&strlen($v)<=1024&&str_starts_with($v,'https://')
                        && !strpbrk($v,"\\<>\"'") && filter_var($v,FILTER_VALIDATE_URL)!==false && parse_url($v,PHP_URL_USER)===null,
                    default=>false,
                });
                $runs[]=$r;
            }
            $out[]=compact('align','kind','runs');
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
