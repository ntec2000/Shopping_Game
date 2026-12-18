/**
 * 안 읽은 사람 수 (메시지 옆 숫자). Matrix 읽음 표시(m.read)는 사람마다 "마지막으로 읽은 이벤트" 하나만 준다.
 * 그 이벤트보다 앞의 메시지는 모두 읽은 것으로 본다. 보낸 사람 자신은 세지 않는다.
 */
export interface ReceiptEvent { id: string; sender: string }

/**
 * @param events 시간 순 메시지
 * @param members 방에 있는 사람 (나 포함)
 * @param lastRead 사람 → 마지막으로 읽은 이벤트 id (모르는 id면 아무것도 안 읽은 것으로 본다)
 * @returns 이벤트 id → 안 읽은 사람 수
 */
export function unreadCounts(events: readonly ReceiptEvent[], members: readonly string[], lastRead: ReadonlyMap<string, string>): Map<string, number> {
  const pos = new Map(events.map((e, i) => [e.id, i]));
  const readUpTo = members.map((m) => ({ m, at: pos.get(lastRead.get(m) ?? '') ?? -1 }));
  const out = new Map<string, number>();
  events.forEach((e, i) => {
    // 보낸 사람은 자기 메시지를 읽은 것으로 본다
    out.set(e.id, readUpTo.filter((r) => r.m !== e.sender && r.at < i).length);
  });
  return out;
}

/** 내가 보낸 사람의 메시지까지 읽었다고 볼 위치: 내가 메시지를 보내면 그 앞은 다 읽은 것 */
export function myReadPosition(events: readonly ReceiptEvent[], me: string, receiptId: string | undefined): string | undefined {
  let at = receiptId ? events.findIndex((e) => e.id === receiptId) : -1;
  for (let i = events.length - 1; i > at; i--) if (events[i].sender === me) { at = i; break; }
  return at >= 0 ? events[at].id : undefined;
}
