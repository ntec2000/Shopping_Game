/** 지금 보내기와 예약하기 고르기. 자주 쓰는 시각은 단추로, 나머지는 날짜와 시각 칸으로 */
import { h, locale, set, tr } from './dom.ts';
import { FAR, local, quick } from '../talk/app/later.ts';

export const whenText = (ms: number) => new Intl.DateTimeFormat(locale(), { year: new Date(ms).getFullYear() === new Date().getFullYear() ? undefined : 'numeric', month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(ms);
/** limit: 서버가 맡아 주는 기간(ms). must: 예약만 할 수 있는 곳 */
export function whenPick(limit: number, at = 0, must = false) {
  let on = must || at > 0, ms = at; const note = h('p', { class: 'when-note', role: 'status' }), now = Date.now();
  const input = h('input', { class: 'inp', type: 'datetime-local', 'aria-label': '보낼 날짜와 시각', min: local(now + 60_000), max: local(now + FAR), oninput: () => { ms = input.value ? new Date(input.value).getTime() : 0; draw(); } });
  const way = h('div', { class: 'when-way', role: 'group', 'aria-label': '보낼 때' }), fast = h('div', { class: 'when-fast' }), more = h('div', { class: 'when-more' }, fast, input, note), el = h('div', { class: 'when' }, must ? null : way, more);
  function draw() {
    set(way, ...([['지금', false], ['예약하기', true]] as const).map(([t, v]) => h('button', { type: 'button', 'aria-pressed': String(on === v), onclick: () => { on = v; draw(); } }, t))); more.hidden = !on;
    set(fast, ...quick(now).map(([t, v]) => h('button', { type: 'button', 'aria-pressed': String(ms === v), onclick: () => { ms = v; input.value = local(v); draw(); } }, t)));
    set(note, ms ? h('b', {}, tr('{0}에 보내요').replace('{0}', whenText(ms))) : tr('보낼 날짜와 시각을 골라 주세요.'), ms - now > limit ? h('span', {}, tr('먼 날이라 앱이 먼저 맡아 두어요. 보내기 {0}시간 전부터 그 시각까지 앱을 한 번 열어 주세요.').replace('{0}', String(Math.round(limit / 3600_000)))) : null);
  }
  if (at) input.value = local(at); draw();
  /** 0이면 지금 보내기. 예약인데 시각이 없으면 알려 준다 */
  return { el, value() { if (!on) return 0; if (!ms) throw new Error('보낼 날짜와 시각을 골라 주세요.'); if (ms - Date.now() < 60_000) throw new Error('1분 뒤부터 예약할 수 있어요'); return ms; } };
}
