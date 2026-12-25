/** 지금 보내기와 예약하기 고르기. 자주 쓰는 시각은 단추로, 나머지는 날짜와 시각 칸으로 */
import '../cheer.css';
import { h, locale, raw, set, tr } from './dom.ts';
import { lucide } from './lucide.ts';
import { FAR, local, quick } from '../talk/app/later.ts';

export const whenText = (ms: number) => new Intl.DateTimeFormat(locale(), { year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric', month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(Math.round(ms / 60_000) * 60_000);
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
/** 한 달씩 넘기는 달력. on: 골라 둔 날인지, tap: 날을 누를 때 */
export function monthCal(first: Date, last: Date, on: (d: Date) => boolean, tap: (d: Date) => void, start = first) {
  const el = h('div', { class: 'when-cal' }); let page = new Date(start.getFullYear(), start.getMonth(), 1);
  const name = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat(locale(), o).format(d), go = (d: Date) => { page = new Date(d.getFullYear(), d.getMonth(), 1); };
  const step = (n: number, label: string) => { const to = new Date(page.getFullYear(), page.getMonth() + n, 1), off = n < 0 ? to < new Date(first.getFullYear(), first.getMonth(), 1) : to > last; return h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, disabled: off, onclick: () => { go(to); draw(); } }, lucide(n < 0 ? 'chevron-left' : 'chevron-right')); };
  function draw() { const y = page.getFullYear(), mo = page.getMonth(), end = new Date(y, mo + 1, 0).getDate(), today = new Date(first.getFullYear(), first.getMonth(), first.getDate());
    set(el, h('div', { class: 'when-head' }, step(-1, '이전 달'), h('b', { 'aria-live': 'polite' }, raw(name({ year: 'numeric', month: 'long' }, page))), step(1, '다음 달')),
      h('div', { class: 'when-days' }, ...Array.from({ length: 7 }, (_, i) => h('span', { 'aria-hidden': 'true' }, raw(name({ weekday: 'narrow' }, new Date(2026, 1, 1 + i))))), ...Array.from({ length: page.getDay() }, () => h('i', {})),
        ...Array.from({ length: end }, (_, i) => { const d = new Date(y, mo, i + 1); return h('button', { type: 'button', 'aria-label': name({ month: 'long', day: 'numeric', weekday: 'long' }, d), 'aria-pressed': String(on(d)), ...(sameDay(d, first) ? { 'aria-current': 'date' } : {}), disabled: d < today || d > last, onclick: () => tap(d) }, String(i + 1)); }))); }
  draw(); return { el, draw, go };
}
/** limit: 서버가 맡아 주는 기간(ms). must: 예약만 할 수 있는 곳 */
export function whenPick(limit: number, at = 0, must = false) {
  let on = must || at > 0, ms = at; const note = h('p', { class: 'when-note', role: 'status' }), now = Date.now();
  // 달력에서 날짜를 누르고 시각을 고른다. 오늘부터 1년 뒤까지
  const time = h('input', { class: 'inp', type: 'time', 'aria-label': '보낼 시각', oninput: () => { if (time.value) day(new Date(ms || now)); } });
  const day = (d: Date) => { if (!time.value) time.value = sameDay(d, new Date()) ? local(Date.now() + 3600_000).slice(11) : '09:00'; const [x, y] = time.value.split(':').map(Number); ms = new Date(d.getFullYear(), d.getMonth(), d.getDate(), x, y).getTime(); draw(); };
  const cal = monthCal(new Date(now), new Date(now + FAR), (d) => !!ms && sameDay(d, new Date(ms)), day, new Date(at || now));
  const way = h('div', { class: 'when-way', role: 'group', 'aria-label': '보낼 때' }), fast = h('div', { class: 'when-fast' }), more = h('div', { class: 'when-more' }, fast, cal.el, h('label', { class: 'when-time' }, h('span', {}, '시각'), time), note), el = h('div', { class: 'when' }, must ? null : way, more);
  function draw() {
    set(way, ...([['지금', false], ['예약하기', true]] as const).map(([t, v]) => h('button', { type: 'button', 'aria-pressed': String(on === v), onclick: () => { on = v; draw(); } }, t))); more.hidden = !on; cal.draw();
    set(fast, ...quick(now).map(([t, v]) => h('button', { type: 'button', 'aria-pressed': String(ms === v), onclick: () => { ms = v; time.value = local(v).slice(11); cal.go(new Date(v)); draw(); } }, t)));
    set(note, ms ? h('b', {}, tr('{0}에 보내요').replace('{0}', whenText(ms))) : tr('보낼 날짜와 시각을 골라 주세요.'), ms - now > limit ? h('span', {}, tr('먼 날이라 앱이 먼저 맡아 두어요. 보내기 {0}시간 전부터 그 시각까지 앱을 한 번 열어 주세요.').replace('{0}', String(Math.round(limit / 3600_000)))) : null);
  }
  if (at) time.value = local(at).slice(11); draw();
  /** 0이면 지금 보내기. 예약인데 시각이 없으면 알려 준다 */
  return { el, value() { if (!on) return 0; if (!ms) throw new Error('보낼 날짜와 시각을 골라 주세요.'); if (ms - Date.now() < 60_000) throw new Error('1분 뒤부터 예약할 수 있어요'); return ms; } };
}
