<?php
declare(strict_types=1);

namespace Kkb;

/**
 * 정책 값. 기본값은 개발용(docs/approvals.md: 운영 미승인)이며 kg_app_config의 'policy' 행이 있으면 덮어쓴다.
 * 운영 지급 스위치(payoutEnabled)는 기본 false.
 */
final class Config
{
    public const DEFAULTS = [
        'version' => 'dev-2026-12-10',
        'payoutEnabled' => false,
        'attendanceRewards' => [100, 100, 200, 200, 300, 300, 1000],
        'timer' => ['intervalSec' => 1200, 'reward' => 20, 'dailyLimit' => 10],
        'video' => ['unitMs' => 60000, 'pointsPerUnit' => 10, 'dailyLimitUnits' => 30, 'toleranceMs' => 1500, 'sessionIdleMs' => 30000],
        'videoMilestones' => [['minutes' => 10, 'points' => 100], ['minutes' => 20, 'points' => 200], ['minutes' => 30, 'points' => 300]],
        'reserveReward' => 20,
        'inviteReward' => 500,
        'game' => [
            'cooldownSec' => 15, 'timeCutCooldownSec' => 5, 'extendPermille' => 2,
            'itemCost' => ['timeCut' => 1, 'extend' => 1, 'auto' => 1, 'cap' => 1, 'shield' => 1],
            'capPermille' => 50, 'minBidPermille' => 300, 'dailyAuctions' => 6,
            'winReward' => 50, 'dailyWinRewardLimit' => 3,
            'welcomeCoupons' => 3,
        ],
        'exchange' => [
            ['id' => 'cp-1000', 'title' => '까까바 1,000원 할인권', 'costPoints' => 1000, 'faceValueWon' => 1000, 'validDays' => 30],
            ['id' => 'cp-3000', 'title' => '까까바 3,000원 할인권', 'costPoints' => 3000, 'faceValueWon' => 3000, 'validDays' => 30],
            ['id' => 'item-coupon', 'title' => '게임 아이템 할인권 1장', 'costPoints' => 300, 'faceValueWon' => 0, 'validDays' => 30],
        ],
        'mini' => [
            'dailyRewardLimit' => 3, // 게임 종류별 하루 보상 횟수
            'memory' => ['pairs' => [6 => 10, 8 => 15, 10 => 20], 'minMsPerPair' => 1500, 'timeLimitMs' => 180000],
            'quiz' => ['questions' => 5, 'passScore' => 4, 'reward' => 10, 'dailyRewardLimit' => 1, 'timeLimitMs' => 120000],
            // 쉬운 게임 5종 (문제형, 서버 판정): 5문제 중 4개 이상이면 보상, 종류별 하루 1회
            'easy' => ['kinds' => ['hilo', 'cheapest', 'whichstore', 'budget', 'flash'], 'questions' => 5, 'passScore' => 4, 'reward' => 5, 'dailyRewardLimit' => 1, 'timeLimitMs' => 120000],
            'shoot' => ['durationMs' => 30000, 'targets' => 40, 'lifeMs' => 4200, 'minHitGapMs' => 90, 'tiers' => [[30, 15], [20, 10], [10, 5]]],
        ],
        'stores' => ['autoApprove' => true, 'maxPerUser' => 3, 'maxItems' => 12, 'minItemsForGames' => 4, 'maxImageBytes' => 3_000_000],
        'rateLimitPerMinute' => 120,
    ];

    /** @param array<string,mixed> $values */
    private function __construct(public readonly array $values) {}

    public static function load(Db $db): self
    {
        $row = $db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'policy'");
        $override = $row ? json_decode((string) $row['config_value'], true) : [];
        return new self(array_replace_recursive(self::DEFAULTS, is_array($override) ? $override : []));
    }

    public static function defaults(): self { return new self(self::DEFAULTS); }

    public function get(string $path): mixed
    {
        $v = $this->values;
        foreach (explode('.', $path) as $k) $v = $v[$k];
        return $v;
    }
}
