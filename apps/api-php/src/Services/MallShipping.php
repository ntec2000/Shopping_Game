<?php
declare(strict_types=1);
namespace Kkb\Services;

use Kkb\Http\ApiError;

final class MallShipping
{
    /** 보낸 뒤 손님이 아무것도 누르지 않으면 받은 것으로 하는 날. '아직 못 받았어요'를 누르면 그때부터 다시 센다 */
    public const AUTO_MS = 14 * 86_400_000;

    public static function policy(mixed $raw): ?array
    {
        if ($raw === null) return null;
        if (!is_array($raw)) throw ApiError::badRequest('BAD_SHIPPING', '배송 정책을 확인해 주세요.');
        ContextCards::only($raw, ['base','freeFrom','jeju','island','islandZips']);
        $policy = [];
        foreach (['base','freeFrom','jeju','island'] as $key) {
            $value = $raw[$key] ?? 0;
            if (!is_int($value) || $value < 0 || $value > 100000000 || ($key === 'base' && !isset($raw[$key]))) {
                throw ApiError::badRequest('BAD_SHIPPING', '배송비는 원 단위로 정해 주세요.');
            }
            $policy[$key] = $value;
        }
        $codes = $raw['islandZips'] ?? [];
        if (!is_array($codes) || !array_is_list($codes) || count($codes) > 500) throw ApiError::badRequest('BAD_ZONE', '도서 지역을 확인해 주세요.');
        foreach ($codes as $zip) self::postcode($zip);
        return $policy + ['islandZips'=>array_values(array_unique($codes))];
    }

    private static function postcode(mixed $zip): void
    {
        if (!is_string($zip) || !preg_match('/^[0-9]{5}$/D', $zip)) throw ApiError::badRequest('BAD_ZONE','우편번호 다섯 자리를 입력해 주세요.');
    }

    public static function quote(?array $policy, mixed $request, int $subtotal): array
    {
        if (!$policy) throw ApiError::conflict('NO_SHIPPING','배송을 받지 않는 가게예요.');
        if (!is_array($request)) throw ApiError::badRequest('BAD_SHIPPING','배송 정보를 확인해 주세요.');
        ContextCards::only($request, ['zip']);
        $zip = $request['zip'] ?? null;
        self::postcode($zip);
        $base = $policy['freeFrom'] > 0 && $subtotal >= $policy['freeFrom'] ? 0 : $policy['base'];
        $zone = in_array($zip, $policy['islandZips'], true) ? 'island' : (str_starts_with($zip,'63') ? 'jeju' : 'basic');
        $surcharge = $policy[$zone] ?? 0;
        return ['zip'=>$zip,'zone'=>$zone,'base'=>$base,'surcharge'=>$surcharge,'total'=>$base+$surcharge];
    }

    public static function transition(array &$shipping, string $state, string $action, string $by, array $body, int $now): string
    {
        $next = match ("$by/$state/$action") {
            'shop/placed/accept' => 'accepted',
            'user/placed/cancel','user/accepted/cancel','shop/placed/cancel','shop/accepted/cancel' => 'canceled',
            'shop/accepted/ship','shop/exchanging/reship' => 'shipped',
            'user/shipped/receive', 'system/shipped/receive' => 'delivered',
            'user/shipped/wait' => 'shipped',
            'user/delivered/return' => 'returning',
            'user/delivered/exchange' => 'exchanging',
            'shop/returning/approve' => 'returned',
            'shop/returning/deny','shop/exchanging/deny' => 'delivered',
            default => throw ApiError::conflict('BAD_STATUS','이 단계에서는 처리할 수 없어요.'),
        };
        if ($action === 'wait') {
            ContextCards::only($body, []);
            if (!isset($shipping['autoAt'])) throw ApiError::conflict('BAD_STATUS','이 단계에서는 처리할 수 없어요.'); // 기한이 없는 옛 주문
            $shipping['autoAt'] = $now + self::AUTO_MS;
        } elseif ($next === 'shipped') {
            ContextCards::only($body, ['carrier','no']);
            if (!in_array($body['carrier'] ?? null, ['cj','hanjin','lotte','epost','logen'], true)
                || !is_string($body['no'] ?? null) || !preg_match('/^[0-9]{8,14}$/D',$body['no'])) {
                throw ApiError::badRequest('BAD_PARCEL','택배사와 송장번호를 확인해 주세요.');
            }
            if ($action === 'reship' && $shipping['parcel']['carrier'] === $body['carrier'] && $shipping['parcel']['no'] === $body['no']) {
                throw ApiError::conflict('SAME_PARCEL','새 송장번호를 입력해 주세요.');
            }
            $shipping['parcel'] = ['carrier'=>$body['carrier'],'no'=>$body['no']];
            $shipping['autoAt'] = $now + self::AUTO_MS;
        } elseif (in_array($action,['return','exchange','deny'],true)) {
            ContextCards::only($body, ['reason']);
            if ($action !== 'deny' && $now - $shipping['receivedAt'] > 604800000) throw ApiError::conflict('WINDOW_CLOSED','자동 접수 기간이 지났어요. 가게로 문의해 주세요.');
            $reason = MallRules::line($body['reason'] ?? '', 150);
            if ($reason === '') throw ApiError::badRequest('REASON_REQUIRED','사유를 입력해 주세요.');
            $shipping['reason'] = $reason;
        } else {
            ContextCards::only($body, []);
            if ($action === 'receive') {
                if ($by === 'system' && (!isset($shipping['autoAt']) || $shipping['autoAt'] > $now)) throw ApiError::conflict('BAD_STATUS','아직 기한이 남았어요.'); // 고르는 사이에 손님이 미뤘다
                $shipping['receivedAt'] = $now; // 자동으로 바뀐 때부터 반품 7일을 센다
                unset($shipping['autoAt']);
            }
        }
        return $next;
    }
}
