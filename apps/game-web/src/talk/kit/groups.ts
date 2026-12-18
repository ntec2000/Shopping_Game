/**
 * 단체톡방 (카톡 단체방·오픈채팅). Matrix 방 만들기 요청과 권한(방장·부방장) 계산.
 * - 방장 100, 부방장 50, 일반 0. 내보내기·차단·남의 메시지 삭제·방 설정은 부방장 이상.
 * - 오픈채팅은 링크(별칭)로 누구나 들어오되, 지난 대화는 들어온 뒤 것만 보이고 손님 계정은 막는다.
 */
import { kitError } from './errors.ts';
export const OWNER = 100, MANAGER = 50, MEMBER = 0;
export const MAX_INVITE = 300;

export interface GroupOpts { name: string; topic?: string; invite?: readonly string[]; open?: boolean; alias?: string; me: string; managers?: readonly string[] }

export function groupRoom(o: GroupOpts) {
  const name = o.name.trim().slice(0, 50);
  if (!name) throw kitError('required', '방 이름을 넣어 주세요');
  const invite = [...new Set(o.invite ?? [])].filter((u) => /^@[^:\s]+:[^\s]+$/.test(u) && u !== o.me);
  if (invite.length > MAX_INVITE) throw kitError('limit', `한 번에 ${MAX_INVITE}명까지 초대할 수 있어요`, { n: MAX_INVITE });
  if (o.open && !/^[a-z0-9._-]{3,40}$/.test(o.alias ?? '')) throw kitError('address', '오픈채팅 주소는 영문 소문자·숫자 3~40자예요');
  const users: Record<string, number> = { [o.me]: OWNER };
  for (const m of o.managers ?? []) if (invite.includes(m)) users[m] = MANAGER;
  return {
    preset: o.open ? 'public_chat' : 'private_chat', name, topic: o.topic?.slice(0, 200), visibility: o.open ? 'public' : 'private',
    ...(o.open ? { room_alias_name: o.alias } : {}), invite: o.open ? [] : invite, is_direct: false,
    initial_state: [
      { type: 'm.room.history_visibility', state_key: '', content: { history_visibility: o.open ? 'joined' : 'shared' } },
      { type: 'm.room.guest_access', state_key: '', content: { guest_access: 'forbidden' } },
    ],
    power_level_content_override: powerLevels(users),
  };
}

export function powerLevels(users: Record<string, number>) {
  return { users, users_default: MEMBER, events_default: MEMBER, state_default: MANAGER, invite: MEMBER, kick: MANAGER, ban: MANAGER, redact: MANAGER,
    events: { 'm.room.name': MANAGER, 'm.room.topic': MANAGER, 'm.room.avatar': MANAGER, 'm.room.pinned_events': MANAGER, 'm.room.power_levels': OWNER,
      'm.room.encryption': OWNER, 'm.room.retention': MANAGER, 'm.room.tombstone': OWNER, 'm.room.server_acl': OWNER } };
}

export type Role = 'owner' | 'manager' | 'member';
export const roleOf = (pl: number): Role => pl >= OWNER ? 'owner' : pl >= MANAGER ? 'manager' : 'member';
export const ROLE_NAME: Record<Role, string> = { owner: '방장', manager: '부방장', member: '' };

export type Action = 'kick' | 'ban' | 'redactOthers' | 'settings' | 'promote' | 'pin';
/** 내가 그 사람에게 할 수 있나 (Matrix 규칙: 나보다 낮은 사람에게만, 권한 수준 이상일 때) */
export function can(action: Action, me: number, target = 0, need = MANAGER): boolean {
  if (action === 'promote') return me >= OWNER && target < me;
  if (action === 'kick' || action === 'ban') return me >= need && target < me;
  return me >= need;
}

/** 방장 넘기기: 새 방장 100, 나는 부방장으로 (한 번에 power_levels를 바꾼다) */
export function handOver(current: { users?: Record<string, number> }, me: string, to: string) {
  const users = { ...(current.users ?? {}) };
  if ((users[me] ?? 0) < OWNER) throw kitError('ownerOnly', '방장만 넘길 수 있어요');
  users[to] = OWNER; users[me] = MANAGER;
  return { ...current, users };
}
