<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{BoardRules, Config, Db};
use Kkb\Http\ApiError;

/**
 * 전략 보드게임 한 판: 씨앗은 서버가 정하고, 끝나면 기보를 받아 처음부터 다시 두어 본다.
 * 끝까지 규칙대로 둔 판만 활동 포인트(게임)로 넘긴다. 이기고 진 것, 점수, 난이도는 포인트와 상관없다.
 * 컴퓨터의 수도 휴대폰이 정해 보내므로 이긴 기록을 순위나 보상에 쓰면 안 된다.
 */
final class BoardPlays
{
    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Activity $activity) {}

    public function start(string $uid, array $body): array
    {
        ContextCards::only($body, ['game']);
        $game = $body['game'] ?? null;
        if (!is_string($game) || !in_array($game, BoardRules::GAMES, true)) throw ApiError::badRequest('INVALID_REQUEST', '없는 게임이에요');
        $id = bin2hex(random_bytes(16)); $seed = random_int(1, 2147483645);
        $this->db->run('INSERT INTO kg_board_plays (user_id, game, id, seed, started_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(3))
            ON DUPLICATE KEY UPDATE id = VALUES(id), seed = VALUES(seed), started_at = VALUES(started_at)', [$uid, $game, $id, $seed]);
        return ['id' => $id, 'seed' => $seed];
    }

    /** 지갑 잠금과 멱등 처리는 App의 한 거래에서 한다 */
    public function finish(string $uid, array $body): array
    {
        ContextCards::only($body, ['id', 'moves']);
        $id = $body['id'] ?? null;
        if (!is_string($id) || !preg_match('/^[a-f0-9]{32}$/D', $id)) throw ApiError::badRequest('INVALID_REQUEST', '판 번호를 확인하세요');
        $row = $this->db->one('SELECT game, seed, started_at > UTC_TIMESTAMP(3) - INTERVAL 10 SECOND quick FROM kg_board_plays WHERE user_id = ? AND id = ? FOR UPDATE', [$uid, $id]);
        if (!$row) throw ApiError::notFound('이미 끝났거나 새로 시작한 판이에요');
        if (!BoardRules::replay($row['game'], (int) $row['seed'], $body['moves'] ?? null)) throw ApiError::badRequest('BOARD_INVALID', '끝까지 둔 판이 아니에요');
        $this->db->run('DELETE FROM kg_board_plays WHERE user_id = ? AND id = ?', [$uid, $id]);
        // 10초도 안 걸린 판은 사람이 둔 것으로 보지 않는다
        if ((int) $row['quick'] || (int) $this->cfg->get('features.activity') !== 1) {
            return ['credited' => 0, 'balance' => (int) ($this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uid])['balance'] ?? 0)];
        }
        return $this->activity->claim($uid, ['act' => 'game', 'game' => $row['game']]);
    }
}
