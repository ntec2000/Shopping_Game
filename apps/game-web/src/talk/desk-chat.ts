/**
 * 상담 톡: 회원이 까까바톡 운영자와 여는 1:1 방. 별도 상담 프로그램 없이 톡 방 하나를 쓰고, 글은 다른 데 모으거나 복사하지 않는다.
 * 누가 운영자인지는 서버(app-info.php)가 알려 준 상담 계정으로만 정한다. 방 이름이나 표시만으로는 운영자로 보이지 않는다.
 */
import { tr } from '../ui/dom.ts';
import { deskInfo, type Support } from './desk.ts';
import { DM, KIND, kindOf, ROOM, stateOf, type MatrixClient, type Room } from './matrix.ts';

export const DESKCHAT = 'com.kkakkabatalk.deskchat', DAY = 86_400_000;
export const isDeskChat = (r: Room) => kindOf(r) === 'deskchat';
/** 상담은 회원이 연다. 방을 만든 사람이 회원이다 */
export const asker = (r: Room) => r.state.get('m.room.create|')?.sender ?? '';

export type DeskSeen = 'ok' | 'off' | 'fake' | 'check';
/** support: undefined 아직 모름, null 상담 톡을 열지 않음 */
export function deskSeen(r: Room, me: string, support: Support | null | undefined): DeskSeen {
  const live = Object.keys(r.members).filter((u) => /^(join|invite)$/.test(r.members[u]!.membership)), who = asker(r);
  if (live.length > 2 || !who) return 'fake'; // 셋째 사람이 들어온 방은 상담으로 보이지 않는다
  if (support === undefined) return 'check';
  if (support && who !== support.user && live.includes(who) && live.includes(support.user)) return 'ok';
  return who === me ? 'off' : 'fake'; // 내가 연 방은 상담 계정이 바뀌었거나 닫힌 것이고, 남이 연 방은 운영자인 척하는 것이다
}
export type DeskState = 'new' | 'wait' | 'said' | 'done';
/** 마지막 글을 회원이 썼으면 답을 기다리는 상담. 끝낸 뒤 회원이 다시 쓰면 저절로 다시 열린다 */
export function deskState(r: Room): DeskState {
  const last = [...r.msgs].reverse().find((m) => !m.deleted); if (!last) return 'new';
  const end = r.state.get(`${DESKCHAT}|`); if (end?.content.done === true && end.origin_server_ts >= last.ts) return 'done';
  return last.sender === asker(r) ? 'wait' : 'said';
}
export const STATES: Record<DeskState, string> = { new: '아직 글이 없어요', wait: '답을 기다려요', said: '답했어요', done: '끝난 상담' };

let known: Support | null | undefined;
/** 상담 계정. 아직 모르면 물어보고, 알게 되거나 바뀌면 again()으로 다시 그린다 */
export function supportNow(again: () => void): Support | null | undefined {
  void deskInfo().then((d) => { if (!d.at) return; const old = JSON.stringify(known); known = d.support; if (JSON.stringify(known) !== old) again(); });
  return known;
}

/** 답할 상담이 먼저, 그 안에서는 오래 기다린 것이 먼저 */
export function deskRooms(c: Pick<MatrixClient, 'rooms' | 'session'>, support: Support | null | undefined): Room[] {
  const at = (r: Room) => r.msgs.at(-1)?.ts ?? 0, wait = (r: Room) => Number(deskState(r) === 'wait');
  return [...c.rooms.values()].filter((r) => !r.invite && isDeskChat(r) && deskSeen(r, c.session.userId, support) === 'ok').sort((a, b) => wait(b) - wait(a) || (wait(a) ? at(a) - at(b) : at(b) - at(a)));
}
const tried = new Set<string>();
/** 상담 계정으로 들어와 있으면 새 상담을 바로 받는다. 받지 못한 방은 목록에 '수락'으로 남는다 */
export function takeDesk(c: MatrixClient, support: Support | null | undefined) {
  if (support?.user !== c.session.userId) return;
  for (const r of c.rooms.values()) if (r.invite && isDeskChat(r) && !tried.has(r.id)) { tried.add(r.id); void c.join(r.id).catch(() => {}); }
}

/** 첫 글을 보내고 방 번호를 돌려준다. 열어 둔 상담 방이 있으면 거기에 이어 쓴다 */
export async function askDesk(c: MatrixClient, s: Support, body: string, txn: string): Promise<string> {
  const me = c.session.userId, keep = { max_lifetime: s.days * DAY };
  let id = [...c.rooms.values()].find((r) => !r.invite && isDeskChat(r) && asker(r) === me && deskSeen(r, me, s) === 'ok')?.id;
  if (id) { if (stateOf(c.rooms.get(id)!, 'm.room.retention').max_lifetime !== keep.max_lifetime) await c.setState(id, 'm.room.retention', keep); }
  else {
    id = (await c.call<{ room_id: string }>('POST', '/createRoom', { room_version: ROOM, preset: 'private_chat', name: '까까바톡 상담', invite: [s.user], creation_content: { [KIND]: 'deskchat' },
      initial_state: [{ type: 'm.room.retention', state_key: '', content: keep }], power_level_content_override: { events: { ...DM.events, [DESKCHAT]: 0 } } })).room_id;
    await c.seen(id); // 보내기가 실패해 다시 눌러도 방이 둘 생기지 않게
  }
  await c.event(id, 'm.room.message', { msgtype: 'm.text', body }, txn);
  return id;
}

/** 회원에게는 '까까바톡 상담', 운영자에게는 회원 이름 */
export const deskTitle = (r: Room, me: string) => { const who = asker(r); return who === me || !who ? tr('까까바톡 상담') : `${r.members[who]?.name ?? who} · ${tr('상담')}`; };
/** 방 위 작은 줄 */
export function deskLine(r: Room, me: string, s: Support | null | undefined): string {
  const v = deskSeen(r, me, s);
  if (v !== 'ok') return tr(v === 'check' ? '운영자 확인하는 중' : v === 'off' ? '지금은 이 방에서 상담하지 않아요' : '운영자 확인 안 됨: 운영자인 척하는 사람일 수 있어요');
  return tr(asker(r) === me ? '까까바톡 운영자' : STATES[deskState(r)]);
}
