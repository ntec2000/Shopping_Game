<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/**
 * v10 손님 쪽: 내림 경매·흥정·보증금·구독 회원(모의)·함께 깎기, 팝업 광고 보기, 매장 경품 받기, 구인 보기,
 * 찜, 후기, 타임세일, 시즌 이벤트, 레벨, 운영사 정보, 신고.
 * 돈은 앱이 받지 않는다: 낙찰 대금은 매장에 직접, 보증금·회비는 계좌이체 후 관리자가 확인(떨어지면 보증금 전액 반환).
 * 게임 포인트로는 실물 낙찰가를 낼 수 없다.
 */
final class Market
{
    public const KEYWORDS = ['친절해요', '맛있어요', '양이 많아요', '깨끗해요', '가성비 좋아요', '빨리 나와요', '포장이 꼼꼼해요', '또 올게요'];
    public const REPORT_REASONS = ['spam', 'abuse', 'privacy', 'fraud', 'etc'];
    /** 구인 금지어 (구인 사기에 자주 나오는 말) */
    public const JOB_BLOCK = ['대출', '통장', '개통', '명의', '고수익', '코인', '투자', '보증금', '선입금', '불법'];
    /** @var array<string,string> 운영사 정보 (config.php KG_COMPANY_*) */
    public array $company = [];

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    private function v(string $k): int { return (int) $this->cfg->get("v10.$k"); }
    private function now(): int { return $this->db->nowMs(); }
    private function nowDt(): string { return Db::msToDt($this->now()); }
    public static function clean(mixed $v, int $max, string $name, bool $required = true): ?string
    {
        $t = trim(preg_replace('/[\x00-\x09\x0b-\x1f\x7f]/u', '', is_string($v) ? $v : '') ?? '');
        if ($required && $t === '') throw ApiError::badRequest('BAD_TEXT', "$name 을(를) 적어 주세요");
        if (mb_strlen($t) > $max) throw ApiError::badRequest('BAD_TEXT', "$name 은(는) {$max}자까지예요");
        return $t === '' ? null : $t;
    }
    /** 전화번호·계좌번호처럼 보이는 숫자를 가림 */
    public static function maskPrivate(string $t): string
    {
        $t = preg_replace('/(?<!\d)(0\d{1,2})[-.\s]?(\d{3,4})[-.\s]?(\d{4})(?!\d)/u', '$1-****-****', $t) ?? $t;
        return preg_replace('/(?<!\d)\d{2,6}-\d{2,6}-\d{2,8}(?!\d)/u', '***-***-****', $t) ?? $t;
    }
    public static function monday(string $day): string { return gmdate('Y-m-d', strtotime("$day -" . ((int) gmdate('N', strtotime($day)) - 1) . ' day')); }

    // ───────── 내림 경매 ─────────
    /** 지금 값: 시작가에서 끝날 때까지 고르게 내려가 최저 판매가에서 멈춤 (100원 단위 내림) */
    public static function priceAt(array $d, int $nowMs): int
    {
        $s = Db::dtToMs($d['starts_at']); $e = Db::dtToMs($d['ends_at']);
        $start = (int) $d['start_price']; $floor = (int) $d['floor_price'];
        if ($nowMs <= $s) return $start;
        if ($nowMs >= $e) return $floor;
        $p = $start - ($start - $floor) * ($nowMs - $s) / max(1, $e - $s);
        return max($floor, (int) (floor($p / 100) * 100));
    }
    private function cutPct(int $dealId, string $uid): int
    {
        if ((int) $this->cfg->get('features.groupCut') !== 1) return 0;
        return min($this->v('groupCutMax'), (int) ($this->db->one('SELECT COUNT(*) n FROM kg_group_cuts WHERE deal_id = ? AND sharer_id = ?', [$dealId, $uid])['n'] ?? 0));
    }
    private function myPrice(array $d, string $uid): int
    {
        $p = self::priceAt($d, $this->now());
        $pct = $this->cutPct((int) $d['id'], $uid);
        return max((int) $d['floor_price'], (int) (floor($p * (100 - $pct) / 100 / 100) * 100));
    }
    /** 끝난 경매 정리: 안 팔렸으면 ENDED, 보증금은 반환 대기로 (게으르게, 읽을 때) */
    private function settle(): void
    {
        $ended = $this->db->all("SELECT id FROM kg_deals WHERE status = 'OPEN' AND ends_at <= ?", [$this->nowDt()]);
        foreach ($ended as $r) {
            if ($this->db->run("UPDATE kg_deals SET status = 'ENDED' WHERE id = ? AND status = 'OPEN'", [$r['id']])->rowCount())
                $this->db->run("UPDATE kg_deposits SET status = 'REFUND_DUE' WHERE deal_id = ? AND status IN ('HELD','REQUESTED')", [$r['id']]);
        }
        $this->db->run("UPDATE kg_deal_offers SET status = 'EXPIRED' WHERE status IN ('OPEN','COUNTERED') AND created_at < ?", [Db::msToDt($this->now() - 86_400_000)]);
    }
    private function dealView(array $d, string $uid, bool $full = false): array
    {
        $mine = $d['winner_id'] === $uid;
        $v = ['id' => (int) $d['id'], 'storeId' => $d['store_id'], 'storeName' => $d['store_name'] ?? null, 'title' => $d['title'], 'detail' => $d['detail'],
            'normalPrice' => (int) $d['normal_price'], 'startPrice' => (int) $d['start_price'], 'floorPrice' => (int) $d['floor_price'],
            'startsAt' => Db::iso(Db::dtToMs($d['starts_at'])), 'endsAt' => Db::iso(Db::dtToMs($d['ends_at'])), 'status' => $d['status'],
            'price' => self::priceAt($d, $this->now()), 'myPrice' => $d['status'] === 'OPEN' ? $this->myPrice($d, $uid) : null, 'groupCut' => (bool) $d['group_cut'],
            'soldPrice' => $d['sold_price'] !== null ? (int) $d['sold_price'] : null, 'won' => $mine, 'pickupHours' => (int) $d['pickup_hours']];
        if ($mine) $v += ['pickupUntil' => $d['sold_at'] ? Db::iso(Db::dtToMs($d['sold_at']) + (int) $d['pickup_hours'] * 3_600_000) : null,
            'pickedUp' => $d['pickup_user'] !== null, 'storeConfirmed' => $d['pickup_store'] !== null];
        if ($full) {
            $v['cuts'] = $this->cutPct((int) $d['id'], $uid);
            $v['offers'] = array_map(fn ($o) => ['id' => (int) $o['id'], 'price' => (int) $o['price'], 'counter' => $o['counter'] !== null ? (int) $o['counter'] : null, 'status' => $o['status']],
                $this->db->all('SELECT id, price, counter, status FROM kg_deal_offers WHERE deal_id = ? AND user_id = ? ORDER BY id DESC LIMIT 5', [$d['id'], $uid]));
            $dep = $this->db->one('SELECT amount_won, status FROM kg_deposits WHERE deal_id = ? AND user_id = ?', [$d['id'], $uid]);
            $v['deposit'] = $dep ? ['amount' => (int) $dep['amount_won'], 'status' => $dep['status']] : null;
            $v['depositAmount'] = $this->depositAmount($d);
            $v['eligible'] = $this->eligible($uid, (int) $d['id']);
            $v['favorite'] = (bool) $this->db->one("SELECT 1 FROM kg_favorites WHERE user_id = ? AND kind = 'deal' AND ref = ?", [$uid, (string) $d['id']]);
            $v['seller'] = $this->seller($d['store_id']);
        }
        return $v;
    }
    private function depositAmount(array $d): int { return (int) (ceil((int) $d['floor_price'] * $this->v('depositPermille') / 1000 / 100) * 100); }
    private function loadDeal(int $id, bool $lock = false): array
    {
        $d = $this->db->one('SELECT d.*, s.name AS store_name FROM kg_deals d LEFT JOIN kg_stores s ON s.id = d.store_id WHERE d.id = ?' . ($lock ? ' FOR UPDATE' : ''), [$id]);
        if (!$d || in_array($d['status'], ['PENDING', 'REJECTED'], true)) throw ApiError::notFound('없는 경매예요');
        return $d;
    }

    public function deals(string $uid): array
    {
        $this->settle();
        $rows = $this->db->all("SELECT d.*, s.name AS store_name FROM kg_deals d LEFT JOIN kg_stores s ON s.id = d.store_id
            WHERE d.status = 'OPEN' OR (d.status IN ('SOLD','ENDED') AND d.ends_at > ?) OR d.winner_id = ? ORDER BY d.status = 'OPEN' DESC, d.ends_at LIMIT 60", [Db::msToDt($this->now() - 86_400_000), $uid]);
        return ['deals' => array_map(fn ($d) => $this->dealView($d, $uid), $rows), 'membership' => $this->membership($uid)];
    }
    public function deal(string $uid, int $id): array { $this->settle(); return $this->dealView($this->loadDeal($id), $uid, true); }

    /** 입찰 자격: 구독 회원이거나, 이 경매 보증금 입금이 확인됨. 미수령 2번이면 30일 제한 */
    public function eligible(string $uid, int $dealId): array
    {
        $ns = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_deals WHERE winner_id = ? AND no_show = 1 AND sold_at > ?', [$uid, Db::msToDt($this->now() - 30 * 86_400_000)])['n'] ?? 0);
        if ($ns >= $this->v('noShowBan')) return ['ok' => false, 'why' => 'NO_SHOW', 'message' => '최근 30일에 상품을 2번 받아 가지 않아 잠시 입찰할 수 없어요'];
        if ($this->membership($uid)['active']) return ['ok' => true, 'why' => 'MEMBER'];
        if ($this->db->one("SELECT 1 FROM kg_deposits WHERE deal_id = ? AND user_id = ? AND status = 'HELD'", [$dealId, $uid])) return ['ok' => true, 'why' => 'DEPOSIT'];
        return ['ok' => false, 'why' => 'NEED_DEPOSIT', 'message' => '구독 회원이거나, 이 경매 입찰 보증금(떨어지면 전액 반환) 입금 확인이 필요해요'];
    }
    private function mustEligible(string $uid, int $dealId): void
    {
        $e = $this->eligible($uid, $dealId);
        if (!$e['ok']) throw ApiError::conflict($e['why'], $e['message']);
    }
    private function sell(array $d, string $uid, int $price): void
    {
        $this->db->run("UPDATE kg_deals SET status = 'SOLD', winner_id = ?, sold_price = ?, sold_at = ? WHERE id = ?", [$uid, $price, $this->nowDt(), $d['id']]);
        $this->db->run("UPDATE kg_deposits SET status = IF(user_id = ?, 'APPLIED', 'REFUND_DUE') WHERE deal_id = ? AND status IN ('HELD','REQUESTED')", [$uid, $d['id']]);
        $this->db->run("UPDATE kg_deal_offers SET status = 'DECLINED' WHERE deal_id = ? AND status IN ('OPEN','COUNTERED')", [$d['id']]);
    }

    /** "지금 살게요": 지금 값에 바로 낙찰 (먼저 누른 한 명만) */
    public function buy(string $uid, int $id): array
    {
        $this->settle();
        return $this->db->tx(function () use ($uid, $id) {
            $d = $this->loadDeal($id, true);
            if ($d['status'] !== 'OPEN' || Db::dtToMs($d['starts_at']) > $this->now()) throw ApiError::conflict('DEAL_CLOSED', '지금은 살 수 없는 경매예요');
            $this->mustEligible($uid, $id);
            $price = $this->myPrice($d, $uid);
            $this->sell($d, $uid, $price);
            return $this->dealView($this->loadDeal($id), $uid, true);
        });
    }

    /** 가격 제안: 지금 값보다 낮고 최저 판매가 이상, 한 경매에 3번까지. 매장이 24시간 안에 수락·거절·역제안 */
    public function offer(string $uid, int $id, mixed $price): array
    {
        $this->settle();
        if (!is_int($price) || $price <= 0 || $price % 100) throw ApiError::badRequest('BAD_PRICE', '제안 금액은 100원 단위로 적어 주세요');
        return $this->db->tx(function () use ($uid, $id, $price) {
            $d = $this->loadDeal($id, true);
            if ($d['status'] !== 'OPEN') throw ApiError::conflict('DEAL_CLOSED', '끝난 경매예요');
            $this->mustEligible($uid, $id);
            if ($price >= $this->myPrice($d, $uid)) throw ApiError::badRequest('BAD_PRICE', '지금 값보다 낮을 때만 제안할 수 있어요. 바로 사려면 "지금 살게요"를 눌러 주세요');
            if ($price < (int) $d['floor_price']) throw ApiError::badRequest('BELOW_FLOOR', '매장이 정한 최저 판매가보다 낮아요');
            $n = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_deal_offers WHERE deal_id = ? AND user_id = ?', [$id, $uid])['n'] ?? 0);
            if ($n >= $this->v('offerMax')) throw ApiError::conflict('OFFER_LIMIT', '이 경매에는 3번까지 제안할 수 있어요');
            if ($this->db->one("SELECT 1 FROM kg_deal_offers WHERE deal_id = ? AND user_id = ? AND status IN ('OPEN','COUNTERED')", [$id, $uid])) throw ApiError::conflict('OFFER_OPEN', '답을 기다리는 제안이 있어요');
            $this->db->run('INSERT INTO kg_deal_offers (deal_id, user_id, price) VALUES (?, ?, ?)', [$id, $uid, $price]);
            return $this->dealView($this->loadDeal($id), $uid, true);
        });
    }
    /** 매장의 역제안을 받아들이기 */
    public function acceptCounter(string $uid, int $offerId): array
    {
        $this->settle();
        return $this->db->tx(function () use ($uid, $offerId) {
            $o = $this->db->one("SELECT * FROM kg_deal_offers WHERE id = ? AND user_id = ? FOR UPDATE", [$offerId, $uid]);
            if (!$o || $o['status'] !== 'COUNTERED') throw ApiError::conflict('OFFER_DONE', '받아들일 역제안이 없어요');
            $d = $this->loadDeal((int) $o['deal_id'], true);
            if ($d['status'] !== 'OPEN') throw ApiError::conflict('DEAL_CLOSED', '이미 끝난 경매예요');
            $this->db->run("UPDATE kg_deal_offers SET status = 'ACCEPTED' WHERE id = ?", [$offerId]);
            $this->sell($d, $uid, (int) $o['counter']);
            return $this->dealView($this->loadDeal((int) $o['deal_id']), $uid, true);
        });
    }

    /** 입찰 보증금 신청 (입금 대기). 금액 = 최저 판매가의 10%(100원 올림) */
    public function depositRequest(string $uid, int $id, mixed $depositor): array
    {
        $d = $this->loadDeal($id);
        if ($d['status'] !== 'OPEN') throw ApiError::conflict('DEAL_CLOSED', '끝난 경매예요');
        $dep = self::clean($depositor, 20, '입금자 이름');
        $n = $this->db->run('INSERT IGNORE INTO kg_deposits (deal_id, user_id, amount_won, depositor) VALUES (?, ?, ?, ?)', [$id, $uid, $this->depositAmount($d), $dep])->rowCount();
        if (!$n) throw ApiError::conflict('DEPOSIT_EXISTS', '이미 보증금을 신청했어요');
        return $this->deal($uid, $id) + ['bank' => $this->company['bank'] ?? null];
    }

    /** 함께 깎기: 친구(까까바 회원 연결)가 공유한 사람의 값을 1%씩, 최대 5% 깎아 줌. 하루 3번 */
    public function cut(string $uid, int $id, mixed $sharerCode): array
    {
        $acc = $this->db->one('SELECT kind FROM kg_accounts WHERE user_id = ?', [$uid]);
        if (($acc['kind'] ?? '') !== 'KAKKABA') throw ApiError::conflict('LINK_FIRST', '까까바 앱 회원으로 연결한 뒤에 깎아 줄 수 있어요');
        $code = is_string($sharerCode) ? strtoupper(trim($sharerCode)) : '';
        $sh = $this->db->one('SELECT user_id FROM kg_invite_codes WHERE code = ?', [$code]);
        if (!$sh) throw ApiError::notFound('공유한 사람을 찾지 못했어요');
        if ($sh['user_id'] === $uid) throw ApiError::badRequest('SELF_CUT', '내 공유 링크는 내가 깎을 수 없어요');
        $d = $this->loadDeal($id);
        if ($d['status'] !== 'OPEN' || !$d['group_cut']) throw ApiError::conflict('NO_CUT', '함께 깎기를 할 수 없는 경매예요');
        $today = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_group_cuts WHERE helper_id = ? AND created_at >= ?', [$uid, Db::msToDt($this->now() - 86_400_000)])['n'] ?? 0);
        if ($today >= 3) throw ApiError::conflict('CUT_LIMIT', '깎기는 하루 3번까지예요');
        if ($this->cutPct($id, $sh['user_id']) >= $this->v('groupCutMax')) throw ApiError::conflict('CUT_FULL', '이미 최대로 깎았어요');
        $n = $this->db->run('INSERT IGNORE INTO kg_group_cuts (deal_id, sharer_id, helper_id) VALUES (?, ?, ?)', [$id, $sh['user_id'], $uid])->rowCount();
        if (!$n) throw ApiError::conflict('ALREADY_CUT', '이미 깎아 줬어요');
        return ['ok' => true, 'cuts' => $this->cutPct($id, $sh['user_id'])];
    }

    /** 낙찰자 "받았어요" */
    public function pickup(string $uid, int $id): array
    {
        $n = $this->db->run("UPDATE kg_deals SET pickup_user = COALESCE(pickup_user, ?) WHERE id = ? AND winner_id = ? AND status = 'SOLD'", [$this->nowDt(), $id, $uid])->rowCount();
        if (!$n && !$this->db->one("SELECT 1 FROM kg_deals WHERE id = ? AND winner_id = ? AND status = 'SOLD'", [$id, $uid])) throw ApiError::notFound('낙찰한 경매가 아니에요');
        return $this->deal($uid, $id);
    }

    // ───────── 구독 회원 (모의, 자동 결제 없음) ─────────
    public function membership(string $uid): array
    {
        $price = (int) $this->cfg->get('membership.priceWon');
        $m = $this->db->one("SELECT * FROM kg_memberships WHERE user_id = ? AND status IN ('REQUESTED','ACTIVE','CANCELLED') ORDER BY id DESC LIMIT 1", [$uid]);
        $active = $m && in_array($m['status'], ['ACTIVE', 'CANCELLED'], true) && $m['until_at'] && Db::dtToMs($m['until_at']) > $this->now();
        return ['priceWon' => $price, 'days' => (int) $this->cfg->get('membership.days'), 'open' => $price > 0, 'active' => $active,
            'status' => $m['status'] ?? null, 'until' => $m && $m['until_at'] ? Db::iso(Db::dtToMs($m['until_at'])) : null,
            'renews' => false, 'benefits' => ['실제 경매 입찰 (보증금 없이)', '매장 쿠폰 미리 알림', '팝업 광고 안 보기']];
    }
    public function join(string $uid, mixed $depositor): array
    {
        $m = $this->membership($uid);
        if (!$m['open']) throw ApiError::conflict('MEMBERSHIP_CLOSED', '구독 회원은 아직 준비 중이에요');
        if ($m['active'] && $m['status'] === 'ACTIVE') throw ApiError::conflict('ALREADY_MEMBER', '이미 구독 회원이에요');
        if ($m['status'] === 'REQUESTED') throw ApiError::conflict('ALREADY_REQUESTED', '입금 확인을 기다리고 있어요');
        $this->db->run('INSERT INTO kg_memberships (user_id, price_won, depositor) VALUES (?, ?, ?)', [$uid, $m['priceWon'], self::clean($depositor, 20, '입금자 이름')]);
        return $this->membership($uid) + ['bank' => $this->company['bank'] ?? null];
    }
    /** 해지: 한 번 누르면 끝 (남은 기간은 그대로 이용, 자동 결제가 없으니 다음 결제도 없음) */
    public function leave(string $uid): array
    {
        $this->db->run("UPDATE kg_memberships SET status = IF(status = 'REQUESTED', 'REJECTED', 'CANCELLED'), cancelled_at = ? WHERE user_id = ? AND status IN ('REQUESTED','ACTIVE')", [$this->nowDt(), $uid]);
        return $this->membership($uid);
    }

    // ───────── 팝업 광고 (하루 1번, "광고" 표시) ─────────
    public function popup(string $uid): array
    {
        $week = self::monday(Db::kstDay($this->now()));
        $rows = $this->db->all("SELECT p.id, p.store_id, p.title, p.body, s.name AS store_name FROM kg_popup_ads p JOIN kg_stores s ON s.id = p.store_id
            WHERE p.week_start = ? AND p.status = 'SCHEDULED' ORDER BY p.id LIMIT 100", [$week]);
        if (!$rows || $this->membership($uid)['active']) return ['ad' => null];
        $r = $rows[(crc32($uid . Db::kstDay($this->now())) % count($rows))];
        return ['ad' => ['id' => (int) $r['id'], 'storeId' => $r['store_id'], 'storeName' => $r['store_name'], 'title' => $r['title'], 'body' => $r['body'], 'label' => '광고']];
    }
    public function popupHit(string $uid, int $id, string $what): array
    {
        $col = $what === 'click' ? 'clicks' : 'views';
        $key = ($what === 'click' ? 'pc:' : 'pv:') . $id;
        if ($this->db->run('INSERT IGNORE INTO kg_mission_claims (user_id, mission_id, period_key) VALUES (?, ?, ?)', [$uid, $key, Db::kstDay($this->now())])->rowCount())
            $this->db->run("UPDATE kg_popup_ads SET $col = $col + 1 WHERE id = ? AND status = 'SCHEDULED'", [$id]);
        return ['ok' => true];
    }

    // ───────── 매장 화면 묶음: 신원정보·경품·구인·후기·타임세일·찜 ─────────
    public function seller(string $storeId): ?array
    {
        $s = $this->db->one('SELECT id, name, ceo_name, biz_no, address, contact, closed_days, parking, map_url, area FROM kg_stores WHERE id = ?', [$storeId]);
        if (!$s) return null;
        return ['name' => $s['name'], 'ceo' => $s['ceo_name'], 'bizNo' => $s['biz_no'], 'address' => $s['address'], 'contact' => $s['contact'],
            'closedDays' => $s['closed_days'], 'parking' => $s['parking'], 'mapUrl' => $s['map_url'], 'area' => $s['area']];
    }
    public function storeExtras(string $uid, string $storeId): array
    {
        $today = Db::kstDay($this->now());
        $prizes = $this->db->all("SELECT p.*, (SELECT COUNT(*) FROM kg_prize_claims c WHERE c.prize_id = p.id AND (p.mode = 'RAFFLE' OR c.code IS NOT NULL)) AS taken,
            (SELECT code FROM kg_prize_claims c WHERE c.prize_id = p.id AND c.user_id = ?) AS my_code, (SELECT 1 FROM kg_prize_claims c WHERE c.prize_id = p.id AND c.user_id = ?) AS mine
            FROM kg_store_prizes p WHERE p.store_id = ? AND p.status IN ('OPEN','DRAWN') AND p.valid_until >= ? ORDER BY p.id DESC LIMIT 10", [$uid, $uid, $storeId, $today]);
        $jobs = (int) $this->cfg->get('features.jobs') === 1 ? $this->db->all("SELECT id, title, pay_hour, days, hours, detail, expires_at FROM kg_store_jobs WHERE store_id = ? AND status = 'OPEN' AND expires_at > ? ORDER BY id DESC LIMIT 5", [$storeId, $this->nowDt()]) : [];
        $nowDt = $this->nowDt();
        $sales = $this->db->all("SELECT id, title, normal_price, sale_price, starts_at, ends_at FROM kg_timesales WHERE store_id = ? AND status = 'OPEN' AND ends_at > ? ORDER BY starts_at LIMIT 5", [$storeId, $nowDt]);
        return [
            'seller' => $this->seller($storeId),
            'notParty' => self::NOT_PARTY,
            'favorite' => (bool) $this->db->one("SELECT 1 FROM kg_favorites WHERE user_id = ? AND kind = 'store' AND ref = ?", [$uid, $storeId]),
            'prizes' => array_map(fn ($p) => ['id' => (int) $p['id'], 'title' => $p['title'], 'terms' => $p['terms'], 'valueWon' => (int) $p['value_won'], 'qty' => (int) $p['qty'],
                'left' => $p['mode'] === 'FIRST_COME' ? max(0, (int) $p['qty'] - (int) $p['taken']) : null, 'entries' => $p['mode'] === 'RAFFLE' ? (int) $p['taken'] : null,
                'mode' => $p['mode'], 'status' => $p['status'], 'validUntil' => $p['valid_until'], 'mine' => (bool) $p['mine'], 'code' => $p['my_code']], $prizes),
            'jobs' => array_map(fn ($j) => ['id' => (int) $j['id'], 'title' => $j['title'], 'payHour' => (int) $j['pay_hour'], 'days' => $j['days'], 'hours' => $j['hours'], 'detail' => $j['detail'],
                'expiresAt' => Db::iso(Db::dtToMs($j['expires_at']))], $jobs),
            'timesales' => array_map(fn ($t) => self::saleView($t), $sales),
            'reviews' => $this->reviews($storeId, $uid),
            'deals' => array_map(fn ($d) => $this->dealView($d, $uid), $this->db->all("SELECT d.*, NULL AS store_name FROM kg_deals d WHERE d.store_id = ? AND d.status = 'OPEN' ORDER BY d.ends_at LIMIT 5", [$storeId])),
        ];
    }
    private static function saleView(array $t): array
    {
        return ['id' => (int) $t['id'], 'storeId' => $t['store_id'] ?? null, 'storeName' => $t['store_name'] ?? null, 'title' => $t['title'], 'normalPrice' => (int) $t['normal_price'], 'salePrice' => (int) $t['sale_price'],
            'pct' => (int) round((1 - (int) $t['sale_price'] / max(1, (int) $t['normal_price'])) * 100), 'startsAt' => Db::iso(Db::dtToMs($t['starts_at'])), 'endsAt' => Db::iso(Db::dtToMs($t['ends_at']))];
    }
    /** 홈 배너용: 지금 진행 중인 타임세일 */
    public function timesales(): array
    {
        $now = $this->nowDt();
        return ['sales' => array_map(fn ($t) => self::saleView($t), $this->db->all("SELECT t.*, s.name AS store_name FROM kg_timesales t JOIN kg_stores s ON s.id = t.store_id
            WHERE t.status = 'OPEN' AND t.starts_at <= ? AND t.ends_at > ? ORDER BY t.ends_at LIMIT 10", [$now, $now]))];
    }

    // 경품: 게임 결과와 무관. 선착순 받기 또는 무료 응모(돈·포인트로 못 삼)
    public function claimPrize(string $uid, int $id): array
    {
        return $this->db->tx(function () use ($uid, $id) {
            $p = $this->db->one("SELECT * FROM kg_store_prizes WHERE id = ? FOR UPDATE", [$id]);
            if (!$p || $p['status'] !== 'OPEN' || $p['valid_until'] < Db::kstDay($this->now())) throw ApiError::conflict('PRIZE_CLOSED', '지금은 받을 수 없는 경품이에요');
            if ($this->db->one('SELECT 1 FROM kg_prize_claims WHERE prize_id = ? AND user_id = ?', [$id, $uid])) throw ApiError::conflict('ALREADY_CLAIMED', '이미 받았거나 응모했어요');
            if ($p['mode'] === 'FIRST_COME') {
                $taken = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_prize_claims WHERE prize_id = ?', [$id])['n'] ?? 0);
                if ($taken >= (int) $p['qty']) throw ApiError::conflict('SOLD_OUT', '선착순 수량이 다 나갔어요');
                $code = self::code();
                $this->db->run('INSERT INTO kg_prize_claims (prize_id, user_id, code, won) VALUES (?, ?, ?, 1)', [$id, $uid, $code]);
                return ['ok' => true, 'mode' => 'FIRST_COME', 'code' => $code];
            }
            $this->db->run('INSERT INTO kg_prize_claims (prize_id, user_id) VALUES (?, ?)', [$id, $uid]);
            return ['ok' => true, 'mode' => 'RAFFLE', 'code' => null];
        });
    }
    public static function code(): string
    {
        $abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; $c = '';
        foreach (str_split(random_bytes(10)) as $b) $c .= $abc[ord($b) % 32];
        return $c;
    }
    public function myPrizes(string $uid): array
    {
        return ['prizes' => array_map(fn ($r) => ['prizeId' => (int) $r['prize_id'], 'title' => $r['title'], 'storeId' => $r['store_id'], 'storeName' => $r['store_name'], 'code' => $r['code'],
            'status' => $r['used_at'] ? 'USED' : ($r['code'] ? 'READY' : ($r['pstatus'] === 'DRAWN' ? 'LOST' : 'WAITING')), 'validUntil' => $r['valid_until'], 'terms' => $r['terms']],
            $this->db->all('SELECT c.prize_id, c.code, c.used_at, p.title, p.store_id, p.valid_until, p.terms, p.status AS pstatus, s.name AS store_name FROM kg_prize_claims c JOIN kg_store_prizes p ON p.id = c.prize_id
                LEFT JOIN kg_stores s ON s.id = p.store_id WHERE c.user_id = ? ORDER BY c.created_at DESC LIMIT 50', [$uid]))];
    }

    // ───────── 찜 ─────────
    public function favorite(string $uid, mixed $kind, mixed $ref, bool $on): array
    {
        if (!in_array($kind, ['store', 'deal'], true) || !is_string($ref) || !preg_match('/^[\w-]{1,24}$/', $ref)) throw ApiError::badRequest('BAD_FAV', '찜할 대상을 확인해 주세요');
        if ($on) {
            if ((int) ($this->db->one('SELECT COUNT(*) n FROM kg_favorites WHERE user_id = ?', [$uid])['n'] ?? 0) >= 200) throw ApiError::conflict('FAV_FULL', '찜은 200개까지예요');
            $this->db->run('INSERT IGNORE INTO kg_favorites (user_id, kind, ref) VALUES (?, ?, ?)', [$uid, $kind, $ref]);
        } else $this->db->run('DELETE FROM kg_favorites WHERE user_id = ? AND kind = ? AND ref = ?', [$uid, $kind, $ref]);
        return ['ok' => true, 'on' => $on];
    }
    /** 찜 목록 + 알림거리(찜한 경매가 열렸거나 값이 내려감, 찜한 매장의 경품·타임세일) */
    public function favorites(string $uid): array
    {
        $this->settle();
        $f = $this->db->all('SELECT kind, ref FROM kg_favorites WHERE user_id = ? ORDER BY created_at DESC', [$uid]);
        $stores = array_column(array_filter($f, fn ($x) => $x['kind'] === 'store'), 'ref');
        $dealIds = array_map('intval', array_column(array_filter($f, fn ($x) => $x['kind'] === 'deal'), 'ref'));
        $deals = $dealIds ? $this->db->all('SELECT d.*, s.name AS store_name FROM kg_deals d LEFT JOIN kg_stores s ON s.id = d.store_id WHERE d.id IN (' . implode(',', array_fill(0, count($dealIds), '?')) . ')', $dealIds) : [];
        $alerts = [];
        foreach ($deals as $d) if ($d['status'] === 'OPEN') $alerts[] = ['kind' => 'deal', 'ref' => (string) $d['id'], 'text' => "찜한 「{$d['title']}」 지금 " . number_format(self::priceAt($d, $this->now())) . '원'];
        if ($stores) {
            $in = implode(',', array_fill(0, count($stores), '?'));
            foreach ($this->db->all("SELECT p.id, p.title, s.name, p.store_id FROM kg_store_prizes p JOIN kg_stores s ON s.id = p.store_id WHERE p.status = 'OPEN' AND p.store_id IN ($in) LIMIT 10", $stores) as $p)
                $alerts[] = ['kind' => 'store', 'ref' => $p['store_id'], 'text' => "단골 {$p['name']}: 경품 「{$p['title']}」"];
            $now = $this->nowDt();
            foreach ($this->db->all("SELECT t.title, s.name, t.store_id FROM kg_timesales t JOIN kg_stores s ON s.id = t.store_id WHERE t.status = 'OPEN' AND t.ends_at > ? AND t.store_id IN ($in) LIMIT 10", [$now, ...$stores]) as $t)
                $alerts[] = ['kind' => 'store', 'ref' => $t['store_id'], 'text' => "단골 {$t['name']}: 타임세일 「{$t['title']}」"];
        }
        return ['stores' => $stores, 'deals' => array_map(fn ($d) => $this->dealView($d, $uid), $deals), 'alerts' => $alerts];
    }

    // ───────── 후기 (구매·경품 사용한 사람만) ─────────
    public function reviews(string $storeId, string $uid): array
    {
        $now = $this->nowDt();
        $rows = $this->db->all('SELECT id, user_id, keywords, body, reply, created_at FROM kg_reviews WHERE store_id = ? AND (hidden_until IS NULL OR hidden_until < ?) ORDER BY id DESC LIMIT 30', [$storeId, $now]);
        $count = array_fill_keys(self::KEYWORDS, 0);
        foreach ($this->db->all('SELECT keywords FROM kg_reviews WHERE store_id = ? AND (hidden_until IS NULL OR hidden_until < ?)', [$storeId, $now]) as $r)
            foreach (explode(',', $r['keywords']) as $k) if (isset($count[$k])) $count[$k]++;
        arsort($count);
        return ['keywords' => array_filter($count), 'canWrite' => $uid !== '' && $this->canReview($uid, $storeId), 'list' => array_map(fn ($r) => ['id' => (int) $r['id'], 'name' => Extras::mask($r['user_id']),
            'keywords' => explode(',', $r['keywords']), 'body' => $r['body'], 'reply' => $r['reply'], 'mine' => $r['user_id'] === $uid, 'at' => Db::iso(Db::dtToMs($r['created_at']))], $rows),
            'badge' => array_sum($count) >= 10];
    }
    private function canReview(string $uid, string $storeId): bool
    {
        if ($this->db->one('SELECT 1 FROM kg_reviews WHERE store_id = ? AND user_id = ?', [$storeId, $uid])) return false;
        return (bool) ($this->db->one('SELECT 1 FROM kg_deals WHERE store_id = ? AND winner_id = ? AND pickup_store IS NOT NULL', [$storeId, $uid])
            ?: $this->db->one('SELECT 1 FROM kg_prize_claims c JOIN kg_store_prizes p ON p.id = c.prize_id WHERE p.store_id = ? AND c.user_id = ? AND c.used_at IS NOT NULL', [$storeId, $uid]));
    }
    public function writeReview(string $uid, string $storeId, array $b): array
    {
        if (!$this->canReview($uid, $storeId)) throw ApiError::conflict('NO_REVIEW', '이 매장에서 받아 간 경매 상품이나 사용한 경품이 있을 때 1번 쓸 수 있어요');
        $kw = array_values(array_unique(array_filter(is_array($b['keywords'] ?? null) ? $b['keywords'] : [], fn ($k) => in_array($k, self::KEYWORDS, true))));
        if (!$kw || count($kw) > 3) throw ApiError::badRequest('BAD_KEYWORDS', '칭찬 키워드를 1~3개 골라 주세요');
        $body = self::clean($b['body'] ?? null, 100, '후기', false);
        $this->db->run('INSERT INTO kg_reviews (store_id, user_id, keywords, body) VALUES (?, ?, ?, ?)', [$storeId, $uid, implode(',', $kw), $body === null ? null : self::maskPrivate($body)]);
        return $this->reviews($storeId, $uid);
    }

    // ───────── 신고 (3명이면 자동 숨김) ─────────
    public function report(string $uid, mixed $kind, mixed $ref, mixed $reason): array
    {
        if (!in_array($kind, ['job', 'review', 'post', 'comment'], true) || !is_int($ref) || !in_array($reason, self::REPORT_REASONS, true)) throw ApiError::badRequest('BAD_REPORT', '신고 내용을 확인해 주세요');
        $table = ['job' => 'kg_store_jobs', 'review' => 'kg_reviews', 'post' => 'kg_posts', 'comment' => 'kg_comments'][$kind];
        if (!$this->db->one("SELECT 1 FROM $table WHERE id = ?", [$ref])) throw ApiError::notFound('없는 글이에요');
        $n = $this->db->run('INSERT IGNORE INTO kg_reports (kind, ref, user_id, reason) VALUES (?, ?, ?, ?)', [$kind, $ref, $uid, $reason])->rowCount();
        if (!$n) throw ApiError::conflict('ALREADY_REPORTED', '이미 신고했어요');
        $cnt = (int) ($this->db->one('SELECT COUNT(*) n FROM kg_reports WHERE kind = ? AND ref = ?', [$kind, $ref])['n'] ?? 0);
        $hidden = false;
        if ($cnt >= $this->v('reportHide')) {
            $hidden = true;
            if ($kind === 'job') $this->db->run("UPDATE kg_store_jobs SET status = 'HIDDEN' WHERE id = ?", [$ref]);
            else $this->db->run("UPDATE $table SET hidden_until = ? WHERE id = ? AND hidden_until IS NULL", [Db::msToDt($this->now() + 30 * 86_400_000), $ref]);
        }
        return ['ok' => true, 'hidden' => $hidden];
    }

    // ───────── 시즌·레벨·운영사 ─────────
    public function season(): array
    {
        $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'season'");
        $s = $row ? json_decode((string) $row['config_value'], true) : null;
        $today = Db::kstDay($this->now());
        if (!is_array($s) || ($s['from'] ?? '9') > $today || ($s['to'] ?? '0') < $today) return ['season' => null];
        return ['season' => array_intersect_key($s, array_flip(['title', 'emoji', 'from', 'to', 'tone', 'href', 'body']))];
    }
    public const NOT_PARTY = '까까바 게임쇼핑은 거래 당사자가 아니며, 매장 상품·서비스와 결제의 책임은 각 매장에 있어요.';
    public const LEVELS = [0, 3, 7, 14, 21, 30, 45, 60, 90, 120];
    public const LEVEL_NAMES = ['새싹', '떡잎', '꽃봉오리', '꽃', '열매', '단골', '알뜰왕', '깎기 장인', '경매 고수', '까까 마스터'];
    /** 레벨: 출석일 + 미션 완료×2 + 건강 체크 (쓴 돈·포인트와 무관 → 과소비 유도 안 함). 혜택은 꾸미기만 */
    public function level(string $uid): array
    {
        $r = $this->db->one("SELECT SUM(source_key LIKE 'attendance:%') a, SUM(source_key LIKE 'mission3:%') m, SUM(source_key LIKE 'health:%') h FROM kg_reward_ledger WHERE user_id = ? AND amount > 0", [$uid]);
        $score = (int) ($r['a'] ?? 0) + 2 * (int) ($r['m'] ?? 0) + (int) ($r['h'] ?? 0);
        $lv = 1;
        foreach (self::LEVELS as $i => $need) if ($score >= $need) $lv = $i + 1;
        return ['level' => $lv, 'name' => self::LEVEL_NAMES[$lv - 1], 'score' => $score, 'next' => self::LEVELS[$lv] ?? null,
            'rule' => '출석 1일 = 1점, 오늘의 미션 완료 = 2점, 건강 체크 보상 = 1점. 레벨 혜택은 배지·테두리 꾸미기뿐이에요.'];
    }
    public function company(): array
    {
        $c = array_intersect_key($this->company, array_flip(['name', 'ceo', 'address', 'phone', 'email', 'bizNo', 'mailOrderNo', 'terms', 'privacy']));
        return ['appName' => '까까바 게임쇼핑', 'company' => array_filter($c, fn ($v) => $v !== ''), 'notParty' => self::NOT_PARTY];
    }
}
