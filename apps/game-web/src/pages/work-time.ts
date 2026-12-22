/** 업무 공간의 근태 화면: 매장 QR, 근무표, 지금 일하는 사람, 연차, 한 달 기록. 규칙은 talk/work-time.ts */
import { h, raw, toast, tr, locale } from '../ui/dom.ts';
import { saveFile } from '../ui/app-shell.ts';
import { openModal } from '../ui/modal.ts';
import { qrImg, readQr } from '../ui/qr.ts';
import { txnId } from '../talk/session.ts';
import { stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { KitError } from '../talk/kit/errors.ts';
import { closedAt, dayOf, SHIFT_MAX, W_CLOCK, type Doc, type WorkSet } from '../talk/work-data.ts';
import { CODE, dateOf, lateOf, leaveDays, mondayOf, netOf, newCode, nowOf, onLeave, planKey, planOn, proofOf, QR_KEEP, QR_MS, readPlan, setPlan, timeCsv, extraOf, WARN, weekOf, W_OK, W_PLAN, type Fixed, type Range, absentDays, earlyOf, SHIFTS } from '../talk/work-time.ts';
import { loaded, loadSince } from '../talk/work-bot.ts';
import { action, dialog, events, field } from './club.ts';

export interface Ctx { c: MatrixClient; r: Room; me: string; boss: boolean; all: string[]; set: WorkSet; name: (u: string) => string; shift: Fixed[]; /** 지난 기록을 더 불러온 뒤 다시 센 것 */ fresh: () => Fixed[]; leave: Doc[]; over: Doc[]; now: number; redraw: () => void; setup: (v: Partial<WorkSet>) => Promise<unknown>; ask: ((kind: 'leave' | 'over' | 'fix') => Promise<void>) | null }
const fmt = (t: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', ...o }).format(t);
const dayName = (t: number) => fmt(t, { month: 'long', day: 'numeric', weekday: 'short' }), clock = (t: number) => fmt(t, { hour: 'numeric', minute: '2-digit' });
const noon = (day: number) => day * 86_400_000 + 3 * 3_600_000, long = (ms: number) => `${Math.floor(ms / 3_600_000)}시간 ${Math.floor(ms / 60_000) % 60}분`;
/** 이 달 사람별 근태 기록만 '2026년 12월 근태 기록' 제목과 함께 따로 담아 인쇄한다(메뉴·단추·오늘·근무표 카드는 빼고). 인쇄 창이 닫히면 치운다 */
function printCards(month: string) {
  const box = h('div', { class: 'wk-print' }, h('h2', {}, tr('{0} 근태 기록').replace('{0}', month))); for (const d of document.querySelectorAll<HTMLElement>('details.wk-card')) { const x = d.cloneNode(true) as HTMLElement; if (x instanceof HTMLDetailsElement) x.open = true; x.querySelectorAll('button, .btn, input, select').forEach((b) => b.remove()); box.append(x); }
  document.body.append(box); document.documentElement.classList.add('wk-printing');
  const done = () => { box.remove(); document.documentElement.classList.remove('wk-printing'); removeEventListener('afterprint', done); }; addEventListener('afterprint', done); print(); setTimeout(done, 60_000);
}
const card = (title: string, ...kids: (Node | null)[]) => h('section', { class: 'wk-card' }, h('h3', {}, title), ...kids), note = (t: string) => h('p', { class: 'bd-note' }, t);
const HOW = { am: '오전 반차', pm: '오후 반차', off: '휴가' }, NOW = { work: '일하는 중', away: '외근 중', absent: '아직 출근 전', leave: '휴가', soon: '근무 예정', done: '퇴근', none: '근무 없음' };
const time = (label: string, value: string) => h('input', { type: 'time', class: 'inp', 'aria-label': label, value }), date = (label: string) => h('input', { type: 'date', class: 'inp', 'aria-label': label });
const plan = (x: Pick<Ctx, 'r'>, u: string) => readPlan(stateOf(x.r, W_PLAN, planKey(u)));
/** 보고 있는 달과 주. 화면을 다시 그려도 남게 둔다 */
const at = { month: 0, week: 0 };

/** 출근·퇴근 단추. code는 매장 QR로 열었을 때의 번호 */
export function punchBox(x: Ctx, code: string, used: () => void): HTMLElement {
  const last = x.shift.filter((y) => y.user === x.me && !y.out && x.now - y.in < SHIFT_MAX).at(-1), v = last ? 'out' : 'in';
  const send = async (with_: string, away: boolean) => {
    await x.c.event(x.r.id, W_CLOCK, { v, ...(with_ ? { q: await proofOf(with_, x.me, x.r.id) } : {}), ...(away ? { away: true } : {}) }, txnId());
    used(); toast(last ? '퇴근을 적었어요.' : '출근을 적었어요.');
  };
  const ask = () => {
    const input = field('매장 화면의 번호 8자', 8), file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
    file.onchange = () => void (async () => { const f = file.files?.[0]; file.value = ''; if (!f) return; const got = CODE.exec(await readQr(f))?.[1]; if (got) input.value = got; else toast('QR을 읽지 못했어요. 번호를 적어 주세요.', 'err'); })();
    dialog(last ? '매장에서 퇴근하기' : '매장에서 출근하기', [h('p', {}, '매장 화면의 QR을 휴대폰 카메라로 찍거나, 아래에 번호를 적어 주세요. 번호는 30초마다 바뀌어요.'), h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => file.click() }, 'QR 사진 찍기'), file, input], async () => {
      const got = CODE.exec(input.value.trim().toUpperCase())?.[1]; if (!got) throw new KitError('required', '번호 8자를 적어 주세요.'); await send(got, false);
    });
  };
  const qr = x.set.qr && !code;
  return h('div', { class: 'wk-punch' }, h('p', {}, last ? last.away ? `${clock(last.in)}에 외근으로 출근했어요.` : `${clock(last.in)}에 출근했어요.` : '아직 출근 전이에요.'),
    x.set.qr && last && !last.away ? note(last.qr ? '매장에서 확인된 출근이에요.' : '매장 화면이 아직 확인하지 않은 출근이에요.') : null, code ? note('매장 QR을 읽었어요. 1분 안에 눌러 주세요.') : null,
    h('div', { class: 'club-row' }, action(last ? '퇴근하기' : '출근하기', async () => qr ? ask() : send(code, false), 'btn--primary'), x.set.qr ? action(last ? '밖에서 퇴근' : '외근으로 출근', () => send('', true)) : null));
}

/** 매장에 켜 두는 화면. 30초마다 QR을 바꾸고, 찍은 사람의 기록을 확인해 준다 */
function storeScreen(x: Ctx) {
  const codes: { code: string; at: number }[] = [], seen = new Set<string>(), box = h('div', { class: 'wk-qr' }), log = h('p', { role: 'status' }, '찍으면 여기에 이름이 나와요.');
  let busy = false, lock: { release(): Promise<void> } | null = null;
  const tick = async () => {
    const now = Date.now();
    if (!codes.length || now - codes[0]!.at >= QR_MS) {
      codes.unshift({ code: newCode(), at: now }); while (codes.length && now - codes.at(-1)!.at > QR_KEEP) codes.pop();
      box.replaceChildren(qrImg(`${location.origin}${location.pathname}#/work/${encodeURIComponent(x.r.id)}/in/${codes[0]!.code}`, '출퇴근 QR 코드', 240), h('b', { class: 'num' }, raw(codes[0]!.code)));
    }
    if (busy) return; busy = true;
    try {
      const r = x.c.rooms.get(x.r.id); if (!r) return; const evs = events(r), done = new Set(evs.filter((e) => e.type === W_OK && e.sender === x.me).map((e) => e.content.ref));
      for (const e of evs) {
        if (e.type !== W_CLOCK || e.redacted || typeof e.content.q !== 'string' || done.has(e.event_id) || seen.has(e.event_id) || now - e.origin_server_ts > QR_KEEP * 2) continue;
        const proofs = await Promise.all(codes.map((k) => proofOf(k.code, e.sender, r.id))); if (!proofs.includes(e.content.q)) { seen.add(e.event_id); continue; }
        await x.c.event(r.id, W_OK, { ref: e.event_id }, `ok-${e.event_id.slice(1)}`); seen.add(e.event_id);
        log.replaceChildren(raw(`${x.name(e.sender)} · ${clock(e.origin_server_ts)}`));
      }
    } catch { /* 연결이 끊겼으면 다음 차례에 다시 확인한다 */ } finally { busy = false; }
  };
  const timer = setInterval(() => void tick(), 2000);
  openModal(h('section', { class: 'sheet club' }, h('h2', {}, '출퇴근 QR'), box, log, note('이 화면을 켜 둔 동안만 확인돼요. 매장 태블릿이나 컴퓨터에 켜 두세요.')), { label: '출퇴근 QR', onClose: () => { clearInterval(timer); void lock?.release(); } });
  void tick();
  void (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
}

function planForm(x: Ctx) {
  const pick = (list: [string, string][], checked: (v: string) => boolean) => list.map(([v, t]) => { const el = h('input', { type: 'checkbox' }); el.checked = checked(v); return { v, el, row: h('label', {}, el, raw(t)) }; });
  const who = pick(x.all.map((u) => [u, x.name(u)]), () => false), dows = pick([1, 2, 3, 4, 5, 6, 0].map((d) => [String(d), fmt(noon(d + 3), { weekday: 'short' })]), (v) => v !== '0' && v !== '6');
  const a = time('시작', '09:00'), b = time('끝', '18:00'), rest = h('input', { type: 'checkbox' }), from = date('첫날 (비우면 매주)'), to = date('마지막 날');
  const min = (v: string) => { const [p, q] = v.split(':').map(Number); if (!Number.isInteger(p) || !Number.isInteger(q)) throw new KitError('required', '시각을 넣어 주세요.'); return p! * 60 + q!; };
  const day = (v: string) => v ? dayOf(Date.parse(`${v}T12:00:00+09:00`)) : 0;
  dialog('근무표 짜기', [h('fieldset', { class: 'wk-pick' }, h('legend', {}, '일할 사람'), ...who.map((k) => k.row)), h('fieldset', { class: 'wk-pick wk-dows' }, h('legend', {}, '요일'), ...dows.map((k) => k.row)),
    h('div', { class: 'club-row' }, ...SHIFTS.map(([n, s1, s2]) => h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => { (a as HTMLInputElement).value = s1; (b as HTMLInputElement).value = s2; rest.checked = false; } }, n))),
    h('div', { class: 'wk-two' }, h('label', {}, '시작', a), h('label', {}, '끝', b)), h('label', { class: 'wk-check' }, rest, '쉬는 날로 하기'), h('div', { class: 'wk-two' }, h('label', {}, '첫날 (비우면 매주)', from), h('label', {}, '마지막 날', to)),
    note('매주 같은 시간이면 날짜를 비워 두세요. 교대 근무는 날짜를 정해 주마다 넣어요. 끝이 시작보다 이르면 다음 날 끝나요.')], async () => {
    const users = who.filter((k) => k.el.checked).map((k) => k.v), days = dows.filter((k) => k.el.checked).map((k) => Number(k.v)), r: Range | null = rest.checked ? null : [min(a.value), min(b.value)], f = day(from.value), t = day(to.value) || f;
    if (!users.length || !days.length) throw new KitError('required', '사람과 요일을 골라 주세요.');
    if (r && r[0] === r[1]) throw new KitError('invalid', '시작과 끝 시각을 확인해 주세요.');
    if ((!f && to.value) || t < f || t - f > 92) throw new KitError('invalid', '날짜는 석 달까지 정할 수 있어요.');
    for (const u of users) await x.c.setState(x.r.id, W_PLAN, setPlan(plan(x, u), days, r, f, t, dayOf(x.now)), planKey(u));
    toast('근무표를 바꿨어요.');
  });
}

export function clockTab(x: Ctx, code: string, used: () => void): (Node | null)[] {
  const today = dayOf(x.now), rest = x.set.rest, d = new Date(x.now + 9 * 3_600_000), edge = (m: number) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1) - 9 * 3_600_000, from = edge(at.month), to = edge(at.month + 1), year = d.getUTCFullYear();
  const go = (k: 'month' | 'week', n: number) => async () => { at[k] += n; x.redraw(); }, plans = new Map(x.all.map((u) => [u, plan(x, u)])), of = (u: string) => plans.get(u)!, late = (y: Fixed) => plans.has(y.user) ? lateOf(y, x.shift, of(y.user), x.leave) : 0, early = (y: Fixed) => plans.has(y.user) ? earlyOf(y, x.shift, of(y.user), x.leave) : 0;
  const week = weekOf(x.shift, x.me, x.now, rest), monday = mondayOf(today) + at.week * 7, many = x.boss ? x.all.filter((u) => weekOf(x.shift, u, x.now, rest) >= WARN) : week >= WARN ? [x.me] : [];
  const daily = Array.from({ length: 7 }, (_, i) => monday + i).map((day) => ({ day, list: x.all.flatMap((u) => { const p = planOn(of(u), day), off = onLeave(x.leave, u, day); return p || off ? [{ u, p, off }] : []; }).sort((a, b) => (a.p?.from ?? 0) - (b.p?.from ?? 0)) }));
  const left = (u: string) => { const has = x.set.people[u]?.off; if (!has) return ''; const n = leaveDays(x.leave, u, of(u), year); return `${year}년 연차 ${has}일 가운데 ${n}일 썼어요. ${has - n}일 남았어요.`; };
  const inMonth = (y: Doc) => y.from < to && y.to >= from, people = x.boss ? x.all : [x.me];
  if (!loaded(x.r, Math.min(from, monday * 86_400_000 - 9 * 3_600_000))) void loadSince(x.c, x.r, Math.min(from, monday * 86_400_000 - 9 * 3_600_000)).catch(() => {}); // 서버는 처음에 최근 소식만 준다
  return [
    card('오늘', punchBox(x, code, used), x.ask ? h('div', { class: 'club-row' }, action('출퇴근 고치기 요청', () => x.ask!('fix')), action('추가 근무 신청', () => x.ask!('over')), action('휴가 신청', () => x.ask!('leave'))) : null),
    x.boss ? card('지금 일하는 사람', h('ul', { class: 'wk-rows wk-now' }, ...x.all.map((u) => { const s = nowOf(u, x.shift, of(u), x.leave, x.now), y = x.shift.filter((k) => k.user === u && k.day === today).at(0), p = planOn(of(u), today); return h('li', {}, h('b', {}, raw(x.name(u))), h('span', { class: 'wk-tag', 'data-s': s === 'work' || s === 'away' ? 'ok' : s === 'absent' ? 'no' : '' }, NOW[s]), h('small', {}, y ? late(y) ? `${clock(y.in)} 출근, ${late(y)}분 늦음` : `${clock(y.in)} 출근` : p ? `${clock(p.from)}부터 근무` : '')); })), x.set.qr ? action('매장에 QR 띄우기', async () => storeScreen(x), 'btn--primary') : null) : null,
    card('이번 주', h('p', {}, `이번 주에 ${long(week)} 일했어요.`), many.length ? h('p', { class: 'wk-warn' }, raw(many.map((u) => `${x.name(u)} ${long(weekOf(x.shift, u, x.now, rest))}`).join(', '))) : null, many.length ? note('주 52시간에 가까워요. 직원이 5명보다 적은 곳처럼 이 한도가 적용되지 않는 곳도 있으니 확인해 주세요.') : null),
    card('근무표', h('div', { class: 'wk-month' }, action('이전 주', go('week', -1)), h('b', {}, raw(`${fmt(noon(monday), { month: 'numeric', day: 'numeric' })} ~ ${fmt(noon(monday + 6), { month: 'numeric', day: 'numeric' })}`)), action('다음 주', go('week', 1))),
      daily.some((k) => k.list.length) ? h('ul', { class: 'wk-rows' }, ...daily.filter((k) => k.list.length).map((k) => h('li', { 'aria-current': k.day === today ? 'date' : undefined }, h('b', {}, dayName(noon(k.day))), h('div', { class: 'wk-day' }, ...k.list.map((y) => h('span', { 'data-me': String(y.u === x.me) }, raw(x.name(y.u)), ' ', y.p ? raw(`${clock(y.p.from)}~${clock(y.p.to)}`) : null, y.off ? h('small', {}, HOW[y.off.how ?? 'off']) : null)))))) : note('이 주에는 정한 근무가 없어요.'),
      x.boss ? action('근무표 짜기', async () => planForm(x)) : null),
    card('연차', ...people.map((u) => h('div', { class: 'club-row' }, x.boss ? h('b', {}, raw(x.name(u))) : null, h('p', {}, left(u) || '정한 연차가 없어요.'), x.boss ? action('연차 정하기', async () => {
      const n = h('input', { type: 'number', class: 'inp', min: 0, max: 100, step: 0.5, 'aria-label': '한 해 연차 (일)', value: x.set.people[u]?.off ?? '' });
      dialog('연차 정하기', [h('label', {}, '한 해 연차 (일)', n), note('회사 규칙에 맞는 날수를 직접 적어 주세요. 앱이 법에 맞는지 계산하지 않아요.')], async () => {
        const v = Number(n.value || 0); if (!(v >= 0 && v <= 100 && Number.isInteger(v * 2))) throw new KitError('invalid', '0부터 100까지, 0.5일 단위로 적어 주세요.');
        const { off: _, ...p } = x.set.people[u] ?? { dept: '', title: '' }; await x.setup({ people: { ...x.set.people, [u]: { ...p, ...(v ? { off: v } : {}) } } });
      });
    }) : null)), note('승인된 휴가만 세요. 근무표가 없으면 공휴일과 주말은 빼고 세요.')),
    h('div', { class: 'wk-month' }, action('이전 달', go('month', -1)), h('b', {}, fmt(from, { year: 'numeric', month: 'long' })), at.month < 0 ? action('다음 달', go('month', 1)) : null),
    closedAt(x.set, from + 43_200_000) ? note('마감한 달이에요. 고치기·추가 근무 요청과 승인을 받지 않아요.') : null,
    x.boss ? h('div', { class: 'club-row' }, action(closedAt(x.set, from + 43_200_000) ? '마감 풀기' : '이 달 마감', async () => { const m = new Date(from + 43_200_000 + 9 * 3600_000).toISOString().slice(0, 7);
      await x.setup({ closed: x.set.closed.includes(m) ? x.set.closed.filter((y) => y !== m) : [...x.set.closed, m].sort().slice(-60) }); toast(x.set.closed.includes(m) ? '마감을 풀었어요.' : '이 달을 마감했어요.'); })) : null,
    ...people.map((u) => {
      const s = x.shift.filter((y) => y.user === u && y.in >= from && y.in < to), off = x.leave.filter((y) => y.by === u && inMonth(y)), over = x.over.filter((y) => y.by === u && inMonth(y)), gone = absentDays(u, x.shift, of(u), x.leave, from, to, x.now);
      const marks = [s.filter((y) => late(y)).length ? tr('지각 {0}번').replace('{0}', String(s.filter((y) => late(y)).length)) : '', s.filter((y) => early(y)).length ? tr('조퇴 {0}번').replace('{0}', String(s.filter((y) => early(y)).length)) : '', gone.length ? tr('결근 {0}일').replace('{0}', String(gone.length)) : ''].filter(Boolean).join(' · ');
      const ex = s.reduce((a, y) => { const e = extraOf(y, rest); return { night: a.night + e.night, holiday: a.holiday + e.holiday, over: a.over + e.over }; }, { night: 0, holiday: 0, over: 0 });
      const exLine = ([['night', '야간'], ['holiday', '휴일'], ['over', '연장']] as const).filter(([k]) => ex[k]).map(([k, n]) => `${tr(n)} ${long(ex[k])}`).join(' · ');
      return h('details', { class: 'wk-card' }, h('summary', {}, raw(x.name(u)), h('small', {}, `${new Set(s.map((y) => y.day)).size}일 · ${long(s.reduce((n, y) => n + (y.out ? netOf(y, rest) : 0), 0))}`), exLine ? h('small', {}, exLine) : null, marks ? h('small', { 'data-late': 'true' }, raw(marks)) : null),
        ...s.map((y) => h('div', {}, h('p', {}, `${dayName(y.in)} ${clock(y.in)}부터 ${y.out ? `${clock(y.out)}까지` : '(퇴근 기록 없음)'}`), h('div', { class: 'wk-day' }, late(y) ? h('small', { 'data-late': 'true' }, `${late(y)}분 늦음`) : null, early(y) ? h('small', { 'data-late': 'true' }, tr('{0}분 일찍 나감').replace('{0}', String(early(y)))) : null, y.away ? h('small', {}, '외근') : x.set.qr && !y.was ? h('small', {}, y.qr ? '매장에서 확인됨' : '매장 확인 안 됨') : null, y.was ? h('small', {}, y.was.length ? raw(`${tr('고치기 전')}: ${y.was.map((z) => `${clock(z.in)}~${z.out ? clock(z.out) : ''}`).join(', ')}`) : '없던 기록을 더함') : null))),
        ...over.map((y) => h('p', {}, `추가 근무 승인 ${dayName(y.from)} ${clock(y.from)}부터 ${clock(y.to)}까지`)), ...gone.map((d) => h('p', { class: 'wk-warn' }, `${dayName(noon(d))} ${tr('결근 (기록·휴가 없음)')}`)), ...off.map((y) => h('p', {}, h('span', {}, HOW[y.how ?? 'off']), ' ', raw(dayOf(y.from) === dayOf(y.to) ? dayName(y.from) : `${dayName(y.from)} ~ ${dayName(y.to)}`))), s.length + off.length + over.length ? null : note('기록이 없어요.'));
    }),
    note('야간은 밤 10시~아침 6시, 휴일은 일요일·공휴일, 연장은 하루 8시간을 넘긴 시간이에요. 급여 계산은 하지 않아요.'),
    note(rest ? '일한 시간은 4시간에 30분, 8시간에 1시간을 쉰 것으로 보고 뺐어요.' : '일한 시간에 쉬는 시간이 들어 있어요.'), note('출퇴근 시각은 서버가 적어요. 이 화면에서 다른 사람의 기록은 관리자에게만 보여요.'),
    h('div', { class: 'club-row' }, x.r.prev ? action('지난 기록 더 불러오기', () => x.c.older(x.r)) : null, action('인쇄·PDF로 저장', async () => { printCards(fmt(from, { year: 'numeric', month: 'long' })); }), action('이 달 기록을 표로 저장', async () => {
      if (!await loadSince(x.c, x.r, from)) throw new KitError('limit', '기록이 많아 다 불러오지 못했어요. 한 번 더 눌러 주세요.');
      const all = x.fresh(), mine = (u: string) => people.includes(u);
      await saveFile(`근무기록-${dateOf(dayOf(from)).slice(0, 7)}.csv`, new Blob([timeCsv(all.filter((y) => y.in >= from && y.in < to && mine(y.user)), { rest, name: x.name, late: (y) => lateOf(y, all, plan(x, y.user), x.leave), early: (y) => earlyOf(y, all, plan(x, y.user), x.leave), leave: x.leave.filter((y) => inMonth(y) && mine(y.by)), over: x.over.filter((y) => inMonth(y) && mine(y.by)) })], { type: 'text/csv' }));
    })),
  ];
}
