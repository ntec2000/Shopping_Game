/**
 * 예약 메시지. 서버(Synapse)가 대신 보내 주므로 앱을 닫아도 정해진 시각에 간다 (MSC4140 지연 이벤트).
 * 서버 설정 max_event_delay_duration(예: 24h)이 있어야 한다. 없으면 보내기 전에 막는다.
 * - 예약: PUT /_matrix/client/v3/rooms/{방}/send/m.room.message/{txn}?org.matrix.msc4140.delay={ms} → { delay_id }
 * - 취소: POST /_matrix/client/unstable/org.matrix.msc4140/delayed_events/{delay_id}/cancel
 * - 바로 보내기: .../{delay_id}/send
 */
export const MIN_DELAY_MS = 60_000;
export const MAX_DELAY_MS = 24 * 3600_000;

export interface ScheduleRequest { method: 'PUT'; path: string; body: Record<string, unknown> }

/** 보낼 시각(ms)이 맞는지 보고 요청을 만든다. 맞지 않으면 사람이 읽을 이유를 돌려준다 */
export function scheduleRequest(roomId: string, txnId: string, content: Record<string, unknown>, at: number, now: number, max = MAX_DELAY_MS): ScheduleRequest | { error: string } {
  const delay = Math.round(at - now);
  if (!(delay >= MIN_DELAY_MS)) return { error: '1분 뒤부터 예약할 수 있어요' };
  if (delay > max) return { error: `${Math.floor(max / 3600_000)}시간 안으로만 예약할 수 있어요` };
  if (!roomId.startsWith('!') || !/^[A-Za-z0-9._~-]{1,64}$/.test(txnId)) return { error: '잘못된 방이에요' };
  return { method: 'PUT', path: `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/${txnId}?org.matrix.msc4140.delay=${delay}`, body: content };
}

export const delayedAction = (delayId: string, action: 'cancel' | 'send' | 'restart') =>
  ({ method: 'POST' as const, path: `/_matrix/client/unstable/org.matrix.msc4140/delayed_events/${encodeURIComponent(delayId)}/${action}`, body: {} });

/** 기기에 기억해 두는 예약 목록 (화면 표시용). 지난 것은 뺀다 */
export interface Scheduled { delayId: string; roomId: string; at: number; preview: string }
export const pending = (list: readonly Scheduled[], now: number, roomId?: string) =>
  list.filter((s) => s.at > now && (!roomId || s.roomId === roomId)).sort((a, b) => a.at - b.at);
