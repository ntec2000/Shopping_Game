/** 여행 계획: 렌터카, 숙소, 맛집의 날짜와 예상 금액을 정리해 친구와 나누고, 가게 톡으로 견적을 받는다 */
import '../club.css';
import '../shops.css';
import { CAL, ROOM_EVENT, upsert, type CalEvent } from '../talk/app/calendar.ts';
import { clean } from '../talk/app/shop.ts';
import { costOf, newTrip, readTrips, spanOf, TRIP, TRIPS, type Trip, type TripKind } from '../talk/app/trip.ts';
import { kitError } from '../talk/kit/errors.ts';
import { isChat, roomTitle, type MatrixClient } from '../talk/matrix.ts';
import { talkPage, txnId } from '../talk/session.ts';
import { forInput, numOf, whenText, wish } from '../talk/shop-order.ts';
import { fmtWon, h, raw, set, toast, tr } from '../ui/dom.ts';
import { action, confirmAction, dialog, link } from './club.ts';

const row = (k: string, el: HTMLElement) => h('label', { class: 'field sh-field' }, k, el);
const span = (t: Trip) => t.kind === 'car' ? `${spanOf(t)}일 동안` : t.kind === 'stay' ? `${spanOf(t)}박` : '';
const titleOf = (t: Trip) => [t.place, tr(TRIP[t.kind]), t.name].filter(Boolean).join(' · ').slice(0, 60);
export function travelPage() {
  const box = h('div', { class: 'club sh' }); let sig = '';
  const all = (c: MatrixClient) => readTrips(c.account.get(TRIPS)).sort((a, b) => a.start - b.start), save = (c: MatrixClient, items: Trip[]) => c.setAccount(TRIPS, { items });
  const form = (c: MatrixClient, kind: TripKind, old?: Trip) => {
    const soon = old?.start ?? new Date().setHours(34, 0, 0, 0), time = (ms: number) => h('input', { class: 'inp', type: 'datetime-local', min: forInput(Date.now()), value: forInput(ms) });
    const place = h('input', { class: 'inp', maxlength: 40, value: old?.place ?? '' }), name = h('input', { class: 'inp', maxlength: 40, value: old?.name ?? '' }), start = time(soon), end = time(old?.end ?? soon + 86_400_000), num = (v: number) => h('input', { class: 'inp', inputmode: 'numeric', maxlength: 10, value: String(v) }), people = num(old?.people ?? 2), price = num(old?.price ?? 0), memo = h('input', { class: 'inp', maxlength: 200, value: old?.memo ?? '' }), sum = h('b', {});
    const read = (): Trip => ({ id: old?.id ?? txnId(), kind, place: place.value, name: name.value, start: new Date(start.value).getTime(), end: new Date(end.value).getTime(), people: numOf(people), price: numOf(price), memo: memo.value });
    const draw = () => { const n = costOf(read()); sum.textContent = n > 0 && Number.isFinite(n) ? fmtWon(n) : '-'; }; for (const i of [start, end, people, price]) i.oninput = draw; draw();
    dialog(`${tr(TRIP[kind])} ${tr('계획')}`, [row('어디로 가나요?', place), row(kind === 'car' ? '차 이름 (선택)' : kind === 'stay' ? '숙소 이름 (선택)' : '가게 이름 (선택)', name), row(kind === 'car' ? '빌리는 때' : kind === 'stay' ? '들어가는 때' : '먹는 때', start), ...(kind === 'food' ? [] : [row(kind === 'car' ? '돌려주는 때' : '나가는 때', end)]),
      row('인원', people), row(kind === 'car' ? '하루 요금 (원)' : kind === 'stay' ? '하룻밤 요금 (원)' : '한 사람 금액 (원)', price), row('메모 (선택)', memo), h('p', {}, h('span', {}, '예상 금액'), ' ', sum), h('p', { class: 'muted' }, '계획만 적는 곳이에요. 예약이나 결제는 되지 않아요.')], async () => {
      const t = newTrip(read(), Date.now()), rest = all(c).filter((x) => x.id !== t.id); if (rest.length >= 50) throw kitError('limit', '계획은 50개까지예요. 지난 것을 지워 주세요.'); await save(c, [...rest, t]); toast('계획을 저장했어요.');
    });
  };
  const share = (c: MatrixClient, t: Trip) => {
    const rooms = [...c.rooms.values()].filter((r) => isChat(r) && !r.invite && !r.encrypted); if (!rooms.length) throw kitError('invalid', '나눌 대화방이 아직 없어요.');
    const to = h('select', { class: 'inp' }, ...rooms.map((r) => h('option', { value: r.id }, raw(roomTitle(r, c.session.userId)))));
    dialog('친구와 나누기', [h('p', {}, raw(titleOf(t))), row('대화방', to), h('p', { class: 'muted' }, '대화방 사람들의 달력에도 함께 들어가요.')], async () => {
      const r = c.rooms.get(to.value); if (!r) throw kitError('wait', '잠시 뒤에 다시 시도해 주세요.'); const title = clean(titleOf(t), 60), id = txnId();
      await c.setShared(r, ROOM_EVENT, id, { title, start: t.start, kind: 'meetup', remind: [1440, 60] });
      try { await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `🧳 ${title}\n${whenText(t.start)}${t.kind === 'food' ? '' : ` ~ ${whenText(t.end)}`}\n${t.people}${tr('명')}${t.price ? ` · ${tr('예상 금액')} ${fmtWon(costOf(t))}` : ''}${t.memo ? `\n${clean(t.memo, 200)}` : ''}` }, txnId()); } catch (e) { await c.setShared(r, ROOM_EVENT, id, null).catch(() => {}); throw e; }
      toast('친구와 나눴어요.');
    });
  };
  const ask = (t: Trip) => { wish.v = { cat: t.kind === 'food' ? 'food' : t.kind, title: titleOf(t), area: t.place, start: t.start, body: [`${t.people}${tr('명')}`, t.kind === 'food' ? '' : `${whenText(t.start)} ~ ${whenText(t.end)}`, t.memo].filter(Boolean).join('\n') }; location.hash = '#/shops'; };
  const card = (c: MatrixClient, t: Trip) => h('li', { class: 'sh-deal' }, h('div', { class: 'sh-deal__h' }, h('b', {}, TRIP[t.kind]), h('span', {}, raw(whenText(t.start)))), h('b', {}, raw([t.place, t.name].filter(Boolean).join(' · '))), h('p', {}, span(t), span(t) ? ' · ' : '', `${t.people}명`, t.price ? h('b', {}, ' ', fmtWon(costOf(t))) : null), t.memo ? h('p', {}, raw(t.memo)) : null,
    t.start > Date.now() ? action('가게에 견적 요청', async () => ask(t), '') : null,
    h('div', { class: 'sh-faq' }, action('친구와 나누기', async () => share(c, t), 'btn--ghost btn--sm'), action('내 달력에 넣기', async () => { const e: CalEvent = { id: `trip-${t.id}`, kind: 'personal', title: titleOf(t), start: t.start, end: t.kind === 'food' ? undefined : t.end, place: t.place, remind: [1440, 60] }, was = c.account.get(CAL)?.events; await c.setAccount(CAL, { events: upsert(Array.isArray(was) ? was as CalEvent[] : [], e) }); toast('달력에 넣었어요.'); }, 'btn--ghost btn--sm'),
      action('고치기', async () => form(c, t.kind, t), 'btn--ghost btn--sm'), action('지우기', async () => confirmAction('이 계획을 지울까요?', async () => save(c, all(c).filter((x) => x.id !== t.id))), 'btn--ghost btn--sm')));
  return talkPage('여행 계획', (c) => {
    const list = all(c), s = JSON.stringify(list); if (s !== sig || !box.firstChild) { sig = s; const total = list.filter((t) => t.start > Date.now()).reduce((a, t) => a + costOf(t), 0);
      set(box, h('div', { class: 'sh-top sh-top--3' }, ...(Object.keys(TRIP) as TripKind[]).map((k) => action(TRIP[k], async () => form(c, k), ''))), total ? h('p', {}, h('span', {}, '앞으로의 예상 금액'), ' ', h('b', {}, fmtWon(total))) : null,
        list.length ? h('ul', { class: 'sh-deals' }, ...list.map((t) => card(c, t))) : h('p', { class: 'empty' }, '아직 계획이 없어요. 렌터카, 숙소, 맛집 가운데 하나를 눌러 시작해 보세요.'), link('견적·예약 보기', '#/bookings')); }
    return [box];
  });
}
