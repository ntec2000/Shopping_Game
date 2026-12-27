/**
 * 친구 목록. 전화번호를 쓰지 않고 아이디·QR로 친구를 더한다.
 * - 친구·즐겨찾기·숨김: 내 계정 데이터 com.kkakkabatalk.friends (나만 보임)
 * - 차단: Matrix m.ignored_user_list (서버가 그 사람 메시지·초대를 나에게 보내지 않음)
 * - 상태 메시지: Matrix presence status_msg (60자)
 */
import { kitError } from './errors.ts';
export const FRIENDS = 'com.kkakkabatalk.friends';
export interface FriendsData { friends: Record<string, { fav?: boolean; hidden?: boolean; added: number; name?: string }>; /** 지운 친구와 지운 때(다시 추가 칸) */ gone?: Record<string, number>; /** 추천에서 숨긴 사람 */ skip?: string[] }
const UID = /^@[a-z0-9._=\-/+]{1,255}:[a-z0-9.-]+(:\d+)?$/;

export const isUserId = (s: string) => UID.test(s);
export function addFriend(d: FriendsData | undefined, id: string, now: number): FriendsData {
  if (!isUserId(id)) throw kitError('invalid', '친구 아이디가 올바르지 않아요');
  const f = { ...(d?.friends ?? {}) };
  if (!f[id]) { if (Object.keys(f).length >= 5000) throw kitError('limit', '친구는 5,000명까지예요', { n: 5000 }); f[id] = { added: now }; }
  const gone = { ...d?.gone }; delete gone[id];
  return { ...d, friends: f, gone };
}
export function setFlag(d: FriendsData, id: string, flag: 'fav' | 'hidden', on: boolean): FriendsData {
  if (!d.friends[id]) throw kitError('notFriend', '친구가 아니에요');
  return { ...d, friends: { ...d.friends, [id]: { ...d.friends[id], [flag]: on || undefined } } };
}
export const removeFriend = (d: FriendsData, id: string, now = Date.now()): FriendsData => {
  const f = { ...d.friends }; if (!f[id]) return d; delete f[id];
  const gone = Object.fromEntries(Object.entries({ ...d.gone, [id]: now }).sort((a, b) => b[1] - a[1]).slice(0, 200)); // 오래된 것부터 버린다
  return { ...d, friends: f, gone };
};
/** 추천에서 숨기기. 최근 500명까지 기억한다 */
export const skipSuggest = (d: FriendsData, id: string): FriendsData => ({ ...d, skip: [...(d.skip ?? []).filter((x) => x !== id), id].slice(-500) });
/** 내가 정한 친구 이름 (카톡 "이름 변경") */
export function rename(d: FriendsData, id: string, name: string): FriendsData {
  if (!d.friends[id]) throw kitError('notFriend', '친구가 아니에요');
  return { ...d, friends: { ...d.friends, [id]: { ...d.friends[id], name: name.trim().slice(0, 20) || undefined } } };
}

export interface FriendRow { id: string; name: string; fav: boolean; status?: string }
/** 친구 목록 화면: 즐겨찾기 먼저, 가나다순, 숨김·차단 빼고, 검색 */
export function friendList(d: FriendsData | undefined, names: ReadonlyMap<string, string>, blocked: readonly string[], q = '', status?: ReadonlyMap<string, string>): FriendRow[] {
  const query = q.replace(/\s+/g, '').toLowerCase();
  return Object.entries(d?.friends ?? {}).filter(([id, f]) => !f.hidden && !blocked.includes(id))
    .map(([id, f]) => ({ id, name: f.name ?? names.get(id) ?? id.slice(1).split(':')[0]!, fav: !!f.fav, status: status?.get(id) }))
    .filter((r) => !query || r.name.replace(/\s+/g, '').toLowerCase().includes(query) || r.id.includes(query))
    .sort((a, b) => Number(b.fav) - Number(a.fav) || a.name.localeCompare(b.name, 'ko'));
}

/** 차단 목록 바꾸기 (m.ignored_user_list 내용) */
export function block(cur: { ignored_users?: Record<string, object> } | undefined, id: string, on: boolean) {
  const u = { ...(cur?.ignored_users ?? {}) };
  if (on) { if (!isUserId(id)) throw kitError('invalid', '아이디가 올바르지 않아요'); u[id] = {}; } else delete u[id];
  return { ignored_users: u };
}

/** QR 친구 추가: 우리 앱 주소 + 아이디. 읽을 때 주소·모양을 확인한다 */
export const QR_PREFIX = 'https://kkakkaba.com/talk/add#';
export const friendQr = (me: string) => QR_PREFIX + encodeURIComponent(me);
export function readFriendQr(text: string): string | null {
  if (!text.startsWith(QR_PREFIX)) return null;
  try { const id = decodeURIComponent(text.slice(QR_PREFIX.length)); return isUserId(id) ? id : null; } catch { return null; }
}

/** 상태 메시지 (presence PUT 내용) */
export function statusContent(text: string, presence: 'online' | 'unavailable' = 'online') {
  return { presence, status_msg: text.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) };
}
