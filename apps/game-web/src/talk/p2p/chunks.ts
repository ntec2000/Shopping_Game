/**
 * P2P 전송 형식 (WebRTC 데이터 채널 위)
 *   보내는 쪽 → {t:'meta', id, name, mime, size, sha256, chunks}  (글자)
 *   받는 쪽  → {t:'go', id} (받기로 함) 또는 {t:'cancel', id}
 *            → 조각들 (이진, 앞 4바이트 = 조각 번호, 나머지 = 내용)
 *            → {t:'done', id}
 *   받는 쪽  → {t:'ok', id} 또는 {t:'bad', id, why}
 * 받는 쪽은 meta의 크기·조각 수를 넘는 것은 버리고, 끝에 SHA-256을 맞춰 본다.
 */
export const CHUNK = 64 * 1024;

export interface Meta { t: 'meta'; id: string; name: string; mime: string; size: number; sha256: string; chunks: number }
export type Ctrl = Meta | { t: 'done'; id: string } | { t: 'go'; id: string } | { t: 'ok'; id: string } | { t: 'bad'; id: string; why: string } | { t: 'cancel'; id: string };

export async function sha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function chunkCount(size: number): number { return Math.max(1, Math.ceil(size / CHUNK)); }

/** i번째 조각 (번호 4바이트 + 내용) */
export function packChunk(data: Uint8Array, i: number): ArrayBuffer {
  const part = data.subarray(i * CHUNK, Math.min(data.length, (i + 1) * CHUNK));
  const out = new Uint8Array(4 + part.length);
  new DataView(out.buffer).setUint32(0, i);
  out.set(part, 4);
  return out.buffer;
}

/** 이름은 화면 표시용으로만: 경로 글자·제어 문자를 빼고 100자로 자른다 */
export function safeName(name: string): string {
  const n = name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, '_').replace(/^\.+/, '').trim().slice(0, 100);
  return n || '파일';
}

const MIME = /^[a-z]+\/[a-z0-9.+-]{1,80}$/i;
export function parseCtrl(s: string, maxSize: number): Ctrl | null {
  if (s.length > 2000) return null;
  let o: unknown;
  try { o = JSON.parse(s); } catch { return null; }
  if (!o || typeof o !== 'object') return null;
  const c = o as Record<string, unknown>;
  if (typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(c.id)) return null;
  if (c.t === 'meta') {
    if (typeof c.name !== 'string' || typeof c.mime !== 'string' || !MIME.test(c.mime) || typeof c.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(c.sha256)) return null;
    if (!Number.isSafeInteger(c.size) || (c.size as number) < 0 || (c.size as number) > maxSize || c.chunks !== chunkCount(c.size as number)) return null;
    return { t: 'meta', id: c.id, name: safeName(c.name), mime: c.mime, size: c.size as number, sha256: c.sha256, chunks: c.chunks as number };
  }
  if (c.t === 'done' || c.t === 'ok' || c.t === 'cancel' || c.t === 'go') return { t: c.t, id: c.id } as Ctrl;
  if (c.t === 'bad') return { t: 'bad', id: c.id, why: String(c.why ?? '').slice(0, 100) };
  return null;
}

/** 받는 쪽 조립기 */
export class Assembler {
  readonly meta: Meta;
  readonly buf: Uint8Array;
  private seen: Uint8Array;
  received = 0;
  constructor(meta: Meta) { this.meta = meta; this.buf = new Uint8Array(meta.size); this.seen = new Uint8Array(meta.chunks); }
  /** @returns false면 잘못된 조각 (번호·길이가 맞지 않음) */
  add(raw: ArrayBuffer): boolean {
    if (raw.byteLength < 4) return false;
    const i = new DataView(raw).getUint32(0);
    if (i >= this.meta.chunks) return false;
    const part = new Uint8Array(raw, 4);
    const want = Math.min(CHUNK, this.meta.size - i * CHUNK);
    if (part.length !== Math.max(0, want)) return false;
    if (!this.seen[i]) { this.seen[i] = 1; this.received += part.length; }
    this.buf.set(part, i * CHUNK);
    return true;
  }
  get complete(): boolean { return this.seen.every((x) => x === 1); }
  async verify(): Promise<boolean> { return this.complete && (await sha256Hex(this.buf)) === this.meta.sha256; }
}
