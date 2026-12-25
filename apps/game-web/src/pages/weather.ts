/** 날씨 (#/weather): 지금, 시간별 24칸, 나흘 예보, 내 도시. 자료는 기상청 예보이고 고른 도시는 이 기기에만 남는다 */
import '../weather.css';
import { h, locale, raw, set, svg, toast, tr, type Child } from '../ui/dom.ts';
import { art } from '../ui/art.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { CITIES, cityWeather, feels, myCities, setCities, type CityWeather, type Day, type Hour } from '../ui/city-weather.ts';
import type { Page } from '../ui/shell.ts';

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', ...o });
const deg = (n: number) => `${Math.round(n)}°`, seoulDay = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);

/** 시간별: 기온을 선으로 잇고 아래에 하늘과 비 올 확률. 옆으로 밀어 본다 */
function hourly(list: readonly Hour[]): HTMLElement {
  const W = 66, H = 64, t = list.map((x) => x.temp), lo = Math.min(...t), span = Math.max(1, Math.max(...t) - lo), y = (v: number) => 24 + (1 - (v - lo) / span) * (H - 32), x = (i: number) => W * i + W / 2, clock = fmt({ hour: 'numeric' });
  const line = svg('svg', { viewBox: `0 0 ${W * list.length} ${H}`, width: W * list.length, height: H, 'aria-hidden': 'true' }, svg('path', { d: `M${list.map((p, i) => `${x(i)} ${y(p.temp).toFixed(1)}`).join('L')}`, class: 'wea-line' }),
    ...list.flatMap((p, i) => { const n = svg('text', { x: x(i), y: y(p.temp) - 9, 'text-anchor': 'middle' }); n.textContent = deg(p.temp); return [svg('circle', { cx: x(i), cy: y(p.temp), r: i ? 2.5 : 4 }), n]; }));
  const row = (f: (p: Hour, i: number) => Child, cls: string) => h('div', { class: cls, 'aria-hidden': 'true' }, ...list.map((p, i) => h('span', {}, f(p, i))));
  return h('div', { class: 'wea-scroll', tabindex: 0, role: 'group', 'aria-label': `${tr('시간별 날씨')}. ${list.filter((_, i) => i % 3 === 0).map((p) => `${clock.format(Date.parse(p.at))} ${deg(p.temp)} ${tr(p.text)}`).join(', ')}` },
    row((p, i) => i || Date.parse(p.at) > Date.now() ? raw(clock.format(Date.parse(p.at))) : '지금', 'wea-r'), line, row((p) => art(p.sky, 30), 'wea-r'), row((p) => raw(p.pop == null ? '' : `${p.pop}%`), 'wea-r wea-pop'));
}
/** 날짜별: 나흘의 온도를 같은 자에 놓은 막대 */
function daily(days: readonly Day[]): HTMLElement {
  const lo = Math.min(...days.map((d) => d.min)), hi = Math.max(...days.map((d) => d.max)), span = Math.max(1, hi - lo), today = seoulDay(Date.now()), wd = fmt({ weekday: 'long' }), md = fmt({ month: 'numeric', day: 'numeric' });
  return h('ul', { class: 'wea-days' }, ...days.map((d) => { const at = Date.parse(`${d.date}T12:00:00+09:00`), bar = h('i'); bar.style.left = `${(d.min - lo) / span * 100}%`; bar.style.right = `${(hi - d.max) / span * 100}%`;
    return h('li', {}, h('span', {}, h('b', {}, d.date === today ? '오늘' : raw(wd.format(at))), h('small', { class: 'num' }, raw(md.format(at)))), art(d.sky, 28), h('small', { class: 'num wea-pop' }, raw(`${d.pop}%`)), h('span', { class: 'wea-t num' }, raw(deg(d.min))), h('span', { class: 'wea-bar', 'aria-hidden': 'true' }, bar), h('span', { class: 'wea-t num' }, raw(deg(d.max)))); }));
}

export function weatherPage(): Page {
  const el = h('div', { class: 'wea' }), tools = [h('button', { type: 'button', class: 'icon-btn', 'aria-label': '도시 고르기', onclick: () => pick() }, lucide('list-checks'))]; let now = myCities()[0]!, turn = 0;
  const tabs = () => h('div', { class: 'wea-tabs', role: 'group', 'aria-label': '내 도시' }, ...myCities().map((c) => h('button', { type: 'button', 'aria-pressed': String(c === now), onclick: () => { now = c; draw(); } }, CITIES[c]!)), h('button', { type: 'button', class: 'wea-add', onclick: () => pick() }, '+ 도시'));
  const body = (w: CityWeather): Child[] => {
    const a = w.hours[0]!, d = w.days.find((x) => x.date === seoulDay(Date.now())) ?? w.days[0]!, f = feels(a.temp, a.wind), wet = (a.snow ?? 0) > 0 ? `${a.snow}cm` : `${a.rain ?? 0}mm`;
    const cell = (ic: LucideName, k: string, v: string) => h('li', {}, lucide(ic), h('small', {}, k), h('b', { class: 'num' }, raw(v)));
    return [h('section', { class: 'wea-now' }, h('div', {}, h('h2', {}, CITIES[w.city]!), h('p', {}, raw(fmt({ month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric' }).format(Date.parse(a.at))))), art(a.sky, 96), h('strong', { class: 'num' }, raw(deg(a.temp))), h('div', { class: 'wea-say' }, h('b', {}, a.text), h('span', { class: 'num' }, raw(`${tr('최고')} ${deg(d.max)}  ${tr('최저')} ${deg(d.min)}`)), f === null ? null : h('span', { class: 'num' }, raw(`${tr('체감')} ${f}°`)))),
      h('ul', { class: 'wea-facts' }, cell('umbrella', (a.snow ?? 0) > 0 ? '눈' : '비', wet), cell('droplets', '습도', a.hum == null ? '-' : `${a.hum}%`), cell('wind', '바람', a.wind == null ? '-' : `${a.wind}m/s`)),
      h('section', { class: 'wea-card' }, h('h2', {}, '시간별'), hourly(w.hours.slice(0, 24))), h('section', { class: 'wea-card' }, h('h2', {}, '날짜별'), daily(w.days)),
      h('p', { class: 'muted' }, `${tr('기상청 예보')} ${fmt({ month: 'numeric', day: 'numeric', hour: 'numeric' }).format(Date.parse(w.at))} ${tr('발표')}`)];
  };
  const draw = () => { const mine = ++turn; if (!myCities().includes(now)) now = myCities()[0]!; const box = h('div', { class: 'wea-body', 'aria-busy': 'true' }, h('div', { class: 'wea-now wea-wait' }, h('p', { role: 'status' }, '날씨를 불러오는 중'))); set(el, tabs(), box);
    void cityWeather(now).then((w) => { if (mine === turn) { box.removeAttribute('aria-busy'); set(box, ...body(w)); } }, () => { if (mine === turn) { box.removeAttribute('aria-busy'); set(box, h('div', { class: 'wea-card' }, h('p', { role: 'status' }, '지금은 날씨를 불러올 수 없어요. 잠시 뒤에 다시 열어 주세요.'), h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: draw }, '다시 불러오기'))); } }); };
  /** 도시 고르기: 첫 도시가 홈 위젯에 보인다 */
  const pick = () => {
    let on = myCities(); const list = h('ul', { class: 'wea-pick' });
    const show = () => set(list, ...[...on, ...Object.keys(CITIES).filter((c) => !on.includes(c))].map((c) => { const i = h('input', { type: 'checkbox', checked: on.includes(c) }), t = h('span', { class: 'num' }); if (on.includes(c)) void cityWeather(c).then((w) => { t.textContent = deg(w.hours[0]!.temp); }, () => {});
      i.onchange = () => { if (!i.checked && on.length === 1) { i.checked = true; toast('도시는 한 곳 이상 있어야 해요.', 'err'); return; } if (i.checked && on.length >= 8) { i.checked = false; toast('도시는 여덟 곳까지 고를 수 있어요.', 'err'); return; } on = i.checked ? [...on, c] : on.filter((x) => x !== c); setCities(on); show(); };
      return h('li', {}, h('label', {}, i, h('b', {}, CITIES[c]!), t), on.includes(c) && on[0] !== c ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { on = [c, ...on.filter((x) => x !== c)]; setCities(on); show(); } }, '맨 앞으로') : on[0] === c ? h('small', {}, '홈 위젯') : null); }));
    show(); openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '도시 고르기'), h('p', { class: 'muted' }, '맨 앞 도시가 홈 위젯에 보여요. 고른 도시는 이 기기에만 남아요.'), list), { label: '도시 고르기', onClose: draw });
  };
  draw(); return { el, title: '날씨', tools };
}
