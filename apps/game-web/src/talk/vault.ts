/**
 * 이 기기에만 두는 개인 기록(명함, 가계부, 반려동물, 식물, 하루 기록). 서버로 보내지 않는다.
 * 열쇠는 브라우저 밖으로 꺼낼 수 없게 만들고, 한 줄씩 AES-GCM으로 잠가 IndexedDB에 둔다.
 * 백업은 사람이 누를 때만, 그 사람이 정한 비밀번호로 잠근 파일로 내보낸다.
 */
const te = new TextEncoder(), AES = 'AES-GCM', ROUNDS = 600_000, MAGIC = 'KKB1';
export type Row = { id: string } & Record<string, unknown>;
interface Saved { box: string; row: Row }
const BOXES = ['card', 'money', 'pet', 'plant', 'day'] as const;
export type BoxName = (typeof BOXES)[number];

export async function seal(key: CryptoKey, v: unknown): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: AES, iv }, key, te.encode(JSON.stringify(v)))), out = new Uint8Array(12 + c.length);
  out.set(iv); out.set(c, 12); return out;
}
export const unseal = async (key: CryptoKey, b: Uint8Array<ArrayBuffer>): Promise<unknown> => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: AES, iv: b.slice(0, 12) }, key, b.slice(12))));
async function passKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', te.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, base, { name: AES, length: 256 }, false, ['encrypt', 'decrypt']);
}
/** 파일 모양: 표시 4글자 + 소금 16 + 잠근 내용 */
export async function pack(password: string, v: unknown): Promise<Blob> {
  if (password.length < 8) throw new Error('백업 비밀번호는 여덟 글자 이상으로 정해 주세요.');
  const salt = crypto.getRandomValues(new Uint8Array(16)); return new Blob([MAGIC, salt, await seal(await passKey(password, salt), v)]);
}
export async function unpack(password: string, file: Blob): Promise<unknown> {
  if (file.size > 200_000_000) throw new Error('파일이 너무 커요.');
  const b = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(b.slice(0, 4)) !== MAGIC) throw new Error('까까바톡 백업 파일이 아니에요.');
  return unseal(await passKey(password, b.slice(4, 20)), b.slice(20)).catch(() => { throw new Error('비밀번호가 다르거나 파일이 손상됐어요.'); });
}

async function run<T>(store: 'k' | 'v', mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('kkb-own', 1); r.onupgradeneeded = () => { r.result.createObjectStore('k'); r.result.createObjectStore('v'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  try { return await new Promise<T>((ok, no) => { const t = db.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); } finally { db.close(); }
}
let held: Promise<CryptoKey> | undefined;
/** 두 탭이 같이 열려도 열쇠는 하나: 먼저 넣은 쪽 것을 쓴다 */
const myKey = () => held ??= (async () => {
  const get = () => run<CryptoKey | undefined>('k', 'readonly', (s) => s.get('main')), old = await get(); if (old) return old;
  const fresh = await crypto.subtle.generateKey({ name: AES, length: 256 }, false, ['encrypt', 'decrypt']);
  await run('k', 'readwrite', (s) => s.add(fresh, 'main')).catch(() => {}); void navigator.storage?.persist?.().catch(() => {});
  const k = await get(); if (!k) throw new Error('이 브라우저에는 기록을 저장할 수 없어요.'); return k;
})().catch((e) => { held = undefined; throw e; });

const range = (user: string, box = '') => IDBKeyRange.bound(`${user}\n${box}`, `${user}\n${box}\uffff`);
async function read(user: string, box?: string) {
  const key = await myKey(), all = await run<Uint8Array<ArrayBuffer>[]>('v', 'readonly', (s) => s.getAll(range(user, box && `${box}\n`)));
  const rows = await Promise.all(all.map((b) => unseal(key, b).then((v) => v as Saved, () => null))), good = rows.filter((x) => x !== null);
  return { rows: good, bad: rows.length - good.length };
}
/** 한 사람의 한 칸. bad는 열지 못한 줄 수 (숨기지 않고 화면에 알린다) */
export const box = <T extends { id: string }>(user: string, name: BoxName) => ({
  all: async () => { const r = await read(user, name); return { rows: r.rows.map((x) => x.row as unknown as T), bad: r.bad }; },
  put: async (row: T) => { const v = await seal(await myKey(), { box: name, row }); await run('v', 'readwrite', (s) => s.put(v, `${user}\n${name}\n${row.id}`)); },
  del: (id: string) => run('v', 'readwrite', (s) => s.delete(`${user}\n${name}\n${id}`)),
});
export const backup = async (user: string, password: string) => { const r = await read(user); if (r.bad) throw new Error(`열지 못한 기록이 ${r.bad}개 있어 백업을 멈췄어요.`); return pack(password, r.rows); };
/** 같은 번호는 백업 내용으로 바꾸고 나머지는 그대로 둔다 */
export async function restore(user: string, password: string, file: Blob) {
  const v = await unpack(password, file), rows = (Array.isArray(v) ? v : []).filter((x): x is Saved => BOXES.includes(x?.box as BoxName) && /^[\w-]{1,64}$/.test(x?.row?.id));
  for (const x of rows) await box<Row>(user, x.box as BoxName).put(x.row); return rows.length;
}
