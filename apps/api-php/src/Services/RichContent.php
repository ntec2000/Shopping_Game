<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\{Config, Db};
use Kkb\Http\ApiError;

final class RichContent
{
    /** @param ?callable(string):?string $storeName 동네 매장 이름(catalog.json과 등록 매장). 없으면 매장 카드는 거절 */
    /** @param ?callable(string):?string $eventName 행사 이름(Events::title). 없으면 행사 카드는 거절 */
    public function __construct(private Db $db, private $storeName = null, private $eventName = null, private ?Config $cfg = null) { $this->storeName ??= fn (string $id): ?string => self::storeName($db, $id); }
    /** 승인된 등록 매장, 없으면 동네 매장 목록(catalog.json)에서 이름을 찾는다 */
    public static function storeName(Db $db, string $id): ?string
    {
        $row = $db->one("SELECT name FROM kg_stores WHERE id=? AND status='APPROVED'", [$id]); if (is_array($row)) return (string) $row['name'];
        $root = dirname(__DIR__, 2); $f = getenv('KG_CATALOG') ?: (is_dir("$root/data") ? "$root/data" : dirname($root, 2) . '/data') . '/catalog.json';
        foreach ((json_decode((string) @file_get_contents($f), true)['stores'] ?? []) as $s) if (($s['id'] ?? null) === $id && is_string($s['name'] ?? null)) return $s['name'];
        return null;
    }
    /** 상품 설명 판(블록 목록) 안의 꾸민 글 카드 이름도 서버 이름으로 */
    public function pageNames(array $page): array { foreach ($page as &$b) if (($b['t'] ?? '') === 'rich' && is_array($b['paragraphs'] ?? null)) $b['paragraphs'] = $this->names($b['paragraphs']); return $page; }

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
            ContextCards::only($p,['align','kind','runs','lh','deco','drop','rows','card','yt']);
            $align=$p['align']??'left';
            $kind=$p['kind']??'p';
            self::valid(in_array($align,['left','right','center','justify'],true) && in_array($kind,['p','quote','ul','ol','h','code','hr','table','math','card','video'],true));
            // 유튜브 영상: 번호 11자만. 주소나 iframe은 받지 않는다
            self::valid(($kind==='video')===array_key_exists('yt',$p) && ($kind!=='video' || (is_string($p['yt']) && preg_match(self::YT,$p['yt'])===1)));
            // 우리 앱 카드: 카드 문단에만, 종류·아이디·이름만
            self::valid(($kind==='card')===array_key_exists('card',$p));
            if ($kind==='card') { $c=$p['card']; self::valid(is_array($c) && count($c)===3 && in_array($c['t']??null,['shop','item','event','song'],true) && is_string($c['id']??null) && preg_match(self::ID[$c['t']],$c['id'])===1 && is_string($c['name']??null) && trim($c['name'])!=='' && mb_strlen($c['name'])<=60 && !preg_match('/[<>\x00-\x1f]/u',$c['name']) && self::plain($c['name'])===trim($c['name'])); }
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
                    'font'=>in_array($v,['gowun','myeongjo','jua','pen'],true), // 글 꾸미기 글꼴(앱 public/post-fonts)
                    'fx'=>in_array($v,self::FX,true),
                    'color','highlight'=>is_string($v)&&preg_match('/^#[a-fA-F0-9]{6}$/D',$v)===1,
                    'link'=>is_string($v)&&strlen($v)<=1024&&str_starts_with($v,'https://')
                        && !strpbrk($v,"\\<>\"'") && filter_var($v,FILTER_VALIDATE_URL)!==false && parse_url($v,PHP_URL_USER)===null,
                    default=>false,
                });
                $runs[]=$r;
            }
            $out[]=compact('align','kind','runs')+array_intersect_key($p,array_flip(['lh','deco','drop','rows','card','yt']));
        }
        self::valid(strlen(json_encode($out,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR))<=48000);
        return $out;
    }

    /** 한도: 회원 하루 30개·회원 전체 1,000개·모두 합쳐 50,000개. 동시에 보내도 넘지 않게 이름 잠금 안에서 세고 넣는다 */
    /** 카드 번호 모양: 매장 16자, 상품 20자, 행사·음악은 영문·숫자·기호 몇 가지 */
    public const ID=['shop'=>'/^[a-z0-9_-]{1,16}$/D','item'=>'/^[A-Za-z0-9]{1,20}$/D','event'=>'/^(?:sample:\d{1,4}|kopis:[A-Za-z0-9]{1,20}|tour:\d{1,20})$/D','song'=>'/^[a-z0-9]{1,8}$/D'];
    /** 글자 효과와 유튜브 영상 번호 (앱 ui/rich.ts와 같다) */
    public const FX=['shadow', 'outline', 'glow', 'lift', 'gold', 'silver', 'sunset', 'ocean'], YT='/^[A-Za-z0-9_-]{11}$/D';
    public const TOTAL=50000;
    public function create(string $uid,array $b):array
    {
        ContextCards::only($b,['paragraphs']);
        $paragraphs=$this->names(self::clean($b['paragraphs']??null));
        $id=bin2hex(random_bytes(16)); $cfg=$this->cfg??Config::defaults();
        // 거래 안에서 부르면 부른 쪽(App)이 확정한 뒤에 잠금을 푼다: 동시에 보내도 한도를 넘지 않게
        $own=!$this->db->pdo->inTransaction(); if ($own) self::lock($this->db);
        try {
            $mine=$this->db->one('SELECT COUNT(*) AS n, SUM(created_at>=NOW(3)-INTERVAL 1 DAY) AS d FROM kg_rich_posts WHERE user_id=?',[$uid]);
            if ((int)($mine['d']??0)>=$cfg->rule('postsDay')) throw new ApiError(429,'POST_LIMIT','글은 하루 '.$cfg->rule('postsDay').'개까지 올릴 수 있어요.');
            if ((int)($mine['n']??0)>=$cfg->rule('postsUser')) throw new ApiError(429,'POST_LIMIT','글이 너무 많아요. 지난 글을 지운 뒤 올려 주세요.');
            if ((int)($this->db->one('SELECT COUNT(*) AS n FROM kg_rich_posts')['n']??0)>=self::TOTAL) throw new ApiError(503,'POST_FULL','지금은 글을 더 받을 수 없어요.');
            $this->db->run('INSERT INTO kg_rich_posts(id,user_id,body) VALUES(?,?,?)',[$id,$uid,json_encode($paragraphs,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR)]);
        } finally { if ($own) self::unlock($this->db); }
        return compact('id','paragraphs');
    }
    public static function lock(Db $db):void { if ((int)($db->one("SELECT GET_LOCK('kg_rich_posts',5) AS ok")['ok']??0)!==1) throw ApiError::conflict('BUSY','잠시 뒤 다시 올려 주세요.'); }
    public static function unlock(Db $db):void { $db->one("SELECT RELEASE_LOCK('kg_rich_posts') AS r"); }
    /** 카드 이름은 보낸 글이 아니라 서버의 실제 가게·상품 이름으로 바꾼다. 없는 가게·상품이면 거절 */
    public function names(array $ps):array
    {
        foreach ($ps as &$p) {
            if ($p['kind']!=='card') continue;
            [$t,$id]=[$p['card']['t'],$p['card']['id']];
            $name=match($t){
                'item'=>$this->db->one("SELECT JSON_UNQUOTE(JSON_EXTRACT(i.data,'$.name')) AS name FROM kg_mall_items i JOIN kg_mall_shops s ON s.id=i.shop_id AND s.status='APPROVED' WHERE i.id=? AND i.status='open'",[$id])['name']??null,
                'shop'=>$this->storeName ? ($this->storeName)($id) : null,
                'event'=>$this->eventName ? ($this->eventName)($id) : null,
                default=>Songs::NAMES[$id]??null,
            };
            $kind=['shop'=>'매장','item'=>'상품','event'=>'행사','song'=>'음악'][$t];
            // 닫히거나 없어진 카드: 어느 카드인지 알려 주어 지우고 다시 저장하게 한다
            if (!is_string($name) || self::plain($name)==='') throw new ApiError(422,'CARD_GONE',"'".mb_substr(self::plain((string)$p['card']['name']),0,60)."' {$kind} 카드는 지금 열 수 없어요. 그 카드를 지우고 다시 저장해 주세요.");
            $p['card']['name']=mb_substr(self::plain($name),0,60); $p['runs']=[['text'=>"{$kind}: ".$p['card']['name']]];
        }
        return $ps;
    }
    /** 안 보이는 글자·방향을 뒤집는 글자를 뺀다 */
    public static function plain(string $s):string { return trim((string)preg_replace('/[\x{00AD}\x{034F}\x{061C}\x{115F}\x{1160}\x{180E}\x{200B}-\x{200F}\x{202A}-\x{202E}\x{2060}-\x{2069}\x{2800}\x{3164}\x{FEFF}\x{FFA0}\x{FFF9}-\x{FFFB}]/u','',$s)); }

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
