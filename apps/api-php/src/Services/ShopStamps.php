<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

/**
 * 쇼핑몰 주문 도장(스위치 shopstamps, 처음엔 꺼 둠). 새 표 없이 끝난 주문을 그대로 센다.
 * - 가게마다 하루 1개. 받아 갔거나 배송이 끝난 주문만 세고, 취소·반품하면 저절로 빠진다.
 * - 선물 받은 주문, 1,000원 미만 주문, 내 가게와 내가 일하는 가게의 주문은 세지 않는다.
 * - 정한 개수마다 정해진 포인트를 한 번 준다(원장 열쇠 shopstamp:가게:번호:쓴 도장 수, 옛 기록은 개수 없이 10개). 추첨은 없다.
 * - 가게와 손님이 짜고 만든 주문일 수 있어 까까바 할인권으로 바꿀 수 있는 출처(AppSend::EARNED)에는 넣지 않는다.
 */
final class ShopStamps
{

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    public function on(): bool { return (int) $this->cfg->get('features.shopstamps') === 1; }

    /** @return list<array{shopId:string,name:string,stamps:int,rewards:int,ready:int}> ready: 아직 받지 않은 완성 도장판 수 */
    public function cards(string $uid, ?string $shop = null): array
    {
        $mx = $this->db->one('SELECT matrix_user_id m FROM kg_matrix_accounts WHERE user_id = ?', [$uid])['m'] ?? null;
        $rows = $this->db->all("SELECT o.shop_id id, s.data, COUNT(DISTINCT DATE(o.created_at + INTERVAL 9 HOUR)) n, MAX(o.created_at) last_at
            FROM kg_mall_orders o JOIN kg_mall_shops s ON s.id = o.shop_id AND s.status = 'APPROVED' AND s.owner_id <> o.user_id
            WHERE o.user_id = ? AND o.gift_id IS NULL AND o.status IN ('picked','delivered') AND o.total >= ?" . ($shop === null ? '' : ' AND o.shop_id = ?') . '
            GROUP BY o.shop_id, s.data ORDER BY last_at DESC LIMIT 100', $shop === null ? [$uid, $this->cfg->rule('stampMinTotal')] : [$uid, $this->cfg->rule('stampMinTotal'), $shop]);
        // 이미 쓴 도장은 받을 때 개수로 센다: 관리자가 개수를 바꿔도 지난 도장으로 또 받거나 남은 도장이 사라지지 않게
        $paid = array_column($this->db->all("SELECT SUBSTRING_INDEX(SUBSTRING_INDEX(source_key, ':', 2), ':', -1) shop, COUNT(*) n,
            SUM(IF(source_key LIKE 'shopstamp:%:%:%', CAST(SUBSTRING_INDEX(source_key, ':', -1) AS UNSIGNED), 10)) used FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'shopstamp:%' GROUP BY shop", [$uid]), null, 'shop');
        $out = [];
        foreach ($rows as $r) {
            $d = json_decode($r['data'], true) ?: [];
            if ($mx !== null && in_array($mx, $d['staff'] ?? [], true)) continue;
            $got = (int) ($paid[$r['id']]['n'] ?? 0); $left = max(0, (int) $r['n'] - (int) ($paid[$r['id']]['used'] ?? 0)); // 받은 뒤 반품하면 다음 판이 그만큼 늦게 찬다
            $out[] = ['shopId' => $r['id'], 'name' => (string) ($d['name'] ?? ''), 'stamps' => $left % $this->cfg->rule('stampGoal'), 'rewards' => $got, 'ready' => intdiv($left, $this->cfg->rule('stampGoal'))];
        }
        return $out;
    }

    public function claim(string $uid, string $shop): array
    {
        if (!$this->on()) throw new ApiError(403, 'FEATURE_OFF', '지금은 쉬고 있는 기능이에요');
        return $this->db->tx(function () use ($uid, $shop) {
            $this->ledger->lockWallet($uid); // 같은 회원의 동시 요청을 줄 세운 뒤에 센다
            $card = $this->cards($uid, $shop)[0] ?? throw ApiError::notFound('이 가게에서 끝난 주문이 없어요');
            if ($card['ready'] < 1) throw ApiError::conflict('NOT_DONE', '도장 ' . $this->cfg->rule('stampGoal') . '개를 모으면 받을 수 있어요');
            $got = $this->ledger->credit($uid, $this->cfg->rule('stampPoints'), '가게 도장 ' . $this->cfg->rule('stampGoal') . '개', "shopstamp:$shop:" . ($card['rewards'] + 1) . ':' . $this->cfg->rule('stampGoal'));
            if ($got < $this->cfg->rule('stampPoints')) throw ApiError::conflict('DAY_LIMIT', '오늘 받을 수 있는 포인트를 다 받았어요. 내일 받아 주세요'); // 일부만 주고 끝내지 않는다(되돌림)
            return ['credited' => $got, 'balance' => (int) $this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance']];
        });
    }
}
