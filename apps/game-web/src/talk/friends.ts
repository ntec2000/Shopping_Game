/** 친구·차단 목록 읽고 쓰기 (내 계정 설정) */
import { addFriend, block, FRIENDS, type FriendsData } from './kit/contacts.ts';
import type { MatrixClient } from './matrix.ts';

const IGNORED = 'm.ignored_user_list';
export const friendsOf = (c: MatrixClient): FriendsData => {
  const f = (c.account.get(FRIENDS) as { friends?: unknown } | undefined)?.friends;
  return { friends: f && typeof f === 'object' ? f as FriendsData['friends'] : {} };
};
export const blockedOf = (c: MatrixClient) => Object.keys((c.account.get(IGNORED)?.ignored_users as object | undefined) ?? {});
export const saveFriends = (c: MatrixClient, d: FriendsData) => c.setAccount(FRIENDS, d as unknown as Record<string, unknown>);
export const befriend = async (c: MatrixClient, id: string) => { if (!friendsOf(c).friends[id]) await saveFriends(c, addFriend(friendsOf(c), id, Date.now())); };
export const setBlocked = (c: MatrixClient, id: string, on: boolean) => c.setAccount(IGNORED, block(c.account.get(IGNORED) as Parameters<typeof block>[0], id, on));
