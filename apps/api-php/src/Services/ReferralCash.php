<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 소비 % 보상 원장(스위치 referralcash). 기록과 보기만: 돈을 주는 길은 없다(현금화 금지).
 * 한 단계만: 결제한 사람의 추천인(kg_referrals 자리 1·2)에게만 적는다. 추천인의 추천인은 0.
 * 바탕 = 결제액 - 환불액 - 배송비(0 아래는 0). 보상 = 바탕 × 비율 ÷ 100(내림). 환불되면 줄어든 만큼 음수 줄을 넣어 전부 환불이면 합이 정확히 0.
 */
final class ReferralCash
{
    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Mall $mall) {}

    /** 자리마다 비율. 둘의 합은 30%를 넘지 않는다(넘으면 둘째를 줄인다) */
    public static function pcts(Config $cfg): array
    {
        $p1 = max(0, min(30, (int) ($cfg->get('referralcash.pct1') ?? 10))); $p2 = max(0, min(30 - $p1, (int) ($cfg->get('referralcash.pct2') ?? 10)));
        return [1 => $p1, 2 => $p2];
    }

    /** Payments::effect에서 쇼핑몰 결제·환불마다 부른다(같은 거래 안). $delta > 0 결제, < 0 환불. $pay['refunded']는 이번 환불을 더한 값 */
    public static function record(Db $db, Config $cfg, array $pay, int $delta): void
    {
        if (($pay['kind'] ?? '') !== 'mall' || $delta === 0) return;
        $o = $db->one('SELECT shipping_json FROM kg_mall_orders WHERE id = ?', [$pay['ref']]);
        $ship = (int) (json_decode((string) ($o['shipping_json'] ?? ''), true)['total'] ?? 0); // shortcut: 무료 배송 할인권을 쓴 주문도 배송비를 뺀다(보상이 조금 적게 나온다)
        $paid = (int) $pay['amount']; $now = $db->nowMs();
        $reward = fn (int $refunded, int $pct) => intdiv(max(0, $paid - $refunded - $ship) * $pct, 100);
        $key = fn (int $refunded, int $slot) => hash('sha256', "refcash|{$pay['id']}|$refunded|$slot");
        $ins = 'INSERT IGNORE INTO kg_ref_cash (event_key, pay_id, buyer_id, referrer_id, slot, pct, base, amount, due_ms, created_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
        if ($delta > 0) {
            if ((int) ($cfg->get('features.referralcash') ?? 0) !== 1) return;
            $pcts = self::pcts($cfg); $due = $now + max(0, min(90, (int) ($cfg->get('referralcash.holdDays') ?? 14))) * 86_400_000;
            foreach ($db->all('SELECT slot, referrer_id FROM kg_referrals WHERE member_id = ? AND released_ms IS NULL', [$pay['uid']]) as $r) {
                $slot = (int) $r['slot']; $pct = $pcts[$slot] ?? 0; $amount = $reward(0, $pct);
                if ($amount > 0) $db->run($ins, [$key(0, $slot), $pay['id'], $pay['uid'], $r['referrer_id'], $slot, $pct, max(0, $paid - $ship), $amount, $due, $now]);
            }
            return;
        }
        // 환불: 스위치·풀림과 상관없이 첫 줄의 비율·추천인으로 줄어든 만큼 음수 줄을 넣는다
        $after = (int) $pay['refunded']; $before = $after + $delta;
        foreach ($db->all('SELECT * FROM kg_ref_cash WHERE pay_id = ? AND amount > 0 ORDER BY id', [$pay['id']]) as $f) {
            $pct = (int) $f['pct']; $less = $reward($after, $pct) - $reward($before, $pct);
            if ($less < 0) $db->run($ins, [$key($after, (int) $f['slot']), $pay['id'], $f['buyer_id'], $f['referrer_id'], (int) $f['slot'], $pct, max(0, $paid - $after - $ship), $less, (int) $f['due_ms'], $now]);
        }
    }

    /** 회원: 내 보상 합계(보류·확정)와 달마다 합. 누가 얼마를 샀는지는 보이지 않는다 */
    public function mine(string $uid): array
    {
        $now = $this->db->nowMs(); $s = $this->db->one('SELECT COALESCE(SUM(IF(due_ms > ?, amount, 0)), 0) hold, COALESCE(SUM(IF(due_ms <= ?, amount, 0)), 0) due FROM kg_ref_cash WHERE referrer_id = ?', [$now, $now, $uid]);
        $months = $this->db->all("SELECT DATE_FORMAT(FROM_UNIXTIME(created_ms / 1000 + 32400), '%Y-%m') m, SUM(amount) n FROM kg_ref_cash WHERE referrer_id = ? AND created_ms > ? GROUP BY m ORDER BY m DESC", [$uid, $now - 186 * 86_400_000]);
        return ['hold' => max(0, (int) $s['hold']), 'due' => (int) $s['due'], 'pcts' => self::pcts($this->cfg), 'months' => array_map(fn ($r) => ['month' => $r['m'], 'amount' => (int) $r['n']], $months), 'payout' => false];
    }

    /** 관리자: 추천인별 합계(보류·확정). 지급 단추는 없다 */
    public function admin(string $uid): array
    {
        $this->mall->admin($uid); $now = $this->db->nowMs();
        $rows = $this->db->all('SELECT c.referrer_id, m.matrix_user_id mx, SUM(IF(c.due_ms > ?, c.amount, 0)) hold, SUM(IF(c.due_ms <= ?, c.amount, 0)) due, COUNT(*) n
            FROM kg_ref_cash c LEFT JOIN kg_matrix_accounts m ON m.user_id = c.referrer_id GROUP BY c.referrer_id, m.matrix_user_id ORDER BY due DESC, hold DESC LIMIT 100', [$now, $now]);
        $t = $this->db->one('SELECT COALESCE(SUM(IF(due_ms > ?, amount, 0)), 0) hold, COALESCE(SUM(IF(due_ms <= ?, amount, 0)), 0) due FROM kg_ref_cash', [$now, $now]);
        return ['pcts' => self::pcts($this->cfg), 'hold' => (int) $t['hold'], 'due' => (int) $t['due'], 'people' => array_map(fn ($r) => ['who' => (string) ($r['mx'] ?? '탈퇴한 회원'), 'hold' => (int) $r['hold'], 'due' => (int) $r['due'], 'rows' => (int) $r['n']], $rows)];
    }
}
