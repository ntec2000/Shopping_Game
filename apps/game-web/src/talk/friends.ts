/** 친구·차단 목록 읽고 쓰기 (내 계정 설정) */
import { addFriend, block, FRIENDS, isUserId, type FriendsData } from './kit/contacts.ts';
import { others, roomTitle, type MatrixClient, type Room } from './matrix.ts';

const IGNORED = 'm.ignored_user_list';
export const friendsOf = (c: MatrixClient): FriendsData => {
  const v = c.account.get(FRIENDS) as { friends?: unknown; gone?: unknown; skip?: unknown } | undefined, f = v?.friends;
  const gone = Object.fromEntries(Object.entries(v?.gone && typeof v.gone === 'object' ? v.gone : {}).filter(([id, t]) => isUserId(id) && typeof t === 'number'));
  return { friends: f && typeof f === 'object' ? f as FriendsData['friends'] : {}, gone, skip: Array.isArray(v?.skip) ? v.skip.filter((x): x is string => typeof x === 'string' && isUserId(x)) : [] };
};
export const blockedOf = (c: MatrixClient) => Object.keys((c.account.get(IGNORED)?.ignored_users as object | undefined) ?? {});
/** 내가 저장한 이름. 친구가 아니거나 정하지 않았으면 빈 글 */
export const savedName = (c: MatrixClient, id: string) => friendsOf(c).friends[id]?.name || '';
export const saveFriends = (c: MatrixClient, d: FriendsData) => c.setAccount(FRIENDS, d as unknown as Record<string, unknown>);
/** name: 같은 방이 없어 이름을 모르는 회원(추천 친구)은 추천에 보인 이름을 친구 목록 이름으로 둔다. 없으면 아이디 앞부분이 보인다 */
export const befriend = async (c: MatrixClient, id: string, name?: string) => {
  if (friendsOf(c).friends[id]) return; const d = addFriend(friendsOf(c), id, Date.now());
  if (name && name !== '까까바톡 회원') d.friends[id] = { ...d.friends[id]!, name: name.slice(0, 40) };
  await saveFriends(c, d);
  // 같은 친구를 지웠다 다시 더해도 한 번만 받도록 친구 아이디는 해시로만 보낸다
  if (typeof document === 'object') void crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)).then((d) => import('../ui/earn.ts').then((e) => e.earn('friend', [...new Uint8Array(d)].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('')))).then(() => import('./talk-points.ts')).then((t) => t.evt('friend', id)).catch(() => {});
};
export const setBlocked = (c: MatrixClient, id: string, on: boolean) => c.setAccount(IGNORED, block(c.account.get(IGNORED) as Parameters<typeof block>[0], id, on));
/** 방 이름. 이름 없는 1:1 방은 내가 저장한 친구 이름으로 */
export const titleFor = (c: MatrixClient, r: Room) => { const o = others(r, c.session.userId), mine = !r.title && o.length === 1 ? savedName(c, o[0]!) : ''; return mine || roomTitle(r, c.session.userId); };
