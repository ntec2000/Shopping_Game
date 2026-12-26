/** 화면 안 위젯 칸: 홈·친구·마이에 놓는 작은 카드. 자료는 앱에 이미 있는 것만 읽고, 못 읽은 위젯은 까닭 대신 바로 가기로 보인다 */
import { client } from '../talk/session.ts';
import { deskInfo } from '../talk/desk.ts';
import { emoji3d } from './emoji3d.ts';
import { memCard } from './mem-card.ts';
import { menuIcon } from './menu-icon.ts';
import { h, locale, raw, set, toast, tr, type Child } from './dom.ts';
import { routeOn } from './features.ts';
import { openModal } from './modal.ts';
import { lucide } from './lucide.ts';
import { TALK } from '../talk/flag.ts';
import type { Sky } from './city-weather.ts';
import { minePlan, pool, SCREENS, shown, WIDGETS, type Plan, type Screen } from './widget-data.ts';
import './widgets.css';

const KEY = 'kkb-widgets', DATA = 'com.kkakkabatalk.widgets', MEMO = 'kkb-widget-memo';
const get = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } }, put = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* 이번만 */ } };
/** 계정에 아직 못 올린 것이 있으면 회원 아이디가 적힌다. 그동안은 이 기기 것이 기준이다 */
const DIRTY = 'kkb-widgets-dirty', dirty = () => !!client && get(DIRTY) === client.session.userId;
const mine = (): Plan | null => minePlan(client?.account.get(DATA), get(KEY), dirty());
let busy = false, failed = 0;
/** 고른 것을 계정에도 적어 다른 기기에서도 보이게 한다. 못 올리면 나중에 다시 올린다 */
const upload = () => {
  const c = client; if (!c?.ready || busy) return;
  const sent = get(KEY); busy = true;
  void c.setAccount(DATA, minePlan(undefined, sent) ?? {}).then(
    () => { busy = false; if (get(KEY) === sent) put(DIRTY, ''); else upload(); },
    () => { busy = false; if (!failed) toast('고른 위젯을 계정에 저장하지 못했어요. 이 기기에는 남아 있어요.', 'err'); failed = Date.now(); });
};
/** 못 올린 것, 전에 이 기기에만 저장한 것을 올린다. 실패하면 30초 뒤부터 다시 */
const lift = () => { if (!client?.ready || Date.now() - failed < 30_000) return; if (dirty() || (!client.account.has(DATA) && get(KEY))) upload(); };
const big = (v: Child, cls = '') => h('b', { class: `wgt-v num ${cls}` }, v), sub = (...v: Child[]) => h('small', {}, ...v);
const day = (ms: number, o: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', weekday: 'short' }) => new Intl.DateTimeFormat(locale(), o).format(ms), hm = (ms: number) => day(ms, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** 화면에 있는 동안만 1초마다 */
const every = (el: HTMLElement, f: () => void) => { f(); let on = false; const t = setInterval(() => { if (el.isConnected) { on = true; if (!document.hidden) f(); } else if (on) clearInterval(t); }, 1000); };
const need = () => { if (!client) throw new Error('login'); return client; };

/** 위젯마다 안쪽을 채운다. 돌려준 것이 비면 '아직 없어요' */
const FILL: Record<string, (box: HTMLElement) => Promise<Child[]>> = {
  async weather() {
    const [{ arrow, skyArt }, { skyScene }] = await Promise.all([import('./sky-art.ts'), import('./sky-scene.ts')]), m = await import('./city-weather.ts'), now = Date.now(), deg = (n: number) => `${Math.round(n) || 0}°`, top = (t: number, sky: Sky, text: string) => [skyScene(sky, m.isNight(now), text, true), skyArt(sky, 76, m.isNight(now), text), big(deg(t))];
    if (TALK) try {
      const c = await m.cityWeather(m.myCities()[0]!), a = c.hours[0]!, d = m.todayOf(c.days, now), edge = (k: string, v: number, up: boolean) => h('span', { role: 'img', 'aria-label': `${tr(k)} ${deg(v)}` }, arrow(up), raw(deg(v)));
      return [...top(a.temp, a.sky, a.text), sub(`${tr(m.CITIES[c.city]!)} ${tr(a.text)}`), h('small', { class: 'wgt-edge num' }, edge('최고 기온', d.max, true), edge('최저 기온', d.min, false))];
    } catch { /* 아래 한 줄 소식의 서울 날씨로 */ }
    const w = (await (await import('./livebar.ts')).liveFeed())?.weather; if (!w) return []; return [...top(w.temp, w.sky, w.text), sub(`${w.city} ${w.text}`), w.pm10 != null ? sub(tr('미세먼지'), ` ${w.pm10Grade ?? ''} ${w.pm10}`) : null]; },
  async clock(box) {
    const [{ clockFace }, { cityOf, clockOf }] = await Promise.all([import('./clock-face.ts'), import('../talk/cities.ts')]), lang = locale(), list = (get('kkb-cities') || 'KR:Seoul,JP:Tokyo,CN:Beijing,US:New York').split(',').map(cityOf).filter((x) => x !== undefined).slice(0, 4);
    box.classList.add(`cf-${get('kkb-clock-face') || 'steel'}`);
    const cells = list.map((x) => { const f = clockFace(), t = h('small', { class: 'num' }), at = clockOf(x.tz, lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), el = h('span', { class: 'wgt-city' }, f.el, h('b', {}, raw(lang.startsWith('ko') ? x.ko : x.en)), t); return { el, run: () => { const v = at(Date.now()), [a = 0, b = 0] = v.split(':').map(Number); f.turn(a, b, new Date().getSeconds()); t.textContent = v; el.classList.toggle('is-night', a < 6 || a >= 18); } }; });
    every(box, () => cells.forEach((c) => c.run())); return [h('span', { class: 'wgt-row' }, ...cells.map((c) => c.el))];
  },
  async now(box) { const { clockFace } = await import('./clock-face.ts'), f = clockFace(), t = h('b', { class: 'num' }), d = h('small'); box.classList.add(`cf-${get('kkb-clock-face') || 'steel'}`); every(box, () => { const n = new Date(); f.turn(n.getHours(), n.getMinutes(), n.getSeconds()); t.textContent = hm(+n); d.textContent = day(+n); }); return [h('span', { class: 'wgt-face' }, f.el), t, d]; },
  async dday() { const c = need(), [a, d] = await Promise.all([import('../talk/app/anniv.ts'), import('../talk/ddays.ts')]), own = d.mineFrom(c.account.get(d.DDAY_KEY)), top = d.sortDays(own).find((x) => d.daysTo(x) >= 0) ?? d.sortDays(own)[0], near = a.upcoming(a.readAnnivs(c.account.get(a.ANNIV)?.items), Date.now())[0]; if (top && (top.top || !near || d.daysTo(top) <= near.left)) return [big(d.ddayText(top)), sub(raw(top.t))]; return near ? [big(near.left ? `D-${near.left}` : 'D-Day'), sub(raw(near.a.title))] : []; },
  async birthday() { const c = need(), [a, w] = await Promise.all([import('../talk/app/anniv.ts'), import('../talk/anniv-watch.ts')]); await w.loadFriends(c); return a.upcoming(w.friendDays(c).filter((x) => x.kind === 'birthday'), Date.now()).slice(0, 3).map((x) => h('span', { class: 'wgt-line' }, h('b', {}, raw(x.a.title)), sub(`${x.a.m}. ${x.a.d}.`), h('i', { class: 'num' }, x.left ? `D-${x.left}` : 'D-Day'))); },
  async plan() { const c = need(), [k, r] = await Promise.all([import('../talk/app/calendar.ts'), import('../talk/remind.ts')]), now = Date.now(), l = k.expand([...r.myEvents(c), ...r.roomEvents(c)], now, now + 30 * 86_400_000, 50).sort((a, b) => a.start - b.start), x = l[0]; return x ? [big(new Date(x.start).toDateString() === new Date().toDateString() ? hm(x.start) : day(x.start, { month: 'numeric', day: 'numeric' })), sub(raw(x.ev.title)), l[1] ? sub(tr('다음'), ' ', raw(l[1].ev.title)) : null] : []; },
  async todo() { const c = need(), l = (await import('../talk/room-plus.ts')).savedTodos(c).filter((x) => !x.done); return l.length ? [big(String(l.length)), ...l.slice(0, 2).map((x) => sub(raw(x.text.slice(0, 40))))] : []; },
  async memo() { const v = get(MEMO); return v ? [h('span', { class: 'wgt-memo' }, raw(v))] : [sub('눌러서 쪽지를 남겨요')]; },
  async alarm() { const c = need(), [a, r] = await Promise.all([import('../talk/app/alarm.ts'), import('../talk/ring.ts')]), l = r.alarmsOf(c).map((x) => ({ x, at: a.nextRing(x, Date.now()) })).filter((y) => y.at !== null).sort((p, q) => p.at! - q.at!)[0]; return l ? [big(hm(l.at!)), sub(day(l.at!)), l.x.label ? sub(raw(l.x.label)) : null] : []; },
  async unread() { const c = need(), n = [...c.rooms.values()].filter((r) => !r.invite).reduce((s, r) => s + r.unread, 0); return [big(String(n)), sub(n ? '읽지 않은 메시지' : '모두 읽었어요')]; },
  async wallet() { const s = await (await import('../api/index.ts')).api.summary(); return [big(`${s.points.toLocaleString()}P`), sub(tr('할인권 {0}장').replace('{0}', String(s.coupons)))]; },
  async attend() { const a = (await (await import('../api/index.ts')).api.summary()).attendance; return [a.streak ? big(tr('{0}일째').replace('{0}', String(a.streak))) : null, sub(a.todayClaimed ? '오늘 출석했어요' : '오늘 도장을 찍어 주세요')]; },
  async lotto() { const m = await import('../pages/home-top.ts'); return [h('span', { class: 'wgt-balls' }, ...m.todayLucky().map((n) => m.xball(n)))]; },
  async fortune() { const [{ personal, todayCommon }, { readProfile }] = await Promise.all([import('../fortune/calc.ts'), import('../fortune/profile.ts')]), b = readProfile(), now = new Date(); if (!b) return [big(`${todayCommon(now).pillar}일`), sub('생일을 넣으면 내 운세가 나와요')]; const p = personal(b, now); return [big(`${p.zodiac.animal}띠`), sub(p.relation.title), sub(tr('행운의 숫자 {0}').replace('{0}', String(p.lucky.number)))]; },
  async news() { const f = await (await import('./livebar.ts')).liveFeed(); return [...(f?.news ?? []), ...(f?.open ?? [])].slice(0, 3).map((n) => h('a', { class: 'wgt-line', href: n.url, target: '_blank', rel: 'noopener noreferrer' }, h('b', {}, raw(n.title)))); },
  async steps() { const { loadHealth, empty } = await import('../health/health.ts'), s = loadHealth(), d = s.days[(await import('../config.ts')).kstDay(Date.now())] ?? empty(); return [big(d.steps.toLocaleString()), sub(tr('목표 {0}보').replace('{0}', s.goals.steps.toLocaleString())), h('progress', { max: s.goals.steps, value: Math.min(d.steps, s.goals.steps), 'aria-hidden': 'true' })]; },
  async rank() { const [{ api }, { insignia, RANKS }] = await Promise.all([import('../api/index.ts'), import('./rank.ts')]), v = await api.raw<{ rank: number; earned: number; at: number[] }>('GET', '/v1/ranks'), next = v.at[v.rank + 1]; return [insignia(v.rank), h('b', {}, RANKS[v.rank]![0]), sub(next === undefined ? '가장 높은 계급이에요' : tr('다음까지 {0}P').replace('{0}', Math.max(0, next - v.earned).toLocaleString()))]; },
  async mission() { const v = await (await import('../api/index.ts')).api.missions(), left = v.missions.find((x) => !x.done); return [big(`${v.missions.filter((x) => x.done).length}/${v.missions.length}`), sub(left ? left.name : '모두 끝냈어요')]; },
  async type16() { const c = need(), { readResult, TYPES } = await import('../talk/app/type16.ts'), r = readResult(JSON.parse(get(`kkb-type16:${c.session.userId}`) || 'null')); return r ? [h('img', { src: `./type16/${r.t}.svg`, alt: '', loading: 'lazy' }), big(r.t), sub(TYPES[r.t][0])] : []; },
  async board() { const c = need(), f = await import('../pages/forum.ts'); return (await f.latest(c, 3)).map((x) => h('a', { class: 'wgt-line', href: x.href }, h('b', {}, raw(x.title)))); },
  async photo() { const c = need(), [{ memory }, { photoGrid }] = await Promise.all([import('../pages/photos.ts'), import('../pages/post-card.ts')]), m = memory(c); return m ? [photoGrid(c, [m.url]), h('span', { class: 'wgt-cap' }, m.years ? tr('{0}년 전 오늘').replace('{0}', String(m.years)) : tr('최근 사진'))] : []; },
  async parcel() { const c = need(), p = await import('../talk/app/parcel.ts'), l = p.readParcels(c.account.get(p.PARCELS)).filter((x) => !x.got); return l.length ? [big(String(l.length)), sub(l[0]!.name ? raw(l[0]!.name) : p.COURIERS[l[0]!.courier][0])] : []; },
  async auction(box) { const t = await import('./live-time.ts'), v = big(''), s = sub(''); every(box, () => { const on = t.liveNow(); v.textContent = on ? tr('진행 중') : t.mmss(t.nextAuctionMs()); s.textContent = tr(on ? '지금 들어갈 수 있어요' : '뒤에 시작해요'); }); return [v, s]; },
  async games() { return [h('span', { class: 'wgt-row' }, ...([['#/arcade', '🎯', '미니 게임'], ['#/trivia', '❓', '퀴즈'], ['#/play?tab=3d', '🏎️', '3D 게임'], ['#/play?tab=board', '🎲', '보드']] as const).map(([to, e, name]) => h('a', { href: to }, emoji3d(e, 40), h('small', {}, name))))]; },
  async ad() { return [(await import('./ads.ts')).adCarousel('bottom')]; },
};
/** 아직 넣은 것이 없을 때 할 일을 알린다 */
const EMPTY: Record<string, string> = { dday: '기념일을 넣어 보세요', birthday: '친구가 생일을 공개하면 여기에 보여요', plan: '다가오는 일정이 없어요', todo: '남은 할 일이 없어요', alarm: '알람을 맞춰 보세요', type16: '테스트를 해 보세요', board: '아직 새 글이 없어요', photo: '사진첩에 사진을 넣어 보세요', parcel: '기다리는 택배가 없어요' };
/** 안에 단추나 링크가 따로 있어 칸 전체를 링크로 만들지 않는 위젯 */
const OPEN = ['board', 'news', 'games', 'ad', 'memo'];

function card(id: string, again: () => void, fill = false): HTMLElement {
  const w = WIDGETS[id]!, box = h('span', { class: 'wgt-b' }, h('small', {}, '불러오는 중')), cls = `wgt wgt-${id}${w.wide || fill ? ' is-wide' : w.tall ? ' is-tall' : ''}`, head = h('span', { class: 'wgt-h' }, menuIcon(w.e, 18), h('span', {}, w.name));
  void FILL[id]!(box).then((c) => set(box, ...(c.some(Boolean) ? c : [h('small', {}, EMPTY[id] ?? '아직 없어요')])), () => set(box, h('small', {}, client ? '잠시 뒤에 다시 보여 드릴게요' : '로그인하면 보여요')));
  if (id === 'memo') return h('button', { type: 'button', class: cls, onclick: () => editMemo(again) }, head, box);
  return OPEN.includes(id) || !w.to ? h('div', { class: cls }, head, box) : h('a', { class: cls, href: w.to }, head, box);
}
function editMemo(done: () => void) {
  const t = h('textarea', { class: 'inp', rows: 5, maxlength: 300, 'aria-label': '메모' }); t.value = get(MEMO);
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '메모'), h('p', { class: 'muted' }, '이 기기에만 남고 다른 사람은 볼 수 없어요.'), t, h('button', { type: 'button', class: 'btn btn--block', onclick: () => { put(MEMO, t.value.trim()); m.close(); done(); } }, '저장')), { label: '메모' });
}

/** 위젯 고르기 표: 체크하면 놓이고, 위아래 단추로 차례를 바꾼다. 관리자 화면과 회원 화면이 함께 쓴다 */
export function widgetPicker(on: readonly string[], all: readonly string[]): { el: HTMLElement; get: () => string[] } {
  let rows = [...on.filter((x) => all.includes(x)), ...all.filter((x) => !on.includes(x))]; const pick = new Set(on), el = h('ul', { class: 'wgt-pick' });
  const move = (id: string, by: number) => { const i = rows.indexOf(id), j = i + by; if (j < 0 || j >= rows.length) return; [rows[i], rows[j]] = [rows[j]!, rows[i]!]; draw(); el.querySelector<HTMLElement>(`[data-k="${id}${by}"]`)?.focus(); };
  const draw = () => set(el, ...rows.map((id, i) => { const w = WIDGETS[id]!, b = h('input', { type: 'checkbox', checked: pick.has(id), onchange: () => { if (b.checked) pick.add(id); else pick.delete(id); } });
    const go = (by: number, name: string, off: boolean) => h('button', { type: 'button', class: 'icon-btn', 'data-k': `${id}${by}`, disabled: off, 'aria-label': `${tr(w.name)} ${tr(name)}`, onclick: () => move(id, by) }, lucide(by < 0 ? 'chevron-up' : 'chevron-down'));
    return h('li', {}, h('label', {}, b, menuIcon(w.e, 22), h('span', {}, h('b', {}, w.name), h('small', {}, w.say))), go(-1, '위로', !i), go(1, '아래로', i === rows.length - 1)); }));
  draw(); return { el, get: () => rows.filter((x) => pick.has(x)) };
}

/** 화면에 놓는 위젯 묶음. 아무것도 고르지 않았으면 고르기 단추만 */
export function widgetBoard(at: Screen): HTMLElement {
  const el = h('section', { class: 'wgs', 'aria-label': '내 위젯' }); let admin: Plan | null = null; const pass = at === 'home' && TALK ? memCard() : null;
  const usable = (id: string) => { const to = WIDGETS[id]!.to; return !to || routeOn(to); };
  let last = '', seen = false; // 다른 기기에서 바꾼 것이 뒤늦게 오면 다시 그린다
  const off = () => { removeEventListener('kkb-talk', sync); removeEventListener('hashchange', left); };
  const sync = () => { if (!el.isConnected && seen) return off(); lift(); if (JSON.stringify(mine()) !== last) draw(); };
  const left = () => { setTimeout(() => { if (!el.isConnected) off(); }, 1000); }; // 다른 화면으로 가면 그만 듣는다
  addEventListener('kkb-talk', sync); addEventListener('hashchange', left);
  const draw = () => { seen ||= el.isConnected; lift(); last = JSON.stringify(mine()); const l = shown(at, admin, mine()).filter(usable), low = l.filter((id) => !WIDGETS[id]!.wide && !WIDGETS[id]!.tall), odd = low.length % 2 ? low.at(-1) : ''; set(el, pass, h('div', { class: 'wgs-h' }, h('h2', {}, '내 위젯'), h('button', { type: 'button', class: 'wgs-edit', onclick: edit }, lucide('sliders-horizontal'), h('span', {}, '위젯 고르기'))), l.length ? h('div', { class: 'wgs-g' }, ...l.map((id) => card(id, draw, id === odd))) : null); };
  const edit = () => {
    const before = shown(at, admin, mine()), p = widgetPicker(before, pool(admin).filter(usable)); let reset = false;
    const keep = (l: string[] | undefined) => { const now = { ...mine() }; if (l) now[at] = l; else delete now[at]; put(KEY, Object.keys(now).length ? JSON.stringify(now) : ''); if (client) put(DIRTY, client.session.userId); failed = 0; upload(); draw(); };
    // 저장을 누르지 않고 닫아도 고른 것은 남는다. 지금 꺼 둔 기능의 위젯은 지우지 않는다
    const done = () => { const l = p.get(); if (reset || l.join() === before.filter(usable).join()) return; keep([...l, ...before.filter((x) => !usable(x))]); toast('위젯을 바꿨어요.'); };
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, tr('{0} 화면 위젯').replace('{0}', tr(SCREENS[at]))), h('p', { class: 'muted' }, '보고 싶은 것을 고르고 차례를 바꿔요. 고른 것은 내 계정에 저장돼 다른 기기에서도 보여요.'), mine()?.[at] ? h('button', { type: 'button', class: 'wgs-edit', onclick: () => { reset = true; keep(undefined); m.close(); } }, '처음 배치로') : null, p.el, h('button', { type: 'button', class: 'btn btn--block', onclick: () => m.close() }, '저장')), { label: '위젯 고르기', onClose: done });
  };
  void deskInfo().then((d) => { admin = d.widgets; draw(); }, draw); return el;
}

/** 관리자: 화면마다 기본 배치와 쓰지 않을 위젯 */
export function widgetAdmin(save: (plan: Plan) => Promise<void>): HTMLElement {
  const box = h('div', { class: 'adm-w' }, h('p', { class: 'muted' }, '불러오는 중'));
  void deskInfo(true).then(({ widgets }) => {
    const use = widgetPicker(pool(widgets), Object.keys(WIDGETS)), part = (Object.keys(SCREENS) as Screen[]).map((k) => ({ k, p: widgetPicker(shown(k, widgets, null), Object.keys(WIDGETS)) }));
    const go = h('button', { type: 'button', class: 'btn btn--block', onclick: () => { go.disabled = true; const on = use.get(); void save({ ...Object.fromEntries(part.map(({ k, p }) => [k, p.get()])), off: Object.keys(WIDGETS).filter((x) => !on.includes(x)) }).then(() => toast('위젯 배치를 저장했어요.'), (e: Error) => toast(e.message, 'err')).finally(() => { go.disabled = false; }); } }, '저장');
    set(box, ...part.map(({ k, p }) => h('details', { class: 'pc-more' }, h('summary', {}, tr('{0} 화면 기본 배치').replace('{0}', tr(SCREENS[k]))), p.el)), h('details', { class: 'pc-more' }, h('summary', {}, '회원이 쓸 수 있는 위젯'), h('p', { class: 'muted' }, '체크를 빼면 모든 회원의 화면에서 사라져요.'), use.el), go);
  });
  return box;
}
