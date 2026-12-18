/**
 * 데이터 채널 위에서 파일 한 개 보내기·받기. WebRTC는 Channel 모양으로만 쓰므로 시험에서는 가짜 채널로 돌린다.
 */
import { Assembler, CHUNK, chunkCount, packChunk, parseCtrl, sha256Hex, type Meta } from './chunks.ts';

export interface Channel {
  send(data: string | ArrayBuffer): void;
  readonly bufferedAmount: number;
  onmessage: ((data: string | ArrayBuffer) => void) | null;
  close(): void;
}
export interface Progress { (sent: number, total: number): void }

const HIGH = 1024 * 1024; // 보낼 대기량이 1MB를 넘으면 잠시 쉰다 (폰 메모리 보호)
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function newId(): string {
  const b = new Uint8Array(12); crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 20);
}

/** meta를 보내고 상대의 go를 기다린 뒤 조각을 보내고 ok를 기다린다 (각 단계 timeoutMs). 실패면 예외 → 부르는 쪽이 서버로 다시 보낸다 */
export async function sendFile(ch: Channel, file: { name: string; mime: string; data: Uint8Array }, opts: { timeoutMs?: number; onProgress?: Progress } = {}): Promise<void> {
  const id = newId();
  const meta: Meta = { t: 'meta', id, name: file.name, mime: file.mime, size: file.data.length, sha256: await sha256Hex(file.data), chunks: chunkCount(file.data.length) };
  let result: 'ok' | 'no' | 'timeout' | null = null, go = false;
  let wake: (() => void) | null = null;
  ch.onmessage = (d) => {
    if (typeof d !== 'string') return;
    const c = parseCtrl(d, meta.size);
    if (!c || c.id !== id) return;
    if (c.t === 'go') go = true;
    else if (c.t === 'ok') result = 'ok';
    else if (c.t === 'bad' || c.t === 'cancel') result = 'no';
    else return;
    wake?.();
  };
  ch.send(JSON.stringify(meta));
  // 상대가 받기로 할 때까지 기다린다 (거절하면 한 조각도 보내지 않음)
  await new Promise<void>((r) => { wake = r; setTimeout(r, opts.timeoutMs ?? 30_000); });
  wake = null;
  if (!go && result === null) result = 'timeout';
  for (let i = 0; i < meta.chunks && result === null; i++) {
    while (ch.bufferedAmount > HIGH && result === null) await wait(20);
    ch.send(packChunk(file.data, i));
    opts.onProgress?.(Math.min(meta.size, (i + 1) * CHUNK), meta.size);
  }
  if (result === null) {
    ch.send(JSON.stringify({ t: 'done', id }));
    await new Promise<void>((r) => { wake = r; setTimeout(r, opts.timeoutMs ?? 30_000); });
  }
  ch.onmessage = null;
  const end = result as 'ok' | 'no' | 'timeout' | null; // 콜백에서 바뀜
  if (end !== 'ok') throw new Error(end === 'no' ? 'P2P_REJECTED' : 'P2P_TIMEOUT');
}

export interface Received { name: string; mime: string; data: Uint8Array }

/**
 * 받는 쪽. accept(meta)가 false면 거절. 크기 상한을 넘는 meta·조각은 버린다.
 * @returns 받은 파일 (검증 통과한 것만)
 */
export function receiveFiles(ch: Channel, maxSize: number, accept: (m: Meta) => boolean, onFile: (f: Received) => void, onProgress?: Progress): void {
  let cur: Assembler | null = null;
  ch.onmessage = (d) => {
    if (typeof d !== 'string') {
      if (cur && !cur.add(d)) { ch.send(JSON.stringify({ t: 'bad', id: cur.meta.id, why: 'chunk' })); cur = null; }
      else if (cur) onProgress?.(cur.received, cur.meta.size);
      return;
    }
    const c = parseCtrl(d, maxSize);
    if (!c) return;
    if (c.t === 'meta') {
      if (!accept(c)) { ch.send(JSON.stringify({ t: 'cancel', id: c.id })); return; }
      cur = new Assembler(c);
      ch.send(JSON.stringify({ t: 'go', id: c.id }));
    } else if (c.t === 'done' && cur && cur.meta.id === c.id) {
      const a = cur; cur = null;
      void a.verify().then((ok) => {
        ch.send(JSON.stringify(ok ? { t: 'ok', id: a.meta.id } : { t: 'bad', id: a.meta.id, why: 'hash' }));
        if (ok) onFile({ name: a.meta.name, mime: a.meta.mime, data: a.buf });
      });
    } else if (c.t === 'cancel' && cur?.meta.id === c.id) cur = null;
  };
}
