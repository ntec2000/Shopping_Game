/** 같은 메시지의 재시도에서만 Matrix 거래 ID를 재사용한다. */
export function messageAttemptKey(room: string, body: string, replyTo?: string): string {
  return JSON.stringify([room, body, replyTo ?? null]);
}

/** 전송 중 새로 작성한 임시 글은 지우지 않는다. */
export function shouldClearSentDraft(current: string, submitted: string): boolean {
  return current === submitted;
}

/** 전송 중인 요청의 거래 ID를 다른 제출이 덮어쓰지 않게 한다. */
export function canStartMessageSend(busy: boolean, body: string): boolean {
  return !busy && body.trim().length > 0;
}
