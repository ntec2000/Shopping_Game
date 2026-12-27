/**
 * 대화방 마니또의 약속. 서버는 톡 메시지만 옮긴다.
 * 참여할 때 사람마다 새 열쇠 한 쌍(P-256)을 만들어 공개 열쇠만 보내고, 뽑은 결과는 받는 사람의 열쇠로 한 장씩 잠가 한 메시지로 보낸다.
 * 잠그는 방법: 한 번 쓰는 열쇠와 ECDH → HKDF-SHA-256 → AES-GCM. 추가 확인 글(AAD)에 놀이와 사람을 넣어 쪽지를 바꿔 끼우지 못하게 한다.
 */
export const MANITO = 'com.kkakkabatalk.manito';
export interface Start { t: 'start'; id: string; title: string; note: string; until: string }
export interface Join { t: 'join'; id: string; key: string; wish: string }
export interface Draw { t: 'draw'; id: string; eph: string; to: Record<string, string> }
export interface Reveal { t: 'reveal'; id: string; to: string }
export type Note = Start | Join | Draw | Reveal;

const str = (v: unknown, n: number) => typeof v === 'string' && v.length <= n ? v.trim() : null;
const b64 = (v: unknown, n: number): v is string => typeof v === 'string' && v.length <= n && /^[A-Za-z0-9+/]+={0,2}$/.test(v);
export const enc = (b: Uint8Array) => btoa(String.fromCharCode(...b));
export const dec = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
/** 받은 메시지를 읽는다. 모양이 틀리면 null */
export function readNote(v: unknown): Note | null {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, id = x.id;
  if (typeof id !== 'string' || !/^[\w-]{8,40}$/.test(id)) return null;
  if (x.t === 'start') { const title = str(x.title, 40), note = str(x.note, 200); return title && note !== null && typeof x.until === 'string' && /^20\d\d-\d\d-\d\d$/.test(x.until) ? { t: 'start', id, title, note, until: x.until } : null; }
  if (x.t === 'join') { const wish = str(x.wish, 100); return wish !== null && b64(x.key, 100) ? { t: 'join', id, key: x.key, wish } : null; }
  if (x.t === 'reveal') return typeof x.to === 'string' && x.to.length <= 255 ? { t: 'reveal', id, to: x.to } : null;
  if (x.t !== 'draw' || !b64(x.eph, 100) || !x.to || typeof x.to !== 'object') return null;
  const to = Object.entries(x.to as Record<string, unknown>); return to.length >= 3 && to.length <= 60 && to.every(([u, s]) => u.length <= 255 && b64(s, 600)) ? { t: 'draw', id, eph: x.eph, to: Object.fromEntries(to) as Record<string, string> } : null;
}

export interface Line { sender: string; ts: number; note: Note }
export interface Game { start: Start; host: string; joins: Map<string, Join>; draw: Draw | null; reveals: Map<string, string> }
/** 메시지들로 지금 상태를 센다. 연 사람의 뽑기만 인정하고, 여러 번이면 마지막 것을 쓴다 */
export function gameOf(id: string, lines: readonly Line[]): Game | null {
  const all = lines.filter((x) => x.note.id === id).sort((a, b) => a.ts - b.ts), first = all.find((x) => x.note.t === 'start'); if (!first) return null;
  const g: Game = { start: first.note as Start, host: first.sender, joins: new Map(), draw: null, reveals: new Map() };
  for (const { sender, note } of all) {
    if (note.t === 'join') g.joins.set(sender, note); // 새로 참여하면 새 열쇠를 쓴다
    if (note.t === 'draw' && sender === g.host) { g.draw = note; g.reveals.clear(); }
    if (note.t === 'reveal' && g.draw && Object.hasOwn(g.draw.to, sender) && Object.hasOwn(g.draw.to, note.to) && sender !== note.to) g.reveals.set(sender, note.to);
  }
  return g;
}

const EC = { name: 'ECDH', namedCurve: 'P-256' } as const, utf = new TextEncoder();
export const newKeys = () => crypto.subtle.generateKey(EC, false, ['deriveBits']) as Promise<CryptoKeyPair>;
export const publicOf = async (k: CryptoKeyPair) => enc(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey)));
async function shared(mine: CryptoKey, theirs: string, id: string, use: 'encrypt' | 'decrypt') {
  const pub = await crypto.subtle.importKey('raw', dec(theirs), EC, false, []), bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, mine, 256), base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf.encode(id), info: utf.encode(MANITO) }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
}
/** pairs: 챙기는 사람 → 받는 사람 */
export async function lock(id: string, pairs: ReadonlyMap<string, string>, keyOf: (user: string) => string): Promise<Draw> {
  const once = await newKeys(), to: Record<string, string> = {};
  for (const [giver, target] of pairs) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), key = await shared(once.privateKey, keyOf(giver), id, 'encrypt');
    // 길이로 누구인지 짐작하지 못하게 256칸으로 맞춘다
    const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf.encode(`${id}|${giver}`) }, key, utf.encode(target.padEnd(256)))), out = new Uint8Array(12 + box.length); out.set(iv); out.set(box, 12); to[giver] = enc(out);
  }
  return { t: 'draw', id, eph: await publicOf(once), to };
}
export async function open(d: Draw, me: string, mine: CryptoKey): Promise<string> {
  const raw = dec(d.to[me] ?? ''), key = await shared(mine, d.eph, d.id, 'decrypt');
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: utf.encode(`${d.id}|${me}`) }, key, raw.slice(12))).trimEnd();
}

/** 내 비밀 열쇠는 이 기기 밖으로 꺼낼 수 없는 모양으로만 둔다 */
const db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('kkb-manito', 1); r.onupgradeneeded = () => r.result.createObjectStore('keys'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function ask<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> { const d = await db(); try { return await new Promise<T>((ok, no) => { const tx = d.transaction('keys', mode), r = run(tx.objectStore('keys')); tx.oncomplete = () => ok(r.result); tx.onerror = tx.onabort = () => no(tx.error); }); } finally { d.close(); } }
export const keepKeys = (user: string, id: string, k: CryptoKeyPair) => ask('readwrite', (s) => s.put(k, `${user}|${id}`));
export const myKeys = (user: string, id: string) => ask('readonly', (s) => s.get(`${user}|${id}`) as IDBRequest<CryptoKeyPair | undefined>);
