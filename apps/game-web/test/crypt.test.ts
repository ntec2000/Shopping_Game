import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCrypt, type FullCrypt } from '../src/talk/crypt.ts';
import { applySync, MatrixClient, MatrixError, type Room, type Rooms, type SyncRes } from '../src/talk/matrix.ts';

type Obj = Record<string, any>;
/** 열쇠만 맡는 작은 서버: 받은 내용을 모두 seen에 남겨 평문이 지나갔는지 본다 */
function keyServer() {
  const keys: Obj = {}, otk: Obj = {}, inbox: Record<string, Obj[]> = {}, backups: Obj[] = [], seen: string[] = [];
  const call = (user: string, device: string) => async (method: string, path: string, body: Obj = {}): Promise<any> => {
    seen.push(path + JSON.stringify(body)); const me = `${user}|${device}`;
    if (path === '/keys/upload') { if (body.device_keys) (keys[user] ??= {})[device] = body.device_keys; Object.assign(otk[me] ??= {}, body.one_time_keys); return { one_time_key_counts: { signed_curve25519: Object.keys(otk[me]).length } }; }
    if (path === '/keys/query') return { device_keys: Object.fromEntries(Object.keys(body.device_keys).map((u) => [u, keys[u] ?? {}])), failures: {} };
    if (path === '/keys/claim') {
      const out: Obj = {};
      for (const [u, ds] of Object.entries(body.one_time_keys as Obj)) for (const d of Object.keys(ds)) { const box = otk[`${u}|${d}`] ?? {}, id = Object.keys(box)[0]; if (id) { (out[u] ??= {})[d] = { [id]: box[id] }; delete box[id]; } }
      return { one_time_keys: out, failures: {} };
    }
    if (path.startsWith('/sendToDevice/')) { for (const [u, ds] of Object.entries(body.messages as Obj)) for (const [d, content] of Object.entries(ds as Obj)) (inbox[`${u}|${d}`] ??= []).push({ type: decodeURIComponent(path.split('/')[2]!), sender: user, content }); return {}; }
    if (path === '/room_keys/version' && method === 'POST') { backups.push({ ...body, version: String(backups.length + 1), rooms: {} }); return { version: String(backups.length) }; }
    if (path === '/room_keys/version') { const b = backups.at(-1); if (!b) throw new MatrixError(404, 'M_NOT_FOUND', ''); return b; }
    if (path.startsWith('/room_keys/keys') && method === 'PUT') { const b = backups.at(-1)!; for (const [r, v] of Object.entries(body.rooms as Obj)) Object.assign((b.rooms[r] ??= { sessions: {} }).sessions, v.sessions); return { etag: '1', count: 1 }; }
    if (path.startsWith('/room_keys/keys')) return { rooms: backups.at(-1)!.rooms };
    throw new Error(`${method} ${path}`);
  };
  const take = (user: string, device: string): SyncRes => { const me = `${user}|${device}`, events = inbox[me] ?? []; inbox[me] = []; return { next_batch: 's', to_device: { events }, device_one_time_keys_count: { signed_curve25519: Object.keys(otk[me] ?? {}).length }, device_unused_fallback_key_types: [] }; };
  return { call, take, seen };
}
const A = '@minsu:x.test', B = '@jiyu:x.test', RID = '!secret:x.test';
const roomOf = (): Room => {
  const rooms: Rooms = new Map(), st = (type: string, state_key: string, content: object) => ({ type, state_key, sender: A, event_id: `$${type}${state_key}`, content });
  applySync(rooms, { next_batch: 's', rooms: { join: { [RID]: { state: { events: [st('m.room.encryption', '', { algorithm: 'm.megolm.v1.aes-sha2' }), st('m.room.member', A, { membership: 'join' }), st('m.room.member', B, { membership: 'join' })] } } } } } as SyncRes);
  return rooms.get(RID)!;
};
const ev = (sender: string, content: object, id = '$1') => ({ type: 'm.room.encrypted', event_id: id, sender, origin_server_ts: 1000, content });

test('비밀 대화: 두 사람만 열고, 서버에는 평문이 지나가지 않고, 새 기기에서 열쇠를 되살린다', async () => {
  const s = keyServer(), account = new Map<string, Obj>(), open: FullCrypt[] = [];
  const enter = async (user: string, device: string) => {
    const x = await openCrypt({ session: { userId: user, token: 't', deviceId: device }, call: s.call(user, device) as never, getAccount: (t) => account.get(t), setAccount: async (t, v) => { account.set(t, v); } });
    open.push(x); assert.ok(await x.known()); return x;
  };
  try {
    const room = roomOf(), a = await enter(A, 'DA');
    await assert.rejects(a.encrypt(room, 'm.room.message', { body: 'x' }), (e: unknown) => e instanceof MatrixError && e.code === 'NO_DEVICE', '받을 기기가 없으면 보내지 않는다');
    const b = await enter(B, 'DB');
    const sealed = await a.encrypt(room, 'm.room.message', { msgtype: 'm.text', body: '아주 비밀' });
    assert.equal(sealed.algorithm, 'm.megolm.v1.aes-sha2');
    assert.equal(await b.decrypt(RID, ev(A, sealed)), null, '열쇠가 오기 전');
    assert.ok((await b.sync(s.take(B, 'DB'))).has(RID));
    assert.equal((await b.decrypt(RID, ev(A, sealed)))?.content.body, '아주 비밀');
    assert.equal(await b.decrypt('!other:x.test', ev(A, sealed)), null, '다른 방으로 옮긴 글');
    assert.equal(await b.decrypt(RID, ev(B, sealed)), null, '보낸 사람을 바꾼 글');
    assert.ok(!s.seen.join().includes('아주 비밀') && !JSON.stringify(sealed).includes('아주 비밀'));
    assert.equal(await a.safety(room), await b.safety(room)); assert.match(await a.safety(room), /^\d{5}( \d{5}){5}$/);
    assert.ok(await a.wasSecret(RID));

    const file = new TextEncoder().encode('사진 내용'), x = a.lock(file);
    assert.deepEqual(b.unlock(x.data, x.info), new Uint8Array(file));
    const bad = x.data.slice(); bad[0]! ^= 1; assert.throws(() => b.unlock(bad, x.info), '바뀐 파일');

    assert.equal(await a.backup(), 'off'); await assert.rejects(a.backupNew('짧은비번'));
    await a.backupNew('긴 비밀번호 입니다'); assert.equal(await a.backup(), 'on');
    assert.ok(!s.seen.join().includes('긴 비밀번호') && !JSON.stringify([...account]).includes('긴 비밀번호'));
    const next = await enter(A, 'DA2'); assert.equal(await next.backup(), 'locked');
    assert.equal(await next.decrypt(RID, ev(A, sealed)), null);
    await assert.rejects(next.backupOpen('틀린 비밀번호 입니다'), /비밀번호가 달라요/);
    assert.equal(await next.backupOpen('긴 비밀번호 입니다'), 1);
    assert.equal((await next.decrypt(RID, ev(A, sealed)))?.content.body, '아주 비밀');
  } finally { open.forEach((x) => x.close()); }
});

test('비밀 대화방: 잠기지 않은 글은 감추고, 속에 숨긴 명령은 따르지 않고, 연 글은 제자리에 놓는다', async () => {
  const c = new MatrixClient({ userId: B, token: 't' }), room = roomOf(); c.rooms.set(RID, room);
  applySync(c.rooms, { next_batch: 's', rooms: { join: { [RID]: { timeline: { events: [
    { type: 'm.room.message', event_id: '$plain', sender: A, origin_server_ts: 1, content: { msgtype: 'm.text', body: '가짜' }, opened: true } as never,
    ev(A, { c: 'name' }, '$name'), ev(A, { c: 'red' }, '$red'), ev(A, { c: 'ok' }, '$ok'), ev(A, { c: 'wait' }, '$wait')] } } } } } as SyncRes);
  const inner: Record<string, { type: string; content: Record<string, unknown> }> = {
    name: { type: 'm.room.name', content: { name: '바뀐 이름' } }, red: { type: 'm.room.redaction', content: { redacts: '$ok' } },
    ok: { type: 'm.room.message', content: { msgtype: 'm.image', file: { url: 'mxc://x/abc', iv: 'i' }, info: { mimetype: 'image/jpeg' } } } };
  c.crypt = { decrypt: async (_: string, e: { content: { c: string } }) => inner[e.content.c] ?? null, close() {} } as never;
  await c.unlock(room);
  assert.equal(room.title, ''); assert.deepEqual(room.msgs.map((m) => m.id), ['$plain', '$ok', '$wait']);
  assert.ok(room.msgs[0]!.deleted && !room.msgs[0]!.body.includes('가짜'));
  assert.ok(!room.msgs[1]!.deleted && room.msgs[1]!.image!.mxc.startsWith('mxc://x/abc#')); assert.ok(room.msgs[2]!.locked);
  await assert.rejects(c.setState(RID, 'com.kkakkabatalk.event', { title: '비밀 약속' }), /암호화/);
});
