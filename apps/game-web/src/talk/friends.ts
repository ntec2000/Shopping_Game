/** 친구·차단 목록 읽고 쓰기 (내 계정 설정) */
import { addFriend, block, FRIENDS, type FriendsData } from './kit/contacts.ts';
import { others, roomTitle, type MatrixClient, type Room } from './matrix.ts';

const IGNORED = 'm.ignored_user_list';
export const friendsOf = (c: MatrixClient): FriendsData => {
  const f = (c.account.get(FRIENDS) as { friends?: unknown } | undefined)?.friends;
  return { friends: f && typeof f === 'object' ? f as FriendsData['friends'] : {} };
};
export const blockedOf = (c: MatrixClient) => Object.keys((c.account.get(IGNORED)?.ignored_users as object | undefined) ?? {});
/** 내가 저장한 이름. 친구가 아니거나 정하지 않았으면 빈 글 */
export const savedName = (c: MatrixClient, id: string) => friendsOf(c).friends[id]?.name || '';
export const saveFriends = (c: MatrixClient, d: FriendsData) => c.setAccount(FRIENDS, d as unknown as Record<string, unknown>);
export const befriend = async (c: MatrixClient, id: string) => { if (!friendsOf(c).friends[id]) await saveFriends(c, addFriend(friendsOf(c), id, Date.now())); };
export const setBlocked = (c: MatrixClient, id: string, on: boolean) => c.setAccount(IGNORED, block(c.account.get(IGNORED) as Parameters<typeof block>[0], id, on));
/** 방 이름. 이름 없는 1:1 방은 내가 저장한 친구 이름으로 */
export const titleFor = (c: MatrixClient, r: Room) => { const o = others(r, c.session.userId), mine = !r.title && o.length === 1 ? savedName(c, o[0]!) : ''; return mine || roomTitle(r, c.session.userId); };
