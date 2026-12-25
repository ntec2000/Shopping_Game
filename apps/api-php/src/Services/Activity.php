<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

/** 클라이언트가 알린 활동. 원문과 방 정보는 받지 않는다. */
final class Activity
{
    private const ACTS = ['talk', 'post', 'comment', 'answer', 'market', 'work', 'news', 'ai', 'card', 'money', 'pet', 'friend', 'game'];

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    private function linked(string $uid, bool $lock = false): void
    {
        if (!$this->db->one('SELECT 1 FROM kg_matrix_accounts WHERE user_id = ?' . ($lock ? ' FOR UPDATE' : ''), [$uid])) {
            throw new ApiError(401, 'MATRIX_LINK_REQUIRED', '톡 계정으로 로그인해 주세요');
        }
    }

    public function listing(string $uid): array
    {
        $this->linked($uid);
        $today = (new TodayPoints($this->db, $this->cfg))->today();
        $day = $today['day'];
        $dailyPoints = array_column($today['rows'], 'points', 'id');
        // 이전 날짜 키와 새 키 모두 세 번째 항목이 활동 이름이다.
        $keys = array_flip(array_column($this->db->all(
            "SELECT DISTINCT SUBSTRING_INDEX(SUBSTRING_INDEX(source_key, ':', 3), ':', -1) AS act
             FROM kg_reward_ledger WHERE user_id=? AND source_key LIKE 'activity:%'
             AND created_at >= DATE_SUB(?, INTERVAL 9 HOUR) AND created_at < DATE_ADD(?, INTERVAL 15 HOUR)",
            [$uid, "$day 00:00:00", "$day 00:00:00"],
        ), 'act'));
        $points = max(0, min(1000, (int) $this->cfg->get('activity.points')));
        return ['rows' => array_map(fn ($act) => ['id' => $act, 'points' => $dailyPoints[$act] ?? $points,
            'done' => isset($keys[$act])], self::ACTS)];
    }

    /** 지갑 잠금과 요청 멱등 처리는 App의 단일 트랜잭션에서 수행한다. */
    public function claim(string $uid, array $body, bool $judged = false): array
    {
        ContextCards::only($body, ['act', 'ref', 'game']);
        $ref = $body['ref'] ?? null;
        if (array_key_exists('ref', $body) && (!is_string($ref) || !preg_match('/^[a-z0-9]{16,64}$/D', $ref))) {
            throw ApiError::badRequest('INVALID_REQUEST', '활동 식별값을 확인하세요.');
        }
        $act = $body['act'] ?? null;
        if (!is_string($act) || !in_array($act, self::ACTS, true)) {
            throw ApiError::badRequest('INVALID_REQUEST', '없는 활동이에요');
        }
        if (array_key_exists('game', $body) && ($act !== 'game' || !is_string($body['game']) || !preg_match('/^[a-z0-9][a-z0-9_-]{0,39}$/D', $body['game']))) {
            throw ApiError::badRequest('INVALID_REQUEST', '게임 아이디를 확인하세요.');
        }
        $this->linked($uid, true);
        if (!$judged && $act === 'game' && ($body['game'] ?? null) === 'cardduel' && $this->cfg->get('features.cardduel')) return $this->paid($uid, 0); // 카드 대전은 서버가 판을 확인한 뒤(duelFinish)에만 준다
        if (in_array($body['game'] ?? null, MiniRules::IDS, true)) return $this->paid($uid, 0); // 미니게임은 서버가 판을 확인하는 mini-finish로만 준다
        $now = null;
        $game = '';
        $points = (new TodayPoints($this->db, $this->cfg))->amount($act, $body['game'] ?? null, $now);
        if ($ref !== null) {
            $source = "activity:$uid:$act:$ref";
        } else {
            // 자정을 넘어도 마지막 지급부터 60초를 센다.
            $game = $act === 'game' && isset($body['game']) && $this->cfg->get('features.todaygames') ? $body['game'] . ':' : ''; // 게임별 따로 세기는 오늘의 게임 스위치를 켰을 때만
            $source = "activity:repeat:$act:$game$now";
            if ($this->db->one(
                "SELECT 1 FROM kg_reward_ledger WHERE user_id=? AND created_at > FROM_UNIXTIME(? / 1000)
                 AND (source_key LIKE ? OR source_key LIKE ?) LIMIT 1",
                [$uid, $now - 60000, "activity:repeat:$act:%", "activity:____-__-__:$act"]
            )) $points = 0;
        }
        // 게임은 같은 게임 하루 3판까지 그날 값, 그다음은 1P
        if ($points > 1 && $ref === null && $game !== '' && (int) $this->db->one("SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id=? AND source_key LIKE ? AND created_at >= DATE_SUB(?, INTERVAL 9 HOUR)", [$uid, "activity:repeat:game:$game%", Db::kstDay($now) . ' 00:00:00'])['n'] >= 3) $points = 1;
        $got = $points === 0 ? 0 : $this->ledger->credit($uid, $points, '활동 포인트', $source, $now);
        return $this->paid($uid, $got);
    }

    private function paid(string $uid, int $got): array
    {
        $wallet = $this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid]);
        return ['credited' => $got, 'balance' => (int) ($wallet['balance'] ?? 0)];
    }

    /** 톡 글 n개(기기가 1분 동안 모아 한 번에 보냄). 1분에 한 번, 사람이 칠 수 있는 20개까지만 센다. 글·방·상대는 받지 않는다 */
    public function talk(string $uid, array $body): array
    {
        $this->on('talkpoints');
        ContextCards::only($body, ['n']);
        $n = $body['n'] ?? null;
        if (!is_int($n) || $n < 1 || $n > 1000) throw ApiError::badRequest('INVALID_REQUEST', '보낸 글 수를 확인하세요.');
        $this->linked($uid, true);
        $minute = intdiv($this->db->nowMs(), 60_000);
        $points = min($n, 20) * max(0, min(100, (int) $this->cfg->get('talk.msgPoints')));
        return $this->paid($uid, $points === 0 ? 0 : $this->ledger->credit($uid, $points, '톡 글 포인트', "talkmsg:$uid:$minute"));
    }

    /** 한 사람이 1분에 받을 수 있는 수: 작은 활동은 10번, 10P짜리는 3번, 큰 것은 1번(사람이 하는 빠르기) */
    private static function perMinute(int $base): int { return $base <= 3 ? 10 : ($base <= 10 ? 3 : 1); }
    private const ONCE = ['profile'];
    /** 서버가 직접 확인하지 못하는 큰 활동: 초대는 초대 코드로, 받은 좋아요 묶음은 셀 곳이 없어 여기서는 주지 않는다 */
    private const UNVERIFIED = ['invite', 'likes10', 'likes50', 'likes100'];
    /** 참여 포인트(놀이·노래·걷기·잠)는 두 배 대상이 아님(하루 횟수는 설정 eventDaily) */
    private const DAILY = ['play' => 5, 'sing' => 3, 'walk' => 4, 'sleep' => 1, 'call' => 3, 'photo' => 3, 'greet' => 3, 'plan' => 3, 'join' => 3, 'test' => 1, 'air' => 1];
    /** 켜는 스위치가 꺼져 있으면 없는 길처럼 */
    private function on(string $f): void { if (!$this->cfg->get("features.$f")) throw ApiError::notFound(); }
    /** 활동마다 하루 받을 수 있는 횟수(설정 eventDaily) */
    private function daily(string $kind, int $base): int
    {
        $set = $this->cfg->get('eventDaily'); $n = (int) ($set[$kind] ?? 1);
        return max(0, min(100, $n));
    }
    /** 오늘 두 배인 활동: 날짜로 정해 누구에게나 같다 */
    private function hot(string $day): array
    {
        $kinds = array_values(array_filter(array_keys($this->cfg->get('events')), fn ($k) => $k !== 'hot'));
        $kinds = array_values(array_filter($kinds, fn ($k) => !isset(self::DAILY[$k])));
        usort($kinds, fn ($a, $b) => crc32("$day:$a") <=> crc32("$day:$b"));
        return array_slice($kinds, 0, max(0, min(10, (int) $this->cfg->get('events.hot'))));
    }
    public function events(string $uid): array
    {
        $this->on('actevents');
        $this->linked($uid);
        $hot = $this->hot(Db::kstDay($this->db->nowMs())); $rows = [];
        foreach ($this->cfg->get('events') as $k => $v) if ($k !== 'hot') $rows[] = ['id' => $k, 'points' => (int) $v * (in_array($k, $hot, true) ? 2 : 1), 'hot' => in_array($k, $hot, true)];
        return ['rows' => $rows];
    }
    /** 활동 하나(좋아요, 댓글, 1촌 등). ref는 기기가 만든 그 일의 번호(같은 일은 한 번). 글·상대는 받지 않는다 */
    public function event(string $uid, array $body): array
    {
        $this->on('actevents');
        ContextCards::only($body, ['kind', 'ref', 'short']);
        $table = $this->cfg->get('events'); $kind = $body['kind'] ?? null;
        if (!is_string($kind) || $kind === 'hot' || !isset($table[$kind])) throw ApiError::badRequest('INVALID_REQUEST', '없는 활동이에요');
        $ref = in_array($kind, self::ONCE, true) ? 'once' : ($body['ref'] ?? null);
        if (!is_string($ref) || ($ref !== 'once' && !preg_match('/^[a-z0-9]{16,64}$/D', $ref))) throw ApiError::badRequest('INVALID_REQUEST', '활동 식별값을 확인하세요.');
        if (array_key_exists('short', $body) && ($kind !== 'post' || !is_bool($body['short']))) throw ApiError::badRequest('INVALID_REQUEST', '활동 내용을 확인하세요.');
        $this->linked($uid, true);
        $base = max(0, min(1000, (int) $table[$kind])); $now = $this->db->nowMs();
        $points = ($body['short'] ?? false) ? min($base, 1) : $base * (in_array($kind, $this->hot(Db::kstDay($now)), true) ? 2 : 1);
        $recent = (int) $this->db->one('SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE ? AND created_at > FROM_UNIXTIME(? / 1000)', [$uid, "evt:$uid:$kind:%", $now - 60000])['n'];
        if ($recent >= self::perMinute($base)) $points = 0;
        $from = intdiv($now + 32400000, 86400000) * 86400000 - 32400000; // 한국 날짜 0시
        $today = (int) $this->db->one('SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE ? AND created_at >= FROM_UNIXTIME(? / 1000)', [$uid, "evt:$uid:$kind:%", $from])['n'];
        if ($today >= $this->daily($kind, $base) || in_array($kind, self::UNVERIFIED, true)) $points = 0;
        // 프로필은 서버에 소개나 사진이 실제로 있을 때만
        if ($kind === 'profile' && !$this->db->one('SELECT 1 FROM kg_profiles WHERE user_id = ? AND (COALESCE(bio, \'\') <> \'\' OR avatar IS NOT NULL)', [$uid])) $points = 0;
        $got = $points === 0 ? 0 : $this->ledger->credit($uid, $points, '활동 포인트', "evt:$uid:$kind:$ref", $now);
        // 새로 센 글·댓글이면 배지 숫자도 함께 준다(화면이 새 배지를 바로 알린다)
        return $this->paid($uid, $got) + ($got > 0 && isset(BoardRank::SCORE[$kind]) && (int) $this->cfg->get('features.boardrank') === 1 ? ['counts' => (new BoardRank($this->db, $this->cfg))->counts($uid)] : []);
    }

    private const DUEL_SECONDS = 40; // 이보다 빨리 끝난 판은 사람이 둔 것으로 보지 않는다
    private static function duelKey(string $uid): string { return 'cd:' . substr(hash('sha256', $uid), 0, 33); }
    /** 카드 대전 시작: 씨앗은 서버가 뽑아 적어 둔다. 한 사람에 한 판만(새로 시작하면 앞 판은 버린다) */
    public function duelStart(string $uid, array $body): array
    {
        $this->on('cardduel'); ContextCards::only($body, []); $this->linked($uid, true);
        $k = self::duelKey($uid); $seed = random_int(1, 2147483646);
        $this->db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', [$k]);
        $this->db->run('INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES (?, UTC_TIMESTAMP(), ?)', [$k, $seed]);
        return ['seed' => $seed];
    }
    /** 카드 대전 끝: 내가 둔 수만 받아 서버가 같은 판을 처음부터 다시 돌린다. 끝까지 둔 판이면 이기든 지든 그날 게임 값 */
    public function duelFinish(string $uid, array $body): array
    {
        $this->on('cardduel'); ContextCards::only($body, ['kind', 'foe', 'level', 'rule', 'deck', 'moves']);
        ['kind' => $kind, 'foe' => $foe, 'level' => $level, 'rule' => $rule, 'deck' => $deck, 'moves' => $moves] = $body + array_fill_keys(['kind', 'foe', 'level', 'rule', 'deck', 'moves'], null);
        $data = CardDuelRules::data();
        if (!is_int($kind) || !in_array($foe, [1, 2, 3], true) || !in_array($level, [0, 1, 2], true) || !is_string($rule) || !isset($data['rules'][$rule]) || !is_array($deck) || !CardDuelRules::deckOk($kind, $deck)
            || !is_array($moves) || !array_is_list($moves) || count($moves) > 900) throw ApiError::badRequest('INVALID_REQUEST', '판 기록을 확인하세요.');
        $this->linked($uid, true);
        $k = self::duelKey($uid);
        $row = $this->db->one('SELECT TIMESTAMPDIFF(SECOND, window_start, UTC_TIMESTAMP()) s, hits FROM kg_rate_limits WHERE user_id = ? ORDER BY window_start DESC LIMIT 1 FOR UPDATE', [$k]);
        if ($row === null || (int) $row['s'] > 10800) throw ApiError::badRequest('DUEL_NOT_STARTED', '이 판은 포인트를 받을 수 없어요. 새 판을 시작해 주세요');
        if ((int) $row['s'] < self::DUEL_SECONDS) throw ApiError::badRequest('DUEL_TOO_SOON', '너무 빨리 끝난 판이에요');
        $s = CardDuelRules::start((int) $row['hits'], [$kind, $foe], [$deck, $data['decks'][$foe]], $rule); $i = 0;
        while ($s['win'] === -1) if (!CardDuelRules::play($s, $s['p'] ? CardDuelRules::think($s, $level) : ($moves[$i++] ?? null))) throw ApiError::badRequest('DUEL_BAD_MOVES', '판 기록이 규칙과 맞지 않아요');
        if ($i !== count($moves)) throw ApiError::badRequest('DUEL_BAD_MOVES', '판 기록이 규칙과 맞지 않아요');
        $this->db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', [$k]);
        return $this->claim($uid, ['act' => 'game', 'game' => 'cardduel'], true) + ['win' => $s['win']];
    }

    private function ad(array $body): string
    {
        $this->on('adpoints');
        ContextCards::only($body, ['id']);
        $id = $body['id'] ?? null;
        foreach ((new ContextCards($this->db, $this->cfg))->items() as $e) if ($e['kind'] === 'ad' && $e['id'] === $id) return $id;
        throw ApiError::badRequest('BAD_CARD', '지금 없는 광고예요');
    }
    /** 한 사람에 타이머 하나: 광고를 여러 개 열어도 마지막에 연 것만 센다. 어느 광고인지는 hits에 적는다 */
    private static function timerKey(string $uid): string { return 'av:' . substr(hash('sha256', "$uid|ad"), 0, 33); }
    private static function adTag(string $id): int { return crc32($id) & 0x7fffffff; }
    /** 가게 주인은 자기 가게 광고로 포인트를 받지 않는다 */
    private function ownAd(string $uid, string $id): bool
    {
        return str_starts_with($id, 'c-') && $this->db->one('SELECT 1 FROM kg_campaigns c JOIN kg_mall_shops s ON s.id = c.shop WHERE c.id LIKE ? AND s.owner_id = ? LIMIT 1', [substr($id, 2) . '%', $uid]) !== null;
    }

    /** 대화에 광고 키워드가 나와 광고가 보였다. 같은 광고는 하루 한 번 */
    public function adShown(string $uid, array $body): array
    {
        $id = $this->ad($body); $this->linked($uid, true);
        if ($this->ownAd($uid, $id)) return $this->paid($uid, 0);
        $day = Db::kstDay($this->db->nowMs()); $p = max(0, min(1000, (int) $this->cfg->get('ctxAd.showPoints')));
        return $this->paid($uid, $p === 0 ? 0 : $this->ledger->credit($uid, $p, '대화 속 광고', "ctxad:show:$uid:$id:$day"));
    }

    /** 광고 화면을 열었다: 시작 시각은 서버가 적는다(기기 시계는 믿지 않음) */
    public function adStart(string $uid, array $body): array
    {
        $id = $this->ad($body); $this->linked($uid);
        if ($this->ownAd($uid, $id)) throw ApiError::badRequest('OWN_AD', '내 가게 광고로는 포인트를 받을 수 없어요');
        $k = self::timerKey($uid);
        $this->db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', [$k]);
        $this->db->run('INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES (?, UTC_TIMESTAMP(), ?)', [$k, self::adTag($id)]);
        return ['seconds' => max(3, min(60, (int) $this->cfg->get('ctxAd.viewSeconds')))];
    }

    /** '완료': 서버가 적은 시작에서 정한 초가 지났고, 오늘 이 광고로 받지 않았으면 지급. 시작 표시는 한 번만 쓴다 */
    public function adDone(string $uid, array $body): array
    {
        $id = $this->ad($body); $this->linked($uid, true);
        $k = self::timerKey($uid); $need = max(3, min(60, (int) $this->cfg->get('ctxAd.viewSeconds')));
        $row = $this->db->one('SELECT TIMESTAMPDIFF(SECOND, window_start, UTC_TIMESTAMP()) s, hits FROM kg_rate_limits WHERE user_id = ? ORDER BY window_start DESC LIMIT 1 FOR UPDATE', [$k]);
        if ($row === null || (int) $row['s'] > 1800 || (int) $row['hits'] !== self::adTag($id)) throw ApiError::badRequest('AD_NOT_STARTED', '광고 화면을 다시 열어 주세요');
        if ((int) $row['s'] < $need) throw ApiError::badRequest('AD_TOO_SOON', '광고를 끝까지 봐 주세요');
        $this->db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', [$k]);
        $day = Db::kstDay($this->db->nowMs()); $p = max(0, min(10000, (int) $this->cfg->get('ctxAd.viewPoints')));
        return $this->paid($uid, $p === 0 ? 0 : $this->ledger->credit($uid, $p, '광고 보기', "ctxad:view:$uid:$id:$day"));
    }
}
