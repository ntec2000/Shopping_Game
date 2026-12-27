<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 도로명주소 찾기: 회원만, 1분에 20번까지. 행정안전부 도로명주소 검색 API를 서버가 대신 부른다.
 * 승인키는 설정(jusoKey)에만 두고 화면에는 보내지 않는다. 찾은 말과 결과는 기록하지 않는다.
 */
final class AddressSearch
{
    private const API = 'https://business.juso.go.kr/addrlink/addrLinkApi.do';
    private $http;
    public function __construct(private readonly array $cfg, ?callable $http = null)
    {
        $this->http = $http ?? [LocalHttp::class, 'request'];
    }

    public function handle(string $method, array $headers, string $q, int $now): array
    {
        try {
            if ($method !== 'GET') return self::error(405, 'METHOD_NOT_ALLOWED');
            if (isset($headers['origin']) && $headers['origin'] !== ($this->cfg['origin'] ?? null)) return self::error(403, 'FORBIDDEN_ORIGIN');
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/D', $headers['authorization'] ?? '', $m) !== 1) return self::error(401, 'UNAUTHORIZED');
            if (!LocalHttp::localUrl($this->cfg['synapse'] ?? null)) return self::error(503, 'DISABLED');
            [$s, $who] = ($this->http)('GET', rtrim((string) $this->cfg['synapse'], '/') . '/_matrix/client/v3/account/whoami', $m[1], null);
            if ($s === 0 || $s >= 500) return self::error(502, 'MATRIX_ERROR');
            $me = $who['user_id'] ?? null;
            if ($s !== 200 || !is_string($me) || $me === '') return self::error(401, 'UNAUTHORIZED');
            $key = (string) ($this->cfg['jusoKey'] ?? '');
            if (strlen($key) < 10) return self::error(501, 'NO_KEY'); // 키를 넣기 전에는 화면이 직접 입력으로 바꾼다
            if (!LocalHttp::perMinute((string) ($this->cfg['rateDir'] ?? ''), 'addr:' . $me, 20, $now)) return self::error(429, 'RATE_LIMITED');
            $q = trim(preg_replace('/\s+/u', ' ', $q) ?? '');
            $len = mb_strlen($q, 'UTF-8');
            if ($len < 2 || $len > 40 || preg_match('/[%=<>\[\]]/', $q) === 1 || preg_match('/^[\d\s\-]+$/', $q) === 1) return [200, ['items' => [], 'hint' => '도로명, 건물 이름, 동 이름을 두 글자 이상 적어 주세요.']];
            [$s, $r] = ($this->http)('GET', self::API . '?' . http_build_query(['confmKey' => $key, 'currentPage' => 1, 'countPerPage' => 10, 'keyword' => $q, 'resultType' => 'json']), '', null);
            $c = $r['results']['common'] ?? null;
            if ($s !== 200 || !is_array($c)) return self::error(502, 'ADDRESS_ERROR');
            $code = (string) ($c['errorCode'] ?? '');
            if (in_array($code, ['E0001', 'E0014', '-999'], true)) { error_log('[talk-api] address ' . $code); return self::error(503, 'ADDRESS_KEY'); }
            if ($code !== '0') return [200, ['items' => [], 'hint' => '조금 더 자세히 적어 주세요.']];
            $items = [];
            foreach (array_slice(is_array($r['results']['juso'] ?? null) ? $r['results']['juso'] : [], 0, 10) as $j) {
                $road = self::str($j['roadAddrPart1'] ?? null, 120); $zip = self::str($j['zipNo'] ?? null, 5);
                if ($road === '' || preg_match('/^\d{5}$/', $zip) !== 1) continue;
                $items[] = ['road' => $road, 'extra' => self::str($j['roadAddrPart2'] ?? null, 80), 'jibun' => self::str($j['jibunAddr'] ?? null, 120), 'zip' => $zip];
            }
            return [200, ['items' => $items]];
        } catch (\Throwable $t) {
            error_log('[talk-api] address 실패: ' . get_class($t));
            return self::error(503, 'ADDRESS_ERROR');
        }
    }

    private static function str(mixed $v, int $max): string
    {
        return is_string($v) ? mb_substr(trim(preg_replace('/[\x00-\x1f\x7f]/u', '', $v) ?? ''), 0, $max, 'UTF-8') : '';
    }
    private static function error(int $status, string $code): array { return [$status, ['code' => $code]]; }
}
