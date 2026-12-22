<?php
declare(strict_types=1);

/** 운영 스위치와 인증·횟수·동시 실행 검사를 통과한 로컬 대화 전용. */
final class AxChat
{
    public const MODEL = 'hf.co/Ghiwook/A.X-4.0-Light-Q4_K_M-GGUF:Q4_K_M';
    public const URL = 'http://127.0.0.1:11434/api/chat';
    private const UNKNOWN = '안내에 없는 수치는 알 수 없어요. 앱에서 현재 조건을 확인해 주세요.';
    private const RULES = [
        '/현금|환전|cash/iu' => '포인트는 현금으로 바꿀 수 없어요.',
        '/주문|배송|택배|delivery|order/iu' => '개인 주문의 도착일은 알 수 없어요. 내 주문에서 확인하거나 가게에 톡으로 문의해 주세요.',
        '/친구|friend/iu' => '친구 탭에서 친구 추가를 열어 주세요. QR로도 추가할 수 있어요.',
        '/설정|settings/iu' => '마이에서 설정을 열어 주세요.',
        '/카지노|casino/iu' => '카지노 형태의 게임에는 포인트가 적립되지 않아요.',
        '/쇼핑|할인|쿠폰|가게|coupon/iu' => '쇼핑 탭에서 가게와 상품을 확인해 주세요. 가게별 조건이 달라요.',
        '/포인트|적립|보상|게임|point/iu' => '리워드의 오늘의 포인트에서 적립 활동을 확인하세요. 대상 게임은 승패와 관계없이 끝까지 마쳐야 해요.',
    ];

    public static function answer(array $b, int $timeout, ?callable $emit, ?callable $transport = null): string
    {
        $q = $b['messages'][array_key_last($b['messages'])]['text'];
        $facts = [];
        foreach (self::RULES as $pattern => $fact) {
            if (preg_match($pattern, $q)) $facts[] = $fact;
        }
        // 정책은 모델이 지어내지 않게 승인된 문구에서만 골라 답한다.
        $amount = preg_match('/\p{N}|얼마|몇|금액|수량|한도|가격|이율|비율|퍼센트|몇점|how much|how many/iu', $q);
        if ($facts || $amount) {
            $parts = array_slice($facts, 0, $amount ? 1 : 2);
            if ($amount) $parts[] = self::UNKNOWN;
            foreach ($parts as $i => $part) if ($emit) $emit(($i ? ' ' : '') . $part);
            return implode(' ', $parts);
        }

        $payload = ['model'=>self::MODEL, 'stream'=>true, 'messages'=>[
            ['role'=>'system','content'=>'까까바톡 도우미입니다. 마지막 질문의 언어로 공손하게 두 문장 이내로 답하세요. 앱 정책이나 수치, 회원 정보는 추측하지 말고 모른다고 답하세요.'],
            ...array_map(fn($m)=>['role'=>$m['role'],'content'=>$m['text']], $b['messages']),
        ], 'options'=>['num_predict'=>96,'num_ctx'=>4096,'num_thread'=>4,'temperature'=>0.2]];
        $text = $buffer = '';
        $done = $limited = false;
        $consume = static function (string $bytes) use (&$buffer,&$done,&$text,&$limited,$emit): void {
            $buffer .= $bytes;
            if (strlen($buffer)>65536) throw new RuntimeException('FRAME');
            while (($pos=strpos($buffer,"\n"))!==false) {
                $line=trim(substr($buffer,0,$pos));
                $buffer=substr($buffer,$pos+1);
                if ($line==='') continue;
                $frame=json_decode($line,true,12,JSON_THROW_ON_ERROR);
                $piece=$frame['message']['content']??null;
                if ($done || isset($frame['error']) || !is_string($piece) || !is_bool($frame['done']??null)) throw new RuntimeException('FRAME');
                $done=$frame['done'];
                if ($limited || $piece==='') continue;
                if (preg_match('/\p{N}/u',$piece)) {
                    $piece=($text!==''?"\n":'').self::UNKNOWN;
                    $limited=true;
                }
                $piece=mb_substr($piece,0,240-mb_strlen($text));
                $text.=$piece;
                if ($emit && $piece!=='') $emit($piece);
            }
        };
        ($transport ?? [self::class,'request'])($payload, $timeout, $consume);
        if ($buffer!=='') $consume("\n");
        if (!$done || trim($text)==='') throw new RuntimeException('INCOMPLETE');
        return $text;
    }

    private static function request(array $payload, int $timeout, callable $consume): void
    {
        $c=curl_init(self::URL);
        curl_setopt_array($c, [
            CURLOPT_POST=>true, CURLOPT_POSTFIELDS=>json_encode($payload, JSON_THROW_ON_ERROR),
            CURLOPT_HTTPHEADER=>['Content-Type: application/json'], CURLOPT_PROXY=>'',
            CURLOPT_FOLLOWLOCATION=>false, CURLOPT_CONNECTTIMEOUT=>3, CURLOPT_TIMEOUT=>$timeout,
            CURLOPT_WRITEFUNCTION=>static function ($ch,string $chunk) use ($consume): int {
                if (connection_aborted() || curl_getinfo($ch,CURLINFO_RESPONSE_CODE)!==200) return 0;
                $consume($chunk);
                return strlen($chunk);
            },
        ]);
        if (!curl_exec($c) || curl_getinfo($c,CURLINFO_RESPONSE_CODE)!==200) throw new RuntimeException('LOCAL_AI');
    }
}
