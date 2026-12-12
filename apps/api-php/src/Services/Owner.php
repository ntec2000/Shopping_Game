<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Http\Request;

/**
 * 사장님 화면 (/v1/owner/*). 로그인 대신 관리자가 발급한 "매장 코드"(매장ID:10자리)로 확인한다. 서버에는 해시만 보관.
 * 매장이 올린 팝업 광고·경품·구인·경매·타임세일은 모두 관리자 승인 뒤에 보인다.
 */
final class Owner
{
    public string $secret = '';

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Market $market) {}

    private function v(string $k): int { return (int) $this->cfg->get("v10.$k"); }
    private function now(): int { return $this->db->nowMs(); }
    public function hashKey(string $code): string { return hash_hmac('sha256', "owner|$code", $this->secret ?: 'kg'); }

    /** 관리자: 새 매장 코드 발급 (이전 코드는 바로 무효) */
    public function issueKey(string $storeId): array
    {
        if (!$this->db->one('SELECT 1 FROM kg_stores WHERE id = ?', [$storeId])) throw ApiError::notFound('없는 매장이에요');
        $code = Market::code();
        $this->db->run('UPDATE kg_stores SET owner_key = ? WHERE id = ?', [$this->hashKey($code), $storeId]);
        return ['storeCode' => "$storeId:$code", 'note' => '이 코드는 지금 한 번만 보여요. 사장님께 전해 주세요'];
    }

    private function auth(Request $req): array
    {
        $h = (string) ($req->header('x-kg-store') ?? '');
        if (!preg_match('/^([\w-]{1,16}):([A-Z2-9]{10})$/', $h, $m)) throw new ApiError(401, 'OWNER_LOGIN', '매장 코드를 넣어 주세요');
        $s = $this->db->one('SELECT id, name, owner_key, status FROM kg_stores WHERE id = ?', [$m[1]]);
        if (!$s || !$s['owner_key'] || !hash_equals($s['owner_key'], $this->hashKey($m[2]))) throw new ApiError(401, 'OWNER_LOGIN', '매장 코드가 맞지 않아요');
        return $s;
    }

    public function handle(Request $req): array
    {
        $s = $this->auth($req);
        $sid = $s['id'];
        $p = rtrim($req->path, '/');
        $m = $req->method;
        $b = fn () => $req->json();
        $r = match (true) {
            $m === 'GET' && $p === '/v1/owner' => $this->dashboard($sid),
            $m === 'POST' && $p === '/v1/owner/popups' => $this->popup($sid, $b()),
            $m === 'POST' && (bool) preg_match('#^/v1/owner/popups/(\d{1,12})/cancel$#', $p, $mm) => $this->cancelPopup($sid, (int) $mm[1]),
            $m === 'POST' && $p === '/v1/owner/prizes' => $this->prize($sid, $b()),
            $m === 'POST' && $p === '/v1/owner/prizes/redeem' => $this->redeem($sid, $b()['code'] ?? null),
            $m === 'POST' && $p === '/v1/owner/jobs' => $this->job($sid, $b()),
            $m === 'POST' && $p === '/v1/owner/deals' => $this->deal($sid, $b()),
            $m === 'POST' && (bool) preg_match('#^/v1/owner/offers/(\d{1,12})$#', $p, $mm) => $this->answer($sid, (int) $mm[1], $b()),
            $m === 'POST' && (bool) preg_match('#^/v1/owner/deals/(\d{1,12})/(pickup|noshow)$#', $p, $mm) => $this->pickup($sid, (int) $mm[1], $mm[2]),
            $m === 'POST' && $p === '/v1/owner/timesales' => $this->timesale($sid, $b()),
            $m === 'POST' && (bool) preg_match('#^/v1/owner/reviews/(\d{1,12})/reply$#', $p, $mm) => $this->reply($sid, (int) $mm[1], $b()['text'] ?? null),
            default => throw ApiError::notFound('없는 경로예요'),
        };
        return [200, $r];
    }

    public function dashboard(string $sid): array
    {
        $ad = (int) ($this->db->one('SELECT COALESCE(SUM(delta),0) b FROM kg_ad_ledger WHERE store_id = ?', [$sid])['b'] ?? 0);
        $offers = $this->db->all("SELECT o.id, o.deal_id, o.price, o.counter, o.status, o.created_at, d.title FROM kg_deal_offers o JOIN kg_deals d ON d.id = o.deal_id WHERE d.store_id = ? AND o.status IN ('OPEN','COUNTERED') ORDER BY o.id DESC LIMIT 30", [$sid]);
        return [
            'store' => $this->market->seller($sid) + ['id' => $sid], 'adBalance' => $ad,
            'popupPrice' => $this->v('popupPrice'), 'minWage' => $this->v('minWage'), 'jobsOn' => (int) $this->cfg->get('features.jobs') === 1,
            'popups' => $this->db->all('SELECT id, week_start, title, body, status, views, clicks FROM kg_popup_ads WHERE store_id = ? ORDER BY id DESC LIMIT 20', [$sid]),
            'prizes' => $this->db->all("SELECT p.id, p.title, p.qty, p.mode, p.status, p.valid_until, (SELECT COUNT(*) FROM kg_prize_claims c WHERE c.prize_id = p.id) AS claims,
                (SELECT COUNT(*) FROM kg_prize_claims c WHERE c.prize_id = p.id AND c.used_at IS NOT NULL) AS used FROM kg_store_prizes p WHERE p.store_id = ? ORDER BY p.id DESC LIMIT 20", [$sid]),
            'jobs' => $this->db->all('SELECT id, title, pay_hour, status, expires_at FROM kg_store_jobs WHERE store_id = ? ORDER BY id DESC LIMIT 20', [$sid]),
            'deals' => array_map(fn ($d) => ['id' => (int) $d['id'], 'title' => $d['title'], 'status' => $d['status'], 'price' => Market::priceAt($d, $this->now()), 'floorPrice' => (int) $d['floor_price'],
                'soldPrice' => $d['sold_price'] !== null ? (int) $d['sold_price'] : null, 'winner' => $d['winner_id'] ? Extras::mask($d['winner_id']) : null,
                'pickupUser' => $d['pickup_user'] !== null, 'pickupStore' => $d['pickup_store'] !== null, 'noShow' => (bool) $d['no_show'], 'barter' => (bool) $d['barter_given'],
                'pickupUntil' => $d['sold_at'] ? Db::iso(Db::dtToMs($d['sold_at']) + (int) $d['pickup_hours'] * 3_600_000) : null],
                $this->db->all('SELECT * FROM kg_deals WHERE store_id = ? ORDER BY id DESC LIMIT 20', [$sid])),
            'offers' => array_map(fn ($o) => ['id' => (int) $o['id'], 'dealId' => (int) $o['deal_id'], 'title' => $o['title'], 'price' => (int) $o['price'], 'counter' => $o['counter'] !== null ? (int) $o['counter'] : null, 'status' => $o['status']], $offers),
            'timesales' => $this->db->all('SELECT id, title, normal_price, sale_price, starts_at, ends_at, status FROM kg_timesales WHERE store_id = ? ORDER BY id DESC LIMIT 10', [$sid]),
            'reviews' => $this->market->reviews($sid, ''),
        ];
    }

    private static function int(mixed $v, int $min, int $max, string $name): int
    {
        if (!is_int($v) || $v < $min || $v > $max) throw ApiError::badRequest('BAD_VALUE', sprintf('%s은(는) %s~%s 사이로 적어 주세요', $name, number_format($min), number_format($max)));
        return $v;
    }
    private static function date(mixed $v, string $name): string
    {
        if (!is_string($v) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) || !strtotime($v)) throw ApiError::badRequest('BAD_DATE', "$name 날짜를 확인해 주세요");
        return $v;
    }
    /** "2026-12-20T18:00" (한국 시간) → UTC DATETIME */
    private static function kstDt(mixed $v, string $name): int
    {
        if (!is_string($v) || !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/', $v)) throw ApiError::badRequest('BAD_DATE', "$name 시간을 확인해 주세요");
        $t = strtotime("$v:00+09:00");
        if ($t === false) throw ApiError::badRequest('BAD_DATE', "$name 시간을 확인해 주세요");
        return $t * 1000;
    }

    // ───────── 팝업 광고 신청 (계좌이체 → 관리자 입금 확인·내용 검토 → 그 주 월~일 노출) ─────────
    public function popup(string $sid, array $b): array
    {
        $week = self::date($b['weekStart'] ?? null, '시작 주');
        $thisMon = Market::monday(Db::kstDay($this->now()));
        if (gmdate('N', strtotime($week)) !== '1' || $week < $thisMon || $week > gmdate('Y-m-d', strtotime("$thisMon +8 week"))) throw ApiError::badRequest('BAD_WEEK', '시작 주는 이번 주부터 8주 안의 월요일로 골라 주세요');
        $title = Market::clean($b['title'] ?? null, 40, '광고 문구');
        $body = Market::clean($b['body'] ?? null, 80, '설명', false);
        $dep = Market::clean($b['depositor'] ?? null, 20, '입금자 이름');
        return $this->db->tx(function () use ($sid, $week, $title, $body, $dep) {
            $this->db->one('SELECT id FROM kg_stores WHERE id = ? FOR UPDATE', [$sid]);
            $n = (int) ($this->db->one("SELECT COUNT(*) n FROM kg_popup_ads WHERE week_start = ? AND status IN ('PENDING_PAY','PENDING_REVIEW','SCHEDULED')", [$week])['n'] ?? 0);
            if ($n >= $this->v('popupWeekMax')) throw ApiError::conflict('WEEK_FULL', '그 주는 광고가 다 찼어요. 다른 주를 골라 주세요');
            if ($this->db->one("SELECT 1 FROM kg_popup_ads WHERE store_id = ? AND week_start = ? AND status IN ('PENDING_PAY','PENDING_REVIEW','SCHEDULED')", [$sid, $week])) throw ApiError::conflict('ALREADY_BOOKED', '그 주에는 이미 신청했어요');
            $price = $this->v('popupPrice');
            $this->db->run("INSERT INTO kg_ad_orders (store_id, amount_won, points, depositor, memo) VALUES (?, ?, ?, ?, ?)", [$sid, $price, $price, $dep, "팝업 광고 $week"]);
            $order = (int) $this->db->one('SELECT LAST_INSERT_ID() i')['i'];
            $this->db->run('INSERT INTO kg_popup_ads (store_id, order_id, week_start, title, body) VALUES (?, ?, ?, ?, ?)', [$sid, $order, $week, $title, $body]);
            return ['ok' => true, 'priceWon' => $price, 'week' => $week, 'status' => 'PENDING_PAY', 'note' => '입금하면 관리자가 확인한 뒤 광고 내용을 검토하고 시작해요'];
        });
    }
    /** 시작 전 취소: 입금 전이면 그냥 취소, 입금·승인 뒤면 광고 포인트로 돌려줌(현금 환불은 관리자에게 요청) */
    public function cancelPopup(string $sid, int $id): array
    {
        return $this->db->tx(function () use ($sid, $id) {
            $pa = $this->db->one('SELECT * FROM kg_popup_ads WHERE id = ? AND store_id = ? FOR UPDATE', [$id, $sid]);
            if (!$pa) throw ApiError::notFound('없는 광고예요');
            if ($pa['week_start'] <= Db::kstDay($this->now())) throw ApiError::conflict('STARTED', '이미 시작한 광고는 취소할 수 없어요');
            if (!in_array($pa['status'], ['PENDING_PAY', 'PENDING_REVIEW', 'SCHEDULED'], true)) throw ApiError::conflict('DONE', '취소할 수 없는 상태예요');
            if ($pa['order_id']) $this->db->run("UPDATE kg_ad_orders SET status = 'CANCELLED', decided_at = UTC_TIMESTAMP(3) WHERE id = ? AND status = 'REQUESTED'", [$pa['order_id']]);
            if ($pa['status'] === 'SCHEDULED') $this->db->run("INSERT IGNORE INTO kg_ad_ledger (store_id, delta, kind, ref, memo) VALUES (?, ?, 'REFUND', ?, ?)", [$sid, $this->v('popupPrice'), "popup-cancel:$id", '팝업 광고 시작 전 취소']);
            $this->db->run("UPDATE kg_popup_ads SET status = 'CANCELLED' WHERE id = ?", [$id]);
            return ['ok' => true];
        });
    }

    // ───────── 경품 (게임 결과와 무관: 선착순 받기 / 무료 응모) ─────────
    public function prize(string $sid, array $b): array
    {
        $mode = $b['mode'] ?? null;
        if (!in_array($mode, ['FIRST_COME', 'RAFFLE'], true)) throw ApiError::badRequest('BAD_MODE', '선착순 또는 무료 응모를 골라 주세요');
        $until = self::date($b['validUntil'] ?? null, '유효기간');
        if ($until < Db::kstDay($this->now()) || $until > gmdate('Y-m-d', intdiv($this->now(), 1000) + 90 * 86400)) throw ApiError::badRequest('BAD_DATE', '유효기간은 오늘부터 90일 안으로 정해 주세요');
        $this->db->run('INSERT INTO kg_store_prizes (store_id, title, terms, value_won, qty, mode, valid_until) VALUES (?, ?, ?, ?, ?, ?, ?)', [$sid,
            Market::clean($b['title'] ?? null, 40, '경품 이름'), Market::clean($b['terms'] ?? null, 120, '사용 조건', false),
            self::int($b['valueWon'] ?? null, 0, 30000, '경품 가격'), self::int($b['qty'] ?? null, 1, 100, '수량'), $mode, $until]);
        return ['ok' => true, 'status' => 'PENDING'];
    }
    /** 손님이 보여 준 쿠폰 코드 확인 → 사용 완료 */
    public function redeem(string $sid, mixed $code): array
    {
        $code = is_string($code) ? strtoupper(preg_replace('/\s+/', '', $code)) : '';
        if (!preg_match('/^[A-Z2-9]{10}$/', $code)) throw ApiError::badRequest('BAD_CODE', '쿠폰 코드 10자리를 확인해 주세요');
        $c = $this->db->one('SELECT c.prize_id, c.used_at, p.title, p.valid_until FROM kg_prize_claims c JOIN kg_store_prizes p ON p.id = c.prize_id WHERE c.code = ? AND p.store_id = ?', [$code, $sid]);
        if (!$c) throw ApiError::notFound('이 매장의 쿠폰이 아니에요');
        if ($c['used_at']) throw ApiError::conflict('USED', '이미 사용한 쿠폰이에요');
        if ($c['valid_until'] < Db::kstDay($this->now())) throw ApiError::conflict('EXPIRED', '유효기간이 지난 쿠폰이에요');
        $this->db->run('UPDATE kg_prize_claims SET used_at = ? WHERE code = ? AND used_at IS NULL', [Db::msToDt($this->now()), $code]);
        return ['ok' => true, 'title' => $c['title']];
    }

    // ───────── 구인 (기능 스위치 jobs가 켜졌을 때만, 최저임금 이상, 금지어 차단) ─────────
    public function job(string $sid, array $b): array
    {
        if ((int) $this->cfg->get('features.jobs') !== 1) throw ApiError::conflict('JOBS_OFF', '구인 홍보는 아직 준비 중이에요');
        $pay = self::int($b['payHour'] ?? null, $this->v('minWage'), 1_000_000, '시급(최저임금 이상)');
        $title = Market::clean($b['title'] ?? null, 40, '하는 일');
        $detail = Market::clean($b['detail'] ?? null, 200, '설명', false);
        foreach (Market::JOB_BLOCK as $w) if (str_contains($title . ' ' . $detail, $w)) throw ApiError::badRequest('BLOCKED_WORD', "구인 글에 쓸 수 없는 말이 있어요: $w");
        $this->db->run('INSERT INTO kg_store_jobs (store_id, title, pay_hour, days, hours, detail) VALUES (?, ?, ?, ?, ?, ?)', [$sid, $title, $pay,
            Market::clean($b['days'] ?? null, 30, '근무 요일'), Market::clean($b['hours'] ?? null, 30, '근무 시간'), $detail === null ? null : Market::maskPrivate($detail)]);
        return ['ok' => true, 'status' => 'PENDING'];
    }

    // ───────── 내림 경매 등록 (실물, 대금은 매장에서 직접) ─────────
    public function deal(string $sid, array $b): array
    {
        $normal = self::int($b['normalPrice'] ?? null, 1000, 10_000_000, '정상가');
        $start = self::int($b['startPrice'] ?? null, 1000, $normal, '시작가(정상가 이하)');
        $floor = self::int($b['floorPrice'] ?? null, (int) ceil($normal * 0.3), $start, '최저 판매가(정상가의 30% 이상, 시작가 이하)');
        if ($start % 100 || $floor % 100) throw ApiError::badRequest('BAD_PRICE', '가격은 100원 단위로 적어 주세요');
        $startsAt = self::kstDt($b['startsAt'] ?? null, '시작');
        if ($startsAt < $this->now() - 60_000 || $startsAt > $this->now() + 30 * 86_400_000) throw ApiError::badRequest('BAD_DATE', '시작은 지금부터 30일 안으로 정해 주세요');
        $hours = self::int($b['hours'] ?? null, 1, 72, '진행 시간');
        $this->db->run('INSERT INTO kg_deals (store_id, title, detail, normal_price, start_price, floor_price, starts_at, ends_at, pickup_hours, group_cut) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [$sid,
            Market::clean($b['title'] ?? null, 40, '상품 이름'), Market::clean($b['detail'] ?? null, 200, '설명', false), $normal, $start, $floor,
            Db::msToDt($startsAt), Db::msToDt($startsAt + $hours * 3_600_000), self::int($b['pickupHours'] ?? 48, 2, 168, '수령 기한'), !empty($b['groupCut']) ? 1 : 0]);
        return ['ok' => true, 'status' => 'PENDING', 'note' => '관리자가 정상가 근거를 확인한 뒤 열어요'];
    }
    /** 흥정 답하기: 수락 / 거절 / 역제안(1번) */
    public function answer(string $sid, int $offerId, array $b): array
    {
        $act = $b['action'] ?? null;
        return $this->db->tx(function () use ($sid, $offerId, $act, $b) {
            $o = $this->db->one('SELECT o.*, d.store_id, d.status AS dstatus, d.floor_price FROM kg_deal_offers o JOIN kg_deals d ON d.id = o.deal_id WHERE o.id = ? FOR UPDATE', [$offerId]);
            if (!$o || $o['store_id'] !== $sid) throw ApiError::notFound('없는 제안이에요');
            if ($o['status'] !== 'OPEN') throw ApiError::conflict('OFFER_DONE', '이미 답한 제안이에요');
            if ($act === 'decline') { $this->db->run("UPDATE kg_deal_offers SET status = 'DECLINED' WHERE id = ?", [$offerId]); return ['ok' => true]; }
            if ($o['dstatus'] !== 'OPEN') throw ApiError::conflict('DEAL_CLOSED', '이미 끝난 경매예요');
            if ($act === 'counter') {
                $c = self::int($b['price'] ?? null, max((int) $o['floor_price'], (int) $o['price'] + 100), 10_000_000, '역제안 금액');
                $this->db->run("UPDATE kg_deal_offers SET status = 'COUNTERED', counter = ? WHERE id = ?", [$c, $offerId]);
                return ['ok' => true];
            }
            if ($act !== 'accept') throw ApiError::badRequest('BAD_ACTION', '수락·거절·역제안 중에 골라 주세요');
            $this->db->run("UPDATE kg_deal_offers SET status = 'ACCEPTED' WHERE id = ?", [$offerId]);
            $this->db->run("UPDATE kg_deals SET status = 'SOLD', winner_id = ?, sold_price = ?, sold_at = ? WHERE id = ?", [$o['user_id'], (int) $o['price'], Db::msToDt($this->now()), $o['deal_id']]);
            $this->db->run("UPDATE kg_deposits SET status = IF(user_id = ?, 'APPLIED', 'REFUND_DUE') WHERE deal_id = ? AND status IN ('HELD','REQUESTED')", [$o['user_id'], $o['deal_id']]);
            $this->db->run("UPDATE kg_deal_offers SET status = 'DECLINED' WHERE deal_id = ? AND id <> ? AND status IN ('OPEN','COUNTERED')", [$o['deal_id'], $offerId]);
            return ['ok' => true];
        });
    }
    public function pickup(string $sid, int $id, string $what): array
    {
        $d = $this->db->one("SELECT * FROM kg_deals WHERE id = ? AND store_id = ? AND status = 'SOLD'", [$id, $sid]);
        if (!$d) throw ApiError::notFound('낙찰된 경매가 아니에요');
        if ($what === 'pickup') $this->db->run('UPDATE kg_deals SET pickup_store = COALESCE(pickup_store, ?), no_show = 0 WHERE id = ?', [Db::msToDt($this->now()), $id]);
        else {
            if ($d['pickup_store'] || Db::dtToMs($d['sold_at']) + (int) $d['pickup_hours'] * 3_600_000 > $this->now()) throw ApiError::conflict('NOT_YET', '수령 기한이 지난 뒤에만 미수령으로 표시할 수 있어요');
            $this->db->run('UPDATE kg_deals SET no_show = 1 WHERE id = ?', [$id]);
        }
        return ['ok' => true];
    }

    // ───────── 타임세일 (매장당 주 2번, 하루 안, 최대 6시간) ─────────
    public function timesale(string $sid, array $b): array
    {
        $normal = self::int($b['normalPrice'] ?? null, 100, 10_000_000, '정상가');
        $sale = self::int($b['salePrice'] ?? null, 100, $normal - 1, '할인가(정상가보다 낮게)');
        $s = self::kstDt($b['startsAt'] ?? null, '시작'); $e = self::kstDt($b['endsAt'] ?? null, '끝');
        if ($e <= $s || $e - $s > 6 * 3_600_000 || $s < $this->now() - 60_000) throw ApiError::badRequest('BAD_DATE', '타임세일은 지금 이후, 6시간 안으로 정해 주세요');
        $mon = Market::monday(Db::kstDay($s));
        $n = (int) ($this->db->one("SELECT COUNT(*) n FROM kg_timesales WHERE store_id = ? AND status <> 'REJECTED' AND starts_at >= ? AND starts_at < ?", [$sid, Db::msToDt(Db::dtToMs("$mon 00:00:00") - 9 * 3_600_000), Db::msToDt(Db::dtToMs("$mon 00:00:00") - 9 * 3_600_000 + 7 * 86_400_000)])['n'] ?? 0);
        if ($n >= 2) throw ApiError::conflict('SALE_LIMIT', '타임세일은 한 주에 2번까지예요');
        $this->db->run('INSERT INTO kg_timesales (store_id, title, normal_price, sale_price, starts_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)', [$sid, Market::clean($b['title'] ?? null, 40, '상품'), $normal, $sale, Db::msToDt($s), Db::msToDt($e)]);
        return ['ok' => true, 'status' => 'PENDING'];
    }
    public function reply(string $sid, int $id, mixed $text): array
    {
        $n = $this->db->run('UPDATE kg_reviews SET reply = ? WHERE id = ? AND store_id = ? AND reply IS NULL', [Market::maskPrivate((string) Market::clean($text, 100, '답글')), $id, $sid])->rowCount();
        if (!$n) throw ApiError::conflict('REPLY_DONE', '답글은 후기마다 1번만 쓸 수 있어요');
        return ['ok' => true];
    }
}
