/**
 * 최근 쓴 메뉴를 기기에 저장 (로그인과 무관, 주소만 저장).
 * 첫 화면 묶음을 가볍게 두려고 메뉴 목록(catalog.ts)을 불러오지 않는다. 메뉴에 없는 주소는 읽을 때 거른다.
 */
const KEY = 'kkb-recent-menu';

/** 맨 앞에 넣고 같은 건 빼고 최대 max개 */
export const pushRecent = (list: string[], href: string, max = 12) => [href, ...list.filter((x) => x !== href)].slice(0, max);

export function readRecent(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
}
export function noteRecent(hash: string) {
  const href = hash.startsWith('#/play?tab=') ? hash.split('&')[0]! : hash.split('?')[0]!;
  if (!/^#\/[\w/?=-]{1,40}$/.test(href) || href === '#/menu') return;
  try { localStorage.setItem(KEY, JSON.stringify(pushRecent(readRecent(), href))); } catch { /* 저장소 없음: 무시 */ }
}
