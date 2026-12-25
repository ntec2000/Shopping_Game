<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

final class LiveFeed
{
    public array $keys = [];
    public ?\Closure $fetcher = null;

    public function __construct(private Db $db, private Events $events) {}

    public function feed(): array
    {
        return ['updatedAt'=>gmdate('c'),
            'news'=>empty($this->keys['KG_NAVER_ID']) || empty($this->keys['KG_NAVER_SECRET']) ? null : $this->cached('news',600),
            'currents'=>empty($this->keys['KG_CURRENTS_KEY']) ? null : $this->cached('currents',1800),
            'weather'=>empty($this->keys['KG_DATA_GO_KEY']) ? null : $this->cached('weather',1800),
            'shows'=>$this->cached('shows',21600)];
    }

    /** 환율: 유럽중앙은행이 평일 하루 한 번 내는 기준 환율(1유로에 얼마). 출처를 밝히면 무료로 쓸 수 있고, 참고용이라 거래에는 쓰지 않는다 */
    public function rates(): array
    {
        return ['source'=>'European Central Bank'] + ($this->cached('fx',21600) ?? ['date'=>null,'rates'=>null]);
    }

    private function fx(): ?array
    {
        $url = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
        if ($this->fetcher) $raw = (string)(($this->fetcher)($url)['xml'] ?? '');
        else {
            $c = curl_init($url);
            curl_setopt_array($c,[CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,CURLOPT_RETURNTRANSFER=>true,CURLOPT_TIMEOUT=>5,CURLOPT_CONNECTTIMEOUT=>2,CURLOPT_MAXFILESIZE=>100000]);
            if (defined('CURLSSLOPT_NATIVE_CA')) curl_setopt($c, CURLOPT_SSL_OPTIONS, CURLSSLOPT_NATIVE_CA); // XAMPP 인증서 목록에 이 은행의 발급자가 없어 윈도우 인증서 저장소도 함께 본다. 인증서 검사는 그대로 한다
            $raw = (string)curl_exec($c);
            if (curl_getinfo($c,CURLINFO_RESPONSE_CODE) !== 200) return null;
        }
        if (!preg_match("/time=['\"](\d{4}-\d\d-\d\d)['\"]/",$raw,$day)) return null;
        preg_match_all("/currency=['\"]([A-Z]{3})['\"] rate=['\"](\d+(?:\.\d+)?)['\"]/",$raw,$m,PREG_SET_ORDER);
        $out = ['EUR'=>1.0];
        foreach ($m as [,$k,$v]) if ((float)$v > 0) $out[$k] = (float)$v;
        return isset($out['KRW'],$out['USD']) ? ['date'=>$day[1],'rates'=>$out] : null;
    }

    private function cached(string $part, int $ttl): ?array
    {
        $key = "live.$part";
        $row = $this->db->one('SELECT config_value FROM kg_app_config WHERE config_key=?',[$key]);
        $old = json_decode($row['config_value']??'{}',true);
        if ($part === 'currents' && ($old['fetchedAt']??0) < time()-3600) $old['value'] = null;
        if (($old['until']??0)>time()) return $old['value'];
        if (!$this->db->one('SELECT GET_LOCK(?,0) l',[$key])['l']) return $old['value']??null;
        try {
            try { $fresh = $this->$part(); } catch (\Throwable) { $fresh = null; }
            $value = $fresh ?: ($old['value']??null);
            $this->db->run("REPLACE INTO kg_app_config(config_key,config_value,policy_version) VALUES(?,?,'live')",
                [$key,json_encode(['until'=>time()+($fresh?$ttl:($part === 'currents' ? $ttl : 60)),'value'=>$value,'fetchedAt'=>$fresh ? time() : ($old['fetchedAt']??0)],JSON_UNESCAPED_UNICODE)]);
            return $value;
        } finally {
            $this->db->one('SELECT RELEASE_LOCK(?)',[$key]);
        }
    }

    private function get(string $url,array $params,array $headers=[]): array
    {
        $url .= '?'.http_build_query($params,'','&',PHP_QUERY_RFC3986);
        if ($this->fetcher) return ($this->fetcher)($url);
        $c = curl_init($url);
        curl_setopt_array($c,[CURLOPT_HTTPHEADER=>$headers,CURLOPT_PROTOCOLS=>CURLPROTO_HTTPS,
            CURLOPT_RETURNTRANSFER=>true,CURLOPT_TIMEOUT=>3,CURLOPT_CONNECTTIMEOUT=>2,CURLOPT_MAXFILESIZE=>1000000]);
        $raw = curl_exec($c);
        return curl_getinfo($c,CURLINFO_RESPONSE_CODE)===200 ? json_decode((string)$raw,true)??[] : [];
    }

    private function news(): array
    {
        $out = [];
        foreach (['생활 경제','날씨','지역 축제'] as $q) {
            $data = $this->get('https://openapi.naver.com/v1/search/news.json',['query'=>$q,'sort'=>'date','display'=>10],
                ['X-Naver-Client-Id: '.$this->keys['KG_NAVER_ID'],'X-Naver-Client-Secret: '.$this->keys['KG_NAVER_SECRET']]);
            foreach ($data['items']??[] as $i) {
                $title = trim(strip_tags(html_entity_decode($i['title']??'', ENT_QUOTES|ENT_HTML5,'UTF-8')));
                $url = $i['originallink']??'';
                $at = strtotime($i['pubDate']??'');
                if (!$title || !$at || !filter_var($url,FILTER_VALIDATE_URL) || parse_url($url,PHP_URL_SCHEME)!=='https') continue;
                $source = preg_replace('/^www\./','',parse_url($url,PHP_URL_HOST));
                if (!isset($out[$title]) || $out[$title]['at'] < gmdate('c',$at))
                    $out[$title] = ['title'=>$title,'url'=>$url,'source'=>$source,'at'=>gmdate('c',$at)];
            }
        }
        usort($out,fn($a,$b)=>$b['at']<=>$a['at']);
        return array_slice($out,0,10);
    }

    private function currents(): array
    {
        $out = [];
        foreach ([null, 'arts_culture_entertainment'] as $category) {
            $params = ['language'=>'ko', 'page_size'=>20];
            if ($category !== null) $params['category'] = $category;
            $data = $this->get('https://api.currentsapi.services/v2/latest-news', $params,
                ['Authorization: Bearer '.$this->keys['KG_CURRENTS_KEY']]);
            $accepted = 0;
            foreach ($data['news']??[] as $item) {
                if (!is_array($item)) continue;
                $title = trim((string)($item['title']??''));
                $url = (string)($item['url']??'');
                $parts = parse_url($url);
                $at = strtotime((string)($item['published']??''));
                if ($title === '' || !$at || !filter_var($url,FILTER_VALIDATE_URL) || !is_array($parts)
                    || ($parts['scheme']??'') !== 'https' || empty($parts['host']) || isset($parts['user']) || isset($parts['pass'])) continue;
                $source = preg_replace('/^www\./','',$parts['host']);
                $out[$url] = ['title'=>$title,'url'=>$url,'source'=>$source,'at'=>gmdate('c',$at)];
                if (++$accepted >= 10) break;
            }
        }
        usort($out,fn($a,$b)=>$b['at']<=>$a['at']);
        return array_slice($out,0,20);
    }

    private function weather(): ?array
    {
        $key = rawurldecode($this->keys['KG_DATA_GO_KEY']);
        $kst = time()+9*3600-45*60;
        $w = $this->get('https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst',
            ['serviceKey'=>$key,'dataType'=>'JSON','nx'=>60,'ny'=>127,'base_date'=>gmdate('Ymd',$kst),'base_time'=>gmdate('H00',$kst)]);
        $v = array_column($w['response']['body']['items']['item']??[],'obsrValue','category');
        if (!is_numeric($v['T1H']??null) || !isset($v['PTY'])) return null;
        $a = $this->get('https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty',
            ['serviceKey'=>$key,'returnType'=>'json','stationName'=>'중구','dataTerm'=>'DAILY','ver'=>'1.3']);
        $pm = $a['response']['body']['items'][0]['pm10Value']??null;
        $pm = is_numeric($pm) && $pm >= 0 ? (int) $pm : null;
        [$sky,$text] = match ((int)$v['PTY']) {
            3,7=>['snow','눈'], 2,6=>['snow','비 또는 눈'], 0=>['cloud','강수 없음'], default=>['rain','비']
        };
        return ['city'=>'서울','temp'=>(float)$v['T1H'],'sky'=>$sky,'text'=>$text,'pm10'=>$pm,
            'pm10Grade'=>$pm === null ? null : ($pm<=30?'좋음':($pm<=80?'보통':($pm<=150?'나쁨':'매우 나쁨')))];
    }

    private function shows(): ?array
    {
        $day = new \DateTimeImmutable('monday this week',new \DateTimeZone('Asia/Seoul'));
        $data = $this->events->feed(['from'=>$day->format('Y-m-d'),'to'=>$day->modify('+6 days')->format('Y-m-d')]);
        if (!$data['on'] || $data['sample']) return null;
        return ['count'=>$data['total'],'items'=>array_map(fn($i)=>['title'=>$i['title'],'place'=>$i['place'],'source'=>$i['src'] === 'tour' ? '한국관광공사' : 'KOPIS','url'=>'#/events'],array_slice($data['items'],0,8))];
    }
}
