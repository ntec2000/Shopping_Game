/**
 * 패스키 로그인과 내 패스키 관리 (talk-api/passkey-api.php). 서버 스위치가 꺼져 있으면 '업데이트 중이에요'.
 * 서명 확인과 Synapse 로그인은 모두 서버가 한다. 화면은 브라우저의 패스키 창만 열고 결과를 넘긴다.
 */
import { h, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { MatrixClient, Session } from './matrix.ts';

const API = '/talk-api/passkey-api.php';
const enc = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0));
export const passkeyReady = () => typeof window.PublicKeyCredential === 'function' && !!navigator.credentials;

export interface PasskeyItem { id: string; name: string; created: number; usableAt: number | null; lastUsed: number | null; synced: boolean; alert: number | null }

async function call<T>(body: Record<string, unknown>, token?: string): Promise<T> {
  const r = await fetch(API, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  if (r.status === 404 || r.status === 503) throw new Error('업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.');
  const v = await r.json().catch(() => ({})) as T & { message?: unknown };
  if (!r.ok) throw new Error(typeof v.message === 'string' ? v.message : '잠시 후 다시 시도해 주세요.');
  return v;
}

/** 이 기기의 패스키로 로그인. 성공하면 서버가 만든 세션(JWT는 받지 않는다) */
export async function passkeyLogin(): Promise<Session> {
  const o = await call<{ publicKey: PublicKeyCredentialRequestOptions & { challenge: string } }>({ do: 'login-options' });
  const cred = await navigator.credentials.get({ publicKey: { ...o.publicKey, challenge: dec(o.publicKey.challenge) } }).catch(() => null) as PublicKeyCredential | null;
  if (!cred) throw new Error('패스키 로그인을 취소했어요.');
  const a = cred.response as AuthenticatorAssertionResponse;
  const v = await call<{ user_id?: unknown; access_token?: unknown; device_id?: unknown }>({ do: 'login', id: enc(cred.rawId), clientDataJSON: enc(a.clientDataJSON), authenticatorData: enc(a.authenticatorData), signature: enc(a.signature), ...(a.userHandle ? { userHandle: enc(a.userHandle) } : {}) });
  if (typeof v.user_id !== 'string' || typeof v.access_token !== 'string') throw new Error('잠시 후 다시 시도해 주세요.');
  return { userId: v.user_id, token: v.access_token, ...(typeof v.device_id === 'string' ? { deviceId: v.device_id } : {}) };
}

const day = (t: number) => new Date(t * 1000).toLocaleDateString();
const pwInput = () => h('input', { class: 'inp', type: 'password', autocomplete: 'current-password', maxlength: 200, 'aria-label': '지금 비밀번호', placeholder: '지금 비밀번호' }) as HTMLInputElement;

/** 보안 점검 화면의 '패스키' 묶음: 목록, 추가(비밀번호 다시 확인), 지우기 */
export function passkeySection(c: MatrixClient): HTMLElement {
  const box = h('div', { class: 'gd-passkeys' });
  const tok = c.session.token;
  const draw = (items: PasskeyItem[], note?: string) => set(box, h('h3', {}, '패스키'),
    h('p', { class: 'muted' }, '비밀번호 대신 이 기기의 지문·얼굴·화면 잠금으로 로그인해요. 새로 등록한 패스키는 24시간 뒤부터 쓸 수 있어요.'),
    note ? h('p', { class: 'talk-care', role: 'status' }, note) : null,
    items.length ? h('ul', { class: 'gd-devices' }, ...items.map((x) => h('li', {}, h('b', {}, x.name), h('small', {},
      `등록 ${day(x.created)}`, x.usableAt === null ? ' · 꺼짐(복제 의심)' : x.usableAt * 1000 > Date.now() ? ` · ${day(x.usableAt)}부터 사용` : '', x.lastUsed ? ` · 마지막 사용 ${day(x.lastUsed)}` : '', x.alert ? ' · 확인 필요' : ''),
      h('button', { type: 'button', class: 'btn sm', onclick: async () => { try { draw((await call<{ items: PasskeyItem[] }>({ do: 'delete', id: x.id }, tok)).items); toast('패스키를 지웠어요.'); } catch (e) { toast((e as Error).message, 'err'); } } }, '지우기')))) : h('p', { class: 'muted' }, '등록한 패스키가 없어요.'),
    passkeyReady() ? h('button', { type: 'button', class: 'btn', onclick: () => add() }, '패스키 추가') : h('p', { class: 'muted' }, '이 브라우저는 패스키를 쓸 수 없어요.'));
  const add = () => {
    const pw = pwInput();
    const go = h('button', { type: 'button', class: 'btn primary' }, '확인하고 등록');
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '패스키 추가'), h('p', {}, '본인 확인을 위해 지금 비밀번호를 넣어 주세요. 간편 로그인만 쓰면 먼저 아이디·비밀번호를 정해 주세요.'), pw, go), { label: '패스키 추가' });
    go.addEventListener('click', async () => {
      go.setAttribute('aria-busy', 'true');
      try {
        const o = await call<{ publicKey: PublicKeyCredentialCreationOptions & { challenge: string; user: { id: string }; excludeCredentials?: { id: string }[] } }>({ do: 'reg-options', password: pw.value }, tok);
        pw.value = '';
        const p = o.publicKey;
        const cred = await navigator.credentials.create({ publicKey: { ...p, challenge: dec(p.challenge), user: { ...p.user, id: dec(p.user.id) }, excludeCredentials: ((p.excludeCredentials ?? []) as unknown as { id: string; type: 'public-key' }[]).map((x) => ({ ...x, id: dec(x.id) })) } as PublicKeyCredentialCreationOptions }).catch(() => null) as PublicKeyCredential | null;
        if (!cred) throw new Error('패스키 등록을 취소했어요.');
        const a = cred.response as AuthenticatorAttestationResponse;
        const r = await call<{ items: PasskeyItem[]; notice: string; at: number }>({ do: 'register', name: /iPhone|iPad/.test(navigator.userAgent) ? '아이폰' : /Android/.test(navigator.userAgent) ? '안드로이드' : '이 컴퓨터', clientDataJSON: enc(a.clientDataJSON), attestationObject: enc(a.attestationObject) }, tok);
        try { localStorage.setItem(seenKey(c), String(r.at)); } catch { /* 이 기기에도 한 번 더 알릴 뿐 */ }
        m.close(); draw(r.items, r.notice);
      } catch (e) { toast((e as Error).message, 'err'); } finally { go.removeAttribute('aria-busy'); pw.value = ''; }
    });
  };
  void call<{ items: PasskeyItem[] }>({ do: 'list' }, tok).then((r) => draw(r.items), () => set(box));
  return box;
}

const seenKey = (c: MatrixClient) => `kkb-pk-seen:${c.session.userId}`;
/** 서버 목록에서 이 기기가 아직 못 본 새 패스키(이틀 안)를 (30일 안) 찾아 알린다. 꺼져 있거나 못 읽으면 조용히 다음에 다시 본다 */
export async function checkNewPasskeys(c: MatrixClient) {
  if (!passkeyReady()) return;
  const items = await call<{ items: PasskeyItem[] }>({ do: 'list' }, c.session.token).then((r) => r.items, () => null);
  if (!items) return;
  const seen = Math.max(Number(localStorage.getItem(seenKey(c)) ?? 0), Date.now() / 1000 - 30 * 86_400), fresh = items.filter((x) => x.created > seen).sort((a, b) => b.created - a.created);
  if (!fresh.length) return;
  localStorage.setItem(seenKey(c), String(fresh[0].created));
  newPasskeyNotice(fresh[0].name, fresh[0].created);
}

/** 다른 기기에서 새 패스키를 등록했을 때 이 기기에 알린다 */
export function newPasskeyNotice(name: string, at: number) {
  const go = h('a', { class: 'btn primary', href: '#/security' }, '보안 점검 열기');
  const m = openModal(h('div', { class: 'sheet talk-ask', role: 'alertdialog' }, h('h2', {}, '새 패스키가 등록됐어요'), h('p', {}, `${name} · ${new Date(at * 1000).toLocaleString()}`), h('p', {}, '내가 등록하지 않았다면 바로 보안 점검에서 지우고 비밀번호를 바꿔 주세요. 새 패스키는 24시간 뒤부터 쓸 수 있어요.'), go), { label: '새 패스키 알림' });
  go.addEventListener('click', () => m.close());
}

/** 탈퇴 직전: 이 회원의 패스키를 모두 지운다 */
export const forgetAll = (c: MatrixClient) => call({ do: 'after-change', keep: [] }, c.session.token);

/** 비밀번호를 바꾸거나 모든 기기에서 로그아웃한 뒤: 기본은 모두 지우고, 회원이 고른 것만 남긴다 */
export async function afterChange(c: MatrixClient): Promise<void> {
  const tok = c.session.token;
  let items: PasskeyItem[];
  try { items = (await call<{ items: PasskeyItem[] }>({ do: 'list' }, tok)).items; } catch (e) {
    if ((e as Error).message.startsWith('업데이트 중')) return; // 패스키가 꺼져 있으면 남은 것도 없다
    // 못 읽은 채 끝내면 훔친 사람의 패스키가 남을 수 있어 다시 하게 한다
    const again = h('button', { type: 'button', class: 'btn primary' }, '다시 시도');
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '패스키를 정리하지 못했어요'), h('p', {}, '안전하게 하려면 패스키를 정리해야 해요. 다시 시도해 주세요. 계속 안 되면 보안 점검에서 패스키를 직접 지워 주세요.'), again), { label: '패스키 정리 실패' });
    again.addEventListener('click', () => { m.close(); void afterChange(c); });
    return;
  }
  if (!items.length) return;
  const boxes = items.map((x) => ({ x, cb: h('input', { type: 'checkbox' }) as HTMLInputElement }));
  const done = h('button', { type: 'button', class: 'btn primary' }, '고른 것만 남기기');
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '패스키 정리'), h('p', {}, '안전하게 하려고 패스키를 모두 지워요. 내 것이 확실한 것만 골라 남길 수 있어요.'),
    ...boxes.map(({ x, cb }) => h('label', { class: 'talk-keep' }, cb, `${x.name} (등록 ${day(x.created)})`)), done), { label: '패스키 정리' });
  done.addEventListener('click', async () => {
    try { await call({ do: 'after-change', keep: boxes.filter((b) => b.cb.checked).map((b) => b.x.id) }, tok); m.close(); toast('패스키를 정리했어요.'); } catch (e) { toast((e as Error).message, 'err'); }
  });
}
