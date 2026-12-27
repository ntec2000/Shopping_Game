/** 모임 일정: 반복, 정원과 대기, 알림, QR 출석, 참석자 대화방 */
import { h, raw, set, toast, locale } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { qrImg } from '../ui/qr.ts';
import { roomHref, txnId } from '../talk/session.ts';
import { sharedOf, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { mayState } from '../talk/world-wire.ts';
import { KitError } from '../talk/kit/errors.ts';
import { expand, ROOM_EVENT, validate } from '../talk/app/calendar.ts';
import { attendCode, attendOk, MEETUP, rsvpContent } from '../talk/app/together2.ts';
import { rsvpWithWaitlist } from '../talk/app/community2.ts';
import { CLUB, readClub } from '../talk/app/club3.ts';
import { clubLink } from './club-info.ts';
import { attendeeRoom } from './post-tools.ts';
import { who } from './post-card.ts';
import { action, confirmAction, dialog, events, field, power, record, roomId, safeText, str } from './club.ts';

const ATTEND = 'com.kkakkabatalk.attendance', ATTEND_CODE = 'com.kkakkabatalk.attendcode';
const REPEAT = { none: ['반복 안 함', 1, 'weekly', 1], w1: ['매주, 모두 6번', 6, 'weekly', 1], w2: ['2주마다, 모두 6번', 6, 'weekly', 2], m1: ['매달, 모두 6번', 6, 'monthly', 1] } as const;
const REMIND = [['', '알림 없음'], ['30', '30분 전'], ['60', '1시간 전'], ['1440', '하루 전'], ['60,1440', '하루 전과 1시간 전']] as const;
export interface Plan { room: Room; id: string; by: string; title: string; place: string; start: number; end: number; cap: number; chat: string; v: Record<string, unknown> }
export function plansOf(boards: readonly Room[], now = Date.now()): Plan[] {
  return boards.flatMap((room) => sharedOf(room, ROOM_EVENT).map((e) => ({ room, e, v: record(e.content) }))).filter(({ v }) => str(v.title, 60) && typeof v.start === 'number' && v.start > 0 && v.start < 8e15)
    .map(({ room, e, v }) => ({ room, id: e.state_key, by: e.sender, title: str(v.title, 60), place: str(v.place, 80), start: v.start as number, end: typeof v.end === 'number' ? v.end : v.start as number, cap: Number.isInteger(v.cap) && (v.cap as number) > 0 ? v.cap as number : 0, chat: roomId(str(v.chat, 401)) ? str(v.chat, 401) : '', v }))
    .filter((p) => p.end > now - 3_600_000).sort((a, b) => a.start - b.start);
}
export const attendance = (p: Plan) => new Set(events(p.room).filter((e) => e.type === ATTEND && !e.redacted && e.sender === p.by && record(e.content[ATTEND]).id === p.id).map((e) => str(record(e.content[ATTEND]).member, 401)));
export const canPlan = (boards: readonly Room[], me: string) => boards.find((b) => mayState(b, me, ROOM_EVENT));

export function makePlan(c: MatrixClient, space: Room, boards: readonly Room[]) {
  const me = c.session.userId, room = canPlan(boards, me); if (!room) throw new KitError('ownerOnly', '일정은 운영진이 만들 수 있어요.');
  const spots = readClub(stateOf(space, CLUB)).spots, t = field('일정 이름', 60), start = h('input', { type: 'datetime-local', 'aria-label': '시작' }), end = h('input', { type: 'datetime-local', 'aria-label': '끝' }), place = field('장소', 80), cap = h('input', { type: 'number', min: 1, max: 500, 'aria-label': '정원 (비우면 제한 없음)', placeholder: '정원 (비우면 제한 없음)' });
  const repeat = h('select', { 'aria-label': '반복' }, ...Object.entries(REPEAT).map(([k, [label]]) => h('option', { value: k }, label))), remind = h('select', { 'aria-label': '알림' }, ...REMIND.map(([k, label]) => h('option', { value: k }, label))); remind.value = '60,1440';
  start.onchange = () => { const a = Date.parse(start.value); if (Number.isFinite(a) && !end.value) end.value = new Date(a + 2 * 3_600_000 - new Date(a).getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
  const near = spots.length ? h('div', { class: 'pc-pills' }, ...spots.map((s) => h('button', { type: 'button', onclick: () => { place.value = s; } }, raw(s)))) : null;
  dialog('일정 만들기', [t, h('label', {}, '시작', start), h('label', {}, '끝', end), place, ...(near ? [near] : []), cap, h('label', {}, '반복', repeat), h('label', {}, '알림', remind), h('p', {}, '알림은 앱이 열려 있을 때 울려요.')], async () => {
    const a = Date.parse(start.value), b = Date.parse(end.value), n = cap.value ? Number(cap.value) : 0;
    if (!Number.isFinite(a) || !Number.isFinite(b)) throw new KitError('required', '시작과 끝 시각을 넣어 주세요.');
    if (!Number.isInteger(n) || n < 0 || n > 500) throw new KitError('invalid', '정원은 1명부터 500명까지예요.');
    const [, count, freq, interval] = REPEAT[repeat.value as keyof typeof REPEAT] ?? REPEAT.none;
    const e = validate({ id: txnId(), title: safeText(room, me, t.value), start: a, end: b, place: place.value ? safeText(room, me, place.value) : undefined, kind: 'meetup', roomId: room.id, remind: remind.value.split(',').filter(Boolean).map(Number) });
    // 회차마다 따로 참석을 받도록 일정 하나씩 올린다
    for (const o of expand([{ ...e, repeat: { freq, interval, count } }], a, a + 400 * 86_400_000)) await c.setShared(room, ROOM_EVENT, `${e.id}-${o.start}`, { ...e, id: `${e.id}-${o.start}`, start: o.start, end: o.end, ...(n ? { cap: n } : {}) });
  });
}
export function planCard(c: MatrixClient, space: Room, p: Plan): HTMLElement {
  const me = c.session.userId, cap = p.cap || Infinity, s = rsvpWithWaitlist(events(p.room), p.id, cap, MEETUP), at = new Date(p.start), wait = s.waiting.indexOf(me), on = wait >= 0 || s.going.includes(me), host = p.by === me, now = Date.now();
  const came = attendance(p), open = now >= p.start - 30 * 60_000 && now <= p.end, chat = p.chat ? c.rooms.get(p.chat) : undefined;
  return h('article', { class: 'bd-plan' }, h('time', { datetime: at.toISOString() }, h('small', {}, at.toLocaleDateString(locale(), { month: 'short' })), h('b', {}, String(at.getDate()))),
    h('div', {}, h('h3', {}, raw(p.title)), h('small', {}, raw([at.toLocaleString(locale(), { weekday: 'short', hour: 'numeric', minute: '2-digit' }), p.place].filter(Boolean).join(' · '))),
      h('p', {}, cap === Infinity ? `참석 ${s.going.length}명` : `참석 ${s.going.length}/${cap}명`, s.waiting.length ? ` · 대기 ${s.waiting.length}명` : '', came.size ? ` · 출석 ${came.size}명` : ''), wait >= 0 ? h('p', {}, `대기 ${wait + 1}번이에요. 자리가 나면 바로 참석으로 바뀌어요.`) : null,
      h('div', { class: 'club-row' }, action(on ? '참석 취소' : s.full ? '대기하기' : '참석하기', async () => { await c.event(p.room.id, 'm.room.message', rsvpContent(p.id, on ? 'no' : 'yes'), txnId()); }),
        action('참석자', async () => { const list = [...s.going, ...s.waiting]; openModal(h('div', { class: 'sheet club' }, h('h2', {}, '참석자'), h('ul', { class: 'bd-members' }, ...(list.length ? list.map((u) => h('li', {}, who(p.room, u, came.has(u) ? '출석했어요' : s.waiting.includes(u) ? '대기' : null))) : [h('li', {}, '아직 없어요.')]))), { label: '참석자' }); }),
        chat && on ? chat.invite ? action('참석자 대화방 들어가기', async () => { await c.join(chat.id); location.hash = roomHref(chat.id); }) : h('a', { class: 'btn btn--ghost', href: roomHref(chat.id) }, '참석자 대화방') : null,
        open && host ? action('출석 받기', async () => { takeAttendance(c, space, p); }) : open && on && !came.has(me) ? action('출석하기', async () => {
          const code = field('모임장이 보여 주는 숫자 4자리', 4); code.inputMode = 'numeric'; dialog('출석하기', [code], async () => { await sendCode(c, p, code.value.trim()); });
        }) : null,
        host && s.going.some((u) => u !== me) ? action(p.chat ? '새 참석자 초대하기' : '참석자 대화방 만들기', async () => { const { at: _, ...v } = p.v; await c.setShared(p.room, ROOM_EVENT, p.id, { ...v, chat: await attendeeRoom(c, p.chat, p.title, s.going) }); toast('참석하는 사람을 초대했어요.'); }) : null,
        host || power(p.room, me) >= 50 ? action('지우기', async () => confirmAction('이 일정을 지울까요?', async () => { await c.setShared(p.room, ROOM_EVENT, p.id, null, p.by); })) : null)));
}
export async function sendCode(c: MatrixClient, p: Plan, code: string) {
  if (!/^\d{4}$/.test(code)) throw new KitError('invalid', '숫자 4자리를 넣어 주세요.');
  if (p.by === c.session.userId) throw new KitError('invalid', '모임장은 출석 받기 화면에서 확인해 주세요.');
  await c.event(p.room.id, ATTEND_CODE, { [ATTEND_CODE]: { id: p.id, code } }, txnId()); toast('숫자를 보냈어요. 맞으면 곧 출석으로 바뀌어요.');
}
/** 모임장 화면이 열려 있는 동안만 숫자를 확인한다. 숫자를 만드는 열쇠는 이 화면 밖으로 나가지 않는다 */
function takeAttendance(c: MatrixClient, space: Room, p: Plan) {
  const secret = crypto.randomUUID(), opened = Date.now(), code = h('strong', { class: 'pt-code' }), qr = h('div'), list = h('ul', { class: 'bd-members' }), sent = new Set<string>(); let shown = '', drawn = '';
  const mark = async (user: string) => { if (sent.has(user)) return; sent.add(user); try { await c.event(p.room.id, ATTEND, { [ATTEND]: { id: p.id, member: user, at: Date.now() } }, txnId()); } catch { sent.delete(user); } };
  const show = () => {
    const now = Date.now(), x = attendCode(p.id, secret, now), came = attendance(p);
    if (x !== shown) { shown = x; code.textContent = x; set(qr, qrImg(`${clubLink(space.id)}/att.${x}.${encodeURIComponent(p.id)}`, '출석 QR 코드', 200)); }
    for (const e of events(p.room)) { const v = record(e.content[ATTEND_CODE]); if (e.type === ATTEND_CODE && !e.redacted && e.origin_server_ts >= opened - 5000 && v.id === p.id && !came.has(e.sender) && p.room.members[e.sender]?.membership === 'join' && attendOk(p.id, secret, str(v.code, 4), p.start, p.end, e.origin_server_ts)) void mark(e.sender); }
    const s = rsvpWithWaitlist(events(p.room), p.id, p.cap || Infinity, MEETUP), all = [...new Set([...s.going, ...came])], key = all.map((u) => `${u}${came.has(u)}`).join(); if (key === drawn) return; drawn = key;
    set(list, ...all.map((u) => h('li', {}, who(p.room, u, came.has(u) ? '출석했어요' : '아직이에요'), came.has(u) ? null : action('출석으로 표시', async () => { await mark(u); }))));
  };
  const timer = setInterval(show, 1000); show();
  openModal(h('div', { class: 'sheet club' }, h('h2', {}, '출석 받기'), h('p', {}, '휴대폰 카메라로 QR을 찍거나 숫자를 넣으면 출석돼요. 이 화면을 열어 두세요.'), qr, code, list), { label: '출석 받기', onClose: () => clearInterval(timer) });
}
