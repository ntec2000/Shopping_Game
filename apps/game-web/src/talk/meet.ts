/** 만날 약속 잡기: 날짜와 장소를 보내고, 상대가 좋다고 하면 두 사람의 달력에 들어가고 알림이 울린다 */
import { h, locale, raw, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { ROOM_EVENT } from './app/calendar.ts';
import { SAFE_TIPS } from './app/market.ts';
import { kitError } from './kit/errors.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { canMeet, MEET, meetState, newMeet, readMeet, staleMeets, type Meet, type MeetState } from './meet-data.ts';
import { actBtn, txnId } from './session.ts';

const two = (n: number) => String(n).padStart(2, '0');
const forInput = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; };
const when = (ms: number) => new Date(ms).toLocaleString(locale(), { month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' });
const say = (c: MatrixClient, r: Room, body: string, more = {}) => c.event(r.id, 'm.room.message', { msgtype: 'm.notice', body, ...more }, txnId());

async function put(c: MatrixClient, r: Room, id: string, v: object | null) {
  if (v) for (const old of staleMeets(r, c.session.userId, Date.now())) await c.setShared(r, ROOM_EVENT, old, null);
  await c.setShared(r, ROOM_EVENT, id, v);
}
/** first: 물건 이름이나 바꾸려는 약속의 내용, before: 보내기 직전에 할 일(앞 약속 거절), trade: 중고 거래면 안전 안내를 보인다 */
export function openMeet(c: MatrixClient, r: Room, { first = {}, before, trade, after }: { first?: Partial<Meet>; before?: () => Promise<unknown>; trade?: boolean; after?: () => void } = {}) {
  if (!canMeet(c, r)) throw kitError('invalid', '약속은 비밀 대화가 아닌 1:1 대화에서 잡을 수 있어요.');
  const title = h('input', { class: 'inp', maxlength: 60, value: first.title ?? '', required: true }), at = h('input', { class: 'inp', type: 'datetime-local', min: forInput(Date.now()), value: forInput(first.start ?? new Date().setHours(24 + new Date().getHours() + 1, 0, 0, 0)) });
  const place = h('input', { class: 'inp', maxlength: 80, value: first.place ?? '', placeholder: '예: 지하철역 2번 출구', required: true });
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '약속 잡기'), h('label', { class: 'field' }, '무슨 약속인가요?', title), h('label', { class: 'field' }, '언제', at), h('label', { class: 'field' }, '어디서', place),
    h('p', { class: 'muted' }, '상대가 좋다고 하면 두 사람의 달력에 들어가요. 까까바톡이 열려 있으면 1시간 전과 10분 전에 알려 줘요.'),
    trade ? h('ul', {}, ...SAFE_TIPS.map((t) => h('li', {}, t))) : null,
    actBtn('약속 보내기', 'btn--block', async () => {
      const x = newMeet({ id: txnId(), title: title.value, start: new Date(at.value).getTime(), place: place.value }, Date.now());
      await put(c, r, x.id, { ...x, kind: 'meetup', remind: [60, 10], meet: true });
      try { await say(c, r, `🗓️ ${x.title}\n${when(x.start)}\n${x.place}`, { [MEET]: x }); } catch (e) { await put(c, r, x.id, null).catch(() => {}); throw e; } // 보내지 못한 약속은 남기지 않는다
      m.close(); await before?.(); after?.();
    })), { label: '약속 잡기' });
}

const LABEL: Record<MeetState, string> = { wait: '답을 기다리고 있어요', yes: '약속을 정했어요', no: '이 약속은 하지 않기로 했어요', gone: '취소된 약속이에요', past: '지난 약속이에요' };
export function meetCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const x = readMeet(m); if (!x) return null;
  const me = c.session.userId, mine = m.sender === me, now = () => meetState(r, x, m.sender, Date.now()), st = now();
  const still = (...ok: MeetState[]) => { if (!ok.includes(now())) throw kitError('expired', '이미 바뀐 약속이에요. 대화에서 다시 확인해 주세요.'); };
  const answer = (meet: 'yes' | 'no') => put(c, r, x.id, { meet, start: x.start, place: x.place });
  const call = (label: string) => actBtn(label, 'btn--ghost btn--sm', async () => {
    still('wait', 'yes'); if (!confirm(tr('이 약속을 취소할까요? 상대에게도 알려요.'))) return;
    await (mine ? put(c, r, x.id, null) : answer('no')); await say(c, r, `❌ ${x.title} · 약속을 취소했어요`); toast('약속을 취소했어요.');
  });
  const open = canMeet(c, r) && (st === 'wait' || st === 'yes');
  return h('section', { class: 'room-plus-card meet-card', 'data-s': st }, h('b', {}, raw(x.title)), h('p', {}, raw(when(x.start))), h('p', {}, raw(x.place)), h('small', {}, LABEL[st]),
    open ? h('div', { class: 'meet-card__b' }, ...(mine || st === 'yes' ? [st === 'yes' ? h('a', { class: 'btn btn--ghost btn--sm', href: '#/calendar' }, '달력에서 보기') : null, call('약속 취소')] : [
      actBtn('좋아요', 'btn--sm', async () => { still('wait'); await answer('yes'); await say(c, r, `✅ ${x.title} · ${when(x.start)}에 만나요`); }),
      actBtn('다른 때로 바꾸기', 'btn--ghost btn--sm', async () => openMeet(c, r, { first: x, before: () => answer('no') })),
      actBtn('어려워요', 'btn--ghost btn--sm', async () => { still('wait'); await answer('no'); await say(c, r, `🙏 ${x.title} · 이 약속은 어려워요`); })])) : null);
}
