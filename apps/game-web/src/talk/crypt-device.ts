/**
 * 비밀 대화 열쇠를 가진 이 브라우저의 기기 번호. 탭을 닫았다 다시 로그인해도 같은 기기로 들어가야 그 사이 온 비밀 글을 열 수 있다.
 * mark는 로그인할 때마다 바뀐다: 새 탭에서 다시 로그인해 밀려난 옛 탭이 열쇠를 지우지 않게.
 */
const KEY = 'kkb-e2ee';
export interface Kept { user: string; id: string; mark: string }
export function keptDevice(): Kept | null {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Kept | null; return v && typeof v.user === 'string' && typeof v.id === 'string' && typeof v.mark === 'string' ? v : null; } catch { return null; }
}
export function keepDevice(user: string, id: string) { try { localStorage.setItem(KEY, JSON.stringify({ user, id, mark: crypto.randomUUID() })); } catch { /* 저장소가 막힌 브라우저는 다음에 새 기기로 들어온다 */ } }
export function forgetDevice() { try { localStorage.removeItem(KEY); } catch { /* 저장소를 쓸 수 없는 환경 */ } }
export const storeOf = (user: string, device: string) => `kkb-e2ee:${user}:${device}`;
/** 로그아웃한 기기의 열쇠를 지운다 */
export const dropStore = (user: string, device: string) => { for (const x of ['matrix-sdk-crypto', 'matrix-sdk-crypto-meta']) indexedDB.deleteDatabase(`${storeOf(user, device)}::${x}`); };
/** 로그인에 함께 보낼 기기 번호. name을 주면 같은 사람일 때만 */
export function deviceFor(name?: string): string | undefined {
  const k = keptDevice(), local = (x: string) => x.trim().toLowerCase().replace(/^@/, '').split(':')[0];
  return k && (name === undefined || local(k.user) === local(name)) ? k.id : undefined;
}
