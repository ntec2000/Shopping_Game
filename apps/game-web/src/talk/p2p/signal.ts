/**
 * 통화·파일 연결 신호. Matrix to-device로만 주고받아 방 기록에 남지 않는다.
 * 보낸 사람은 서버가 붙인 sender로만 믿고, 그 방에 함께 들어와 있는 사람이 보낸 것만 쓴다.
 */
export const RTC = 'com.kkakkabatalk.rtc';
/** 방에 남는 기록: 통화 한 줄, 직접 보낸 파일 안내 */
export const CALL_LOG = 'com.kkakkabatalk.call', SHARE = 'com.kkakkabatalk.p2pfile';
const KINDS = ['ring', 'join', 'leave', 'decline', 'busy', 'want', 'offer', 'answer', 'cand'] as const;
export type Kind = (typeof KINDS)[number];
export interface Cand { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null }
export interface Sig {
  k: Kind; room: string;
  /** 통화 번호 또는 파일 번호 */
  id: string;
  /** 보낸 기기(화면)와 받을 기기. 한 사람이 여러 기기를 써도 섞이지 않게 한다 */
  dev: string; to?: string;
  video?: boolean; people?: string[]; at?: number; sdp?: string; cands?: Cand[];
}
const ID = /^[A-Za-z0-9_-]{8,64}$/;
export const newId = () => { const b = new Uint8Array(12); crypto.getRandomValues(b); return [...b].map((x) => x.toString(16).padStart(2, '0')).join(''); };

/** 쓸 수 있는 신호면 내용, 아니면 null */
export function readSig(ev: unknown, joined: (room: string, user: string) => boolean, now = Date.now()): (Sig & { from: string }) | null {
  const e = ev as { type?: unknown; sender?: unknown; content?: Record<string, unknown> } | null;
  if (!e || e.type !== RTC || typeof e.sender !== 'string' || !e.content || typeof e.content !== 'object') return null;
  const c = e.content, id = (v: unknown) => typeof v === 'string' && ID.test(v);
  if (!KINDS.includes(c.k as Kind) || typeof c.room !== 'string' || !id(c.id) || !id(c.dev) || (c.to !== undefined && !id(c.to))) return null;
  if (!joined(c.room, e.sender)) return null;
  if (c.sdp !== undefined && (typeof c.sdp !== 'string' || c.sdp.length > 40_000)) return null;
  if ((c.k === 'offer' || c.k === 'answer') && (!c.sdp || !c.to)) return null;
  if (c.k === 'cand' && !c.to) return null;
  if (c.k === 'ring' && (typeof c.at !== 'number' || Math.abs(now - c.at) > 90_000)) return null; // 꺼져 있던 동안의 전화는 울리지 않는다
  const cands = Array.isArray(c.cands) ? c.cands.slice(0, 40).flatMap((x): Cand[] => {
    const k = x as Record<string, unknown> | null; if (!k || typeof k.candidate !== 'string' || k.candidate.length > 1000) return [];
    return [{ candidate: k.candidate, sdpMid: typeof k.sdpMid === 'string' ? k.sdpMid.slice(0, 20) : null, sdpMLineIndex: typeof k.sdpMLineIndex === 'number' ? k.sdpMLineIndex : null }];
  }) : undefined;
  const people = Array.isArray(c.people) ? [...new Set(c.people.filter((x): x is string => typeof x === 'string'))].filter((x) => joined(c.room as string, x)).slice(0, 8) : undefined;
  return { k: c.k as Kind, room: c.room, id: c.id as string, dev: c.dev as string, to: c.to as string | undefined, video: c.video === true, people, at: c.at as number | undefined, sdp: c.sdp as string | undefined, cands, from: e.sender };
}
