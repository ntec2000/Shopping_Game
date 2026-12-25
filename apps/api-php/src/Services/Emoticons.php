<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;
use Kkb\Ledger;

/** 이모티콘 샵: 포인트로 세트를 받거나 친구에게 선물한다. 돈으로 사기·되팔기·포인트로 되돌리기는 없다. */
final class Emoticons
{
    /** 세트 번호는 '캐릭터-주제'. 앱 src/talk/emoticon-data.ts의 WHO, PRICE와 같아야 한다. 값은 관리자 설정(rules)의 이름이고, 빈칸은 앱에 들어 있는 무료 세트 */
    public const WHO = ['kabi', 'posil', 'mungge', 'kkumul', 'mallang', 'kokkok', 'nyang', 'tosun', 'gomgom', 'ppiyak'];
    public const PRICE = ['day' => '', 'hello' => '', 'cheer' => '', 'meal' => 'emoBasic', 'reply' => 'emoBasic', 'weather' => 'emoBasic', 'school' => 'emoBasic', 'family' => 'emoBasic',
        'work' => 'emoSpecial', 'love' => 'emoSpecial', 'trip' => 'emoSpecial', 'play' => 'emoSpecial', 'party' => 'emoSpecial', 'deal' => 'emoSpecial'];
    /** 인기 목록에 넣는 가장 적은 수. 이보다 적으면 순위를 보여 주지 않는다 */
    private const POPULAR_MIN = 3;

    public function __construct(private readonly Db $db, private readonly Ledger $ledger, private readonly Social $social, private readonly ?Config $cfg = null) {}

    public function mine(string $uid): array
    {
        return ['owned' => array_column($this->db->all('SELECT set_id FROM kg_emoticons WHERE user_id = ? ORDER BY created_at DESC', [$uid]), 'set_id'),
            'popular' => array_column($this->db->all('SELECT set_id FROM kg_emoticons WHERE created_at >= ? GROUP BY set_id HAVING COUNT(*) >= ' . self::POPULAR_MIN . ' ORDER BY COUNT(*) DESC, set_id LIMIT 12',
                [Db::msToDt($this->db->nowMs() - 30 * 86_400_000)]), 'set_id')];
    }

    public function buy(string $uid, string $set, array $b): array
    {
        [$who, $theme] = explode('-', $set, 2) + [1 => ''];
        $rule = in_array($who, self::WHO, true) ? (self::PRICE[$theme] ?? '') : ''; $price = $rule === '' ? 0 : ($this->cfg ?? Config::defaults())->rule($rule); // 화면이 보낸 값은 보지 않는다
        if ($price === 0) throw ApiError::notFound('포인트로 받는 이모티콘이 아니에요');
        $to = $uid;
        if (array_key_exists('to', $b)) {
            if (!is_string($b['to']) || strlen($b['to']) > 255) throw ApiError::badRequest('BAD_RECEIVER', '받는 사람을 골라 주세요');
            if (!$this->social->verified($uid)) throw ApiError::conflict('VERIFY_FIRST', '까까바톡 회원으로 연결해야 선물할 수 있어요');
            $to = $this->db->one('SELECT user_id FROM kg_matrix_accounts WHERE matrix_user_id = ?', [$b['to']])['user_id'] ?? throw ApiError::notFound('이 친구는 아직 선물을 받을 수 없어요');
            if ($to === $uid) throw ApiError::badRequest('SELF_GIFT', '나에게는 선물할 수 없어요');
        }
        $gift = $to !== $uid;
        $run = function () use ($uid, $to, $set, $price, $gift) {
            foreach ($gift ? ($uid < $to ? [$uid, $to] : [$to, $uid]) : [$uid] as $u) $this->ledger->lockWallet($u); // 동시에 두 번 받거나 한도를 넘지 않게 지갑을 잠근다
            if ($this->db->one('SELECT 1 FROM kg_emoticons WHERE user_id = ? AND set_id = ?', [$to, $set]))
                throw ApiError::conflict('ALREADY_OWNED', $gift ? '친구가 이미 가지고 있어요' : '이미 가지고 있어요');
            if ($gift) $this->social->checkSendLimits($uid, $price, $this->db->nowMs());
            $this->ledger->credit($uid, -$price, $gift ? '이모티콘 선물' : '이모티콘 받기', 'decor:emo-' . bin2hex(random_bytes(12)));
            $this->db->run('INSERT INTO kg_emoticons (user_id, set_id, points, from_user) VALUES (?, ?, ?, ?)', [$to, $set, $price, $gift ? $uid : null]);
        };
        if ($this->db->pdo->inTransaction()) $run(); else $this->db->tx($run);
        return ['ok' => true];
    }
}
