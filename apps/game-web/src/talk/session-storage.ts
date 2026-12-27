import { PIN_KEY, type Session } from './matrix.ts';

const KEY = 'kkb-talk', KEEP = 'kkb-keep';
/** 저장소가 차단되면 현재 탭의 메모리 세션으로만 동작한다. */
export function saveTalkSession(storage: () => Storage, session: Session): boolean {
  try { storage().setItem(KEY, JSON.stringify(session)); return true; }
  catch { try { storage().removeItem(KEY); } catch { /* 차단된 저장소 */ } return false; }
}

export function loadTalkSession(storage: () => Storage): Session | null {
  try {
    const value = JSON.parse(storage().getItem(KEY) ?? 'null') as Session | null;
    return value?.token && value.userId ? value : null;
  } catch { try { storage().removeItem(KEY); } catch { /* 차단된 저장소 */ } return null; }
}

/** 로그인 유지: 앱을 닫아도 로그인해 둔다. 처음에는 켜져 있다 */
export const keepOn = () => { try { return localStorage.getItem(KEEP) !== '0'; } catch { return false; } };
export const setKeep = (on: boolean) => { try { localStorage.setItem(KEEP, on ? '1' : '0'); } catch { /* 저장소를 쓸 수 없는 환경 */ } };
/** PIN을 켠 사람은 앱을 닫으면 잠겨야 하므로 탭에만 둔다(잠긴 로그인은 PIN 쪽에 따로 있다) */
export function putSession(s: Session): boolean {
  const keep = keepOn() && !localStorage.getItem(PIN_KEY), ok = saveTalkSession(() => keep ? localStorage : sessionStorage, s);
  try { (keep ? sessionStorage : localStorage).removeItem(KEY); } catch { /* 저장소를 쓸 수 없는 환경 */ }
  return ok;
}
export const savedSession = () => loadTalkSession(() => sessionStorage) ?? loadTalkSession(() => localStorage);
/** 다른 탭이 그 사이 새로 로그인했으면 그 로그인은 남긴다 */
export function dropSession(token: string) {
  for (const store of [() => sessionStorage, () => localStorage]) if (loadTalkSession(store)?.token === token) store().removeItem(KEY);
}
/** 다른 탭에서 로그아웃하거나 다른 사람이 로그인하면 이 탭도 새로 연다 */
export const watchSession = (token: () => string | undefined) => addEventListener('storage', (e) => {
  const now = token(); if (now && (e.key === KEY || e.key === null) && savedSession()?.token !== now) location.reload();
});
