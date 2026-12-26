/** 날씨 (#/weather): 지금(큰 숫자), 날짜 칸을 누르면 그날의 시간별, 내 도시. 자료는 기상청 예보이고 고른 도시는 이 기기에만 남는다 */
import '../weather.css';
import { h, locale, raw, set, svg, toast, tr, type Child } from '../ui/dom.ts';
import { arrow, skyArt } from '../ui/sky-art.ts';
import { skyScene } from '../ui/sky-scene.ts';
import { lucide } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { CITIES, cityWeather, feels, isNight, myCities, seoulDay, setCities, todayOf, type CityWeather, type Day, type Hour } from '../ui/city-weather.ts';
import type { Page } from '../ui/shell.ts';

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', ...o });
const deg = (n: number) => `${Math.round(n) || 0}°`; // -0°가 나오지 않게

/** 시간별: 기온을 선으로 잇고 아래에 하늘과 비 올 확률. 옆으로 밀어 본다 */
function hourly(list: readonly Hour[]): HTMLElement {
  const W = 66, H = 64, t = list.map((x) => x.temp), lo = Math.min(...t), span = Math.max(1, Math.max(...t) - lo), y = (v: number) => 24 + (1 - (v - lo) / span) * (H - 32), x = (i: number) => W * i + W / 2, clock = fmt({ hour: 'numeric' });
  const line = svg('svg', { viewBox: `0 0 ${W * list.length} ${H}`, width: W * list.length, height: H, 'aria-hidden': 'true' }, svg('path', { d: `M${list.map((p, i) => `${x(i)} ${y(p.temp).toFixed(1)}`).join('L')}`, class: 'wea-line' }),
    ...list.flatMap((p, i) => { const n = svg('text', { x: x(i), y: y(p.temp) - 9, 'text-anchor': 'middle' }); n.textContent = deg(p.temp); return [svg('circle', { cx: x(i), cy: y(p.temp), r: i ? 2.5 : 4 }), n]; }));
  const row = (f: (p: Hour, i: number) => Child, cls: string) => h('div', { class: cls, 'aria-hidden': 'true' }, ...list.map((p, i) => h('span', {}, f(p, i))));
  return h('div', { class: 'wea-scroll', tabindex: 0, role: 'group', 'aria-label': `${tr('시간별 날씨')}. ${list.filter((_, i) => i % 3 === 0).map((p) => `${clock.format(Date.parse(p.at))} ${deg(p.temp)} ${tr(p.text)}`).join(', ')}` },
    row((p, i) => i || Date.parse(p.at) > Date.now() ? raw(clock.format(Date.parse(p.at))) : '지금', 'wea-r'), line, row((p) => skyArt(p.sky, 30, isNight(Date.parse(p.at)), p.text), 'wea-r'), row((p) => raw(p.pop == null ? '' : `${p.pop}%`), 'wea-r wea-pop'));
}
const SKY: Record<Day['sky'], string> = { sun: '맑음', cloud: '구름', rain: '비', snow: '눈' };
/** 날짜별: 요일 칸마다 하늘, 비 올 확률, 같은 자에 세운 최저·최고 막대. 칸을 누르면 아래에 그날의 시간별이 나온다 */
function daily(w: CityWeather): HTMLElement {
  const now = Date.now(), today = todayOf(w.days, now), days = w.days.filter((d) => d.date >= today.date), H = 92, lo = Math.min(...days.map((d) => d.min)), hi = Math.max(...days.map((d) => d.max)), y = (v: number) => (hi - v) / Math.max(1, hi - lo) * H;
  const wd = fmt({ weekday: 'short' }), long = fmt({ month: 'long', day: 'numeric', weekday: 'long' }), md = fmt({ month: 'numeric', day: 'numeric' }), noon = (d: Day) => Date.parse(`${d.date}T12:00:00+09:00`), freeze = lo < 0 && hi > 0;
  const mark = h('i', { class: 'wea-mark', 'aria-hidden': 'true' }), more = h('div', { class: 'wea-more', 'aria-live': 'polite' });
  const cols = days.map((d, i) => {
    const bar = h('i', { class: 'wea-bar' }), top = h('b', { class: 'num' }, raw(deg(d.max))), low = h('span', { class: 'num' }, raw(deg(d.min))), plot = h('span', { class: 'wea-plot' }, top, bar, low);
    top.style.top = `${y(d.max)}px`; bar.style.top = `${22 + y(d.max)}px`; bar.style.height = `${Math.max(8, y(d.min) - y(d.max))}px`; low.style.top = `${26 + Math.max(y(d.min), y(d.max) + 8)}px`;
    return h('button', { type: 'button', 'aria-label': `${d === today ? `${tr('오늘')} ` : ''}${long.format(noon(d))}, ${tr(SKY[d.sky])}, ${tr('비 올 확률')} ${d.pop}%, ${tr('최고 기온')} ${deg(d.max)}, ${tr('최저 기온')} ${deg(d.min)}`, onclick: () => pick(i) },
      h('b', {}, d === today ? '오늘' : raw(wd.format(noon(d)))), h('small', { class: 'num' }, raw(md.format(noon(d)).replace(/\.$/, ''))), skyArt(d.sky, 32), h('small', { class: d.pop >= 50 ? 'num is-wet' : 'num' }, raw(`${d.pop}%`)), plot);
  });
  const pick = (i: number) => {
    const d = days[i]!, list = w.hours.filter((x) => seoulDay(Date.parse(x.at)) === d.date);
    cols.forEach((c, n) => c.setAttribute('aria-pressed', String(n === i))); mark.style.transform = `translateX(${i * 100}%)`;
    if (d === today) set(more); else set(more, h('h3', {}, raw(long.format(noon(d)))), list.length > 1 ? hourly(list) : h('p', { class: 'muted' }, '이날의 시간별 날씨는 하루 전부터 볼 수 있어요.'));
  };
  const chart = h('div', { class: 'wea-week', role: 'group', 'aria-label': '날짜별' }, mark, ...cols); chart.style.setProperty('--n', String(days.length));
  if (freeze) { const z = h('i', { class: 'wea-zero num', 'aria-hidden': 'true' }, raw('0°')); z.style.bottom = `${H + 34 - y(0)}px`; chart.append(z); }
  pick(Math.max(0, days.indexOf(today))); return h('section', { class: 'wea-card' }, h('h2', {}, '날짜별'), chart, more);
}

export function weatherPage(): Page {
  const el = h('div', { class: 'wea' }), tools = [h('button', { type: 'button', class: 'icon-btn', 'aria-label': '도시 고르기', onclick: () => pick() }, lucide('list-checks'))]; let now = myCities()[0]!, turn = 0;
  const tabs = () => h('div', { class: 'wea-tabs', role: 'group', 'aria-label': '내 도시' }, ...myCities().map((c) => h('button', { type: 'button', 'aria-pressed': String(c === now), onclick: () => { now = c; draw(); } }, CITIES[c]!)), h('button', { type: 'button', class: 'wea-add', onclick: () => pick() }, '+ 도시'));
  const body = (w: CityWeather): Child[] => {
    const a = w.hours[0]!, d = todayOf(w.days, Date.now()), f = feels(a.temp, a.wind), snow = (a.snow ?? 0) > 0, wet = snow ? `${a.snow}cm` : a.rain ? `${a.rain}mm` : '', ko = locale().startsWith('ko');
    const fact = (k: string, v: string | null) => v === null ? null : h('div', {}, h('dt', {}, k), h('dd', { class: 'num' }, raw(v))), edge = (k: string, v: number, up: boolean) => h('span', { class: 'num', role: 'img', 'aria-label': `${tr(k)} ${deg(v)}` }, arrow(up), raw(deg(v)));
    return [h('div', { class: 'wea-air has-sky' }, skyScene(a.sky, isNight(Date.now()), a.text), h('section', { class: 'wea-now' }, h('header', {}, h('h2', {}, CITIES[w.city]!), h('p', { class: 'num' }, raw(fmt({ month: 'long', day: 'numeric', weekday: 'short', hour: 'numeric' }).format(Date.parse(a.at))))),
      h('div', { class: 'wea-top' }, h('strong', { class: 'num' }, raw(deg(a.temp))), skyArt(a.sky, 116, isNight(Date.now()), a.text), h('div', { class: 'wea-edge' }, edge('최고 기온', d.max, true), edge('최저 기온', d.min, false))), h('p', { class: 'wea-say' }, a.text),
      h('dl', { class: 'wea-facts' }, fact('체감', f === null ? null : `${f}°`), fact('습도', a.hum === null ? null : `${a.hum}%`), fact('비 올 확률', a.pop === null ? null : `${a.pop}%`), fact('바람', a.wind === null ? null : `${ko && a.dir ? `${a.dir}풍 ` : ''}${a.wind}m/s`), fact(snow ? '눈' : '비', wet || null))),
      h('section', { class: 'wea-card' }, h('h2', {}, '앞으로 24시간'), hourly(w.hours.slice(0, 24))), daily(w), h('p', { class: 'muted' }, `${tr('기상청 예보')} ${fmt({ month: 'numeric', day: 'numeric', hour: 'numeric' }).format(Date.parse(w.at))} ${tr('발표')}`))];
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
