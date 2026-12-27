/**
 * 텔레그램식 보안.
 * - 비밀 대화방: 처음부터 종단간 암호화(m.megolm.v1.aes-sha2), 초대로만, 초대받은 뒤 대화만 보임. 암호화는 켜면 끌 수 없다.
 * - 자동 삭제(방 전체): m.room.retention { max_lifetime } 1일·1주·1달. 서버가 기간 지난 메시지를 숨기고 지운다.
 * - 사라지는 메시지(한 통씩): 보낼 때 기한(초)을 붙이고, 보낸 사람 기기가 기한이 지나면 지운다(redact).
 * - 전달 금지 표시, 앱 잠금 비밀번호(PBKDF2, 5번 틀리면 잠금), 로그인된 기기 점검.
 */
import { kitError } from './errors.ts';
import type { TEvent } from './event.ts';

export const TTL = 'com.kkakkabatalk.ttl', NO_FORWARD = 'com.kkakkabatalk.no_forward';

export function secretRoom(name: string, invite: readonly string[], me: string) {
  return { name: name.trim().slice(0, 50) || '비밀 대화', preset: 'trusted_private_chat', visibility: 'private', is_direct: invite.length === 1,
    invite: [...new Set(invite)].filter((u) => u !== me).slice(0, 50),
    initial_state: [
      { type: 'm.room.encryption', state_key: '', content: { algorithm: 'm.megolm.v1.aes-sha2', rotation_period_ms: 604_800_000, rotation_period_msgs: 100 } },
      { type: 'm.room.history_visibility', state_key: '', content: { history_visibility: 'invited' } },
      { type: 'm.room.guest_access', state_key: '', content: { guest_access: 'forbidden' } },
      { type: 'm.room.join_rules', state_key: '', content: { join_rule: 'invite' } },
    ] };
}

export const RETENTION = { off: null, day: 86_400_000, week: 604_800_000, month: 2_592_000_000 } as const;
export type RetentionKey = keyof typeof RETENTION;
export const retentionContent = (k: RetentionKey) => (RETENTION[k] === null ? {} : { max_lifetime: RETENTION[k] });

export const TTL_CHOICES = [5, 30, 60, 3600, 86_400] as const; // 초
/** 사라지는 메시지 내용에 기한을 붙인다 (+전달 금지) */
export function withTtl<T extends Record<string, unknown>>(content: T, seconds: (typeof TTL_CHOICES)[number], noForward = true) {
  return { ...content, [TTL]: seconds, ...(noForward ? { [NO_FORWARD]: true } : {}) };
}
/** 내가 지금 지워야 할 내 메시지 id (기한은 상대가 읽은 시각이 아니라 보낸 시각부터) */
export function dueForRedaction(events: readonly TEvent[], me: string, now: number): string[] {
  return events.filter((e) => e.sender === me && !e.redacted && typeof e.content[TTL] === 'number'
    && now >= e.origin_server_ts + Math.max(1, Math.min(604_800, e.content[TTL] as number)) * 1000).map((e) => e.event_id);
}
/** 남은 초 (화면에 ⏱ 표시). 기한 없으면 null */
export function ttlLeft(e: TEvent, now: number): number | null {
  const t = e.content[TTL];
  return typeof t === 'number' ? Math.max(0, Math.ceil((e.origin_server_ts + t * 1000 - now) / 1000)) : null;
}
export const canForward = (e: TEvent) => !e.redacted && e.content[NO_FORWARD] !== true && typeof e.content[TTL] !== 'number';

/* ── 앱 잠금 ── */
export interface LockRecord { salt: string; hash: string; iter: number; fails: number; lockedUntil: number }
const b64 = (u: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(u)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(pin: string, salt: Uint8Array, iter: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter }, key, 256);
}
export async function newLock(pin: string, iter = 210_000): Promise<LockRecord> {
  if (!/^\d{4,8}$/.test(pin) || /^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) throw kitError('pinRule', '숫자 4~8자리, 같은 숫자·연속 숫자는 안 돼요');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: b64(salt), hash: b64(await derive(pin, salt, iter)), iter, fails: 0, lockedUntil: 0 };
}
/** 확인: 5번 틀리면 30초, 그 뒤로 틀릴 때마다 두 배(최대 1시간) 잠근다 */
export async function checkLock(rec: LockRecord, pin: string, now: number): Promise<{ ok: boolean; rec: LockRecord; waitMs: number }> {
  if (now < rec.lockedUntil) return { ok: false, rec, waitMs: rec.lockedUntil - now };
  const got = new Uint8Array(await derive(pin, unb64(rec.salt), rec.iter)), want = unb64(rec.hash);
  let diff = got.length ^ want.length;
  for (let i = 0; i < Math.min(got.length, want.length); i++) diff |= got[i]! ^ want[i]!;
  if (!diff) return { ok: true, rec: { ...rec, fails: 0, lockedUntil: 0 }, waitMs: 0 };
  const fails = rec.fails + 1;
  const wait = fails >= 5 ? Math.min(3_600_000, 30_000 * 2 ** (fails - 5)) : 0;
  return { ok: false, rec: { ...rec, fails, lockedUntil: wait ? now + wait : 0 }, waitMs: wait };
}

/* ── 로그인된 기기 점검 (GET /_matrix/client/v3/devices) ── */
/** 최근 로그인 기록(내 계정 데이터). 인터넷 주소는 남기지 않는다 */
export const LOGINS = 'com.kkakkabatalk.logins';
/** by: 이 브라우저에 만들어 둔 무작위 번호. 같은 종류의 다른 기기를 가려낸다 */
export interface Login { at: number; on: string; by?: string }
export const readLogins = (v: unknown): Login[] => (Array.isArray((v as { list?: unknown } | undefined)?.list) ? (v as { list: unknown[] }).list : [])
  .filter((x): x is Login => Number.isSafeInteger((x as Login | null)?.at) && typeof (x as Login).on === 'string').map((x) => ({ at: x.at, on: x.on.slice(0, 40), ...(typeof x.by === 'string' && /^[a-z0-9]{8}$/.test(x.by) && { by: x.by }) })).slice(0, 10);
/** 이 기기에서 확인해 준 로그인: at까지 보았고, on은 내 기기라고 답한 것, fail은 본 틀린 비밀번호의 시각 */
export interface SeenLogins { at: number; on: string[]; fail: number }
export const readSeen = (s: string | null): SeenLogins | null => { try { const v = JSON.parse(s ?? '') as Partial<SeenLogins> | null; return v && Number.isSafeInteger(v.at) && Number.isSafeInteger(v.fail) && Array.isArray(v.on) ? { at: v.at!, fail: v.fail!, on: v.on.filter((x) => typeof x === 'string').slice(0, 20) } : null; } catch { return null; } };
/** 내가 마지막으로 확인한 뒤, 내 기기라고 답한 적 없는 기기의 로그인 */
export const loginKey = (x: Pick<Login, 'on' | 'by'>) => x.by ? `${x.on}#${x.by}` : x.on;
export const strangeLogins = (list: readonly Login[], seen: SeenLogins, mine: Pick<Login, 'on' | 'by'>) => list.filter((x) => x.at > seen.at && loginKey(x) !== (x.by ? loginKey(mine) : mine.on) && !seen.on.includes(loginKey(x)));
/** 이 브라우저의 번호. 저장하지 못하면 없이 적는다 */
export function browserId(): string | undefined {
  try { let v = localStorage.getItem('kkb-browser'); if (!v || !/^[a-z0-9]{8}$/.test(v)) localStorage.setItem('kkb-browser', v = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => (n % 36).toString(36)).join('')); return v; } catch { return undefined; }
}
export function deviceLabel(ua: string) {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const app = /Edg/.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Whale/.test(ua) ? 'Whale' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return [os, app].filter(Boolean).join(', ') || '?';
}
/** 새 비밀번호에 문제가 있으면 안내 글, 괜찮으면 빈 글 (톡 서버 규칙과 같게) */
export const passwordProblem = (old: string, a: string, b: string) => a.length < 10 || !/\d/.test(a) || !/[a-z]/.test(a) ? '영어 소문자와 숫자를 넣어 열 글자 이상으로 정해 주세요.' : a !== b ? '새 비밀번호 두 개가 서로 달라요.' : a === old ? '지금과 다른 비밀번호로 정해 주세요.' : '';

export interface Device { device_id: string; display_name?: string; last_seen_ip?: string; last_seen_ts?: number }
export function reviewDevices(list: readonly Device[], current: string, now: number) {
  return list.map((d) => ({ ...d, current: d.device_id === current,
    stale: !d.last_seen_ts || now - d.last_seen_ts > 30 * 86_400_000,
    ip: d.last_seen_ip ? d.last_seen_ip.replace(/(\d+)\.(\d+)$/, '*.*').replace(/:[0-9a-f]*:[0-9a-f]*$/i, ':*:*') : null }))
    .sort((a, b) => Number(b.current) - Number(a.current) || (b.last_seen_ts ?? 0) - (a.last_seen_ts ?? 0));
}
