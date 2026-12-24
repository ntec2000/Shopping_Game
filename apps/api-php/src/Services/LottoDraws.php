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
    private const MAX_BYTES = 2_000_000, AUTO_EVERY_MS = 6 * 3_600_000, DUE_EVERY_MS = 1_800_000;

    public function __construct(private readonly Db $db) {}

    /** 화면용: 전체 회차를 짧은 배열로 [회차, 날짜, n1..n6, 보너스] */
    public function feed(): array
    {
        $this->autoSync();
        $rows = $this->db->all('SELECT round, draw_date, n1, n2, n3, n4, n5, n6, bonus FROM kg_lotto_draws ORDER BY round');
        return ['source' => '동행복권 공개 당첨 번호', 'count' => count($rows), 'sample'=>false, 'checkedAt' => ($ok = $this->db->one("SELECT config_value v FROM kg_app_config WHERE config_key = 'lotto.ok'")) ? Db::iso((int) $ok['v']) : null,
            'draws' => array_map(fn ($r) => [(int) $r['round'], (string) ($r['draw_date'] ?? ''), (int) $r['n1'], (int) $r['n2'], (int) $r['n3'], (int) $r['n4'], (int) $r['n5'], (int) $r['n6'], (int) $r['bonus']], $rows)];
    }

    /** 지난 회차 모음 파일(회차, 날짜, 번호 6개, 보너스). 비면 쓰지 않는다 */
    public string $seed = '';
    /** 빠진 회차를 파일에서 한꺼번에 채운다. 이미 있는 회차(관리자가 넣은 것 포함)는 건드리지 않는다 */
    private function plant(): void
    {
        if ($this->seed === '' || !is_file($this->seed)) return;
        $rows = json_decode((string) file_get_contents($this->seed), true);
        if (!is_array($rows) || !$rows || (int) $this->db->one('SELECT COUNT(*) n FROM kg_lotto_draws WHERE round <= ?', [(int) end($rows)[0]])['n'] >= count($rows)) return;
        foreach (array_chunk(array_filter($rows, fn ($r) => is_array($r) && count($r) === 9 && self::valid(array_slice($r, 2, 6), (int) $r[8])), 300) as $some)
            $this->db->run('INSERT IGNORE INTO kg_lotto_draws (round, draw_date, n1, n2, n3, n4, n5, n6, bonus, source) VALUES ' . implode(',', array_fill(0, count($some), "(?,?,?,?,?,?,?,?,?,'AUTO')")), array_merge(...$some));
    }
    /** 지금까지 추첨했어야 할 회차. 1회는 2002-12-07(토), 매주 토요일 밤 9시(한국)면 결과가 나온다 */
    public static function due(int $nowMs): int { return intdiv($nowMs - 1_039_262_400_000, 604_800_000) + 1; }

    /** 6시간에 한 번만, 새 회차가 나왔을 때는 30분에 한 번 (여러 사람이 동시에 와도 한 명만 시도) */
    private function autoSync(): void
    {
        $this->plant();
        $now = $this->db->nowMs(); $every = self::due($now) > $this->latest() ? self::DUE_EVERY_MS : self::AUTO_EVERY_MS;
        $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'lotto.sync'");
        if ($row && $now - (int) $row['config_value'] < $every) return;
        $ok = $this->db->run("INSERT INTO kg_app_config (config_key, config_value, policy_version) VALUES ('lotto.sync', ?, 'auto') ON DUPLICATE KEY UPDATE config_value = IF(CAST(config_value AS UNSIGNED) < ?, VALUES(config_value), config_value)",
            [(string) $now, $now - $every])->rowCount();
        if ($ok > 0) $this->sync(2);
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
            $this->plant();
            $added=0;
            $error=null;
            for ($r=1;$r<=(int)$m[1];$r++) {
                if ($this->db->one('SELECT 1 FROM kg_lotto_draws WHERE round = ?', [$r])) continue;
                if (!$this->fetcher) sleep(1);
                $result=$this->sync(1,$r);
                if (!$result['added']) {
                    $error=$result['error']??"{$r}회 자료가 없어요";
                    break;
                }
                $added += $result['added'];
            }
            return ['added'=>$added,'latest'=>$this->latest(),'error'=>$error];
        } finally {
            $this->db->one("SELECT RELEASE_LOCK('kg.lotto.backfill')");
        }
    }

    /** 다음 회차부터 최대 $max번 물어본다(공식 자료는 한 번에 앞뒤 10회차를 준다). 아직 추첨 전이거나 실패하면 멈춘다 */
    public function sync(int $max = 60, ?int $start = null): array
    {
        $added = 0; $r = $start ?? ($this->latest() + 1); $err = null; $read = false;
        for ($i = 0; $i < max(1, min(300, $max)); $i++, $r++) {
            if ($i && !$this->fetcher) sleep(1);
            $raw = $this->get(str_contains($this->url,'{round}') ? str_replace('{round}',(string)$r,$this->url) : $this->url.$r);
            $j = $raw === null ? null : json_decode($raw, true);
            if (!is_array($j)) { $err = '공개 자료를 읽지 못했어요(주소가 바뀌었을 수 있어요)'; break; }
            $list = $j['data']['list'] ?? null; $read = true;
            if (!is_array($list)) { // 예전 모양: 한 회차씩
                if (($j['returnValue'] ?? '') !== 'success') break; // 아직 추첨 전
                $list = [['ltEpsd' => $j['drwNo'] ?? 0, 'ltRflYmd' => str_replace('-', '', (string) ($j['drwNoDate'] ?? '')), 'bnsWnNo' => $j['bnusNo'] ?? 0] + array_combine(array_map(fn ($k) => "tm{$k}WnNo", range(1, 6)), array_map(fn ($k) => $j["drwtNo$k"] ?? 0, range(1, 6)))];
            }
            $got = [];
            foreach ($list as $x) {
                $n = array_map(fn ($k) => (int) ($x["tm{$k}WnNo"] ?? 0), range(1, 6)); $d = (string) ($x['ltRflYmd'] ?? ''); $date = \DateTimeImmutable::createFromFormat('!Ymd', $d);
                if ((int) ($x['ltEpsd'] ?? 0) > 0 && $date && $date->format('Ymd') === $d && self::valid($n, (int) ($x['bnsWnNo'] ?? 0))) $got[(int) $x['ltEpsd']] = [$date->format('Y-m-d'), $n, (int) $x['bnsWnNo']];
            }
            if (!$list) break; // 아직 추첨 전
            if (!isset($got[$r])) { $err = "{$r}회 자료가 이상해요"; break; }
            foreach ($got as $round => [$date, $n, $b]) $added += $this->insert($round, $date, $n, $b, 'AUTO') === 1 ? 1 : 0;
            $r = max(array_keys($got));
        }
        if ($read && !$err) $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('lotto.ok', ?, 'auto')", [(string) $this->db->nowMs()]);
        return ['added' => $added, 'latest' => $this->latest(), 'error' => $err];
    }

    public static function valid(array $n, int $bonus): bool
    {
        $all = [...$n, $bonus];
        foreach ($all as $x) if ($x < 1 || $x > 45) return false;
        return count($n) === 6 && count(array_unique($all)) === 7;
    }

    private function insert(int $round, ?string $date, array $n, int $bonus, string $src): int
    {
        sort($n);
        return $this->db->run('INSERT INTO kg_lotto_draws (round, draw_date, n1, n2, n3, n4, n5, n6, bonus, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE draw_date = VALUES(draw_date), n1 = VALUES(n1), n2 = VALUES(n2), n3 = VALUES(n3), n4 = VALUES(n4), n5 = VALUES(n5), n6 = VALUES(n6), bonus = VALUES(bonus), source = VALUES(source)',
            [$round, $date, ...$n, $bonus, $src])->rowCount();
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
