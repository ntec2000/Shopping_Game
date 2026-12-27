<?php
declare(strict_types=1);
require_once __DIR__ . '/NewsFeed.php';

/**
 * 도시 날씨: 기상청 1시간 단위 동네예보(RSS)를 시간별 24칸과 날짜별 네 칸으로 줄인다. 열쇠와 설정이 필요 없다.
 * 도시는 아래 목록뿐이고, 회원의 위치는 받지 않는다. 도시마다 30분에 한 번만 새로 받는다.
 */
final class Weather
{
    /** 도시 => [기상청 동네 번호, 응답 제목에 꼭 있어야 하는 말]. 번호가 바뀌면 기상청은 서울 날씨를 대신 주므로 말로 확인한다 */
    public const CITIES = [
        'seoul' => ['1114055000', '서울특별시 중구'], 'incheon' => ['2820052100', '인천광역시'], 'suwon' => ['4111565000', '수원시'], 'chuncheon' => ['5111060000', '춘천시'], 'gangneung' => ['5115054000', '강릉시'],
        'cheongju' => ['4311168000', '청주시'], 'daejeon' => ['3011053000', '대전광역시'], 'sejong' => ['3611055000', '세종특별자치시'], 'jeonju' => ['5211151000', '전주시'], 'gwangju' => ['1221056000', '동구 계림'], 'mokpo' => ['1211051000', '목포시'], 'yeosu' => ['1213060000', '여수시'],
        'daegu' => ['2711056500', '대구광역시'], 'andong' => ['4717063000', '안동시'], 'pohang' => ['4711155000', '포항시'], 'ulleung' => ['4794025000', '울릉군'], 'ulsan' => ['3114056000', '울산광역시'], 'busan' => ['2611051000', '부산광역시'], 'changwon' => ['4812154000', '창원시'], 'jeju' => ['5011058000', '제주시'],
    ];
    /** @var callable(array<string,string>): array<string,string> */
    private $http;
    public function __construct(private readonly string $dir, ?callable $http = null) { $this->http = $http ?? NewsFeed::download(...); }

    /** @return array{city:string,at:string,hours:list<array>,days:list<array>}|null 모르는 도시이거나 받은 것이 없으면 null */
    public function get(string $city, int $now): ?array
    {
        if (!isset(self::CITIES[$city])) return null;
        LocalHttp::directory($this->dir);
        $file = $this->dir . "/w-$city.json";
        $h = fopen($this->dir . "/w-$city.lock", 'c');
        if ($h === false) throw new \RuntimeException('STORAGE');
        try {
            $mine = flock($h, LOCK_EX | LOCK_NB) || (is_file($file) ? false : flock($h, LOCK_EX)); // 누가 받는 중이면 먼저 받은 것을 준다
            $old = json_decode((string) @file_get_contents($file), true) ?: ['next' => 0, 'data' => null, 'got' => 0];
            if ($mine && $old['next'] <= $now) {
                [$zone, $must] = self::CITIES[$city];
                $new = self::read((string) (($this->http)([$city => 'https://www.weather.go.kr/w/rss/dfs/hr1-forecast.do?zone=' . $zone])[$city] ?? ''), $must);
                $old = $new ? ['next' => $now + 1800, 'data' => self::join($old['got'] > $now - 21600 ? $old['data'] : null, $new, $now), 'got' => $now] : ['next' => $now + 60] + $old;
                if (file_put_contents("$file.new", json_encode($old, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)) === false || !rename("$file.new", $file)) throw new \RuntimeException('STORAGE');
            }
            // 여섯 시간이 지난 예보는 틀릴 수 있어 보이지 않는다
            return $old['data'] && $old['got'] > $now - 21600 ? ['city' => $city] + $old['data'] : null;
        } finally { flock($h, LOCK_UN); fclose($h); }
    }

    /** 새 예보는 두 시간쯤 뒤부터 시작한다. 그 사이의 시간과 오늘 지나간 최고·최저는 앞서 받은 예보에서 잇는다 */
    private static function join(?array $old, array $new, int $now): array
    {
        if ($old === null) return $new;
        $first = strtotime($new['hours'][0]['at']);
        $new['hours'] = [...array_values(array_filter($old['hours'], static fn ($x) => ($t = strtotime($x['at'])) < $first && $t > $now - 3600)), ...$new['hours']];
        $was = array_column($old['days'], null, 'date');
        foreach ($new['days'] as &$d) if (isset($was[$d['date']]) && $d['date'] === $new['days'][0]['date']) { $d['min'] = min($d['min'], $was[$d['date']]['min']); $d['max'] = max($d['max'], $was[$d['date']]['max']); }
        return $new;
    }

    private static function read(string $raw, string $must): ?array
    {
        $item = NewsFeed::xml($raw)?->channel->item;
        if (!$item || !str_contains((string) $item->category, $must)) return null;
        $tm = \DateTimeImmutable::createFromFormat('!YmdHi', (string) $item->description->header->tm, new \DateTimeZone('Asia/Seoul'));
        if (!$tm) return null;
        $hours = []; $days = [];
        foreach ($item->description->body->data ?? [] as $d) {
            $t = (string) $d->temp; $day = (int) $d->day; $hour = (int) $d->hour;
            if (!is_numeric($t) || $t < -50 || $t > 60 || $day < 0 || $day > 5 || $hour < 1 || $hour > 24) continue;
            $at = $tm->setTime(0, 0)->modify("+$day day")->modify("+$hour hour");
            $num = static fn (\SimpleXMLElement $x, float $lo, float $hi): ?float => is_numeric((string) $x) && (float) $x >= $lo && (float) $x <= $hi ? round((float) $x, 1) : null;
            $x = ['at' => $at->format('c'), 'temp' => round((float) $t, 1), 'sky' => NewsFeed::sky($d), 'text' => LocalHttp::clean((string) $d->wfKor, 10), 'pop' => $num($d->pop, 0, 100), 'rain' => $num($d->pcp, 0, 500), 'snow' => $num($d->sno, 0, 500), 'hum' => $num($d->reh, 0, 100), 'wind' => $num($d->ws, 0, 100), 'dir' => LocalHttp::clean((string) $d->wdKor, 4)];
            if (count($hours) < 30) $hours[] = $x; // 30분 전에 받은 것에서도 24시간이 남게
            $k = $tm->modify("+$day day")->format('Y-m-d');
            $w = $days[$k] ?? ['date' => $k, 'min' => 99.0, 'max' => -99.0, 'pop' => 0.0, 'skies' => []];
            foreach ([$x['temp'], $num($d->tmn, -50, 60), $num($d->tmx, -50, 60)] as $v) if ($v !== null) { $w['min'] = min($w['min'], $v); $w['max'] = max($w['max'], $v); }
            $w['pop'] = max($w['pop'], $x['pop'] ?? 0); $w['skies'][$x['sky']] = ($w['skies'][$x['sky']] ?? 0) + 1;
            $days[$k] = $w;
        }
        if (!$hours) return null;
        $out = [];
        foreach ($days as $w) { // 비나 눈이 한 번이라도 있으면 그것을, 아니면 더 오래 이어진 하늘을 그날의 그림으로
            $s = $w['skies']; arsort($s); unset($w['skies']);
            $out[] = $w + ['sky' => isset($s['snow']) ? 'snow' : (isset($s['rain']) ? 'rain' : array_key_first($s))];
        }
        return ['at' => $tm->format('c'), 'hours' => $hours, 'days' => $out];
    }
}
