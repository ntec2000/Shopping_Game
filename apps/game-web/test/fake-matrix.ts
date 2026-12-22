/**
 * 테스트·화면 미리보기용 모의 Matrix 서버 (메모리에만 저장). 실제 Synapse 검증을 대신하지 않는다.
 * 미리보기: node test/fake-matrix.ts 18009  → 계정 minsu / jiyu, 비밀번호 test
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

type Ev = { n: number; type: string; event_id: string; sender: string; state_key?: string; origin_server_ts: number; content: Record<string, unknown> };
const NAME = 'kkakkabatalk.test';

export function fakeMatrix(options: { schedule?: boolean; now?: () => number; knock?: boolean; profileExtra?: boolean; devices?: Record<string, string[]> } = {}): Server {
  let n = 0;
  const now = options.now ?? Date.now;
  const typing = new Map<string, { n: number; users: Map<string, number> }>();
  const delayed = new Map<string, { room: string; user: string; type: string; content: Record<string, unknown>; at: number }>();
  const rooms = new Map<string, Ev[]>(), txns = new Map<string, string>(), waiting = new Set<() => void>();
  const media = new Map<string, { type: string; data: Buffer }>(), receipts: { n: number; room: string; user: string; event: string; ts: number }[] = [];
  const profiles = new Map<string, Record<string, unknown>>(), profile = (u: string) => ({ displayname: u.slice(1).split(':')[0]!, ...profiles.get(u) });
  const boxes = new Map<string, { n: number; e: unknown }[]>(); // 기기로 바로 보낸 신호
  const devices = new Map(Object.entries(options.devices ?? {}).map(([k, v]) => [k, new Set(v)])), gone = new Set<string>(), once = new Map<string, string>(); // 한 번만 쓰는 로그인 토큰
  const add = (room: string, sender: string, type: string, content: Record<string, unknown>, state_key?: string) => {
    const e: Ev = { n: ++n, type, event_id: `$e${n}`, sender, state_key, origin_server_ts: now(), content };
    rooms.get(room)!.push(e); waiting.forEach((f) => f()); waiting.clear();
    return e.event_id;
  };
  const account = new Map<string, { n: number; type: string; content: Record<string, unknown> }>(); // 내 설정: '아이디|종류' 또는 '아이디 방|종류'
  const save = (who: string, type: string, content: Record<string, unknown>) => { account.set(`${who}|${type}`, { n: ++n, type, content }); waiting.forEach((f) => f()); waiting.clear(); };
  const mineOf = (who: string, since: number) => [...account].filter(([k, v]) => k.startsWith(`${who}|`) && v.n > since).map(([, v]) => ({ type: v.type, content: v.content }));
  const last = (room: string, user: string) => rooms.get(room)!.filter((e) => e.type === 'm.room.member' && e.state_key === user).at(-1);
  const sync = (user: string, since: number) => {
    for (const [key, d] of delayed) if (d.at <= now()) { delayed.delete(key); if (last(d.room, d.user)?.content.membership === 'join') add(d.room, d.user, d.type, d.content); }
    for (const t of typing.values()) for (const [u, until] of t.users) if (until <= now()) { t.users.delete(u); t.n = ++n; }
    const join: Record<string, unknown> = {}, invite: Record<string, unknown> = {}, leave: Record<string, unknown> = {};
    for (const [id, evs] of rooms) {
      const mine = last(id, user), m = mine?.content.membership;
      const fresh = evs.filter((e) => e.n > (m === 'join' && mine!.n > since ? 0 : since)); // 막 들어온 방은 처음부터
      const seen = receipts.filter((x) => x.room === id && x.n > since), mineSeen = receipts.filter((x) => x.room === id && x.user === user).at(-1);
      const seenAt = evs.find((e) => e.event_id === mineSeen?.event)?.n ?? 0;
      const typed = typing.get(id), typeEvents = typed && typed.n > since ? [{ type: 'm.typing', content: { user_ids: [...typed.users.keys()] } }] : [];
      if (!m || (!fresh.length && !(m === 'join' && (seen.length || typeEvents.length || mineOf(`${user} ${id}`, since).length)))) continue;
      const cut = fresh.slice(-50), old = fresh.slice(0, -50);
      if (m === 'join') join[id] = { state: { events: old.filter((e) => e.state_key !== undefined) }, timeline: { events: cut, limited: old.length > 0, prev_batch: String(cut[0]?.n ?? n) }, ephemeral: { events: [...typeEvents, ...seen.map((x) => ({ type: 'm.receipt', content: { [x.event]: { 'm.read': { [x.user]: { ts: x.ts } } } } }))] },
        account_data: { events: mineOf(`${user} ${id}`, since) }, unread_notifications: { notification_count: evs.filter((e) => e.type === 'm.room.message' && e.sender !== user && e.n > seenAt).length } };
      else if (m === 'invite') invite[id] = { invite_state: { events: evs.filter((e) => /^m\.room\.(create|name|topic|avatar|join_rules|canonical_alias|encryption)$/.test(e.type) || (e.type === 'm.room.member' && [user, mine!.sender].includes(e.state_key!))) /* 실제 Synapse처럼 초대장에는 기본 정보와 초대한 사람만 */ } };
      else leave[id] = {};
    }
    const box = (boxes.get(user) ?? []).filter((x) => x.n > since); boxes.set(user, box); // 같은 사람의 화면이 여럿이면 since가 낮은 쪽은 놓칠 수 있다 (시험용)
    return { next_batch: String(n), to_device: { events: box.map((x) => x.e) }, account_data: { events: mineOf(user, since) }, rooms: { join, invite, leave } };
  };

  return createServer(async (req, res) => {
    const parts: Buffer[] = []; for await (const c of req) parts.push(c as Buffer);
    const bin = Buffer.concat(parts), raw = bin.toString(), upload = req.url!.startsWith('/_matrix/media/v3/upload');
    const body = raw && !upload ? JSON.parse(raw) : {}, url = new URL(req.url!, 'http://x');
    const p = url.pathname.replace('/_matrix/client/v3/', '').split('/').map(decodeURIComponent);
    const reply = (code: number, data: unknown) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (url.pathname === '/_matrix/client/versions') return reply(200, { versions: ['v1.11'], unstable_features: { 'org.matrix.msc4140': options.schedule === true } });
    if (p[0] === 'login') {
      if (body.type === 'm.login.token') { const by = once.get(String(body.token)); once.delete(String(body.token)); return by ? reply(200, { user_id: `@${by}:${NAME}`, access_token: `t-${by}` }) : reply(403, { errcode: 'M_FORBIDDEN', error: 'Invalid login token' }); }
      const u = body.identifier?.user;
      return ['minsu', 'jiyu'].includes(u) && !gone.has(u) && body.password === 'test' ? reply(200, { user_id: `@${u}:${NAME}`, access_token: `t-${u}` }) : reply(403, { errcode: 'M_FORBIDDEN', error: 'Invalid' });
    }
    const oid = /^oid-(minsu|jiyu)$/.exec(url.searchParams.get('access_token') ?? '')?.[1]; // 쇼핑 서버가 톡 로그인을 확인하는 주소
    if (url.pathname === '/_matrix/federation/v1/openid/userinfo') return oid ? reply(200, { sub: `@${oid}:${NAME}` }) : reply(401, { errcode: 'M_UNKNOWN_TOKEN' });
    const who = /^Bearer t-(minsu|jiyu)$/.exec(req.headers.authorization ?? '')?.[1];
    if (!who || gone.has(who)) return reply(401, { errcode: 'M_UNKNOWN_TOKEN', error: 'Unknown token' });
    const user = `@${who}:${NAME}`, member = (state: string, target = user) => ({ membership: state, ...profile(target) });
    if (upload) { const id = `m${++n}`; media.set(id, { type: req.headers['content-type'] ?? '', data: bin }); return reply(200, { content_uri: `mxc://${NAME}/${id}` }); }
    const dl = /^\/_matrix\/client\/v1\/media\/download\/[^/]+\/(\w+)$/.exec(url.pathname);
    if (dl) { const m = media.get(dl[1]!); if (!m) return reply(404, { errcode: 'M_NOT_FOUND' }); res.writeHead(200, { 'Content-Type': m.type, 'Content-Length': m.data.length }); return res.end(m.data); }
    if (p[0] === 'sync') {
      const since = Number(url.searchParams.get('since') ?? 0);
      if (since >= n && url.searchParams.get('since')) await new Promise<void>((r) => { waiting.add(r); setTimeout(r, Math.min(2000, Number(url.searchParams.get('timeout')))).unref(); });
      return reply(200, sync(user, since));
    }
    if (p[0] === 'sendToDevice') {
      for (const [to, v] of Object.entries(body.messages as Record<string, Record<string, unknown>>)) boxes.set(to, [...boxes.get(to) ?? [], { n: ++n, e: { type: p[1], sender: user, content: v['*'] } }]);
      waiting.forEach((f) => f()); waiting.clear(); return reply(200, {});
    }
    if (p[0] === 'voip') return reply(200, {});
    if (p[0] === 'profile') {
      if (req.method === 'PUT' && p[2] === 'com.kkakkabatalk.profile_public' && options.profileExtra === false) return reply(404, { errcode: 'M_UNRECOGNIZED', error: 'Profile fields unavailable' });
      if (req.method === 'PUT') {
        profiles.set(user, { ...profiles.get(user), ...body });
        for (const id of rooms.keys()) if (last(id, user)?.content.membership === 'join') add(id, user, 'm.room.member', member('join'), user);
      }
      return reply(200, profile(p[1]!));
    }
    if (p[0] === 'createRoom') {
      const id = `!r${++n}:${NAME}`; rooms.set(id, []);
      add(id, user, 'm.room.create', { ...body.creation_content, creator: user }, '');
      add(id, user, 'm.room.member', member('join'), user);
      add(id, user, 'm.room.power_levels', { users: { [user]: 100 }, ...body.power_level_content_override }, '');
      for (const e of body.initial_state ?? []) add(id, user, e.type, e.content, e.state_key ?? '');
      if (body.name) add(id, user, 'm.room.name', { name: body.name }, '');
      for (const i of body.invite ?? []) add(id, user, 'm.room.member', member('invite', i), i);
      return reply(200, { room_id: id });
    }
    if (p[0] === 'user' && p[2] === 'openid') return reply(200, { access_token: `oid-${who}`, token_type: 'Bearer', matrix_server_name: NAME, expires_in: 3600 });
    if (p[0] === 'user' && p[4] === 'tags') { const tags = { ...(account.get(`${user} ${p[3]}|m.tag`)?.content.tags as object | undefined) } as Record<string, unknown>; if (req.method === 'PUT') tags[p[5]!] = body; else delete tags[p[5]!]; save(`${user} ${p[3]}`, 'm.tag', { tags }); return reply(200, {}); }
    if (p[0] === 'user' && p[2] === 'account_data') { save(user, p[3]!, body); return reply(200, {}); }
    if (p[0] === 'user' && p[4] === 'account_data' && p[5] === 'm.tag') return reply(400, { errcode: 'M_UNKNOWN', error: 'use /tags' });
    if (p[0] === 'user' && p[4] === 'account_data') { save(`${user} ${p[3]}`, p[5]!, body); return reply(200, {}); }
    if (p[0] === 'pushrules') {
      const old = (account.get(`${user}|m.push_rules`)?.content.global as { override: { rule_id: string }[] } | undefined)?.override ?? [], rest = old.filter((r) => r.rule_id !== p[3]);
      save(user, 'm.push_rules', { global: { override: req.method === 'PUT' ? [...rest, { rule_id: p[3]!, enabled: true, ...body }] : rest } }); return reply(200, {});
    }
    const room = p[1] ?? '';
    if (p[0] === 'logout') return reply(200, {});
    if (url.pathname === '/_matrix/client/v1/login/get_token') {
      const flow = { session: 'ui2', flows: [{ stages: ['m.login.password'] }], params: {} };
      if (!body.auth) return reply(401, flow);
      if (body.auth.session !== 'ui2' || body.auth.password !== 'test') return reply(401, { ...flow, errcode: 'M_FORBIDDEN', error: 'Invalid password' });
      const token = `once_${who}_${++n}`; once.set(token, who); return reply(200, { login_token: token, expires_in_ms: 120000 });
    }
    if (p[0] === 'devices') return reply(200, { devices: [...(devices.get(who) ?? [])].map((device_id) => ({ device_id, display_name: device_id, last_seen_ip: '10.0.0.7', last_seen_ts: Date.now() })) });
    if (p[0] === 'delete_devices') {
      const flow = { session: 'ui3', flows: [{ stages: ['m.login.password'] }], params: {} }; if (!Array.isArray(body.devices)) return reply(400, { errcode: 'M_MISSING_PARAM', error: 'devices' });
      if (!body.auth) return reply(401, flow);
      if (body.auth.session !== 'ui3' || body.auth.password !== 'test') return reply(401, { ...flow, errcode: 'M_FORBIDDEN', error: 'Invalid password' });
      body.devices.forEach((d: string) => devices.get(who)?.delete(d)); return reply(200, {});
    }
    if (url.pathname.endsWith('/account/deactivate')) { // 비밀번호를 다시 묻는 두 단계 (Matrix UIA)
      const flow = { session: 'ui1', flows: [{ stages: ['m.login.password'] }], params: {} };
      if (!body.auth) return reply(401, flow);
      if (body.auth.session !== 'ui1' || body.auth.password !== 'test') return reply(401, { ...flow, errcode: 'M_FORBIDDEN', error: 'Invalid password' });
      gone.add(who); return reply(200, { id_server_unbind_result: 'no-support' });
    }
    if (!rooms.has(room)) return reply(404, { errcode: 'M_NOT_FOUND', error: 'No room' });
    const powers = rooms.get(room)!.filter((e) => e.type === 'm.room.power_levels').at(-1)?.content ?? {};
    const level = (powers.users as Record<string, number> | undefined)?.[user] ?? Number(powers.users_default ?? 0);
    const joined = last(room, user)?.content.membership === 'join';
    if (p[0] === 'knock') {
      if (options.knock === false) return reply(404, { errcode: 'M_UNRECOGNIZED' });
      const rule = rooms.get(room)!.filter((e) => e.type === 'm.room.join_rules').at(-1)?.content.join_rule;
      if (rule !== 'knock') return reply(403, { errcode: 'M_FORBIDDEN' });
      add(room, user, 'm.room.member', { ...member('knock'), reason: String(body.reason ?? '').slice(0, 1500) }, user);
      return reply(200, { room_id: room });
    }
    if (p[0] === 'join') {
      const membership = last(room, user)?.content.membership;
      const joinRule = rooms.get(room)!.filter((e) => e.type === 'm.room.join_rules').at(-1)?.content.join_rule;
      if (membership !== 'invite' && membership !== 'join' && joinRule !== 'public') return reply(403, { errcode: 'M_FORBIDDEN' });
      add(room, user, 'm.room.member', member('join'), user); return reply(200, { room_id: room });
    }
    if (!joined) return reply(403, { errcode: 'M_FORBIDDEN', error: 'Not in room' });
    if (p[2] === 'invite') {
      if (level < Number(powers.invite ?? 0)) return reply(403, { errcode: 'M_FORBIDDEN' });
      add(room, user, 'm.room.member', member('invite', body.user_id), body.user_id); return reply(200, {});
    }
    if (p[2] === 'typing') {
      if (p[3] !== user || last(room, user)?.content.membership !== 'join') return reply(403, { errcode: 'M_FORBIDDEN' });
      const t = typing.get(room) ?? { n: 0, users: new Map<string, number>() };
      if (body.typing === true) t.users.set(user, now() + Math.min(30000, Number(body.timeout) || 8000)); else t.users.delete(user);
      t.n = ++n; typing.set(room, t); waiting.forEach((f) => f()); waiting.clear(); return reply(200, {});
    }
    if (p[2] === 'kick' || p[2] === 'ban' || p[2] === 'unban') {
      const pl = rooms.get(room)!.filter((e) => e.type === 'm.room.power_levels').at(-1)?.content ?? {};
      const levels = pl.users as Record<string, number> | undefined, mine = levels?.[user] ?? Number(pl.users_default ?? 0), target = levels?.[body.user_id] ?? Number(pl.users_default ?? 0);
      const was = String(last(room, body.user_id)?.content.membership), ok = p[2] === 'unban' ? was === 'ban' : p[2] === 'ban' ? was !== 'ban' : /^(join|invite)$/.test(was);
      if (last(room, user)?.content.membership !== 'join' || mine < Number(pl[p[2] === 'kick' ? 'kick' : 'ban'] ?? 50) || mine <= target || !ok) return reply(403, { errcode: 'M_FORBIDDEN' });
      add(room, user, 'm.room.member', member(p[2] === 'ban' ? 'ban' : 'leave', body.user_id), body.user_id); return reply(200, {});
    }
    if (p[2] === 'messages') {
      const before = rooms.get(room)!.filter((e) => e.n < Number(url.searchParams.get('from'))), chunk = before.slice(-Number(url.searchParams.get('limit'))).reverse();
      return reply(200, { chunk, ...(before.length > chunk.length ? { end: String(chunk.at(-1)!.n) } : {}) });
    }
    if (p[2] === 'redact') {
      const e = rooms.get(room)!.find((x) => x.event_id === p[3]);
      if (!e || (e.sender !== user && level < Number(powers.redact ?? 50))) return reply(403, { errcode: 'M_FORBIDDEN', error: 'Not yours' });
      e.content = {}; const id = add(room, user, 'm.room.redaction', { redacts: p[3] });
      return reply(200, { event_id: id });
    }
    if (p[2] === 'state') {
      if (p[4]?.startsWith('@') && p[4] !== user) return reply(403, { errcode: 'M_FORBIDDEN' }); // 실제 규칙: @로 시작하는 칸은 본인만
      const need = (powers.events as Record<string, number> | undefined)?.[p[3]!] ?? Number(powers.state_default ?? 50);
      if (level < need) return reply(403, { errcode: 'M_FORBIDDEN' });
      return reply(200, { event_id: add(room, user, p[3]!, body, p[4] ?? '') });
    }
    if (p[2] === 'report') return rooms.get(room)!.some((e) => e.event_id === p[3]) ? reply(200, {}) : reply(404, { errcode: 'M_NOT_FOUND' });
    if (p[2] === 'leave') { add(room, user, 'm.room.member', member('leave'), user); return reply(200, {}); }
    if (p[2] === 'receipt') { receipts.push({ n: ++n, room, user, event: p[4]!, ts: Date.now() }); waiting.forEach((f) => f()); waiting.clear(); return reply(200, {}); }
    if (p[2] === 'send') {
      if (last(room, user)?.content.membership !== 'join') return reply(403, { errcode: 'M_FORBIDDEN', error: 'Not in room' });
      const need = (powers.events as Record<string, number> | undefined)?.[p[3]!] ?? Number(powers.events_default ?? 0);
      if (level < need) return reply(403, { errcode: 'M_FORBIDDEN' });
      const key = `${who}/${p[4]}`;
      const delay = url.searchParams.get('org.matrix.msc4140.delay');
      if (delay !== null) {
        if (!options.schedule) return reply(400, { errcode: 'M_UNRECOGNIZED' });
        const ms = Number(delay); if (!Number.isInteger(ms) || ms < 60000 || ms > 86400000) return reply(400, { errcode: 'M_INVALID_PARAM' });
        const delayId = `d-${p[4]}`;
        if (!txns.has(key)) { txns.set(key, delayId); delayed.set(delayId, { room, user, type: p[3]!, content: body, at: now() + ms }); }
        return reply(200, { delay_id: txns.get(key) });
      }
      if (!txns.has(key)) txns.set(key, add(room, user, p[3]!, body));
      return reply(200, { event_id: txns.get(key) });
    }
    return reply(404, { errcode: 'M_UNRECOGNIZED', error: 'Unrecognized' });
  });
}
export const listen = (s: Server, port = 0) => new Promise<string>((r) => s.listen(port, '127.0.0.1', () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));

if (process.argv[1]?.endsWith('fake-matrix.ts')) console.log('모의 Matrix 서버', await listen(fakeMatrix(), Number(process.argv[2] ?? 18009)));
