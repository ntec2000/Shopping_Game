<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 일 줄(스위치 malljobs): 큰 상품·송장 표(2,000줄까지)를 받아 두고 50줄씩 처리한다.
 * shortcut: 서버에 상시 일꾼(cron)이 없어 판매자 화면이 step을 부르는 동안만 진행한다. 닫았다 열면 이어서 한다. cron을 쓸 수 있게 되면 step을 거기서 부른다
 */
final class MallJobs
{
    public const STEP = 50, MAX = 2000;

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Mall $mall) {}

    public function create(string $uid, array $b): array
    {
        $shop = $this->shop($uid);
        $type = in_array($b['type'] ?? null, ['items', 'shipments'], true) ? $b['type'] : throw ApiError::badRequest('BAD_TYPE', '표 종류를 확인해 주세요');
        $rows = $b['rows'] ?? null;
        if (!is_array($rows) || !array_is_list($rows) || !$rows || count($rows) > self::MAX) throw ApiError::badRequest('BAD_ROWS', '한 번에 1~2,000줄을 보내 주세요.');
        $json = json_encode($rows, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        if (strlen($json) > 850_000) throw ApiError::badRequest('TOO_BIG', '표가 너무 커요. 두 번에 나눠 올려 주세요.');
        if ($this->db->one("SELECT 1 FROM kg_mall_jobs WHERE shop_id = ? AND state = 'running' FOR UPDATE", [$shop])) throw ApiError::conflict('JOB_RUNNING', '하던 일이 끝난 뒤에 올려 주세요.');
        $id = bin2hex(random_bytes(16));
        $this->db->run("INSERT INTO kg_mall_jobs (id, shop_id, user_id, type, rows_json, total, failed_json, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, '[]', 'running', NOW(3), NOW(3))", [$id, $shop, $uid, $type, $json, count($rows)]);
        return $this->view($this->db->one('SELECT * FROM kg_mall_jobs WHERE id = ?', [$id]));
    }
    /** 다음 50줄. 이미 끝났으면 그대로 돌려준다 */
    public function step(string $uid, string $id): array
    {
        $shop = $this->shop($uid);
        $j = $this->db->one('SELECT * FROM kg_mall_jobs WHERE id = ? AND shop_id = ? FOR UPDATE', [$id, $shop]) ?? throw ApiError::notFound();
        if ($j['state'] !== 'running') return $this->view($j);
        $rows = json_decode((string) $j['rows_json'], true, 64, JSON_THROW_ON_ERROR); $done = (int) $j['done'];
        $res = $this->mall->bulkRows($uid, $shop, $j['type'], array_slice($rows, $done, self::STEP), $done);
        $failed = json_decode((string) $j['failed_json'], true); foreach ($res as $r) if (!$r['ok']) $failed[] = ['row' => $r['row'], 'code' => $r['code']];
        $done += count($res); $end = $done >= count($rows);
        $this->db->run('UPDATE kg_mall_jobs SET done = ?, ok_count = ok_count + ?, failed_json = ?, state = ?, rows_json = ?, updated_at = NOW(3) WHERE id = ?',
            [$done, count(array_filter($res, fn ($r) => $r['ok'])), json_encode(array_slice($failed, 0, 2000)), $end ? 'done' : 'running', $end ? null : $j['rows_json'], $id]);
        return $this->view($this->db->one('SELECT * FROM kg_mall_jobs WHERE id = ?', [$id]));
    }
    /** 최근 일 5개(진행, 실패한 줄) */
    public function list(string $uid): array
    {
        $shop = $this->shop($uid);
        return ['jobs' => array_map($this->view(...), $this->db->all('SELECT id, type, total, done, ok_count, failed_json, state, created_at FROM kg_mall_jobs WHERE shop_id = ? ORDER BY created_at DESC LIMIT 5', [$shop]))];
    }
    private function shop(string $uid): string
    {
        if (!$this->cfg->get('features.malljobs')) throw ApiError::notFound();
        return $this->mall->sellerShop($uid, true);
    }
    private function view(array $j): array
    {
        return ['id' => $j['id'], 'type' => $j['type'], 'total' => (int) $j['total'], 'done' => (int) $j['done'], 'ok' => (int) $j['ok_count'], 'failed' => json_decode((string) $j['failed_json'], true), 'state' => $j['state'], 'at' => (string) $j['created_at']];
    }
}
