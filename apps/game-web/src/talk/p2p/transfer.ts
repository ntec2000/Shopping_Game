/**
 * 데이터 채널로 파일 한 개 보내기·받기. 묶음(4MB)마다 읽고 확인하고 저장하므로 큰 파일도 메모리에 한꺼번에 올리지 않는다.
 *   받는 쪽 → {t:'go', from}   받은 데까지 다음 묶음부터 (끊기면 이어받기)
 *   보내는 쪽 → 조각들(이진) → {t:'block', i, sha}
 *   받는 쪽 → {t:'got', i}
 */
export interface Channel { send(data: string | ArrayBuffer): void; readonly bufferedAmount: number; onmessage: ((data: string | ArrayBuffer) => void) | null; onclose: (() => void) | null; close(): void }
export interface FileInfo { id: string; name: string; size: number; mime: string }
/** 받은 묶음을 쌓는 곳 (메모리 또는 기기 저장소) */
export interface Sink { blocks: number; write(b: Uint8Array): Promise<void>; done(mime: string): Promise<Blob>; drop(): Promise<void> }

export const CHUNK = 64 * 1024, BLOCK = 4 * 1024 * 1024, P2P_MAX = 1_000_000_000_000, MEMORY_MAX = 300_000_000;
const HIGH = 1024 * 1024, AHEAD = 4; // 보낼 대기량과 확인 안 된 묶음 수를 제한한다 (휴대폰 메모리 보호)
export const blockCount = (size: number) => Math.max(1, Math.ceil(size / BLOCK));
/** 이름은 화면 표시와 저장용으로만: 경로 글자·제어 문자를 빼고 100자로 자른다 */
export const safeName = (name: string) => name.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069/\\:*?"<>|]/g, '_').replace(/^\.+/, '').trim().slice(0, 100) || '파일';
const MIME = /^[a-z]+\/[a-z0-9.+-]{1,80}$/i;
/** 방에 올린 파일 안내를 검사한다 */
export function readFileInfo(v: unknown): FileInfo | null {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(o.id) || typeof o.name !== 'string' || !Number.isSafeInteger(o.size) || (o.size as number) < 1 || (o.size as number) > P2P_MAX) return null;
  return { id: o.id, name: safeName(o.name), size: o.size as number, mime: typeof o.mime === 'string' && MIME.test(o.mime) ? o.mime : 'application/octet-stream' };
}
const sha = async (d: ArrayBuffer | Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', d as BufferSource))].map((b) => b.toString(16).padStart(2, '0')).join('');
const parse = (s: string): Record<string, unknown> | null => { if (s.length > 300) return null; try { const o: unknown = JSON.parse(s); return o && typeof o === 'object' ? o as Record<string, unknown> : null; } catch { return null; } };
type Step = (sent: number, total: number) => void;
const IDLE = 30_000;

/** 파일을 보낸다. 상대가 끝까지 받으면 끝나고, 끊기면 예외 (상대가 다시 요청하면 이어서 보낸다) */
export function sendBlob(ch: Channel, file: Blob, step: Step = () => {}, idleMs = IDLE): Promise<void> {
  const total = blockCount(file.size);
  return new Promise((ok, no) => {
    let run = 0, acked = -1, over = false, timer = setTimeout(() => end(new Error('P2P_TIMEOUT')), idleMs);
    const end = (e?: Error) => { if (over) return; over = true; run++; clearTimeout(timer); ch.onmessage = ch.onclose = null; if (e) no(e); else ok(); };
    const alive = () => { clearTimeout(timer); timer = setTimeout(() => end(new Error('P2P_TIMEOUT')), idleMs); };
    const from = async (start: number) => {
      const mine = ++run, wait = () => new Promise((r) => setTimeout(r, 15));
      for (let i = start; i < total; i++) {
        while (i - acked > AHEAD && mine === run) await wait();
        if (mine !== run) return;
        const data = new Uint8Array(await file.slice(i * BLOCK, (i + 1) * BLOCK).arrayBuffer()), hash = await sha(data);
        for (let at = 0; at < data.length; at += CHUNK) {
          while (ch.bufferedAmount > HIGH && mine === run) await wait();
          if (mine !== run) return;
          ch.send(data.slice(at, at + CHUNK).buffer);
        }
        ch.send(JSON.stringify({ t: 'block', i, sha: hash }));
      }
    };
    ch.onclose = () => end(new Error('P2P_CLOSED'));
    ch.onmessage = (d) => {
      const c = typeof d === 'string' ? parse(d) : null; if (!c) return;
      if (c.t === 'go' && Number.isInteger(c.from) && (c.from as number) >= 0 && (c.from as number) < total) { alive(); acked = (c.from as number) - 1; from(c.from as number).catch((e: Error) => end(e)); }
      else if (c.t === 'got' && Number.isInteger(c.i) && (c.i as number) === acked + 1) { alive(); acked++; step(Math.min(file.size, (acked + 1) * BLOCK), file.size); if (acked === total - 1) end(); }
    };
  });
}
/** 파일을 받는다. 묶음마다 SHA-256을 맞춰 보고 sink에 쌓는다. 끊겨도 sink는 남아, 다시 받으면 그 자리부터 이어진다 */
export function receiveBlob(ch: Channel, info: FileInfo, sink: Sink, step: Step = () => {}, idleMs = IDLE): Promise<Blob> {
  const total = blockCount(info.size), want = (i: number) => Math.max(0, Math.min(BLOCK, info.size - i * BLOCK));
  return new Promise((ok, no) => {
    let next = sink.blocks, buf = new Uint8Array(want(next)), at = 0, over = false, line = Promise.resolve(), timer = setTimeout(() => end(new Error('P2P_TIMEOUT')), idleMs);
    const end = (e?: Error, b?: Blob) => { if (over) return; over = true; clearTimeout(timer); ch.onmessage = ch.onclose = null; if (e) no(e); else ok(b!); };
    ch.onclose = () => { void line.then(() => end(new Error('P2P_CLOSED'))); };
    ch.onmessage = (d) => {
      clearTimeout(timer); timer = setTimeout(() => end(new Error('P2P_TIMEOUT')), idleMs);
      if (typeof d !== 'string') {
        if (at + d.byteLength > buf.length) { end(new Error('P2P_BROKEN')); return; } // 약속보다 많이 보냄
        buf.set(new Uint8Array(d), at); at += d.byteLength; return;
      }
      const c = parse(d); if (c?.t !== 'block') return;
      if (c.i !== next || at !== buf.length) { end(new Error('P2P_BROKEN')); return; }
      const got = buf, hash = c.sha; next++; at = 0; buf = new Uint8Array(want(next));
      line = line.then(async () => {
        if (over) return;
        if (await sha(got) !== hash) { end(new Error('P2P_BROKEN')); return; }
        await sink.write(got); if (over) return;
        step(Math.min(info.size, sink.blocks * BLOCK), info.size); ch.send(JSON.stringify({ t: 'got', i: sink.blocks - 1 }));
        if (sink.blocks === total) end(undefined, await sink.done(info.mime));
      }).catch((e: Error) => end(e));
    };
    ch.send(JSON.stringify({ t: 'go', from: next }));
  });
}
export function memorySink(): Sink {
  let parts: Uint8Array[] = [];
  return { blocks: 0, async write(b) { parts.push(b); this.blocks++; }, async done(type) { return new Blob(parts as BlobPart[], { type }); }, async drop() { parts = []; this.blocks = 0; } };
}
