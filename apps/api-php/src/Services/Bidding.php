<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

final class Bidding
{
    public function __construct(private Db $db, private Config $cfg, private Ledger $ledger, private AuctionMeta $meta) {}

    public function nickname(string $uid): array
    {
        return ['nickname' => $this->db->one('SELECT nickname FROM kg_reward_wallets WHERE user_id=?', [$uid])['nickname'] ?? null];
    }

    public function rename(string $uid, mixed $name): array
    {
        if (!is_string($name) || !preg_match('/^[가-힣A-Za-z0-9_]{2,10}$/uD', $name)
            || preg_match('/관리자|운영자|까까바|admin|시발|씨발|ㅅㅂ|병신|개새끼|미친놈|지랄|좆|씹|fuck|shit/i', str_replace('_','',$name))) {
            throw new ApiError(422, 'NICK_INVALID', '사용할 수 없는 닉네임이에요');
        }
        return $this->db->tx(function () use ($uid, $name) {
            $w = $this->ledger->lockWallet($uid);
            $now = $this->db->nowMs();
            if ($w['nickname_at'] && $now - Db::dtToMs($w['nickname_at']) < 604800000)
                throw new ApiError(429, 'NICK_COOLDOWN', '7일에 한 번 바꿀 수 있어요');
            try {
                $this->db->run('UPDATE kg_reward_wallets SET nickname=?,nickname_at=? WHERE user_id=?', [$name, Db::msToDt($now), $uid]);
            } catch (\PDOException $e) {
                if (($e->errorInfo[1] ?? 0) !== 1062) throw $e;
                throw new ApiError(409, 'NICK_TAKEN', '이미 사용 중인 닉네임이에요');
            }
            return ['nickname' => $name];
        });
    }

    private function lock(string $id): ?array
    {
        return $this->db->one('SELECT * FROM kg_bid_rounds WHERE id=? FOR UPDATE', [$id]);
    }

    // Slot lock serializes replacement, round lock serializes bids with settlement.
    public function rooms(?string $uid = null): array
    {
        $now = $this->db->nowMs();
        if ($uid !== null) $this->db->run('REPLACE INTO kg_bid_viewers VALUES (?,?)', [$uid,Db::msToDt($now)]);
        $rooms = [];
        for ($slot=0; $slot<3; $slot++) {
            $room = $this->db->tx(function () use ($slot,$uid) {
                $id = $this->db->one('SELECT round_id FROM kg_bid_slots WHERE slot=? FOR UPDATE', [$slot])['round_id'];
                $r = $id ? $this->lock($id) : null;
                $t = $this->db->nowMs();
                if ($r && Db::dtToMs($r['ends_at']) <= $t) {
                    $win = $this->db->one('SELECT member_id,amount FROM kg_bids WHERE round_id=? ORDER BY id DESC LIMIT 1', [$id]);
                    if ($win) $this->ledger->credit($win['member_id'], (int)$r['win_points'], '실시간 낙찰', "bid:$id");
                    $this->db->run("UPDATE kg_bid_rounds SET status='ended',winner_member_id=?,win_price=? WHERE id=?", [$win['member_id']??null,$win['amount']??null,$id]);
                    $r = null;
                }
                if (!$r) {
                    if (!(int)$this->cfg->get('features.bid')) return null;
                    $items = $this->db->all("SELECT id,start_price FROM kg_auction_items WHERE status='OPEN' ORDER BY id");
                    if (!$items) return null;
                    $item = $items[(intdiv($t,300000)*3+$slot)%count($items)];
                    $last = $id ? (int)explode('-', $id, 2)[1] : 0;
                    $id = "b$slot-".max($last+1,intdiv($t,1000));
                    $this->db->run('INSERT INTO kg_bid_rounds(id,slot,item_id,start_price,step,win_points,starts_at,ends_at) VALUES(?,?,?,?,100,?,?,?)',
                        [$id,$slot,$item['id'],$item['start_price'],$this->cfg->get('bid.winPoints'),Db::msToDt($t),Db::msToDt($t+300000)]);
                    $this->db->run('UPDATE kg_bid_slots SET round_id=? WHERE slot=?', [$id,$slot]);
                    $r = $this->lock($id);
                }
                return $uid === null ? null : $this->view($r,$uid,$t);
            });
            if ($room) $rooms[] = $room;
        }
        return ['now'=>Db::iso($now),'rooms'=>$rooms];
    }

    public function bid(string $uid, string $id, array $body): array
    {
        return $this->db->tx(function () use ($uid,$id,$body) {
            $r = $this->lock($id);
            $wallet = $this->ledger->lockWallet($uid);
            $now = $this->db->nowMs();
            if (!$r || $r['status'] !== 'live' || Db::dtToMs($r['ends_at']) <= $now)
                throw new ApiError(409,'BID_ENDED','이미 끝난 경매예요');
            if (is_bool($body['watch']??null)) {
                $this->db->run($body['watch'] ? 'INSERT IGNORE INTO kg_bid_watch VALUES (?,?)' : 'DELETE FROM kg_bid_watch WHERE round_id=? AND member_id=?', [$id,$uid]);
                return $this->view($r,$uid,$now);
            }
            if (!$wallet['nickname']) throw new ApiError(403,'NICK_REQUIRED','닉네임을 먼저 정해 주세요');
            $lead = $this->db->one('SELECT member_id,amount FROM kg_bids WHERE round_id=? ORDER BY id DESC LIMIT 1', [$id]);
            $step = (int)$r['step'];
            $min = $lead ? $lead['amount']+$step : (int)$r['start_price'];
            $proxy = array_key_exists('max',$body);
            if ($proxy && $body['max'] === null) {
                $this->db->run('DELETE FROM kg_bid_proxy WHERE round_id=? AND member_id=?', [$id,$uid]);
                return $this->view($r,$uid,$now);
            }
            $value = $proxy ? $body['max'] : ($body['amount']??null);
            if (!is_int($value) || $value < $min) throw new ApiError(409,'BID_LOW','최소 입찰가를 확인해 주세요');
            if ($value%$step || $value>9007199254740900) throw new ApiError(409,'BID_STEP','입찰 단위를 확인해 주세요');
            if (($lead['member_id']??null)===$uid) throw new ApiError(409,'BID_LEADING','이미 최고 입찰자예요');
            if ($this->db->one('SELECT id FROM kg_bids WHERE member_id=? AND auto=0 AND created_at>? LIMIT 1 OFFSET 1', [$uid,Db::msToDt($now-1000)]))
                throw new ApiError(429,'BID_RATE','초당 두 번까지 입찰할 수 있어요');
            if ($proxy) $this->db->run('REPLACE INTO kg_bid_proxy VALUES(?,?,?)', [$id,$uid,$value]);
            $amount = $proxy ? $min : $value;
            $place = fn($user,$price,$auto) => $this->db->run('INSERT INTO kg_bids(round_id,member_id,amount,auto,created_at) VALUES(?,?,?,?,?)', [$id,$user,$price,$auto,Db::msToDt($now)]);
            $place($uid,$amount,0);
            // Alternate proxy bids one step at a time. For a long duel only its last
            // 20 steps are visible. Skip an even number of steps to preserve turn order.
            $limits = $this->db->all('SELECT member_id,max_amount FROM kg_bid_proxy WHERE round_id=? AND max_amount>? ORDER BY max_amount DESC,member_id LIMIT 2', [$id,$amount]);
            $leader = $uid;
            if (count($limits)===2) {
                $turns = intdiv($limits[1]['max_amount']-$amount,$step);
                $skip = max(0,intdiv($turns-20,2)*2);
                if ($skip && $leader!==$limits[0]['member_id']) $leader=$limits[1]['member_id'];
                $amount += $skip*$step;
            }
            while (true) {
                foreach ($limits as $limit) {
                    if ($limit['member_id']===$leader || $limit['max_amount']<$amount+$step) continue;
                    $leader=$limit['member_id'];
                    $amount+=$step;
                    $place($leader,$amount,1);
                    continue 2;
                }
                break;
            }
            if (Db::dtToMs($r['ends_at']) < $now+30000) {
                $r['ends_at'] = Db::msToDt($now+30000);
                $this->db->run('UPDATE kg_bid_rounds SET ends_at=? WHERE id=?', [$r['ends_at'],$id]);
            }
            return $this->view($r,$uid,$now);
        });
    }

    private function view(array $r,string $uid,int $now): array
    {
        $id = $r['id'];
        $item = $this->db->one('SELECT name FROM kg_auction_items WHERE id=?', [$r['item_id']]);
        $meta = $this->meta->view($r['item_id']);
        $rows = $this->db->all('SELECT b.*,w.nickname FROM kg_bids b LEFT JOIN kg_reward_wallets w ON w.user_id=b.member_id WHERE round_id=? ORDER BY b.id DESC LIMIT 20', [$id]);
        $bids = array_map(fn($b)=>['nick'=>$b['nickname']??'회원','amount'=>(int)$b['amount'],'at'=>Db::iso(Db::dtToMs($b['created_at'])),'me'=>$uid===$b['member_id'],'auto'=>(bool)$b['auto']],$rows);
        $count = $this->db->one('SELECT (SELECT COUNT(*) FROM kg_bid_watch WHERE round_id=?)+(SELECT COUNT(*) FROM kg_bid_viewers WHERE seen_at>?) n', [$id,Db::msToDt($now-15000)]);
        $max = $this->db->one('SELECT max_amount FROM kg_bid_proxy WHERE round_id=? AND member_id=?', [$id,$uid]);
        return ['id'=>$id,'item'=>['name'=>$item['name']??'경매 상품','emoji'=>$meta['emoji']??'🎁','img'=>$meta['img']??null],
            'startPrice'=>(int)$r['start_price'],'step'=>(int)$r['step'],'top'=>$bids[0]['amount']??0,'leader'=>$bids[0]['nick']??null,'leaderMe'=>$bids[0]['me']??false,
            'startsAt'=>Db::iso(Db::dtToMs($r['starts_at'])),'endsAt'=>Db::iso(Db::dtToMs($r['ends_at'])),'status'=>$r['status'],'watchers'=>(int)$count['n'],
            'myMax'=>$max?(int)$max['max_amount']:null,'watching'=>(bool)$this->db->one('SELECT 1 FROM kg_bid_watch WHERE round_id=? AND member_id=?',[$id,$uid]),
            'winPoints'=>(int)$r['win_points'],'bids'=>$bids];
    }
}
