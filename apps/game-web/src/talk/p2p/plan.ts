/**
 * 파일·사진·영상 보내는 길 고르기: 상대가 지금 접속해 있으면 P2P(WebRTC), 아니면 서버(Matrix 미디어).
 * P2P는 1:1 방에서만 쓴다 (단체방은 사람 수만큼 보내야 해서 서버가 낫다).
 */
export type Route = 'p2p' | 'server';
export interface RouteInput {
  size: number;
  members: number;           // 방 사람 수 (나 포함)
  peerOnline: boolean;       // 상대가 최근(예: 2분 안) 접속 중
  preferP2P: boolean;        // 사용자 설정 (기본 켬)
  serverMax: number;         // 서버 업로드 상한 (homeserver max_upload_size)
  p2pMax: number;            // P2P 상한 (폰 메모리 보호)
}
export interface RouteResult { route: Route | null; fallback: Route | null; reason: string }

export const P2P_DEFAULTS = { p2pMax: 2_000_000_000, serverMax: 20 * 1024 * 1024, offerTimeoutMs: 20_000 };

export function chooseRoute(i: RouteInput): RouteResult {
  const p2pOk = i.members === 2 && i.peerOnline && i.size <= i.p2pMax;
  const serverOk = i.size <= i.serverMax;
  if (p2pOk && (i.preferP2P || !serverOk)) return { route: 'p2p', fallback: serverOk ? 'server' : null, reason: serverOk ? '' : '서버로 보내기엔 커서 상대가 접속해 있을 때만 보낼 수 있어요' };
  if (serverOk) return { route: 'server', fallback: null, reason: '' };
  if (i.members !== 2) return { route: null, fallback: null, reason: `단체방에는 ${mb(i.serverMax)}까지 보낼 수 있어요` };
  if (i.size > i.p2pMax) return { route: null, fallback: null, reason: `${mb(i.p2pMax)}까지 보낼 수 있어요` };
  return { route: null, fallback: null, reason: `${mb(i.serverMax)}보다 큰 파일은 상대가 접속해 있을 때만 보낼 수 있어요` };
}

const mb = (n: number) => n >= 1e9 ? `${Math.round(n / 1e9)}GB` : `${Math.round(n / 1048576)}MB`;
