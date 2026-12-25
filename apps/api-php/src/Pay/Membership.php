<?php
declare(strict_types=1);
namespace Kkb\Pay;
use Kkb\Db;
use Kkb\Http\ApiError;

// 활동 지갑과 다른 결제 건별 장부. 월말은 다음 달의 마지막 날로 제한한다.
final class Membership
{
    public static function apply(Db $db,array $r,int $delta): void
    {
        $uid=$r['uid']; $id=$r['id'];
        $db->run('INSERT IGNORE INTO kg_members(uid) VALUES(?)',[$uid]);
        $until=$db->one('SELECT until_ms FROM kg_members WHERE uid=? FOR UPDATE',[$uid])['until_ms'];
        if ($delta>0) {
            $start=max($r['paid_ms'],$until);
            $time=(new \DateTimeImmutable('@'.intdiv($start,1000)))->setTimezone(new \DateTimeZone('Asia/Seoul'));
            $next=$time->modify('first day of next month');
            $end=$next->modify('+'.(min((int)$time->format('j'),(int)$next->format('t'))-1).' days')->getTimestamp()*1000+$start%1000;
            $db->run('INSERT INTO kg_charged(order_id,uid,amount,remaining,starts,ends) VALUES(?,?,?,?,?,?)',[$id,$uid,$delta,$delta,$start,$end]);
        } else {
            $lot=$db->one('SELECT * FROM kg_charged WHERE order_id=? FOR UPDATE',[$id]);
            if ($lot && $until>$lot['ends']) throw ApiError::conflict('USED','이 이용권 뒤에 산 이용권이 있어요. 나중에 산 것부터 환불해 주세요');
            if (!$lot || $lot['used_discount'] || $lot['remaining']< -$delta || $until!==$lot['ends'] || $until<=$db->nowMs())
                throw ApiError::conflict('USED','이미 이용했거나 이후 결제가 있는 이용권입니다.');
            $end=$lot['starts']+intdiv(($lot['ends']-$lot['starts'])*($lot['remaining']+$delta),$lot['remaining']);
            $db->run('UPDATE kg_charged SET remaining=remaining+?,ends=? WHERE order_id=?',[$delta,$end,$id]);
        }
        $db->run('UPDATE kg_members SET until_ms=?'.($delta>0?',quit_ms=NULL':'').' WHERE uid=?',[$end,$uid]); // 다시 사면 해지도 풀린다
    }

    /** 지금 돈을 낸 기간 안인지. 회원 혜택은 모두 이것만 본다 */
    public static function active(Db $db,string $uid): bool
    {
        $now=$db->nowMs();
        return (bool)$db->one('SELECT 1 FROM kg_charged WHERE uid=? AND starts<=? AND ends>? AND remaining>0',[$uid,$now,$now]);
    }

    /** 회원 혜택을 쓴다: 지금 이용권에 쓴 표시를 남겨 전액 환불을 막는다. 환불과 겹치지 않게 줄을 잠그고, 회원이 아니면 false. 모든 회원 혜택은 이 길로만 준다 */
    public static function use(Db $db,string $uid): bool
    {
        $now=$db->nowMs();
        $lot=$db->one('SELECT order_id FROM kg_charged WHERE uid=? AND starts<=? AND ends>? AND remaining>0 FOR UPDATE',[$uid,$now,$now]);
        if (!$lot) return false;
        $db->run('UPDATE kg_charged SET used_discount=1 WHERE order_id=?',[$lot['order_id']]);
        return true;
    }

    public static function winRate(Db $db,string $uid,int $member=10): int { return self::use($db,$uid) ? min(100,$member) : 100; }
}
