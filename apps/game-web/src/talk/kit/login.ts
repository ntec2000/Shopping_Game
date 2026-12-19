/**
 * 간편 로그인.
 * 1) 소셜 로그인(카카오·구글·애플): Synapse SSO(oidc_providers) → m.login.token. 비밀번호 없이 들어온다.
 * 2) PIN·지문/얼굴로 빠르게 열기: 로그인 정보(access token)를 기기 안에 암호화해 두고 PIN이나 패스키(PRF)로 푼다.
 *    서버에는 PIN·지문이 가지 않는다. 5번 틀리면 잠기고 10번이면 저장된 로그인을 지운다(다시 로그인).
 * 3) QR로 PC 로그인: PC가 일회용 열쇠를 QR로 보여 주고, 휴대폰이 짧게 쓰는 로그인 토큰을 그 열쇠로 잠가 중계함에 넣는다.
 *    중계함(talk-api/qr-login.php)은 암호문만 2분 보관. PC에 뜬 숫자 2자리를 휴대폰에 넣어 맞아야 토큰을 보낸다(엉뚱한 PC를 막음).
 */
import { kitError } from './errors.ts';

const enc = new TextEncoder(), dec = new TextDecoder();
export const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function unb64u(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* ── 1) 소셜 로그인 ── */
export interface Idp { id: string; name: string; brand?: string }
/** GET /_matrix/client/v3/login 의 flows에서 소셜 로그인 목록 */
export function ssoProviders(flows: unknown): Idp[] {
  const list = (flows as { flows?: { type?: string; identity_providers?: { id?: string; name?: string; brand?: string }[] }[] })?.flows ?? [];
  const sso = list.find((f) => f.type === 'm.login.sso');
  return (sso?.identity_providers ?? []).filter((p) => typeof p.id === 'string' && /^[a-z0-9._-]{1,64}$/i.test(p.id) && typeof p.name === 'string')
    .map((p) => ({ id: p.id!, name: p.name!, brand: p.brand }));
}
/** 돌아올 주소는 우리 화면만 (다른 사이트로 토큰이 새지 않게) */
export function ssoRedirect(homeserver: string, idp: string, returnTo: string, allowed: readonly string[]): string {
  const r = new URL(returnTo);
  if (!allowed.includes(r.origin) || r.username || r.password) throw kitError('invalid', '돌아올 주소가 맞지 않아요');
  if (!/^[a-z0-9._-]{1,64}$/i.test(idp)) throw kitError('invalid', '로그인 방법이 맞지 않아요');
  return `${new URL(homeserver).origin}/_matrix/client/v3/login/sso/redirect/${encodeURIComponent(idp)}?redirectUrl=${encodeURIComponent(r.href)}`;
}
/** 돌아온 주소의 loginToken을 꺼내고, 주소창에서는 지운다(뒤로 가기·공유로 새지 않게) */
export function takeLoginToken(href: string): { token: string | null; clean: string } {
  const u = new URL(href);
  const token = u.searchParams.get('loginToken');
  u.searchParams.delete('loginToken');
  return { token: token && /^[A-Za-z0-9._~+/=-]{8,512}$/.test(token) ? token : null, clean: u.href };
}
export const tokenLogin = (token: string, deviceName = '까까바톡') => ({ type: 'm.login.token', token, initial_device_display_name: deviceName.slice(0, 60) });

/* ── 2) PIN·지문/얼굴로 빠르게 열기 ── */
export interface Session { userId: string; deviceId: string; accessToken: string; homeserver: string }
export interface Vault { v: 1; userId: string; salt: string; iv: string; data: string; iter: number; fails: number; lockedUntil: number; passkey?: { id: string; iv: string; data: string; salt: string } }
const WEAK = /^(\d)\1+$|^(0123|1234|2345|3456|4567|5678|6789|9876|8765|7654|6543|5432|4321|3210)/;
export const pinOk = (pin: string) => /^\d{6}$/.test(pin) && !WEAK.test(pin) && !'0123456789012345'.includes(pin) && !'9876543210987654'.includes(pin);
async function pinKey(pin: string, salt: Uint8Array<ArrayBuffer>, iter: number) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function seal(key: CryptoKey, s: Session, aad: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(aad) }, key, enc.encode(JSON.stringify(s)));
  return { iv: b64u(iv), data: b64u(data) };
}
/** 로그인한 뒤 "PIN으로 빠르게 열기" 켜기 (PIN 6자리) */
export async function sealWithPin(s: Session, pin: string, iter = 310_000): Promise<Vault> {
  if (!pinOk(pin)) throw kitError('pin6', '숫자 6자리, 같은 숫자·연속 숫자는 안 돼요');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { v: 1, userId: s.userId, salt: b64u(salt), iter, fails: 0, lockedUntil: 0, ...(await seal(await pinKey(pin, salt, iter), s, s.userId)) };
}
export const PIN_LOCK_AFTER = 5, PIN_WIPE_AFTER = 10;
/** PIN으로 열기. 틀리면 잠금 시간이 늘고, 10번이면 wipe=true(저장된 로그인 지우기) */
export async function openWithPin(v: Vault, pin: string, now: number): Promise<{ session: Session | null; vault: Vault; waitMs: number; wipe: boolean }> {
  if (now < v.lockedUntil) return { session: null, vault: v, waitMs: v.lockedUntil - now, wipe: false };
  try {
    const key = await pinKey(pin, unb64u(v.salt), v.iter);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(v.iv), additionalData: enc.encode(v.userId) }, key, unb64u(v.data));
    return { session: JSON.parse(dec.decode(plain)) as Session, vault: { ...v, fails: 0, lockedUntil: 0 }, waitMs: 0, wipe: false };
  } catch {
    const fails = v.fails + 1;
    const lockedUntil = fails >= PIN_LOCK_AFTER ? now + 60_000 * 2 ** Math.min(fails - PIN_LOCK_AFTER, 6) : 0;
    return { session: null, vault: { ...v, fails, lockedUntil }, waitMs: Math.max(0, lockedUntil - now), wipe: fails >= PIN_WIPE_AFTER };
  }
}
/** 지문·얼굴: 패스키 PRF 확장에서 받은 32바이트 비밀로 같은 로그인 정보를 한 벌 더 잠근다 */
export async function addPasskey(v: Vault, s: Session, credentialId: ArrayBuffer, prfSecret: ArrayBuffer): Promise<Vault> {
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const key = await prfKey(prfSecret, salt);
  return { ...v, passkey: { id: b64u(credentialId), salt: b64u(salt), ...(await seal(key, s, v.userId)) } };
}
async function prfKey(secret: ArrayBuffer, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('kkakkabatalk-unlock') }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt', 'encrypt']);
}
export async function openWithPasskey(v: Vault, prfSecret: ArrayBuffer): Promise<Session | null> {
  if (!v.passkey) return null;
  try {
    const key = await prfKey(prfSecret, unb64u(v.passkey.salt));
    return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(v.passkey.iv), additionalData: enc.encode(v.userId) }, key, unb64u(v.passkey.data)))) as Session;
  } catch { return null; }
}
/** 브라우저 패스키 요청 모양 (rpId = 톡 화면 도메인). PRF가 없는 폰이면 PIN만 쓴다 */
export const PRF_INPUT = enc.encode('kkakkabatalk-unlock-v1');
export function passkeyCreateOptions(rpId: string, userId: string, name: string): CredentialCreationOptions {
  return { publicKey: { rp: { id: rpId, name: '까까바톡' }, user: { id: enc.encode(userId), name, displayName: name },
    challenge: crypto.getRandomValues(new Uint8Array(32)), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, timeout: 60_000,
    extensions: { prf: { eval: { first: PRF_INPUT } } } as AuthenticationExtensionsClientInputs } };
}
export function passkeyGetOptions(rpId: string, credentialId: string): CredentialRequestOptions {
  return { publicKey: { rpId, challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id: unb64u(credentialId) }],
    userVerification: 'required', timeout: 60_000, extensions: { prf: { eval: { first: PRF_INPUT } } } as AuthenticationExtensionsClientInputs } };
}
/** 응답에서 PRF 비밀 꺼내기 (없으면 null) */
export const prfOf = (cred: PublicKeyCredential | null) =>
  ((cred?.getClientExtensionResults() as { prf?: { results?: { first?: ArrayBuffer } } } | undefined)?.prf?.results?.first) ?? null;

/* ── 3) QR로 PC 로그인 ── */
export const LOGIN_QR_PREFIX = 'kkbtalk-login:v1:';
export const QR_TTL_MS = 120_000;
const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;
/** PC: 일회용 열쇠와 QR 글자 만들기 */
export async function qrOffer() {
  const kp = await crypto.subtle.generateKey(ECDH, false, ['deriveKey', 'deriveBits']);
  const pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
  const rid = b64u(crypto.getRandomValues(new Uint8Array(16)));
  return { rid, privateKey: kp.privateKey, qr: `${LOGIN_QR_PREFIX}${rid}:${pub}` };
}
export function readQr(text: string) {
  if (!text.startsWith(LOGIN_QR_PREFIX)) return null;
  const [rid, pub] = text.slice(LOGIN_QR_PREFIX.length).split(':');
  return rid && pub && /^[A-Za-z0-9_-]{22}$/.test(rid) && /^[A-Za-z0-9_-]{87}$/.test(pub) ? { rid, pub } : null;
}
type QrBox = { pub: string; iv: string; data: string };
async function shared(priv: CryptoKey, pubRaw: Uint8Array<ArrayBuffer>, rid: string) {
  const pub = await crypto.subtle.importKey('raw', pubRaw, ECDH, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
  const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey', 'deriveBits']);
  const more = async (info: string, n: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(rid), info: enc.encode(info) }, base, n));
  const key = await crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(rid), info: enc.encode('kkbtalk-qr-key') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const chk = await more('kkbtalk-qr-check', 16);
  return { key, check: String(((chk[0]! << 8) | chk[1]!) % 100).padStart(2, '0'), next: b64u(await more('kkbtalk-qr-next', 128)) };
}
async function unbox(key: CryptoKey, rid: string, box: QrBox): Promise<unknown> {
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(box.iv), additionalData: enc.encode(rid) }, key, unb64u(box.data))));
}
/**
 * 휴대폰: QR을 읽고 먼저 인사(hello)만 보낸다. 이때는 로그인 토큰이 없다.
 * PC 화면에 뜬 숫자(check)를 사람이 휴대폰에 넣어 맞은 뒤에만 seal로 토큰을 잠가 next 칸에 넣는다.
 */
export async function qrPhone(qrText: string) {
  const q = readQr(qrText);
  if (!q) throw kitError('invalid', 'QR이 맞지 않아요');
  const kp = await crypto.subtle.generateKey(ECDH, true, ['deriveKey', 'deriveBits']);
  const { key, check, next } = await shared(kp.privateKey, unb64u(q.pub), q.rid), pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
  const pack = async (rid: string, v: object): Promise<QrBox> => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { pub, iv: b64u(iv), data: b64u(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(rid) }, key, enc.encode(JSON.stringify(v)))) };
  };
  return { rid: q.rid, next, check, hello: await pack(q.rid, { hello: 'kkbtalk-qr-v2' }), seal: (token: string, userId: string) => pack(next, { token, userId }) };
}
/** PC: 인사를 열어 보여 줄 숫자와, 토큰이 올 칸을 얻는다 */
export async function qrPc(rid: string, privateKey: CryptoKey, hello: QrBox) {
  const { key, check, next } = await shared(privateKey, unb64u(hello.pub), rid);
  await unbox(key, rid, hello); // 이 PC 열쇠로 잠근 것이 아니면 여기서 실패한다
  return { check, next, open: async (box: QrBox) => await unbox(key, next, box) as { token: string; userId: string } };
}
/** 휴대폰에서 로그인 토큰 받기: POST /_matrix/client/v1/login/get_token (서버 login_via_existing_session 켜야 함) */
export const GET_TOKEN_PATH = '/_matrix/client/v1/login/get_token';

/* ── 4) 이메일 로그인·가입 (Synapse에 이메일(3pid)이 연결된 계정) ── */
export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;
export function emailLogin(email: string, password: string, deviceName = '까까바톡') {
  const address = email.trim().toLowerCase();
  if (!EMAIL_RE.test(address)) throw kitError('invalid', '이메일 주소가 맞지 않아요');
  if (!password) throw kitError('required', '비밀번호를 넣어 주세요');
  return { type: 'm.login.password', identifier: { type: 'm.id.thirdparty', medium: 'email', address }, password, initial_device_display_name: deviceName.slice(0, 60) };
}
/** 가입·비밀번호 찾기 메일 요청: POST /_matrix/client/v3/register/email/requestToken 또는 /account/password/email/requestToken */
export function emailTokenRequest(email: string, attempt = 1) {
  const address = email.trim().toLowerCase();
  if (!EMAIL_RE.test(address)) throw kitError('invalid', '이메일 주소가 맞지 않아요');
  const secret = b64u(crypto.getRandomValues(new Uint8Array(24)));
  return { client_secret: secret, email: address, send_attempt: attempt };
}

/* ── 5) 별명 (전체 별명 = Matrix 표시 이름, 방별 별명 = 그 방 멤버 표시 이름) ── */
const IMPERSONATE = /(관리자|운영자|운영진|까까바|kkakkaba|admin|official|공식|고객센터|매니저)/i;
/** 별명 다듬기: 2~20자, 줄바꿈·보이지 않는 글자 제거, 운영자처럼 보이는 이름 금지 */
export function cleanNick(raw: string): string {
  const n = raw.normalize('NFKC').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  if ([...n].length < 2 || [...n].length > 20 || IMPERSONATE.test(n.replace(/\s/g, ''))) throw kitError('nickRule', '별명은 2~20자, 운영자처럼 보이는 이름은 안 돼요');
  return n;
}
/** 전체 별명: PUT /_matrix/client/v3/profile/{userId}/displayname */
export const displayNameBody = (raw: string) => ({ displayname: cleanNick(raw) });
/** 방별 별명(오픈채팅): 내 m.room.member 상태를 그대로 두고 displayname만 바꾼다. 같은 방에서 겹치면 안 됨 */
export function roomNickContent<T extends Record<string, unknown>>(myMember: T, raw: string, others: readonly string[]): T & { membership: 'join'; displayname: string } {
  const nick = cleanNick(raw);
  const key = (s: string) => s.normalize('NFKC').replace(/\s/g, '').toLowerCase();
  if (others.some((o) => key(o) === key(nick))) throw kitError('nickTaken', '이 방에서 이미 쓰는 별명이에요');
  return { ...myMember, membership: 'join' as const, displayname: nick };
}
