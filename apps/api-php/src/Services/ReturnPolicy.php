<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;

/** 주문 반품·교환의 입력과 상태 규칙. 인증·주문 소유권·DB 잠금은 호출자가 확인한다. */
final class ReturnPolicy
{
    private const REASONS = ['broken', 'wrong', 'size', 'mind'];
    private const TYPES = ['return', 'exchange'];

    /** @return array{type:string,reason:string,detail:string} */
    public static function request(array $body): array
    {
        ContextCards::only($body, ['type', 'reason', 'detail']);
        $type = $body['type'] ?? null;
        $reason = $body['reason'] ?? null;
        $detail = $body['detail'] ?? '';
        if (!is_string($type) || !in_array($type, self::TYPES, true)) {
            throw ApiError::badRequest('BAD_RETURN_TYPE', '반품 또는 교환을 선택해 주세요');
        }
        if (!is_string($reason) || !in_array($reason, self::REASONS, true)) {
            throw ApiError::badRequest('BAD_RETURN_REASON', '신청 사유를 선택해 주세요');
        }
        if (!is_string($detail) || !preg_match('//u', $detail) || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', $detail)) {
            throw ApiError::badRequest('BAD_RETURN_DETAIL', '상세 내용을 확인해 주세요');
        }
        $detail = trim($detail);
        if (preg_match_all('/./us', $detail) > 600) {
            throw ApiError::badRequest('BAD_RETURN_DETAIL', '상세 내용은 600자까지 입력해 주세요');
        }
        return ['type' => $type, 'reason' => $reason, 'detail' => $detail];
    }

    /** 승인·반려는 수거·환불 또는 교환 완료를 의미하지 않는다. */
    public static function decide(string $current, string $action): string
    {
        if ($current !== 'requested') {
            throw ApiError::conflict('BAD_RETURN_STATUS', '이미 처리했거나 처리할 수 없는 신청이에요');
        }
        return match ($action) {
            'approve' => 'approved',
            'reject' => 'rejected',
            default => throw ApiError::badRequest('BAD_RETURN_ACTION', '처리 방법을 확인해 주세요'),
        };
    }
}
