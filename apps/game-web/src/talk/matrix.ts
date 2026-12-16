/**
 * Matrix Client-Server API 중 글자 채팅에 필요한 부분만 쓰는 작은 클라이언트.
 * 주소는 항상 같은 출처의 /_matrix (개발 서버·프록시가 Synapse로 넘김) → CSP connect-src 'self' 그대로.
 * shortcut: 종단간 암호화 미지원. 암호화된 방에는 보내지 않는다. 실제 공개 전 matrix-js-sdk(암호화 포함)로 바꿀지 결정.
 */
export interface Msg { id: string; sender: string; body: string; ts: number; image?: { mxc: string; w?: number; h?: number } }
export interface Room { id: string; title: string; members: Record<string, { name: string; membership: string }>; msgs: Msg[]; encrypted: boolean; invite: boolean; unread: number; /** 사람마다 어디까지 읽었는지(시각) */ reads: Record<string, number> }
export interface Session { userId: string; token: string }
export type Rooms = Map<string, Room>;

interface Ev { type: string; event_id?: string; sender: string; state_key?: string; origin_server_ts?: number; redacts?: string; content: Record<string, unknown> }
interface JoinedRoom { state?: { events?: Ev[] }; timeline?: { events?: Ev[]; limited?: boolean }; ephemeral?: { events?: { type: string; content: Record<string, { 'm.read'?: Record<string, { ts?: number }> }> }[] }; unread_notifications?: { notification_count?: number } }
export interface SyncRes { next_batch: string; rooms?: { join?: Record<string, JoinedRoom>; invite?: Record<string, { invite_state?: { events?: Ev[] } }>; leave?: Record<string, unknown> } }

export class MatrixError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

function applyEvent(room: Room, e: Ev) {
  const c = e.content ?? {};
  if (e.type === 'm.room.name') room.title = str(c.name);
  else if (e.type === 'm.room.encryption') room.encrypted = true;
  else if (e.type === 'm.room.member' && e.state_key) room.members[e.state_key] = { name: str(c.displayname) || e.state_key.slice(1).split(':')[0]!, membership: str(c.membership) };
  else if (e.type === 'm.room.redaction') { const m = room.msgs.find((x) => x.id === (e.redacts ?? c.redacts)); if (m) { m.body = '삭제된 메시지예요'; delete m.image; } }
  else if (e.type === 'm.room.encrypted') push(room, e, '암호화된 메시지예요 (아직 볼 수 없어요)');
  else if (e.type === 'm.room.message') {
    const rel = c['m.relates_to'] as { rel_type?: string; event_id?: string } | undefined;
    if (rel?.rel_type === 'm.replace') { // 고친 메시지: 쓴 사람이 같을 때만 원래 글을 바꾼다
      const m = room.msgs.find((x) => x.id === rel.event_id && x.sender === e.sender);
      if (m) m.body = str((c['m.new_content'] as { body?: unknown } | undefined)?.body) || m.body;
      return;
    }
    if (!str(c.msgtype)) { push(room, e, '삭제된 메시지예요'); return; }
    if (c.msgtype === 'm.image' && MXC.test(str(c.url))) {
      const i = (c.info ?? {}) as { w?: unknown; h?: unknown }, n = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : undefined);
      push(room, e, '사진', { mxc: str(c.url), w: n(i.w), h: n(i.h) }); return;
    }
    push(room, e, /^m\.(text|notice|emote)$/.test(str(c.msgtype)) ? str(c.body) : `[파일 보기는 준비 중] ${str(c.body)}`);
  }
}
function push(room: Room, e: Ev, body: string, image?: Msg['image']) {
  if (!e.event_id || room.msgs.some((m) => m.id === e.event_id)) return;
  const ts = e.origin_server_ts ?? 0;
  room.msgs.push({ id: e.event_id, sender: e.sender, body, ts, image });
  sawUntil(room, e.sender, ts); // 글을 쓴 사람은 그 앞까지 읽은 것으로 본다
}

const sawUntil = (room: Room, user: string, ts: number) => { room.reads[user] = Math.max(room.reads[user] ?? 0, ts); };
const MXC = /^mxc:\/\/([A-Za-z0-9.:\[\]-]+)\/([A-Za-z0-9_-]+)$/;

/** /sync 응답을 방 목록에 반영한다 */
export function applySync(rooms: Rooms, res: SyncRes) {
  const get = (id: string, invite: boolean) => {
    let r = rooms.get(id);
    if (!r || r.invite !== invite) { r = { id, title: '', members: {}, msgs: [], encrypted: false, invite, unread: 0, reads: {} }; rooms.set(id, r); }
    return r;
  };
  for (const id of Object.keys(res.rooms?.leave ?? {})) rooms.delete(id);
  for (const [id, j] of Object.entries(res.rooms?.join ?? {})) {
    const r = get(id, false);
    if (j.timeline?.limited) r.msgs = []; // 중간이 빠졌으므로 이어 붙이지 않는다
    for (const e of [...(j.state?.events ?? []), ...(j.timeline?.events ?? [])]) applyEvent(r, e);
    for (const e of j.ephemeral?.events ?? []) if (e.type === 'm.receipt') for (const x of Object.values(e.content)) for (const [user, v] of Object.entries(x['m.read'] ?? {})) sawUntil(r, user, v.ts ?? 0);
    r.unread = j.unread_notifications?.notification_count ?? r.unread;
  }
  for (const [id, i] of Object.entries(res.rooms?.invite ?? {})) for (const e of i.invite_state?.events ?? []) applyEvent(get(id, true), e);
}

/** 나 말고 방에 있는(또는 초대된) 사람 */
export const others = (r: Room, me: string) => Object.keys(r.members).filter((id) => id !== me && /^(join|invite)$/.test(r.members[id]!.membership));
export const roomTitle = (r: Room, me: string) => r.title || others(r, me).map((id) => r.members[id]!.name).join(', ') || '대화 상대 없음';
/** 이 글을 아직 읽지 않은 사람 수 (쓴 사람 빼고, 초대받고 안 들어온 사람 포함) */
export const unreadBy = (r: Room, m: Msg) => others(r, m.sender).filter((id) => (r.reads[id] ?? 0) < m.ts).length;
export const lastTs = (r: Room) => r.msgs.at(-1)?.ts ?? 0;

/** 같은 사람과의 1:1 방들(동시에 말을 걸면 둘이 생길 수 있다). 첫 번째가 보낼 방이고, 양쪽 화면에서 같은 방이 뽑힌다 */
export function twins(rooms: Rooms, r: Room, me: string): Room[] {
  const peer = (x: Room) => { const o = others(x, me); return !x.invite && !x.title && !x.encrypted && o.length === 1 ? o[0]! : null; };
  const p = peer(r);
  if (!p) return [r];
  const waits = (x: Room) => Number(x.members[p]!.membership !== 'join');
  return [...rooms.values()].filter((x) => peer(x) === p).sort((a, b) => waits(a) - waits(b) || (a.id < b.id ? -1 : 1));
}

/** 'minsu' 또는 '@minsu:서버' → 전체 ID. 모양이 틀리면 null */
export function fullId(input: string, me: string): string | null {
  const v = input.trim().toLowerCase(), id = v.startsWith('@') ? v : `@${v}:${me.slice(me.indexOf(':') + 1)}`;
  return /^@[a-z0-9._=\/+-]+:[a-z0-9.-]+(:\d+)?$/.test(id) ? id : null;
}

/** 비밀번호를 보내도 되는 연결인지: HTTPS, 내 기기, 또는 Tailscale 안(WireGuard로 암호화됨) */
export function safeTransport(protocol: string, host: string): boolean {
  if (protocol === 'https:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) || host.endsWith('.ts.net')) return true;
  const m = /^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host);
  return Boolean(m && +m[1]! >= 64 && +m[1]! <= 127);
}

export class MatrixClient {
  rooms: Rooms = new Map();
  ready = false;
  online = true;
  onChange: () => void = () => {};
  onLogout: () => void = () => {};
  readonly session: Session;
  private base: string;
  private since = '';
  private readSent = new Map<string, string>();
  private stopper = new AbortController();

  constructor(session: Session, base = '') { this.session = session; this.base = base; }

  static async login(user: string, password: string, base = ''): Promise<Session> {
    const r = await request<{ user_id: string; access_token: string }>(base, 'POST', '/login', undefined, {
      type: 'm.login.password', identifier: { type: 'm.id.user', user }, password, initial_device_display_name: '까까바톡 웹' });
    return { userId: r.user_id, token: r.access_token };
  }

  private call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal) { return request<T>(this.base, method, path, this.session.token, body, signal); }

  /** 새 소식을 계속 받는다. 끊기면 3초 뒤 같은 자리부터 다시 */
  async start() {
    const signal = this.stopper.signal;
    const filter = encodeURIComponent(JSON.stringify({ presence: { types: [] }, room: { timeline: { limit: 50 }, ephemeral: { types: ['m.receipt'] } } }));
    while (!signal.aborted) {
      try {
        const res = await this.call<SyncRes>('GET', `/sync?filter=${filter}&timeout=${this.since ? 25_000 : 0}${this.since ? `&since=${encodeURIComponent(this.since)}` : ''}`, undefined, signal);
        applySync(this.rooms, res);
        // 새 소식이 없으면 다시 그리지 않는다: 누르려던 버튼·포커스가 바뀌지 않게
        const changed = !this.ready || !this.online || Object.values(res.rooms ?? {}).some((x) => Object.keys(x ?? {}).length > 0);
        this.since = res.next_batch; this.ready = true; this.online = true;
        if (changed) this.onChange();
      } catch (e) {
        if (signal.aborted) return;
        if (e instanceof MatrixError && e.status === 401) { this.stop(); this.onLogout(); return; }
        this.online = false; this.onChange();
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }
  stop() { this.stopper.abort(); }

  /** txn이 같으면 서버가 한 번만 저장한다 (다시 보내기 안전) */
  async send(roomId: string, body: string, txn: string) {
    if (this.rooms.get(roomId)?.encrypted) throw new MatrixError(0, 'ENCRYPTED', '암호화된 방에는 아직 보낼 수 없어요.');
    await this.call('PUT', `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/${encodeURIComponent(txn)}`, { msgtype: 'm.text', body });
  }
  read(room: Room) {
    const last = room.msgs.at(-1);
    if (!last || last.sender === this.session.userId || this.readSent.get(room.id) === last.id) return Promise.resolve();
    this.readSent.set(room.id, last.id); // 같은 글에 두 번 보내지 않는다 (읽음 소식 → 다시 그리기 → 읽음 …이 돌지 않게)
    return this.call('POST', `/rooms/${encodeURIComponent(room.id)}/receipt/m.read/${encodeURIComponent(last.id)}`, {}).catch((e: unknown) => { this.readSent.delete(room.id); throw e; });
  }
  join(roomId: string) { return this.call('POST', `/join/${encodeURIComponent(roomId)}`, {}); }
  leave(roomId: string) { return this.call('POST', `/rooms/${encodeURIComponent(roomId)}/leave`, {}); }
  /** 둘만 있는 방이 있으면 그 방, 받은 초대가 있으면 수락, 없으면 새로 만든다 */
  async openDm(peer: string): Promise<string> {
    const me = this.session.userId;
    const found = [...this.rooms.values()].filter((r) => { const o = others(r, me); return !r.title && o.length === 1 && o[0] === peer; }).sort((a, b) => Number(a.invite) - Number(b.invite))[0];
    if (found?.invite) { await this.join(found.id); return found.id; }
    if (found) return twins(this.rooms, found, me)[0]!.id;
    return (await this.call<{ room_id: string }>('POST', '/createRoom', { preset: 'private_chat', is_direct: true, invite: [peer] })).room_id;
  }
  async openGroup(name: string, invite: string[]): Promise<string> {
    return (await this.call<{ room_id: string }>('POST', '/createRoom', { preset: 'private_chat', name, invite })).room_id;
  }
  /** JPEG 사진을 올리고 방에 보낸다 */
  async sendImage(roomId: string, jpeg: Uint8Array<ArrayBuffer>, w: number, h: number, txn: string) {
    if (this.rooms.get(roomId)?.encrypted) throw new MatrixError(0, 'ENCRYPTED', '암호화된 방에는 아직 보낼 수 없어요.');
    const up = await fetch(`${this.base}/_matrix/media/v3/upload?filename=photo.jpg`, { method: 'POST', headers: { Authorization: `Bearer ${this.session.token}`, 'Content-Type': 'image/jpeg' }, body: jpeg, signal: AbortSignal.timeout(60_000) });
    const { content_uri: url } = (await readJson(up)) as { content_uri: string };
    await this.call('PUT', `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/${encodeURIComponent(txn)}`, { msgtype: 'm.image', body: '사진.jpg', url, info: { mimetype: 'image/jpeg', size: jpeg.length, w, h } });
  }
  /** 로그인한 사람만 받을 수 있는 사진. 화면에 그려도 안전한 형식만 돌려준다 */
  async image(mxc: string): Promise<Blob> {
    const m = MXC.exec(mxc); if (!m) throw new MatrixError(0, 'BAD_MEDIA', '사진 주소가 잘못됐어요.');
    const res = await fetch(`${this.base}/_matrix/client/v1/media/download/${encodeURIComponent(m[1]!)}/${m[2]}`, { headers: { Authorization: `Bearer ${this.session.token}` }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) await readJson(res);
    if (!/^image\/(jpeg|png|webp|gif)\b/.test(res.headers.get('content-type') ?? '') || Number(res.headers.get('content-length') ?? 0) > 15_000_000) throw new MatrixError(0, 'BAD_MEDIA', '볼 수 없는 사진이에요.');
    return res.blob();
  }
  async logout() { this.stop(); await this.call('POST', '/logout', {}); }
}

async function request<T>(base: string, method: string, path: string, token?: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${base}/_matrix/client/v3${path}`, {
    method, signal: signal ?? AbortSignal.timeout(15_000),
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return await readJson(res) as T;
}
async function readJson(res: Response): Promise<unknown> {
  const data = await res.json().catch(() => ({})) as { errcode?: string; error?: string };
  if (!res.ok) throw new MatrixError(res.status, data.errcode ?? 'UNKNOWN', data.error ?? `HTTP ${res.status}`);
  return data;
}
