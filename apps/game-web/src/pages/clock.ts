/** 시계: 알람, 맞춤 알람, 타이머, 스톱워치, 세계 시계 */
import '../clock.css';
import { acts, h, locale, raw, set, svg, toast, tr } from '../ui/dom.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { clockFace, FACES, type Face } from '../ui/clock-face.ts';
import type { City } from '../talk/cities.ts';
import { icClose } from '../ui/icons.ts';
import { icPlus, iconBtn } from '../talk/menu-ui.ts';
import type { Page } from '../ui/shell.ts';
import { actBtn, client, talkPage } from '../talk/session.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { ALARMS, clockText, nextRing, setAlarm, type Alarm } from '../talk/app/alarm.ts';
import { alarmsOf, eventTone, readTimers, saveTimers, setEventTone } from '../talk/ring.ts';
import { isTone, playTone, TONES, type ToneId } from '../ui/tones.ts';
import { undo } from '../ui/alive.ts';

type Tab = 'alarm' | 'timer' | 'watch' | 'world';
const TABS: [Tab, string, LucideName][] = [['alarm', '알람', 'alarm-clock'], ['world', '세계 시계', 'globe'], ['watch', '스톱워치', 'timer'], ['timer', '타이머', 'hourglass']], DAYS = ['일', '월', '화', '수', '목', '금', '토'];
/** 맞춤 알람 모음: 누르면 값이 채워지고 바꿀 수 있다 */
const READY: [string, Partial<Alarm>][] = [['기상', { label: '일어날 시간', h: 7, m: 0, days: [1, 2, 3, 4, 5], tone: 'morning', gentle: true }], ['약 먹기', { label: '약 먹을 시간', h: 8, m: 0, every: 720, until: 1200, tone: 'bell' }], ['물 마시기', { label: '물 한 잔 마셔요', h: 9, m: 0, every: 60, until: 1080, tone: 'wave' }], ['스트레칭', { label: '잠깐 일어나 움직여요', h: 10, m: 0, every: 50, until: 1080, days: [1, 2, 3, 4, 5], tone: 'birds' }], ['공부·집중', { label: '공부 시작', h: 19, m: 0, days: [1, 2, 3, 4, 5], tone: 'march' }], ['잘 준비', { label: '이제 쉬어요', h: 22, m: 30, days: [0, 1, 2, 3, 4, 5, 6], tone: 'lullaby', gentle: true }]];
const two = (n: number) => String(n).padStart(2, '0'), timeOf = (m: number) => `${two(Math.floor(m / 60))}:${two(m % 60)}`, minOf = (s: string) => { const [a = NaN, b = NaN] = s.split(':').map(Number); return a * 60 + b; };
const store = { get: (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 이번만 */ } } };

/** 소리 고르기. 고르면 한 번 들려준다 */
function tonePick(now: ToneId | '', none = false) {
  let stop = () => {}, value = now;
  const row = (v: ToneId | '', label: string) => { const el = h('input', { type: 'radio', name: 'tone', value: v, checked: v === now }); el.onchange = () => { value = v; stop(); if (v) stop = playTone(v, { once: true, volume: .6 }); }; return h('label', {}, el, label); };
  return { el: h('fieldset', { class: 'clk-tones' }, h('legend', {}, '소리'), none ? row('', '소리 없음') : null, ...(Object.keys(TONES) as ToneId[]).map((k) => row(k, TONES[k].name))), get value() { return value; }, stop: () => stop() };
}
function editAlarm(c: MatrixClient, old: Partial<Alarm>) {
  const input = (label: string, o: Record<string, unknown>) => h('input', { class: 'inp', 'aria-label': label, ...o });
  const at = input('시각', { type: 'time', value: timeOf((old.h ?? 7) * 60 + (old.m ?? 0)) }), label = input('이름', { maxlength: 40, placeholder: '이름 (선택)', value: old.label ?? '' }), days = new Set(old.days ?? []);
  const pick = h('div', { class: 'clk-days', role: 'group', 'aria-label': '요일' }, ...DAYS.map((d, i) => { const b = h('button', { type: 'button', 'aria-pressed': String(days.has(i)) }, d); b.onclick = () => { if (!days.delete(i)) days.add(i); b.setAttribute('aria-pressed', String(days.has(i))); }; return b; }));
  const many = h('input', { type: 'checkbox', checked: !!old.every }), every = input('몇 분마다', { type: 'number', min: 5, max: 720, value: old.every || 60 }), until = input('끝나는 시각', { type: 'time', value: timeOf(old.every ? old.until ?? 1080 : 1080) });
  const more = h('div', { class: 'clk-two', hidden: !old.every }, h('label', { class: 'field' }, '몇 분마다', every), h('label', { class: 'field' }, '끝나는 시각', until)); many.onchange = () => { more.hidden = !many.checked; };
  const tone = tonePick(isTone(old.tone) ? old.tone : 'morning'), volume = input('크기', { type: 'range', min: 10, max: 100, value: Math.round((old.volume ?? .7) * 100) }), gentle = h('input', { type: 'checkbox', checked: !!old.gentle }), buzz = h('input', { type: 'checkbox', checked: old.buzz !== false });
  const snooze = h('select', { class: 'inp', 'aria-label': '다시 알림' }, ...[0, 5, 10, 15].map((n) => h('option', { value: n }, n ? `${n}분 뒤에 다시` : '다시 알리지 않음'))); snooze.value = String(old.snooze ?? 5);
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, old.id ? '알람 고치기' : '알람 만들기'), at, label, pick, h('p', { class: 'muted' }, '요일을 고르지 않으면 한 번만 울려요.'), h('label', { class: 'clk-check' }, many, '정한 시간 동안 되풀이하기'), more, tone.el,
    h('label', { class: 'field' }, '크기', volume), h('label', { class: 'clk-check' }, gentle, '점점 크게'), h('label', { class: 'clk-check' }, buzz, '진동도 함께'), snooze,
    acts(actBtn('저장', 'btn--block', async () => {
      const [hh = NaN, mm = NaN] = at.value.split(':').map(Number);
      const list = setAlarm(alarmsOf(c), { id: old.id ?? crypto.randomUUID(), label: label.value, on: true, h: hh, m: mm, days: [...days], every: many.checked ? Number(every.value) : 0, until: minOf(until.value), tone: tone.value, volume: Number(volume.value) / 100, gentle: gentle.checked, buzz: buzz.checked, snooze: Number(snooze.value) }, Date.now());
      await c.setAccount(ALARMS, { items: list }); m.close(); toast('알람을 저장했어요.');
    }), old.id ? actBtn('지우기', 'btn--ghost btn--block', async () => { await c.setAccount(ALARMS, { items: alarmsOf(c).filter((x) => x.id !== old.id) }); m.close(); undo('알람을 지웠어요.', () => c.setAccount(ALARMS, { items: [...alarmsOf(c), old] })); }) : null)), { label: '알람', onClose: () => tone.stop() });
}
const daysText = (a: Alarm) => a.days.length === 7 ? tr('매일') : a.days.join() === '1,2,3,4,5' ? tr('평일') : a.days.join() === '0,6' ? tr('주말') : a.days.length ? a.days.map((d) => tr(DAYS[d]!)).join(' ') : a.every ? tr('매일') : tr('한 번');

/** 오전·오후를 작게 붙인 큰 시각 */
function bigTime(h24: number, m: number) { const p = new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit', hour12: true }).formatToParts(new Date(2026, 0, 1, h24, m)), half = p.findIndex((x) => x.type === 'dayPeriod'), s = h('small', {}, raw(p[half]?.value ?? '')), b = h('b', {}, raw(p.filter((x) => x.type !== 'dayPeriod').map((x) => x.value).join('').trim())); return h('span', { class: 'clk-time' }, ...(half === 0 ? [s, b] : [b, s])); }
/** 도는 고리: 0에서 1까지 */
function ring() { const arc = svg('circle', { cx: 60, cy: 60, r: 54, pathLength: 100, class: 'clk-arc' }); return { el: svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, svg('circle', { cx: 60, cy: 60, r: 54, class: 'clk-track' }), arc), put: (v: number) => arc.setAttribute('stroke-dasharray', `${(Math.max(0, Math.min(1, v)) * 100).toFixed(2)} 100`) }; }

export function clockPage(start: Tab = 'alarm'): Page {
  let tab = start, tick = () => {}, watch = { from: 0, kept: 0, laps: [] as number[] }, sig = '';
  const box = h('div', { class: 'clk' }), tools = [iconBtn(icPlus, '알람 만들기', () => { if (client) editAlarm(client, {}); })];
  const alarmTab = (c: MatrixClient) => {
    const list = alarmsOf(c), next = Math.min(...list.map((a) => nextRing(a, Date.now()) ?? Infinity)), soon = h('p', { class: 'clk-next', role: 'status' });
    tick = () => { const left = next - Date.now(), mins = Math.max(1, Math.ceil(left / 60_000)); soon.textContent = !Number.isFinite(next) ? tr('켜진 알람이 없어요') : tr(mins >= 1440 ? `${Math.floor(mins / 1440)}일 ${Math.floor(mins / 60) % 24}시간 뒤에 울려요` : mins >= 60 ? `${Math.floor(mins / 60)}시간 ${mins % 60}분 뒤에 울려요` : `${mins}분 뒤에 울려요`); };
    const tone = eventTone();
    return [soon, list.length ? null : h('button', { type: 'button', class: 'btn btn--block', onclick: () => editAlarm(c, {}) }, '알람 만들기'), h('ul', { class: 'clk-list clk-alarms' }, ...list.map((a) => {
      const on = h('input', { type: 'checkbox', role: 'switch', checked: a.on, 'aria-label': `${timeOf(a.h * 60 + a.m)} ${a.label}` });
      on.onchange = () => void c.setAccount(ALARMS, { items: on.checked ? setAlarm(alarmsOf(c), { ...a, on: true }, Date.now()) : alarmsOf(c).map((x) => x.id === a.id ? { ...x, on: false } : x) }).catch(() => { on.checked = a.on; toast('저장하지 못했어요.', 'err'); });
      const some = a.days.length > 0 && a.days.length < 7, week = some ? h('span', { class: 'clk-week' }, ...DAYS.map((d, i) => h('i', { class: a.days.includes(i) ? 'is-on' : '' }, d))) : h('small', {}, daysText(a));
      return h('li', { class: a.on ? '' : 'is-off' }, h('button', { type: 'button', 'aria-label': `${timeOf(a.h * 60 + a.m)} ${a.label} ${daysText(a)}`, onclick: () => editAlarm(c, a) }, bigTime(a.h, a.m), h('span', { class: 'clk-sub' }, week, a.label ? h('small', {}, raw(a.label)) : null, a.every ? h('small', {}, `${a.every}분마다 ${timeOf(a.until)}까지`) : null)), on);
    })), h('h2', {}, '맞춤 알람'), h('div', { class: 'clk-ready' }, ...READY.map(([name, v]) => h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => editAlarm(c, v) }, name))),
    h('h2', {}, '일정 알림 소리'), h('button', { type: 'button', class: 'talk-item', onclick: () => { const p = tonePick(eventTone(), true); const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '일정 알림 소리'), p.el, actBtn('저장', 'btn--block', async () => { setEventTone(p.value); m.close(); sig = ''; draw(c); })), { label: '일정 알림 소리', onClose: () => p.stop() }); } }, tone ? TONES[tone].name : '소리 없음'),
    h('p', { class: 'muted' }, '알람은 까까바톡이 열려 있을 때 울려요. 화면을 끄거나 앱을 닫으면 울리지 않을 수 있으니, 꼭 일어나야 하는 시각은 휴대폰 기본 알람도 함께 맞춰 주세요.')];
  };
  const timerTab = () => {
    const mk = (label: string, max: number, v = 0) => h('input', { class: 'inp', type: 'number', min: 0, max, value: v, inputmode: 'numeric', 'aria-label': label }), hh = mk('시간', 23), mm = mk('분', 59, 5), ss = mk('초', 59), name = h('input', { class: 'inp', maxlength: 40, placeholder: '이름 (선택)', 'aria-label': '이름' });
    const list = h('ul', { class: 'clk-timers' }), tone = h('select', { class: 'inp', 'aria-label': '소리' }, ...(Object.keys(TONES) as ToneId[]).map((k) => h('option', { value: k }, TONES[k].name))); tone.value = store.get('kkb-timer-tone') || 'bell';
    const add = (ms: number, label: string) => { if (!(ms >= 1000) || ms > 86_400_000) { toast('1초부터 24시간까지 정할 수 있어요.', 'err'); return; } if (readTimers().length >= 10) { toast('타이머는 10개까지예요.', 'err'); return; } store.set('kkb-timer-tone', tone.value); playTone('bell', { volume: 0, once: true }); saveTimers([...readTimers(), { id: crypto.randomUUID(), label, end: Date.now() + ms, left: 0, total: ms, tone: isTone(tone.value) ? tone.value : 'bell' }]); rows(); };
    const texts = new Map<string, { text: HTMLElement; put: (v: number) => void }>();
    const rows = () => { texts.clear(); set(list, ...readTimers().map((t) => {
      const left = h('b', { role: 'timer' }), r = ring(); texts.set(t.id, { text: left, put: r.put });
      const put = (f: (x: typeof t) => typeof t | null) => { saveTimers(readTimers().flatMap((x) => x.id === t.id ? f(x) ?? [] : x)); rows(); };
      return h('li', {}, h('div', { class: 'clk-ring' }, r.el, h('div', {}, left, t.label ? h('small', {}, raw(t.label)) : null)), h('div', { class: 'clk-ready' }, h('button', { type: 'button', class: 'btn', onclick: () => put((x) => x.left ? { ...x, end: Date.now() + x.left, left: 0 } : { ...x, left: Math.max(1, x.end - Date.now()) }) }, t.left ? '이어서' : '멈춤'), h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => put(() => null) }, '지우기')));
    })); tick(); };
    tick = () => { for (const t of readTimers()) { const el = texts.get(t.id), v = t.left || t.end - Date.now(); if (el) { el.text.textContent = clockText(v); el.put(v / t.total); } } };
    addEventListener('kkb-timers', rows, { signal: gone.signal }); rows();
    return [list, h('div', { class: 'clk-set' }, h('label', {}, hh, '시간'), h('label', {}, mm, '분'), h('label', {}, ss, '초')), name, tone, h('button', { type: 'button', class: 'btn btn--block', onclick: () => { add((Number(hh.value) * 3600 + Number(mm.value) * 60 + Number(ss.value)) * 1000, name.value.trim()); name.value = ''; } }, '시작'),
      h('div', { class: 'clk-ready' }, ...([[1, '1분'], [3, '3분 · 컵라면'], [5, '5분'], [10, '10분'], [25, '25분 · 집중'], [60, '1시간']] as const).map(([n, t]) => h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => add(n * 60_000, '') }, t)))];
  };
  const watchTab = () => {
    const face = h('b', { role: 'timer' }), r = ring(), dial = h('div', { class: 'clk-ring is-watch' }, r.el, h('div', {}, face)), laps = h('ol', { class: 'clk-laps' }), go = h('button', { type: 'button', class: 'btn' }), lap = h('button', { type: 'button', class: 'btn btn--ghost' });
    const ms = () => watch.kept + (watch.from ? Date.now() - watch.from : 0), text = (v: number) => `${two(Math.floor(v / 60_000))}:${two(Math.floor(v / 1000) % 60)}.${two(Math.floor(v / 10) % 100)}`;
    const show = () => { go.textContent = tr(watch.from ? '멈춤' : watch.kept ? '이어서' : '시작'); lap.textContent = tr(watch.from ? '구간 기록' : '처음부터'); lap.disabled = !watch.from && !watch.kept; set(laps, ...watch.laps.map((v, i) => h('li', {}, raw(`${watch.laps.length - i}. ${text(v - (watch.laps[i + 1] ?? 0))}  (${text(v)})`)))); tick(); };
    go.onclick = () => { if (watch.from) { watch.kept = ms(); watch.from = 0; } else watch.from = Date.now(); show(); };
    lap.onclick = () => { if (watch.from) watch.laps = [ms(), ...watch.laps].slice(0, 100); else watch = { from: 0, kept: 0, laps: [] }; show(); };
    tick = () => { const v = ms(); face.textContent = text(v); r.put(v % 60_000 / 60_000); }; show(); return [dial, h('div', { class: 'clk-ready' }, go, lap), laps];
  };
  /** 도시마다 바늘 시계 그림과 현재 시각을 카드로. 고른 도시와 시계 모양은 이 기기에만 적는다(kkb-cities). 도시표는 이 탭을 열 때만 받는다 */
  const worldTab = () => {
    const now = h('b', { class: 'clk-big' }), day = h('p', { class: 'clk-next' }), list = h('ul', { class: 'clk-faces' }), looks = h('div', { class: 'clk-ready', role: 'group', 'aria-label': '시계 모양' }), pick = h('section', { class: 'clk-world' }), today: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', weekday: 'short' }, mine = new Intl.DateTimeFormat(locale(), today), cells: (() => void)[] = [];
    tick = () => { const t = new Date(); now.textContent = `${two(t.getHours())}:${two(t.getMinutes())}:${two(t.getSeconds())}`; day.textContent = mine.format(t); for (const f of cells) f(); };
    void import('../talk/cities.ts').then(({ WORLD, cityOf, findCities, clockOf }) => {
      const lang = locale(), ko = lang.startsWith('ko'), names = new Intl.DisplayNames([lang], { type: 'region' }), country = (cc: string) => names.of(cc) ?? cc, name = (x: City) => ko ? x.ko : x.en;
      let picked = [...new Set((store.get('kkb-cities') || 'KR:Seoul,JP:Tokyo,CN:Beijing,US:New York').split(',').map(cityOf).filter((x) => x !== undefined))];
      const save = () => { store.set('kkb-cities', picked.map((x) => x.id).join(',')); rows(); };
      const look = () => { const v = FACES.find(([k]) => k === store.get('kkb-clock-face'))?.[0] ?? 'steel'; list.className = `clk-faces cf-${v}`; set(looks, ...FACES.map(([k, label]) => h('button', { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-pressed': String(k === v), onclick: () => { store.set('kkb-clock-face', k satisfies Face); look(); } }, label))); };
      /** 내 시각과 몇 시간 다른지. 날짜까지 견주고, 30분·45분씩 어긋나는 나라는 소수로 */
      const gap = (there: string, at: number) => { const d = Math.round((Date.parse(there) - at) / 60_000), text = String(Math.abs(d) / 60); return d ? tr(d > 0 ? '{0}시간 빨라요' : '{0}시간 느려요').replace('{0}', text) : tr('같은 시간'); };
      const rows = () => { cells.length = 0; set(list, ...picked.map((x) => { const t = h('b'), d = h('small'), far = h('small'), face = clockFace(), card = h('li'), hm = clockOf(x.tz, lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), md = clockOf(x.tz, lang, today), full = clockOf(x.tz, 'en-US', { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }); cells.push(() => { const at = Date.now(), v = hm(at), [hh = 0, mm = 0] = v.split(':').map(Number); face.turn(hh, mm, new Date(at).getSeconds()); if (t.textContent !== v) { t.textContent = v; d.textContent = `${country(x.cc)}, ${md(at)}`; far.textContent = gap(full(at), at); card.classList.toggle('is-night', hh < 6 || hh >= 18); } });
        card.append(h('strong', {}, raw(name(x))), face.el, t, d, far, h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('{0} 빼기').replace('{0}', name(x)), onclick: () => { picked = picked.filter((y) => y !== x); save(); draw2(); } }, icClose())); return card; })); tick(); };
      const check = (x: City, where = false) => { const b = h('input', { type: 'checkbox', checked: picked.includes(x) }); b.onchange = () => { picked = b.checked ? [...picked, x] : picked.filter((y) => y !== x); save(); }; return h('label', { class: 'clk-check' }, b, h('span', {}, raw(name(x)), where ? h('small', {}, raw(country(x.cc))) : null)); };
      const group = [...new Set(WORLD.map((x) => x.cc))].map((cc): [string, City[]] => [cc, WORLD.filter((x) => x.cc === cc)]).sort(([a], [b]) => Number(b === 'KR') - Number(a === 'KR') || country(a).localeCompare(country(b), lang));
      const q = h('input', { class: 'inp', type: 'search', placeholder: tr('나라나 도시 이름'), 'aria-label': tr('도시 찾기'), maxlength: 40 }), found = h('div', { class: 'clk-found' });
      const draw2 = () => { const hit = findCities(q.value, country); set(found, ...(q.value.trim() ? hit.length ? hit.slice(0, 60).map((x) => check(x, true)) : [h('p', { class: 'muted' }, '찾는 도시가 없어요. 나라 이름으로 찾아 같은 시간대의 도시를 골라 보세요.')]
        : group.map(([cc, all]) => { const box = h('div'), one = h('details', { class: 'pc-more' }, h('summary', {}, raw(country(cc)), h('small', {}, raw(String(all.length)))), box); one.ontoggle = () => { set(box, ...(one.open ? all.map((x) => check(x)) : [])); }; return one; }))); };
      q.oninput = draw2;
      const more = h('details', { class: 'pc-more' }, h('summary', {}, '도시 추가'), q, found); more.ontoggle = () => { if (more.open) draw2(); else found.replaceChildren(); };
      set(pick, more); look(); rows();
    }).catch(() => toast('도시 목록을 불러오지 못했어요. 인터넷을 확인해 주세요.', 'err'));
    return [now, day, list, looks, pick];
  };
  let gone = new AbortController();
  const draw = (c: MatrixClient) => {
    const key = tab + (tab === 'alarm' ? JSON.stringify(alarmsOf(c)) : ''); if (key === sig) return; sig = key; gone.abort(); gone = new AbortController();
    const body = tab === 'alarm' ? alarmTab(c) : tab === 'timer' ? timerTab() : tab === 'watch' ? watchTab() : worldTab();
    set(box, h('div', { class: 'clk-tabs clk-tabs--ic', role: 'tablist' }, ...TABS.map(([k, label, ic]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(k === tab), onclick: () => { tab = k; draw(c); } }, lucide(ic), h('span', {}, label)))), ...body); tick();
  };
  const page = talkPage('시계', (c) => { draw(c); return [box]; }), timer = setInterval(() => { if (!document.hidden) tick(); }, 100);
  return { ...page, tools, dispose: () => { clearInterval(timer); gone.abort(); page.dispose?.(); } };
}
