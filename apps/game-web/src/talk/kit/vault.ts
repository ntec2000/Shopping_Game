/** 이 기기 안에만 두는 비밀 보관함: IndexedDB에 꺼낼 수 없는 AES-GCM 열쇠로 잠가 둔다. 연락처처럼 서버에 보내지 않는 것을 담는다 */
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('kkb-vault', 1); r.onupgradeneeded = () => r.result.createObjectStore('v'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try { return await new Promise<T>((ok, no) => { const q = fn(db.transaction('v', mode).objectStore('v')); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); } finally { db.close(); }
}
async function key(): Promise<CryptoKey> {
  const old = await run<CryptoKey | undefined>('readonly', (s) => s.get('key')); if (old) return old;
  const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await run('readwrite', (s) => s.put(k, 'key')); return k;
}
export async function vaultSave(name: string, value: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(JSON.stringify(value)));
  await run('readwrite', (s) => s.put({ iv, data }, name));
}
export async function vaultLoad<T>(name: string): Promise<T | null> {
  try { const x = await run<{ iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer } | undefined>('readonly', (s) => s.get(name)); if (!x) return null;
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: x.iv }, await key(), x.data))) as T; } catch { return null; } // 열쇠가 바뀌었거나 저장소를 못 쓰면 없는 것으로 본다
}
export const vaultDrop = (name: string) => run('readwrite', (s) => s.delete(name)).catch(() => undefined);
/** 로그아웃: 열쇠까지 지워 남은 것도 못 열게 한다 */
export const vaultClear = () => new Promise<void>((ok) => { try { const r = indexedDB.deleteDatabase('kkb-vault'); r.onsuccess = r.onerror = r.onblocked = () => ok(); } catch { ok(); } });
