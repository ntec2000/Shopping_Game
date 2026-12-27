/**
 * 비밀 대화(종단간 암호화). 암호 계산은 Matrix 재단의 공식 부품에만 맡기고, 여기서는 서버와 주고받는 순서만 맞춘다.
 * 열쇠는 이 브라우저의 IndexedDB에 둔다. 사람이 '열쇠 보관'을 켜면 그 사람이 정한 비밀번호로 잠근 사본만 서버에 올린다.
 * shortcut: 상대 기기를 자동으로 검증하지 않는다(교차 서명 없음). 안전 번호를 서로 맞춰 봐야 서버가 끼어들지 않았는지 알 수 있다.
 */
import * as w from '@matrix-org/matrix-sdk-crypto-wasm';
import { dropStore, keepDevice, keptDevice, storeOf } from './crypt-device.ts';
import { MatrixError, others, type Crypt, type Room, type Session, type SyncRes } from './matrix.ts';
import { pack, unpack } from './vault.ts';

type Call = <T>(method: string, path: string, body?: unknown) => Promise<T>;
export interface Port { session: Session; call: Call; getAccount: (type: string) => Record<string, unknown> | undefined; setAccount: (type: string, content: Record<string, unknown>) => Promise<unknown> }
const KEYBOX = 'com.kkakkabatalk.keybox', BACKUP = 'm.megolm_backup.v1.curve25519-aes-sha2';
const b64 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const un64 = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
interface Sent { id: string; type: w.RequestType; body: string; event_type?: string; txn_id?: string; version?: string }

export interface FullCrypt extends Crypt {
  /** 서버가 이 기기의 열쇠를 그대로 가지고 있는지 */
  known(): Promise<boolean>;
  /** 방 사람들의 기기 열쇠로 만든 30자리 숫자. 모두의 화면에서 같아야 한다 */
  safety(room: Room): Promise<string>;
  /** on: 이 기기가 보관 중, locked: 서버에 사본이 있지만 이 기기에서 아직 열지 않음 */
  backup(): Promise<'off' | 'on' | 'locked'>;
  backupNew(password: string): Promise<void>;
  /** 보관한 열쇠를 되살린다. 돌려주는 값은 되살린 수 */
  backupOpen(password: string): Promise<number>;
}

/** store를 주지 않으면 메모리에만 둔다 (시험용) */
export async function openCrypt(port: Port, store?: string): Promise<FullCrypt> {
  const { session, call } = port;
  if (!session.deviceId) throw new MatrixError(0, 'NO_DEVICE_ID', '비밀 대화를 쓰려면 다시 로그인해 주세요.');
  await w.initAsync();
  const m = await w.OlmMachine.initialize(new w.UserId(session.userId), new w.DeviceId(session.deviceId), store);
  await m.markAllTrackedUsersAsDirty(); // 꺼져 있던 동안 바뀐 기기를 다시 확인한다
  let fresh = new Set<string>(), tail: Promise<unknown> = Promise.resolve();
  m.registerRoomKeyUpdatedCallback(async (keys) => { for (const k of keys) fresh.add(k.roomId.toString()); });
  /** 같은 열쇠를 두 번 쓰지 않게 하나씩 */
  const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = tail.then(f); tail = p.catch(() => {}); return p; };
  const trust = () => new w.DecryptionSettings(w.TrustRequirement.Untrusted);

  async function send(r: Sent) {
    const body = JSON.parse(r.body) as object, e = encodeURIComponent, T = w.RequestType;
    const res = await (r.type === T.KeysUpload ? call('POST', '/keys/upload', body) : r.type === T.KeysQuery ? call('POST', '/keys/query', body) : r.type === T.KeysClaim ? call('POST', '/keys/claim', body)
      : r.type === T.ToDevice ? call('PUT', `/sendToDevice/${e(r.event_type!)}/${e(r.txn_id!)}`, body) : r.type === T.SignatureUpload ? call('POST', '/keys/signatures/upload', body)
      : r.type === T.KeysBackup ? call('PUT', `/room_keys/keys?version=${e(r.version!)}`, body) : Promise.reject(new Error(`모르는 요청 ${r.type}`)));
    await m.markRequestAsSent(r.id, r.type, JSON.stringify(res ?? {}));
  }
  const flush = async () => { for (const r of await m.outgoingRequests()) await send(r as unknown as Sent); };
  /** 밀린 요청을 보낸다. 실패하면 다음 소식 때 다시 */
  const pump = () => turn(async () => {
    await flush();
    for (let b; (b = await m.backupRoomKeys());) await send(b as unknown as Sent);
  }).catch(async (e: unknown) => {
    if (e instanceof MatrixError && (e.code === 'M_WRONG_ROOM_KEYS_VERSION' || e.code === 'M_NOT_FOUND')) await m.disableBackup(); // 다른 기기에서 보관함을 새로 만들었다
    else console.warn('비밀 대화 열쇠를 나중에 다시 보내요', e);
  });
  const version = () => call<{ version: string; algorithm: string; auth_data: { public_key?: string } }>('GET', '/room_keys/version').catch((e: unknown) => { if (e instanceof MatrixError && e.status === 404) return null; throw e; });
  const use = async (key: w.BackupDecryptionKey, v: string) => { await m.disableBackup(); await m.saveBackupDecryptionKey(key, v); await m.enableBackupV1(key.megolmV1PublicKey.publicKeyBase64, v); };
  const saved = await m.getBackupKeys();
  if (saved.decryptionKey && saved.backupVersion) await m.enableBackupV1(saved.decryptionKey.megolmV1PublicKey.publicKeyBase64, saved.backupVersion);
  void pump();

  return {
    async sync(res: SyncRes) {
      const ids = (x?: string[]) => (x ?? []).map((u) => new w.UserId(u)), n = res.device_one_time_keys_count, f = res.device_unused_fallback_key_types;
      await turn(() => m.receiveSyncChanges(JSON.stringify(res.to_device?.events ?? []), new w.DeviceLists(ids(res.device_lists?.changed), ids(res.device_lists?.left)), new Map(Object.entries(n ?? {})), f && new Set(f), trust()));
      const got = fresh; fresh = new Set(); void pump(); return got;
    },
    async decrypt(roomId, e) {
      try {
        const d = await m.decryptRoomEvent(JSON.stringify({ ...e, room_id: roomId, unsigned: {} }), new w.RoomId(roomId), trust());
        if (d.shieldState(false).code === w.ShieldStateCode.MismatchedSender) return null; // 남의 이름으로 다시 보낸 글
        return JSON.parse(d.event) as { type: string; content: Record<string, unknown> };
      } catch { return null; } // 아직 열쇠가 오지 않았다. 오면 다시 연다
    },
    encrypt: (room, type, content) => turn(async () => {
      const me = session.userId, peers = others(room, me), ids = () => [me, ...peers].map((u) => new w.UserId(u)), rid = () => new w.RoomId(room.id);
      const reachable = async () => { for (const u of peers) if ((await m.getUserDevices(new w.UserId(u))).keys().length) return true; return false; };
      await m.updateTrackedUsers(ids()); await flush();
      if (peers.length && !await reachable()) await send(m.queryKeysForUsers(ids()) as unknown as Sent); // 초대만 받은 사람의 새 기기는 서버가 알려 주지 않는다
      if (!peers.length || !await reachable()) throw new MatrixError(0, 'NO_DEVICE', '상대가 까까바톡을 열어 비밀 대화를 받을 준비가 되면 보낼 수 있어요.');
      await m.setRoomSettings(rid(), new w.RoomSettings());
      const claim = await m.getMissingSessions(ids()); if (claim) await send(claim as unknown as Sent);
      const set = new w.EncryptionSettings(); set.historyVisibility = w.HistoryVisibility.Invited;
      for (const r of await m.shareRoomKey(rid(), ids(), set)) await send(r as unknown as Sent);
      return JSON.parse(await m.encryptRoomEvent(rid(), type, JSON.stringify(content))) as Record<string, unknown>;
    }),
    async wasSecret(roomId) { return !!await m.getRoomSettings(new w.RoomId(roomId)); },
    async known() {
      await pump(); const r = await call<{ device_keys?: Record<string, Record<string, { keys?: Record<string, string> }>> }>('POST', '/keys/query', { device_keys: { [session.userId]: [session.deviceId] } });
      return r.device_keys?.[session.userId]?.[session.deviceId!]?.keys?.[`ed25519:${session.deviceId}`] === m.identityKeys.ed25519.toBase64();
    },
    lock(data) { const x = w.Attachment.encrypt(data); return { info: JSON.parse(x.mediaEncryptionInfo!) as object, data: new Uint8Array(x.encryptedData) }; },
    unlock: (data, info) => new Uint8Array(w.Attachment.decrypt(new w.EncryptedAttachment(data, JSON.stringify(info)))),
    async safety(room) {
      const who = [session.userId, ...others(room, session.userId)], ids = () => who.map((u) => new w.UserId(u)), all: string[] = [];
      await turn(async () => { await m.updateTrackedUsers(ids()); await flush(); await send(m.queryKeysForUsers(ids()) as unknown as Sent); }); // 받기만 한 사람도 상대 기기를 새로 확인한다
      for (const u of who) for (const d of (await m.getUserDevices(new w.UserId(u))).devices()) all.push(`${u}|${d.deviceId.toString()}|${d.ed25519Key?.toBase64() ?? ''}`);
      const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(all.sort().join('\n'))));
      return Array.from({ length: 6 }, (_, i) => String([...h.slice(i * 5, i * 5 + 5)].reduce((n, x) => n * 256 + x, 0) % 100_000).padStart(5, '0')).join(' ');
    },
    async backup() { return await m.isBackupEnabled() ? 'on' : port.getAccount(KEYBOX)?.box && await version() ? 'locked' : 'off'; },
    async backupNew(password) {
      if (password.length < 10) throw new Error('열쇠 보관 비밀번호는 열 글자 이상으로 정해 주세요.');
      const key = w.BackupDecryptionKey.createRandomKey(), box = b64(new Uint8Array(await (await pack(password, key.toBase64())).arrayBuffer()));
      const v = (await call<{ version: string }>('POST', '/room_keys/version', { algorithm: BACKUP, auth_data: { public_key: key.megolmV1PublicKey.publicKeyBase64 } })).version;
      await port.setAccount(KEYBOX, { version: v, box }); await turn(() => use(key, v)); await pump();
    },
    async backupOpen(password) {
      const box = port.getAccount(KEYBOX)?.box, v = await version(); if (typeof box !== 'string' || !v) throw new Error('보관한 열쇠가 없어요.');
      const raw = await unpack(password, new Blob([un64(box)])).catch(() => { throw new Error('비밀번호가 달라요. 다시 확인해 주세요.'); });
      const key = w.BackupDecryptionKey.fromBase64(String(raw));
      if (v.algorithm !== BACKUP || v.auth_data.public_key !== key.megolmV1PublicKey.publicKeyBase64) throw new Error('보관함이 내 것과 달라요. 열쇠 보관을 새로 시작해 주세요.');
      const { rooms } = await call<{ rooms: Record<string, { sessions: Record<string, { session_data: { ephemeral: string; mac: string; ciphertext: string } }> }> }>('GET', `/room_keys/keys?version=${encodeURIComponent(v.version)}`);
      const all = new Map<w.RoomId, Map<string, unknown>>(); let n = 0;
      for (const [room, { sessions }] of Object.entries(rooms)) {
        const list = new Map<string, unknown>();
        for (const [id, { session_data: d }] of Object.entries(sessions)) try { list.set(id, JSON.parse(key.decryptV1(d.ephemeral, d.mac, d.ciphertext))); n++; } catch { /* 망가진 열쇠 하나는 건너뛴다 */ }
        all.set(new w.RoomId(room), list); fresh.add(room);
      }
      await turn(async () => { await m.importBackedUpRoomKeys(all, () => undefined, v.version); await use(key, v.version); }); void pump();
      return n;
    },
    close: () => m.close(),
  };
}

/** 브라우저에서 연다. 같은 열쇠를 두 탭이 함께 쓰면 망가지므로 한 탭만 쓴다 */
export async function startCrypt(port: Port): Promise<FullCrypt> {
  const { userId, deviceId = '' } = port.session, store = storeOf(userId, deviceId);
  let free = () => {};
  await new Promise<void>((ok, no) => {
    if (!navigator.locks) { ok(); return; }
    navigator.locks.request(store, { signal: AbortSignal.timeout(4000) }, () => { ok(); return new Promise<void>((done) => { free = done; }); })
      .catch(() => no(new MatrixError(0, 'OTHER_TAB', '비밀 대화가 다른 탭에서 열려 있어요. 그 탭을 닫고 새로고침해 주세요.')));
  });
  try {
    const old = keptDevice(), same = old?.user === userId && old.id === deviceId;
    let c = await openCrypt(port, store);
    if (same && !await c.known()) { c.close(); dropStore(userId, deviceId); c = await openCrypt(port, store); } // 서버에서 지워진 기기면 새 열쇠로 다시 시작
    if (!same) { if (old) dropStore(old.user, old.id); keepDevice(userId, deviceId); }
    return { ...c, close: () => { c.close(); free(); } };
  } catch (e) { free(); throw e; }
}
