<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

final class Envelopes
{
    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger, private readonly Social $social) {}

    public function enabled(): void
    {
        if ((int) $this->cfg->get('features.envelope') !== 1) throw new ApiError(403, 'FEATURE_OFF', '지금은 쉬고 있는 기능이에요');
    }

    public static function split(array $body, ?Config $cfg = null): array
    {
        $cfg ??= Config::defaults(); $min = $cfg->rule('giftMin'); $max = $cfg->rule('giftMax');
        ContextCards::only($body, ['total', 'count', 'memo']);
        $total = $body['total'] ?? null; $count = $body['count'] ?? null;
        if (!is_int($total) || $total < $min || $total > $max) throw ApiError::badRequest('BAD_AMOUNT', sprintf('봉투는 %s~%sP예요', number_format($min), number_format($max)));
        if (!is_int($count) || $count < 2 || $count > 20 || intdiv($total, $count) < 10) throw ApiError::badRequest('BAD_COUNT', '2~20명, 한 사람에게 10P 이상이어야 해요');
        if (array_key_exists('memo', $body) && !is_string($body['memo'])) throw ApiError::badRequest('BAD_MEMO', '봉투 이름을 확인해 주세요');
        $memo = $body['memo'] ?? '';
        if (class_exists(\Normalizer::class)) $memo = \Normalizer::normalize($memo, \Normalizer::FORM_KC);
        $memo = mb_substr(trim(preg_replace('/[\x00-\x1F\x7F]/u', ' ', $memo) ?? ''), 0, 30);
        if ($memo === '') $memo = '포인트 봉투';
        $each = intdiv($total, $count);
        return ['total' => $each * $count, 'count' => $count, 'each' => $each, 'memo' => $memo];
    }

    /** 생성·열기는 App의 멱등 트랜잭션과 회원 지갑 잠금 안에서 실행한다. */
    public function create(string $uid, array $body): array
    {
        $this->enabled();
        $d = self::split($body, $this->cfg); $now = $this->db->nowMs();
        $this->social->requireSender($uid, $now);
        $this->social->checkSendLimits($uid, $d['total'], $now);
        $id = bin2hex(random_bytes(16));
        $this->ledger->credit($uid, -$d['total'], '포인트 봉투 보냄', "pgift:envelope-out:$id");
        $this->db->run('INSERT INTO kg_envelopes (id, from_user, amount, share_count, each_amount, memo, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [$id, $uid, $d['total'], $d['count'], $d['each'], $d['memo'], Db::msToDt($now), Db::msToDt($now + 86_400_000)]);
        return $this->view($uid, $id);
    }

    /** 오류 응답이나 기능 중단과 무관하게 별도 트랜잭션으로 환불을 확정한다. */
    public function refund(string $id): void
    {
        $this->db->tx(function () use ($id) {
            $row = $this->db->one('SELECT * FROM kg_envelopes WHERE id = ? FOR UPDATE', [$id]);
            if (!$row || $row['refunded_at'] !== null) return;
            $now = $this->db->nowMs();
            if ($now < Db::dtToMs($row['expires_at'])) return;
            $amount = ((int) $row['share_count'] - (int) $row['opened']) * (int) $row['each_amount'];
            if ($amount > 0) $this->ledger->credit($row['from_user'], $amount, '포인트 봉투 남은 몫 반환', "pgift:envelope-refund:$id");
            $this->db->run('UPDATE kg_envelopes SET refunded_at = ?, refund_amount = ? WHERE id = ?', [Db::msToDt($now), $amount, $id]);
        });
    }

    /** 후보 조회는 한 번만 한다. 각 환불 실패는 다음 봉투와 원래 요청을 막지 않는다. */
    public function refundExpired(?string $uid = null): void
    {
        try {
            $rows = $this->db->all('SELECT id FROM kg_envelopes WHERE refunded_at IS NULL AND expires_at <= UTC_TIMESTAMP(3)'
                . ($uid === null ? '' : ' AND from_user = ?') . ' ORDER BY expires_at, id LIMIT 100', $uid === null ? [] : [$uid]);
        } catch (\Throwable $e) {
            if (!$e instanceof \PDOException || (int) ($e->errorInfo[1] ?? 0) !== 1146) error_log('[kg-api] envelope refund scan failed');
            return;
        }
        foreach ($rows as $row) {
            try { $this->refund($row['id']); }
            catch (\Throwable) { error_log('[kg-api] envelope refund failed'); }
        }
    }

    public function open(string $uid, string $id, array $body): array
    {
        $this->enabled();
        ContextCards::only($body, []);
        if (!$this->social->verified($uid)) throw ApiError::conflict('VERIFY_FIRST', '회원 연결을 해야 받을 수 있어요');
        $row = $this->db->one('SELECT * FROM kg_envelopes WHERE id = ? FOR UPDATE', [$id]);
        if (!$row) throw ApiError::notFound('없는 봉투예요');
        if ($row['from_user'] === $uid) throw ApiError::badRequest('SELF_GIFT', '보낸 사람은 열 수 없어요');
        $now = $this->db->nowMs();
        if ($row['refunded_at'] !== null || $now >= Db::dtToMs($row['expires_at'])) throw ApiError::conflict('ENVELOPE_EXPIRED', '끝난 봉투예요');
        if ($this->db->one('SELECT 1 FROM kg_envelope_opens WHERE envelope_id = ? AND user_id = ?', [$id, $uid])) throw ApiError::conflict('ALREADY_OPENED', '이미 연 봉투예요');
        if ((int) $row['opened'] >= (int) $row['share_count']) throw ApiError::conflict('ENVELOPE_EMPTY', '남은 몫이 없어요');
        $amount = (int) $row['each_amount'];
        $this->social->checkReceiveLimit($uid, $amount, $now);
        $this->ledger->credit($uid, $amount, '포인트 봉투 받음', "pgift:envelope-in:$id");
        $this->db->run('INSERT INTO kg_envelope_opens (envelope_id, user_id, amount, created_at) VALUES (?, ?, ?, ?)', [$id, $uid, $amount, Db::msToDt($now)]);
        $this->db->run('UPDATE kg_envelopes SET opened = opened + 1 WHERE id = ?', [$id]);
        return $this->view($uid, $id);
    }

    public function view(string $uid, string $id): array
    {
        $this->enabled();
        $r = $this->db->one('SELECT * FROM kg_envelopes WHERE id = ?', [$id]);
        if (!$r) throw ApiError::notFound('없는 봉투예요');
        $mine = $this->db->one('SELECT amount FROM kg_envelope_opens WHERE envelope_id = ? AND user_id = ?', [$id, $uid]);
        $expired = $this->db->nowMs() >= Db::dtToMs($r['expires_at']);
        return ['id' => $id, 'total' => (int) $r['amount'], 'count' => (int) $r['share_count'], 'each' => (int) $r['each_amount'],
            'memo' => $r['memo'], 'until' => Db::dtToMs($r['expires_at']), 'opened' => (int) $r['opened'],
            'left' => (int) $r['share_count'] - (int) $r['opened'], 'expired' => $expired, 'mine' => $mine !== null,
            'sender' => $r['from_user'] === $uid, 'received' => (int) ($mine['amount'] ?? 0), 'refund' => (int) $r['refund_amount']];
    }
}
