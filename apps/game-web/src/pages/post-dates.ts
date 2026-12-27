/** 날짜 맞추기 표: 글쓴이가 날짜 여러 개를 올리면 회원이 날마다 돼요·애매해요·안 돼요를 고르고, 가장 많이 되는 날을 보여 준다 (세는 규칙은 club3.ts datesState) */
import '../survey.css';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { lucide } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { monthCal } from '../ui/when-pick.ts';
import { txnId } from '../talk/session.ts';
import type { MatrixClient, Room } from '../talk/matrix.ts';
import { mayState } from '../talk/world-wire.ts';
import { KitError } from '../talk/kit/errors.ts';
import type { TEvent } from '../talk/kit/event.ts';
import { ROOM_EVENT, validate } from '../talk/app/calendar.ts';
import { ARTICLE } from '../talk/app/blog.ts';
import { ANSWER, answer, datesState, MARKS, slotAt, SLOTS, type Mark, type Tool } from '../talk/app/club3.ts';
import { nameOf } from './post-card.ts';
import { action, dialog, field, record, safeText, str } from './club.ts';

const LABEL: Record<Mark, string> = { yes: '돼요', maybe: '애매해요', no: '안 돼요' };
const two = (n: number) => String(n).padStart(2, '0'), ymd = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const slotText = (s: string, short = false) => new Intl.DateTimeFormat(locale(), { month: short ? 'numeric' : 'long', day: 'numeric', weekday: 'short', ...(s.length > 10 ? { hour: 'numeric', minute: '2-digit' } : {}) }).format(slotAt(s));

/** 달력에서 날짜를 여러 개 누르고, 필요하면 날마다 시각을 더한다 */
export function datesPicker() {
  const picked = new Map<string, string[]>(), now = new Date(), far = new Date(+now + 365 * 86_400_000), count = () => [...picked.values()].reduce((s, t) => s + (t.length || 1), 0);
  const list = h('div', { class: 'dm-list' }), note = h('small', { role: 'status' });
  const full = () => { if (count() < SLOTS) return false; toast(tr('날짜와 시각은 모두 {0}개까지예요.').replace('{0}', String(SLOTS)), 'err'); return true; };
  const cal = monthCal(now, far, (d) => picked.has(ymd(d)), (d) => { const k = ymd(d); if (!picked.delete(k) && !full()) picked.set(k, []); cal.draw(); draw(); });
  const draw = () => {
    note.textContent = picked.size ? tr('{0}개 골랐어요').replace('{0}', String(count())) : tr('되는지 물어볼 날짜를 모두 눌러 주세요.');
    set(list, ...[...picked].sort(([a], [b]) => a < b ? -1 : 1).map(([day, times]) => h('div', { class: 'dm-row' }, h('b', {}, raw(slotText(day))),
      h('button', { type: 'button', class: 'su-add', onclick: () => { if (!times.length || !full()) { times.push(''); draw(); } } }, lucide('plus'), '시각'), h('button', { type: 'button', class: 'icon-btn', 'aria-label': '날짜 빼기', onclick: () => { picked.delete(day); cal.draw(); draw(); } }, lucide('x')),
      ...times.map((t, i) => h('input', { class: 'inp', type: 'time', 'aria-label': `${slotText(day)} ${tr('시각 (안 정해도 돼요)')}`, value: t, onchange: (e: Event) => { times[i] = (e.target as HTMLInputElement).value; } })))));
  }; draw();
  return { els: [cal.el, note, list], read: () => [...picked].flatMap(([day, times]) => { const set = [...new Set(times.filter(Boolean))]; return set.length ? set.map((t) => `${day}T${t}`) : [day]; }) };
}

export function datesBox(c: MatrixClient, r: Room, e: TEvent, evs: readonly TEvent[], t: Tool & { t: 'dates' }, closes: (closed: boolean) => HTMLElement | null): HTMLElement {
  const me = c.session.userId, id = e.event_id, now = Date.now(), s = datesState(evs, id, t, me, e.sender, now), n = s.people.length;
  const say = (v: Record<string, unknown>) => c.event(r.id, ANSWER, answer(id, v), txnId()), wide = (el: HTMLElement, x: number) => { el.style.width = `${n ? x / n * 100 : 0}%`; return el; };
  const ask = () => {
    const marks = t.slots.map((_, i) => s.mine?.[i] ?? ''), rows = t.slots.map((slot, i) => {
      const three = MARKS.map((m) => h('button', { type: 'button', 'aria-pressed': String(marks[i] === m), onclick: () => { marks[i] = marks[i] === m ? '' : m; three.forEach((b, k) => b.setAttribute('aria-pressed', String(marks[i] === MARKS[k]))); } }, LABEL[m]));
      return h('div', {}, h('b', {}, raw(slotText(slot))), h('div', { class: 'dm-three', role: 'group', 'aria-label': slotText(slot) }, ...three));
    });
    dialog('되는 날 고르기', [h('p', {}, '고른 답은 이름과 함께 게시판 회원에게 보여요.'), h('div', { class: 'dm-ask' }, ...rows)], async () => { if (!marks.some(Boolean)) throw new KitError('required', '날짜를 하나 이상 골라 주세요.'); await say({ marks }); toast('답을 보냈어요.'); }, '답 보내기');
  };
  const table = () => { openModal(h('div', { class: 'sheet club' }, h('h2', {}, '누가 언제 되나요'), n ? h('div', { class: 'dm-table', tabindex: 0, role: 'region', 'aria-label': '날짜별 답' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, '이름'), ...t.slots.map((x) => h('th', { scope: 'col', class: s.best.includes(x) ? 'is-best' : undefined }, raw(slotText(x, true)))))),
    h('tbody', {}, ...s.people.map((p) => h('tr', {}, h('th', { scope: 'row' }, raw(nameOf(r, p.user))), ...p.marks.map((m, i) => h('td', { class: s.best.includes(t.slots[i]!) ? 'is-best' : undefined }, m ? LABEL[m] : '-'))))),
    h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, '돼요'), ...s.rows.map((x) => h('td', { class: s.best.includes(x.slot) ? 'is-best' : undefined }, `${x.yes.length}명`)))))) : h('p', {}, '아직 없어요.')), { label: '누가 언제 되나요' }); };
  /** 글쓴이가 날을 정한다. 일정을 올릴 수 있는 사람이면 모임 일정에도 올린다 */
  const fix = () => {
    const pick = h('select', { 'aria-label': '정할 날' }, ...t.slots.map((x) => h('option', { value: x }, raw(slotText(x))))); pick.value = s.fixed || s.best[0] || t.slots[0]!;
    const may = mayState(r, me, ROOM_EVENT), add = h('input', { type: 'checkbox', checked: may }), name = field('일정 이름', 60), time = h('input', { class: 'inp', type: 'time', 'aria-label': '시작 시각', value: '19:00' }), place = field('장소', 80), more = h('div', { class: 'su-ends' }, name, time, place);
    name.value = str(record(e.content[ARTICLE]).title, 60); const show = () => { more.hidden = !add.checked; time.hidden = pick.value.length > 10; }; pick.onchange = show; add.onchange = show; show();
    dialog('날짜 정하기', [pick, ...(may ? [h('label', { class: 'su-must' }, add, '모임 일정에도 올리기'), more] : [])], async () => {
      const slot = pick.value;
      if (may && add.checked) { const start = +slotAt(slot.length > 10 ? slot : `${slot}T${time.value || '19:00'}`); if (start < Date.now()) throw new KitError('invalid', '지난 날은 일정으로 올릴 수 없어요.');
        await c.setShared(r, ROOM_EVENT, `dm-${id.replace(/[^\w-]/g, '')}`, { ...validate({ id: `dm-${id.replace(/[^\w-]/g, '')}`, title: safeText(r, me, name.value), start, end: start + 2 * 3_600_000, place: place.value.trim() ? safeText(r, me, place.value) : undefined, kind: 'meetup', roomId: r.id, remind: [60, 1440] }) }); }
      await say({ fix: slot }); toast('날짜를 정했어요.');
    }, '이 날로 정하기');
  };
  return h('div', { class: 'pt-box' }, h('b', {}, '날짜 맞추기'), s.fixed ? h('p', {}, tr('{0}로 정했어요').replace('{0}', slotText(s.fixed))) : null, h('small', {}, `${n}명이 답했어요`), s.fixed ? null : closes(s.closed),
    h('ul', { class: 'dm-sum' }, ...s.rows.map((x) => h('li', {}, h('span', {}, raw(slotText(x.slot))), h('b', {}, `${x.yes.length}명 돼요`), x.slot === s.fixed ? h('em', {}, '정한 날') : !s.fixed && s.best.includes(x.slot) ? h('em', {}, '가장 많이 돼요') : null, x.maybe.length ? h('small', {}, `${x.maybe.length}명 애매해요`) : null, h('i', { 'aria-hidden': 'true' }, wide(h('u'), x.yes.length), wide(h('u'), x.maybe.length))))),
    h('div', { class: 'club-row' }, s.closed ? null : action(s.mine ? '답 고치기' : '되는 날 고르기', async () => ask(), 'btn--primary'), action('누가 되는지 보기', async () => table()), e.sender === me ? action(s.fixed ? '날짜 바꾸기' : '날짜 정하기', async () => fix()) : null));
}
