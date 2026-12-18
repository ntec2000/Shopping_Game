/**
 * WebRTC 연결 신호를 Matrix to-device 메시지로 주고받는다 (방 기록에 남지 않음).
 *   PUT /_matrix/client/v3/sendToDevice/{type}/{txnId}  { messages: { "<상대 ID>": { "*": content } } }
 * 받은 신호는 같은 1:1 방 상대에게서 온 것만 쓴다.
 */
export const SIG = {
  offer: 'com.kkakkabatalk.p2p.offer',
  answer: 'com.kkakkabatalk.p2p.answer',
  candidate: 'com.kkakkabatalk.p2p.candidate',
  hangup: 'com.kkakkabatalk.p2p.hangup',
} as const;
export type SigType = (typeof SIG)[keyof typeof SIG];

export interface SigContent { call: string; room: string; sdp?: string; candidate?: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null } }

export function toDevice(type: SigType, to: string, content: SigContent): { path: string; body: unknown } {
  const txn = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return { path: `/_matrix/client/v3/sendToDevice/${encodeURIComponent(type)}/${txn}`, body: { messages: { [to]: { '*': content } } } };
}

/** sync의 to_device 이벤트 하나를 검사. 쓸 수 있으면 내용, 아니면 null */
export function acceptSignal(ev: unknown, dmPeers: ReadonlyMap<string, string>): { type: SigType; from: string; c: SigContent } | null {
  const e = ev as { type?: unknown; sender?: unknown; content?: Record<string, unknown> } | null;
  if (!e || typeof e.type !== 'string' || !(Object.values(SIG) as string[]).includes(e.type) || typeof e.sender !== 'string' || !e.content) return null;
  const c = e.content;
  if (typeof c.call !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(c.call) || typeof c.room !== 'string') return null;
  if (dmPeers.get(c.room) !== e.sender) return null; // 1:1 방 상대가 아니면 버림
  if (c.sdp !== undefined && (typeof c.sdp !== 'string' || c.sdp.length > 20_000)) return null;
  if (c.candidate !== undefined) {
    const k = c.candidate as Record<string, unknown>;
    if (!k || typeof k.candidate !== 'string' || k.candidate.length > 1000) return null;
  }
  return { type: e.type as SigType, from: e.sender, c: c as unknown as SigContent };
}
