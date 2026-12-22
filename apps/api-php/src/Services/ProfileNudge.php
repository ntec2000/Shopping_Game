<?php
declare(strict_types=1);
namespace Kkb\Services;
use Kkb\{Db,Ledger,Config};

final class ProfileNudge
{
    public function __construct(private Db $db, private Config $cfg) {}

    public static function window(int $time): ?string
    {
        $kst = $time + 32400;
        $hour = (int)gmdate('G', $kst);
        return $hour >= 8 && $hour < 21 ? gmdate('Y-m-d', $kst) : null;
    }

    // CLI 전용. 프로필과 수신 동의는 서버에서 확인한 결과만 받는다.
    public function process(string $uid, string $mxid, bool $photo, bool $allowed, callable $send, callable $clock): int
    {
        if (!$photo && (!$allowed || !self::window($clock()))) return 0;
        $result = $this->db->tx(function () use ($uid, $mxid, $photo, $clock) {
            $active = $this->db->one('SELECT user_id FROM kg_accounts WHERE user_id=? AND token_version>0 FOR UPDATE', [$uid]);
            if (!$active || !$this->db->one('SELECT user_id FROM kg_matrix_accounts WHERE user_id=? AND matrix_user_id=? FOR UPDATE', [$uid,$mxid])) return 0;
            $this->db->run('INSERT IGNORE INTO kg_profile_nudge(user_id) VALUES (?)', [$uid]);
            $row = $this->db->one('SELECT * FROM kg_profile_nudge WHERE user_id=? FOR UPDATE', [$uid]);
            if (!$row || $row['rewarded']) return 0;
            if ($photo) {
                if (!$this->cfg->get('features.activity')) return 0;
                $amount = max(0,min(1000,(int)$this->cfg->get('activity.points')));
                if (!$amount) return 0;
                $got = (new Ledger($this->db,$this->cfg))->credit($uid,$amount,'프로필 사진 완성','activity:profile-complete');
                if ($got) $this->db->run('UPDATE kg_profile_nudge SET rewarded=1 WHERE user_id=?',[$uid]);
                return $got;
            }
            $day = self::window($clock());
            if (!$day || $row['last_day'] >= $day) return 0;
            $this->db->run('UPDATE kg_profile_nudge SET last_day=? WHERE user_id=?',[$day,$uid]);
            return $day;
        });
        if (is_int($result)) return $result;
        if (self::window($clock()) === $result) $send();
        return 0;
    }
}
