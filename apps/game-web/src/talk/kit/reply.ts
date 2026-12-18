/**
 * 답장: 원래 메시지를 인용해 보내기 (Matrix m.relates_to.m.in_reply_to).
 * 새 Matrix 규칙(v1.13)대로 본문에 인용 글(> ...)을 넣지 않고, 받은 글에 옛 방식 인용이 있으면 떼고 보여 준다.
 */
export interface ReplyTarget { eventId: string; sender: string; body: string }

export function replyContent(body: string, to: ReplyTarget) {
  return { msgtype: 'm.text' as const, body, 'm.relates_to': { 'm.in_reply_to': { event_id: to.eventId } }, 'm.mentions': { user_ids: [to.sender] } };
}

/** 받은 메시지가 답장이면 원래 이벤트 id */
export function replyTo(content: unknown): string | null {
  const id = (content as { 'm.relates_to'?: { 'm.in_reply_to'?: { event_id?: unknown } } } | null)?.['m.relates_to']?.['m.in_reply_to']?.event_id;
  return typeof id === 'string' && id.startsWith('$') ? id : null;
}

/** 옛 클라이언트가 붙인 "> <@a:b> 원문" 인용 줄과 그 뒤 빈 줄을 뗀다 */
export function stripFallback(body: string): string {
  const lines = body.split('\n');
  let i = 0;
  while (i < lines.length && lines[i].startsWith('> ')) i++;
  if (i === 0) return body;
  if (lines[i] === '') i++;
  return lines.slice(i).join('\n');
}

/** 인용 칸에 보일 한 줄 요약 (최대 40자) */
export function preview(body: string): string {
  const one = stripFallback(body).replace(/\s+/g, ' ').trim();
  return one.length > 40 ? one.slice(0, 39) + '…' : one;
}
