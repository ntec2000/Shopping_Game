<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;

/**
 * 관리자용 초안 도우미 (plan-tech-upgrade A1). config.php 에 KG_AI_KEY 가 없으면 꺼져 있다.
 * 회원 정보는 보내지 않고, 관리자가 쓴 주제만 보낸다. 결과는 "초안"으로만 보여 주고 사람이 고쳐서 올린다.
 */
final class AiDraft
{
    public string $key = '';
    public string $model = 'claude-haiku-5-5';
    private const KINDS = [
        'quiz' => '쇼핑·생활 상식 4지선다 퀴즈 3문제를 만들어 주세요. 각 문제는 "문제 / 보기1~4 / 정답 번호 / 해설 한 줄" 형식. 사실이 확실하지 않으면 만들지 마세요.',
        'notice' => '앱 공지 문구를 2가지 버전으로 써 주세요. 각각 60자 이내, 과장·확정되지 않은 약속 없이.',
        'prize' => '매장 무료 경품 소개 문구를 2가지 써 주세요. 각각 40자 이내, "무료 경품"임을 분명히, 과장 금지.',
    ];

    public function on(): bool { return $this->key !== ''; }

    public function draft(mixed $kind, mixed $topic): array
    {
        if (!$this->on()) throw ApiError::conflict('AI_OFF', 'AI 초안 도우미가 꺼져 있어요 (config.php 의 KG_AI_KEY)');
        if (!is_string($kind) || !isset(self::KINDS[$kind])) throw ApiError::badRequest('BAD_KIND', '초안 종류를 골라 주세요');
        $topic = is_string($topic) ? trim(mb_substr($topic, 0, 200)) : '';
        if ($topic === '') throw ApiError::badRequest('BAD_TOPIC', '주제를 써 주세요');
        $body = json_encode(['model' => $this->model, 'max_tokens' => 800, 'messages' => [['role' => 'user',
            'content' => "한국어 쇼핑 게임 앱 '까까바 흥정 게임쇼핑'의 관리자를 돕고 있어요. " . self::KINDS[$kind] . "\n주제: $topic"]]], JSON_UNESCAPED_UNICODE);
        $ch = curl_init('https://api.anthropic.com/v1/messages');
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30,
            CURLOPT_HTTPHEADER => ['content-type: application/json', 'anthropic-version: 2023-06-01', 'x-api-key: ' . $this->key]]);
        $raw = curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $j = is_string($raw) ? json_decode($raw, true) : null;
        if ($code !== 200 || !is_array($j)) throw new ApiError(502, 'AI_FAIL', 'AI 응답을 받지 못했어요. 잠시 후 다시 해 주세요');
        $text = implode("\n", array_map(fn ($c) => $c['text'] ?? '', array_filter($j['content'] ?? [], fn ($c) => ($c['type'] ?? '') === 'text')));
        return ['draft' => $text, 'note' => 'AI 초안이에요. 사실을 확인하고 고친 뒤에 올려 주세요.'];
    }
}
