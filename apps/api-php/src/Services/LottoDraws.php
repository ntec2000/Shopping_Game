<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * 로또 6/45 역대 당첨 번호 모음 (통계 조합 화면용, 돈·포인트와 무관).
 * 새 회차는 동행복권 공개 자료에서 가져오고(관리자 버튼·cron·6시간마다 첫 요청), 실패하면 관리자가 붙여 넣는다.
 */
final class LottoDraws
{
    /** 공개 조회 주소 (회차 번호를 붙임). 바뀌면 config.php KG_LOTTO_URL 로 덮어쓴다 */
    public string $url = 'https://www.dhlottery.co.kr/lt645/selectPstLt645InfoNew.do?srchDir=center&srchLtEpsd=';
    public ?\Closure $fetcher = null;
    private const MAX_BYTES = 2_000_000, AUTO_EVERY_MS = 6 * 3_600_000;

    public function __construct(private readonly Db $db) {}

    /** 화면용: 전체 회차를 짧은 배열로 [회차, 날짜, n1..n6, 보너스] */
    public function feed(): array
    {
        $this->autoSync();
        $rows = $this->db->all('SELECT round, draw_date, n1, n2, n3, n4, n5, n6, bonus FROM kg_lotto_draws ORDER BY round');
        return ['source' => '동행복권 공개 당첨 번호', 'count' => count($rows), 'sample'=>false,
            'draws' => array_map(fn ($r) => [(int) $r['round'], (string) ($r['draw_date'] ?? ''), (int) $r['n1'], (int) $r['n2'], (int) $r['n3'], (int) $r['n4'], (int) $r['n5'], (int) $r['n6'], (int) $r['bonus']], $rows)];
    }

    /** 6시간에 한 번만 (여러 사람이 동시에 와도 한 명만 시도) */
    private function autoSync(): void
    {
        $now = $this->db->nowMs();
        $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'lotto.sync'");
        if ($row && $now - (int) $row['config_value'] < self::AUTO_EVERY_MS) return;
        $ok = $this->db->run("INSERT INTO kg_app_config (config_key, config_value, policy_version) VALUES ('lotto.sync', ?, 'auto') ON DUPLICATE KEY UPDATE config_value = IF(CAST(config_value AS UNSIGNED) < ?, VALUES(config_value), config_value)",
            [(string) $now, $now - self::AUTO_EVERY_MS])->rowCount();
        if ($ok > 0) $this->sync(5);
    }

    public function latest(): int { return (int) ($this->db->one('SELECT MAX(round) AS r FROM kg_lotto_draws')['r'] ?? 0); }

    /** CLI only. Resume holes after an interrupted import, including holes below a manual entry. */
    public function backfill(): array
    {
        if (!$this->db->one("SELECT GET_LOCK('kg.lotto.backfill',0) ok")['ok'])
            return ['added'=>0,'latest'=>$this->latest(),'error'=>'이미 수집 중이에요'];
        try {
            $html = $this->get('https://www.dhlottery.co.kr/lt645/result');
            if (!preg_match('/id=["\']opt_val["\'][^>]*value=["\']([1-9]\d{0,3})["\']/i',$html??'',$m))
                return ['added'=>0,'latest'=>$this->latest(),'error'=>'최신 회차를 확인할 수 없어요'];
            $known = array_flip(array_column($this->db->all('SELECT round FROM kg_lotto_draws'),'round'));
            $added=0;
            $error=null;
            for ($r=1;$r<=(int)$m[1];$r++) {
                if (isset($known[$r])) continue;
                if (!$this->fetcher) sleep(1);
                $result=$this->sync(1,$r);
                if (!$result['added']) {
                    $error=$result['error']??"{$r}회 자료가 없어요";
                    break;
                }
                $added++;
            }
            return ['added'=>$added,'latest'=>$this->latest(),'error'=>$error];
        } finally {
            $this->db->one("SELECT RELEASE_LOCK('kg.lotto.backfill')");
        }
    }

    /** 다음 회차부터 최대 $max개 가져오기. 아직 추첨 전이거나 실패하면 멈춘다 */
    public function sync(int $max = 60, ?int $start = null): array
    {
        $added = 0; $from = $start ?? ($this->latest() + 1); $err = null;
        for ($r = $from; $r < $from + max(1, min(300, $max)); $r++) {
            if ($r>$from && !$this->fetcher) sleep(1);
            $raw = $this->get(str_contains($this->url,'{round}') ? str_replace('{round}',(string)$r,$this->url) : $this->url.$r);
            $j = $raw === null ? null : json_decode($raw, true);
            if (!is_array($j)) { $err = '공개 자료를 읽지 못했어요(주소가 바뀌었을 수 있어요)'; break; }
            if (isset($j['data']['list']) && is_array($j['data']['list'])) {
                $match = null;
                foreach ($j['data']['list'] as $draw) {
                    if ((int)($draw['ltEpsd']??0)===$r) { $match = $draw; break; }
                }
                if (!$match) break;
                $d = (string)($match['ltRflYmd']??'');
                $date = \DateTimeImmutable::createFromFormat('!Ymd',$d);
                if (!$date || $date->format('Ymd')!==$d) { $err = "{$r}회 날짜 오류"; break; }
                $j = ['returnValue'=>'success','drwNo'=>$r,'drwNoDate'=>$date->format('Y-m-d'),'bnusNo'=>$match['bnsWnNo']??0];
                foreach (range(1,6) as $k) $j["drwtNo$k"] = $match["tm{$k}WnNo"]??0;
            }
            if (($j['returnValue'] ?? '') !== 'success') break; // 아직 추첨 전
            $n = array_map(fn ($k) => (int) ($j["drwtNo$k"] ?? 0), [1, 2, 3, 4, 5, 6]);
            $date = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($j['drwNoDate'] ?? '')) ? $j['drwNoDate'] : null;
            if ((int) ($j['drwNo'] ?? 0) !== $r || !self::valid($n, (int) ($j['bnusNo'] ?? 0))) { $err = "{$r}회 자료가 이상해요"; break; }
            $this->insert($r, $date, $n, (int) $j['bnusNo'], 'AUTO');
            $added++;
        }
        return ['added' => $added, 'latest' => $this->latest(), 'error' => $err];
    }

    public static function valid(array $n, int $bonus): bool
    {
        $all = [...$n, $bonus];
        foreach ($all as $x) if ($x < 1 || $x > 45) return false;
        return count($n) === 6 && count(array_unique($all)) === 7;
    }

    private function insert(int $round, ?string $date, array $n, int $bonus, string $src): void
    {
        sort($n);
        $this->db->run('INSERT INTO kg_lotto_draws (round, draw_date, n1, n2, n3, n4, n5, n6, bonus, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE draw_date = VALUES(draw_date), n1 = VALUES(n1), n2 = VALUES(n2), n3 = VALUES(n3), n4 = VALUES(n4), n5 = VALUES(n5), n6 = VALUES(n6), bonus = VALUES(bonus), source = VALUES(source)',
            [$round, $date, ...$n, $bonus, $src]);
    }

    // ───────── 관리자 ─────────
    public function adminView(): array
    {
        $last = $this->db->one('SELECT round, draw_date, n1, n2, n3, n4, n5, n6, bonus FROM kg_lotto_draws ORDER BY round DESC LIMIT 1');
        $sync = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'lotto.sync'");
        return ['count' => (int) ($this->db->one('SELECT COUNT(*) AS n FROM kg_lotto_draws')['n'] ?? 0), 'latest' => $last,
            'lastTry' => $sync ? gmdate('c', intdiv((int) $sync['config_value'], 1000)) : null, 'url' => $this->url];
    }

    /** 붙여 넣기: 한 줄에 "회차 n1 n2 n3 n4 n5 n6 보너스 [YYYY-MM-DD]" (쉼표·탭도 됨) */
    public function paste(mixed $text): array
    {
        if (!is_string($text) || strlen($text) > 200_000) throw ApiError::badRequest('BAD_TEXT', '붙여 넣을 내용을 확인해 주세요');
        $ok = 0; $bad = [];
        foreach (preg_split('/\R/', trim($text)) as $i => $line) {
            if (trim($line) === '') continue;
            $p = preg_split('/[\s,\t]+/', trim($line));
            $date = isset($p[8]) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $p[8]) ? $p[8] : null;
            $nums = array_map('intval', array_slice($p, 0, 8));
            if (count($nums) < 8 || $nums[0] < 1 || $nums[0] > 9999 || !self::valid(array_slice($nums, 1, 6), $nums[7])) { if (count($bad) < 10) $bad[] = $i + 1; continue; }
            $this->insert($nums[0], $date, array_slice($nums, 1, 6), $nums[7], 'ADMIN');
            $ok++;
        }
        return ['added' => $ok, 'badLines' => $bad, 'latest' => $this->latest()];
    }

    private function get(string $url): ?string
    {
        if ($this->fetcher) return ($this->fetcher)($url);
        if (!function_exists('curl_init')) return null;
        $ch = curl_init($url);
        $buf = '';
        curl_setopt_array($ch, [
            CURLOPT_HTTPHEADER => ['User-Agent: KkakkabaReward-Lotto/1.0', 'Accept: application/json, text/html'],
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 8,
            CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$buf) { $buf .= $chunk; return strlen($buf) > self::MAX_BYTES ? 0 : strlen($chunk); },
        ]);
        $ok = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        if ($ok === false || $code !== 200) { error_log("[kg-api] 로또 공개 자료 실패 $code"); return null; }
        return $buf;
    }
}
