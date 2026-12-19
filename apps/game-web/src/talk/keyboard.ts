/** 조합 입력을 취소하는 Escape는 답장 취소에 사용하지 않는다. */
export function cancelReplyKey(event: Pick<KeyboardEvent, 'key' | 'isComposing'>, hasReply: boolean): boolean {
  return hasReply && event.key === 'Escape' && !event.isComposing;
}

/** 데스크톱 Enter 또는 Ctrl/Command+Enter로 전송한다. Shift+Enter는 줄바꿈이다. */
export function sendMessageKey(event: Pick<KeyboardEvent, 'key' | 'isComposing' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>, finePointer: boolean): boolean {
  return event.key === 'Enter' && !event.isComposing && !event.shiftKey && !event.altKey && (finePointer || event.ctrlKey || event.metaKey);
}

/** textarea maxlength와 같은 UTF-16 단위로 남은 길이를 표시한다. */
export function messageLengthHint(text: string): string {
  const remaining = Math.max(0, 4000 - text.length);
  return remaining <= 200 ? `메시지 ${remaining}자 남음` : '';
}
