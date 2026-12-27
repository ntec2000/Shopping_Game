/**
 * 기기 하나와의 WebRTC 연결. TURN 계정은 Synapse가 준다: GET /_matrix/client/v3/voip/turnServer
 * 중계(TURN)가 있으면 중계로만 연결해 상대에게 내 인터넷 주소가 보이지 않는다. 내용은 늘 DTLS로 암호화돼 중계 서버도 볼 수 없다.
 */
import type { Cand, Sig } from './signal.ts';
import type { Channel } from './transfer.ts';

export interface TurnInfo { username: string; password: string; uris: string[]; ttl?: number }
export function iceServers(t: Partial<TurnInfo> | null): RTCIceServer[] {
  if (!t || !Array.isArray(t.uris) || typeof t.username !== 'string' || typeof t.password !== 'string') return [];
  const uris = t.uris.filter((u) => typeof u === 'string' && /^turns?:[^\s]+$/.test(u));
  return uris.length ? [{ urls: uris, username: t.username, credential: t.password }] : [];
}
/** relay면 중계로만. 중계가 없는데 relay로 부르면 예외 (주소를 몰래 드러내지 않는다) */
export function rtcConfig(turn: Partial<TurnInfo> | null, relay: boolean): RTCConfiguration {
  const servers = iceServers(turn);
  if (relay && !servers.length) throw new Error('NO_TURN');
  return { iceServers: servers, iceTransportPolicy: relay ? 'relay' : 'all' };
}
export type Out = Pick<Sig, 'k'> & Partial<Sig>;

export class Link {
  readonly user: string; readonly dev: string; readonly pc: RTCPeerConnection;
  /** 상대 기기로 신호 보내기 */
  private out: (s: Out) => void;
  private me: string;
  private held: Cand[] = []; private mine: Cand[] = []; private timer = 0; private line: Promise<unknown> = Promise.resolve();
  /** 연결을 먼저 청한 쪽이 끊겼을 때 다시 잇는다 */
  private caller = false; private tries = 0;
  /** 상대의 첫 제안을 받은 뒤, 답하기 전에 내 소리·화면을 붙이는 자리 */
  beforeAnswer: () => Promise<unknown> = async () => {};
  onState: (s: RTCPeerConnectionState) => void = () => {};
  constructor(pc: RTCPeerConnection, me: string, user: string, dev: string, out: (s: Out) => void) {
    this.pc = pc; this.me = me; this.user = user; this.dev = dev; this.out = out;
    pc.onicecandidate = (e) => {
      if (e.candidate) this.mine.push({ candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex });
      if (this.mine.length && !this.timer) this.timer = setTimeout(() => { this.timer = 0; this.out({ k: 'cand', cands: this.mine.splice(0, 40) }); }, 120) as unknown as number; // 모아서 보내 신호 수를 줄인다
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') this.tries = 0;
      if (pc.connectionState === 'failed' && this.caller && this.tries++ < 2) { void this.offer(true); return; }
      this.onState(pc.connectionState);
    };
  }
  private queue(f: () => Promise<unknown>) { return this.line = this.line.then(f).catch((e) => { if (this.pc.signalingState !== 'closed') console.warn('연결 신호', e); }); }
  offer(iceRestart = false) {
    this.caller = true;
    return this.queue(async () => { await this.pc.setLocalDescription(await this.pc.createOffer({ iceRestart })); this.out({ k: 'offer', sdp: this.pc.localDescription!.sdp }); });
  }
  signal(s: Sig) {
    return this.queue(async () => {
      const pc = this.pc;
      if (s.k === 'cand') { if (pc.remoteDescription) for (const x of s.cands ?? []) await pc.addIceCandidate(x).catch(() => {}); else if (this.held.length < 200) this.held.push(...s.cands ?? []); return; }
      if (s.k === 'offer') {
        if (pc.signalingState === 'have-local-offer') { if (this.me < this.dev) return; await pc.setLocalDescription({ type: 'rollback' }); } // 동시에 청했으면 기기 번호가 앞선 쪽 것을 쓴다
        this.caller = false;
        await pc.setRemoteDescription({ type: 'offer', sdp: s.sdp! }); await this.beforeAnswer();
        await pc.setLocalDescription(await pc.createAnswer()); this.out({ k: 'answer', sdp: pc.localDescription!.sdp });
      } else if (s.k === 'answer' && pc.signalingState === 'have-local-offer') await pc.setRemoteDescription({ type: 'answer', sdp: s.sdp! });
      else return;
      for (const x of this.held.splice(0)) await pc.addIceCandidate(x).catch(() => {});
    });
  }
  close() { clearTimeout(this.timer); this.pc.onicecandidate = this.pc.onconnectionstatechange = null; this.onState = () => {}; this.pc.close(); }
}

/** RTCDataChannel을 Channel 모양으로 (열릴 때까지 기다린다) */
export function wrap(dc: RTCDataChannel, waitMs = 25_000): Promise<Channel> {
  dc.binaryType = 'arraybuffer';
  const ch: Channel = { send: (d) => { if (dc.readyState === 'open') dc.send(d as string); }, get bufferedAmount() { return dc.bufferedAmount; }, onmessage: null, onclose: null, close: () => dc.close() };
  const early: (string | ArrayBuffer)[] = [];
  dc.onmessage = (ev) => { if (ch.onmessage) ch.onmessage(ev.data as string | ArrayBuffer); else if (early.length < 8) early.push(ev.data as string | ArrayBuffer); };
  return new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error('P2P_TIMEOUT')), waitMs);
    const open = () => { clearTimeout(timer); ok(ch); setTimeout(() => early.splice(0).forEach((d) => ch.onmessage?.(d)), 0); }; // 받을 준비를 하기 전에 온 것도 놓치지 않게
    dc.onclose = () => { clearTimeout(timer); no(new Error('P2P_CLOSED')); ch.onclose?.(); };
    if (dc.readyState === 'open') open(); else dc.onopen = open;
  });
}

const FACES = [...'🐶🐱🐭🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🐔🐧🐦🦆🦉🐴🦄🐝🦋🐌🐞🐢🐍🐙🦀🐠🐬🐳🌵🌲🌴🍀🌷🌻🌙⭐⚡🔥🌈⛄🍎🍊🍋🍌🍉🍇🍓🍒🍑🍍🥕🌽🍞🧀🍕🍩🎈🎁🎸🚲'];
/** 두 사람 화면에 같은 그림 네 개가 보이면 중간에서 엿듣는 사람이 없다 */
export async function safetyFaces(pc: RTCPeerConnection): Promise<string> {
  const print = (s?: string) => /a=fingerprint:(\S+ \S+)/.exec(s ?? '')?.[1]?.toUpperCase() ?? '', both = [print(pc.localDescription?.sdp), print(pc.remoteDescription?.sdp)];
  if (!both.every(Boolean)) return '';
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(both.sort().join('|'))));
  return [...d.slice(0, 4)].map((x) => FACES[x % FACES.length]).join(' ');
}
