/**
 * 연락처로 친구 찾기·친구 추천 (WhatsApp·LINE·Signal·Snapchat·WeChat 방식을 우리 식으로).
 * - 동의를 받은 뒤에만 폰 연락처를 읽는다(개인정보보호법). 동의 기록(시각·문구 판)을 남기고, 언제든 끄고 지울 수 있다.
 * - 전화번호·이메일은 기기에서 표준 모양으로 바꾼 뒤 "sha256(값 + 종류 + 서버 pepper)"로 바꿔 보낸다(Matrix 신원 조회 v2 방식).
 *   원본은 보내지 않고, 서버는 비교 뒤 해시도 남기지 않는다(Codex). 전화번호는 경우의 수가 적어 해시만으로 완전히 숨겨지지 않으므로
 *   서버 쪽 보관 금지·조회 횟수 제한을 함께 둔다.
 * - "친구 자동 추가"와 "내 번호로 나를 찾게 허용"을 따로 켜고 끈다(LINE). 기본은 켜짐이지만 동의 전에는 아무것도 하지 않는다.
 * - 맞추기는 앱을 열 때와 하루 한 번만.
 * - 친구 추천: 함께 아는 친구, 같은 커뮤니티, 같은 동네. 친구 신청은 상대가 수락해야 친구가 된다(WeChat).
 */
import { kitError } from './errors.ts';

const DAY = 86_400_000;
export const CONTACTS = 'com.kkakkabatalk.contacts'; // 내 계정 데이터
export const CONSENT_VERSION = '2026-12-18';
export const CONSENT_TEXT = '친구를 찾기 위해 폰 연락처의 전화번호·이메일을 암호화(해시)해서 보내요. 원래 번호는 보내지 않고, 서버는 비교한 뒤 남기지 않아요. 설정에서 언제든 끄고 지울 수 있어요.';

export interface ContactPrefs {
  consent: { version: string; at: number } | null;
  autoAdd: boolean;        // 찾은 사람을 친구 목록에 자동으로
  findableByPhone: boolean; // 내 번호를 가진 사람이 나를 찾게 허용
  findableByEmail: boolean;
  suggest: boolean;        // 알 수도 있는 친구 추천 보기
  lastSync: number;
}
export const defaultPrefs = (): ContactPrefs => ({ consent: null, autoAdd: true, findableByPhone: true, findableByEmail: true, suggest: true, lastSync: 0 });
export const giveConsent = (p: ContactPrefs, now = Date.now()): ContactPrefs => ({ ...p, consent: { version: CONSENT_VERSION, at: now } });
/** 동의 철회: 설정을 끄고, 서버에 "올린 연락처 지우기"를 보낸다(deleteRequest) */
export const withdrawConsent = (p: ContactPrefs): ContactPrefs => ({ ...p, consent: null, autoAdd: false, lastSync: 0 });
export const consentValid = (p: ContactPrefs) => p.consent?.version === CONSENT_VERSION;

/* 번호·이메일 표준 모양 */
export function normalizePhone(raw: string, defaultCountry = '82'): string | null {
  let s = raw.normalize('NFKC').replace(/[^\d+]/g, '');
  if (!s) return null;
  if (s.startsWith('+')) s = s.slice(1);
  else if (s.startsWith('00')) s = s.slice(2);
  else if (s.startsWith('0')) s = defaultCountry + s.slice(1);
  else if (defaultCountry === '82' && /^1[016789]\d{7,8}$/.test(s)) s = '82' + s; // 0 빠진 휴대폰
  if (!/^\d{8,15}$/.test(s)) return null;
  if (s.startsWith('82') && !/^82(1[016789]\d{7,8}|[2-6]\d{7,9}|70\d{8})$/.test(s)) return null;
  return s;
}
export function normalizeEmail(raw: string): string | null {
  const s = raw.normalize('NFKC').trim().toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]{1,253}\.[a-z]{2,}$/.test(s) ? s : null;
}

/* 해시: Matrix 신원 조회 v2와 같은 모양 "sha256(address medium pepper)" → base64url */
const b64u = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function hashAddress(address: string, medium: 'msisdn' | 'email', pepper: string) {
  if (!pepper || pepper.length < 8) throw kitError('invalid', '서버 설정이 맞지 않아요');
  return b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${address} ${medium} ${pepper}`)));
}
export interface RawContact { name?: string; phones?: string[]; emails?: string[] }
/** 연락처 → 보낼 해시 목록 (중복 제거, 최대 5,000개). 이름은 기기에만 남겨 결과에 이름을 붙일 때 쓴다. */
export async function lookupRequest(contacts: readonly RawContact[], pepper: string, country = '82') {
  const local = new Map<string, string>(); // hash → 기기 안 이름 (보내지 않음)
  for (const c of contacts) {
    for (const p of c.phones ?? []) { const n = normalizePhone(p, country); if (n) local.set(await hashAddress(n, 'msisdn', pepper), c.name ?? ''); }
    for (const e of c.emails ?? []) { const n = normalizeEmail(e); if (n) local.set(await hashAddress(n, 'email', pepper), c.name ?? ''); }
    if (local.size >= 5_000) break;
  }
  return { body: { algorithm: 'sha256', pepper, addresses: [...local.keys()].slice(0, 5_000) }, local };
}
/** 서버 답 { mappings: { hash: userId } } → 친구 후보. 나, 이미 친구, 차단한 사람은 뺀다. */
export function lookupResult(mappings: Record<string, string>, local: ReadonlyMap<string, string>, me: string, friends: readonly string[], blocked: readonly string[]) {
  const skip = new Set([me, ...friends, ...blocked]), out = new Map<string, string>();
  for (const [h, uid] of Object.entries(mappings ?? {})) if (typeof uid === 'string' && local.has(h) && !skip.has(uid)) out.set(uid, local.get(h) || '');
  return [...out].map(([id, contactName]) => ({ id, contactName }));
}
/** 언제 맞출지: 동의했고, 앱을 열었고, 마지막으로부터 하루가 지났거나 처음일 때 */
export const shouldSync = (p: ContactPrefs, now: number, appOpened = true) => consentValid(p) && appOpened && now - p.lastSync >= DAY;
export const deleteRequest = () => ({ method: 'POST' as const, path: '/_kkb/contacts/delete', body: {} });

/* 친구 신청: 상대가 수락해야 친구 (WeChat). 하루 30번, 같은 사람에게 7일에 1번 */
export const FRIEND_REQUEST = 'com.kkakkabatalk.friend_request';
export function friendRequest(to: string, sentLog: readonly { to: string; at: number }[], message = '', via: 'contacts' | 'suggest' | 'qr' | 'shake' | 'group' | 'nearby' = 'suggest', now = Date.now()) {
  if (sentLog.filter((x) => now - x.at < DAY).length >= 30) throw kitError('limit', '친구 신청은 하루 30번까지예요', { n: 30 });
  if (sentLog.some((x) => x.to === to && now - x.at < 7 * DAY)) throw kitError('wait', '이미 신청했어요. 상대가 답할 때까지 기다려 주세요');
  return { to, message: message.normalize('NFKC').trim().slice(0, 60), via, at: now };
}

/* 알 수도 있는 친구: 함께 아는 친구 2명 이상 3점씩, 같은 커뮤니티 2점씩, 같은 동네 2점, 연락처 5점. 상위 30명. */
export interface Candidate { id: string; friendsOf?: readonly string[]; spaces?: readonly string[]; dong?: string; inContacts?: boolean }
export function suggestFriends(me: { id: string; friends: readonly string[]; spaces: readonly string[]; dong?: string; blocked: readonly string[]; dismissed: readonly string[] }, cands: readonly Candidate[]) {
  const mine = new Set(me.friends), spaces = new Set(me.spaces), skip = new Set([me.id, ...me.friends, ...me.blocked, ...me.dismissed]);
  const rows: { id: string; score: number; mutual: number; why: string[] }[] = [];
  for (const c of cands) {
    if (skip.has(c.id)) continue;
    const mutual = (c.friendsOf ?? []).filter((f) => mine.has(f)).length;
    const shared = (c.spaces ?? []).filter((s) => spaces.has(s)).length;
    const sameDong = !!me.dong && c.dong === me.dong;
    const why: string[] = [];
    let score = 0;
    if (c.inContacts) { score += 5; why.push('contacts'); }
    if (mutual >= 2) { score += 3 * mutual; why.push('mutual'); }
    if (shared) { score += 2 * shared; why.push('space'); }
    if (sameDong) { score += 2; why.push('dong'); }
    if (score >= 4) rows.push({ id: c.id, score, mutual, why });
  }
  return rows.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, 30);
}

/* 근처 사람 빠르게 추가 (Snapchat Quick Add·WeChat 근처): 서로 "근처 친구 찾기"를 켠 사람끼리, 10분 동안만 */
export const NEARBY_WINDOW_MS = 10 * 60_000;
export const nearbyVisible = (onAt: number | null, now: number) => onAt !== null && now - onAt < NEARBY_WINDOW_MS;
