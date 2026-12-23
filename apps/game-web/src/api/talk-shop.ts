import type { Session } from '../talk/matrix.ts';
import { ApiFailure } from './types.ts';

/** 로그인하지 않아도 보이는 쇼핑 정보 (서버 App::handle의 공개 경로와 같게) */
export const isPublicRead = (method: string, path: string) =>
  method === 'GET' && /^\/v1\/(features|company|ads|ads\/points-info|stores|news|events|feed\/live|ctx\/catalog)(\?|$)/.test(path);

/** 톡 서버에서 쇼핑 서버로 가는 길이 아직 없는지 (쇼핑 API가 아닌 웹 서버가 404로 답함) */
export const shopGate = { closed: false };

let here: Session | null = null;
/** 저장소가 막힌 브라우저에서도 이 탭이 열려 있는 동안은 쇼핑을 쓸 수 있게 */
export const rememberTalk = (s: Session) => { here = s; };
/** 이 탭에 로그인한 톡 계정 (talk/session.ts가 저장) */
export function savedTalkSession(): Session | null {
  try { const s = JSON.parse(sessionStorage.getItem('kkb-talk') ?? localStorage.getItem('kkb-talk') ?? 'null'); if (typeof s?.userId === 'string' && typeof s?.token === 'string' && s.token) return s; } catch { /* 저장소를 쓸 수 없는 환경 */ }
  return here;
}

/** 동시에 여러 요청이 401을 받아도 같은 톡 로그인은 한 번만 연결한다. 실패는 기억하지 않는다 */
export function shareLink(connect: (s: Session) => Promise<void>): (s: Session) => Promise<void> {
  const going = new Map<string, Promise<void>>();
  return (s) => {
    let p = going.get(s.token);
    if (!p) { p = connect(s).finally(() => going.delete(s.token)); going.set(s.token, p); }
    return p;
  };
}

/** 톡 로그인 증명(짧은 수명)을 쇼핑 서버에 보내 쇼핑 쿠키를 받는다. 톡 비밀번호·접속 토큰은 보내지 않는다 */
export async function connectShop(base: string, s: Session): Promise<void> {
  const { MatrixClient } = await import('../talk/matrix.ts');
  const proof = await new MatrixClient(s).openId();
  const res = await fetch(`${base}/v1/auth/matrix`, { method: 'POST', redirect: 'error', credentials: 'same-origin', cache: 'no-store',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ accessToken: proof.access_token }) });
  const j = await res.json().catch(() => ({})) as { matrixUserId?: string; code?: string; message?: string };
  // 비밀번호가 바뀐 직후 1시간 쉬는 안내는 그대로 보인다
  if (j.code === 'TALK_PASSWORD_CHANGED') throw new ApiFailure({ code: j.code, message: j.message ?? '톡 비밀번호가 바뀌었어요. 한 시간 뒤 톡에서 다시 로그인해 주세요', status: 401 });
  if (!res.ok || j.matrixUserId !== s.userId) throw new Error('shop link failed');
}

/** 톡에서 나가면 쇼핑 쿠키도 지운다. 실패해도 서버가 아이디를 확인하므로 다음 사람이 이전 포인트를 쓸 수는 없다 */
export function leaveShop(): void {
  here = null;
  if (import.meta.env.VITE_API_MODE !== 'http') return;
  void fetch(`${import.meta.env.VITE_API_BASE.replace(/\/$/, '')}/v1/auth/logout`, { method: 'POST', credentials: 'same-origin', cache: 'no-store' }).catch(() => {});
}

/** 톡에서 다른 기기를 모두 로그아웃하거나 비밀번호를 바꾸면 다른 기기의 쇼핑 로그인도 끊는다. 이 기기는 다음 쇼핑 요청 때 톡 로그인으로 저절로 다시 붙는다 */
/** 끊은 것을 쇼핑 서버가 확인해 줬을 때만 true. 이 기기가 쇼핑에 이어져 있지 않으면 톡 로그인으로 먼저 이은 뒤 끊는다 */
/** true 끊음, false 확인 못 함, 'quiet' 비밀번호를 바꾼 뒤 한 시간이라 쇼핑 로그인이 이미 모두 막혀 있음 */
export async function dropShopOthers(s: Session): Promise<boolean | 'quiet'> {
  if (import.meta.env.VITE_API_MODE !== 'http' || shopGate.closed) return true; // 쇼핑 서버가 없으면 끊을 쿠키도 없다
  const base = import.meta.env.VITE_API_BASE.replace(/\/$/, '');
  const cut = async () => { const r = await fetch(`${base}/v1/auth/logout`, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', 'X-Matrix-User': s.userId }, body: '{"all":true}' }); /* 이 휴대폰에 남은 다른 톡 계정의 쇼핑 쿠키를 끊지 않게 */ return r.status === 409 ? null : r.ok && (await r.json()).cut === true; };
  try { const first = await cut(); if (first !== null) return first; await connectShop(base, s); return (await cut()) === true; } catch (e) { return e instanceof ApiFailure && e.code === 'TALK_PASSWORD_CHANGED' ? 'quiet' : false; }
}
