/**
 * 브라우저 WebRTC 연결 (화면 전용, 시험은 transfer.ts·signal.ts로). TURN 계정은 Synapse가 준다:
 *   GET /_matrix/client/v3/voip/turnServer → { username, password, uris, ttl }
 * relayOnly=true면 상대에게 내 IP가 보이지 않게 중계로만 연결한다 (기본: 켬).
 */
import type { Channel } from './transfer.ts';

export interface TurnInfo { username: string; password: string; uris: string[] }

export function iceServers(t: TurnInfo | null): RTCIceServer[] {
  if (!t || !Array.isArray(t.uris)) return [];
  const uris = t.uris.filter((u) => /^turns?:[^\s]+$/.test(u));
  return uris.length ? [{ urls: uris, username: t.username, credential: t.password }] : [];
}

/** 중계로만 연결하려는데 TURN이 없으면 NO_TURN 예외 → 부르는 쪽이 서버로 보낸다 (IP를 드러내지 않음) */
export function newPeer(turn: TurnInfo | null, relayOnly = true): RTCPeerConnection {
  const servers = iceServers(turn);
  if (relayOnly && !servers.length) throw new Error('NO_TURN');
  return new RTCPeerConnection({ iceServers: servers, iceTransportPolicy: relayOnly ? 'relay' : 'all' });
}

/** RTCDataChannel을 Channel 모양으로 */
export function wrap(dc: RTCDataChannel): Channel {
  dc.binaryType = 'arraybuffer';
  const ch: Channel = {
    send: (d) => dc.send(d as string),
    get bufferedAmount() { return dc.bufferedAmount; },
    onmessage: null,
    close: () => dc.close(),
  };
  dc.onmessage = (ev) => ch.onmessage?.(ev.data as string | ArrayBuffer);
  return ch;
}
