import type { MatrixClient, Room } from './matrix.ts';
import { twins } from './matrix.ts';
import { folderTag, folders, markUnread } from './kit/roomlist.ts';
import { HIDDEN, toggleHidden, visibleRooms } from './kit/world2.ts';

const record = (x: unknown): Record<string, unknown> => x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {};
export function hiddenRooms(c: MatrixClient): string[] {
  const ids = record(c.account.get(HIDDEN)).rooms;
  return Array.isArray(ids) ? [...new Set(ids.filter((x): x is string => typeof x === 'string' && x.startsWith('!') && x.length <= 255))].slice(0, 50) : [];
}
export function roomHidden(c: MatrixClient, r: Room) {
  const group = twins(c.rooms, r, c.session.userId).map((x) => ({ roomId: x.id }));
  return visibleRooms(group, hiddenRooms(c), false).length !== group.length;
}
export function roomTags(r: Room): Record<string, { order?: number }> {
  const tags = record(r.mine.get('m.tag')?.tags);
  return Object.fromEntries(Object.entries(tags).filter(([k, v]) => k.length <= 255 && v && typeof v === 'object' && !Array.isArray(v)) as [string, { order?: number }][]);
}
export const markedUnread = (r: Room) => r.mine.get('m.marked_unread')?.unread === true;
export function roomFolders(rooms: readonly Room[]) {
  return folders(rooms.map((r) => ({ roomId: r.id, name: '', lastTs: 0, unread: 0, tags: roomTags(r) }))).filter((x) => x.length > 0 && x.length <= 20);
}
export async function putFolder(c: MatrixClient, rooms: readonly Room[], name: string, on = true) {
  const { tag } = folderTag(name);
  for (const r of rooms) if (!r.encrypted && !r.invite) await c.setTag(r.id, tag, on);
}
export async function putUnread(c: MatrixClient, rooms: readonly Room[], on: boolean) {
  const e = markUnread(on);
  for (const r of rooms) if (!r.encrypted && !r.invite) await c.setAccount(e.type, e.content, r.id);
}
export async function putHidden(c: MatrixClient, r: Room, on: boolean) {
  if (r.encrypted || r.invite) return;
  let ids = hiddenRooms(c);
  const group = twins(c.rooms, r, c.session.userId);
  for (const x of group) if (ids.includes(x.id) !== on) ids = toggleHidden(ids, x.id);
  await c.setAccount(HIDDEN, { ...record(c.account.get(HIDDEN)), rooms: ids });
}
