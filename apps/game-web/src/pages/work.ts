/** 업무 공간 (#/work): 혼자, 모임, 회사·매장. 쓰지 않는 기능은 공간마다 끈다 */
import '../club.css';
import '../work.css';
import { h, raw, toast, tr, locale } from '../ui/dom.ts';
import { message, roomHref, talkPage, time, txnId } from '../talk/session.ts';
import { isChat, kindOf, roomTitle, SHARED, stateOf, statesOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { KitError } from '../talk/kit/errors.ts';
import { books, closedAt, dayOf, docOf, DOCS, docState, KEEP, PARTS, readQuiet, readSet, sealOf, SHIFT_MAX, SPACE, tasksOf, tree, W, W_BOT, W_CLOCK, W_PAGE, W_QUIET, W_SET, type Doc, type Part, type SpaceKind } from '../talk/work-data.ts';
import { clockOf, dropPlan, entries, todayText } from '../talk/work-bot.ts';
import { applyFix } from '../talk/work-time.ts';
import { clockTab, punchBox } from './work-time.ts';
import { readFiles } from '../talk/app/club3.ts';
import { blank } from '../ui/blank.ts';
import { icBag } from '../ui/icons.ts';
import { action, confirmAction, dialog, field, inviteButton, kindState, link, power, str } from './club.ts';
import { nameOf, who } from './post-card.ts';
import { openDoc } from './work-doc.ts';
import { fileInput, fileRow, uploadFiles } from './post-tools.ts';

const href = (id = '') => `#/work${id ? `/${encodeURIComponent(id)}` : ''}`, clean = (v: string, max: number) => v.normalize('NFC').trim().slice(0, max);
const need = (v: string, what: string, max = 100) => { const x = clean(v, max); if (!x) throw new KitError('required', `${what} 적어 주세요.`); return x; };
const joined = (r: Room) => Object.keys(r.members).filter((u) => r.members[u]!.membership === 'join');
const pick = (type: string, label: string, value = '') => h('input', { type, class: 'inp', 'aria-label': label, value });
const select = (label: string, options: [string, string][], value = '') => { const s = h('select', { class: 'inp', 'aria-label': label }, ...options.map(([v, t]) => h('option', { value: v }, raw(t)))); s.value = value; return s; };
const fmt = (t: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', ...o }).format(t);
const dayName = (t: number) => fmt(t, { month: 'long', day: 'numeric', weekday: 'short' }), clockName = (t: number) => fmt(t, { hour: 'numeric', minute: '2-digit' }), clock24 = (t: number) => new Date(t + 9 * 3_600_000).toISOString().slice(11, 16);
const kst = (v: string, end = false) => Date.parse(`${v}T${end ? '23:59:59' : '00:00:00'}+09:00`) || 0;
const checks = (label: string, list: readonly [string, string][]) => {
  const x = list.map(([v, t]) => ({ v, t, el: h('input', { type: 'checkbox' }) }));
  return { el: h('fieldset', { class: 'wk-pick' }, h('legend', {}, label), ...(x.length ? x.map((k) => h('label', {}, k.el, raw(k.t))) : [h('p', {}, '고를 사람이 아직 없어요.')])), get: () => x.filter((k) => k.el.checked).map((k) => k.v) };
};
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const min = (v: string) => { const [x, y] = v.split(':').map(Number); if (!Number.isInteger(x) || !Number.isInteger(y)) throw new KitError('required', '시각을 넣어 주세요.'); return x! * 60 + y!; };
const card = (title: string, ...kids: (Node | string | null)[]) => h('section', { class: 'wk-card' }, h('h3', {}, title), ...kids), none = (t: string) => h('p', { class: 'bd-note' }, t);
const rows = (list: (HTMLElement | null)[]) => h('ul', { class: 'wk-rows' }, ...list);
/** 내가 아는 사람: 같은 방에 있는 사람 (아이디, 이름) */
const known = (c: MatrixClient, skip: (u: string) => boolean): [string, string][] => {
  const m = new Map<string, string>();
  for (const r of c.rooms.values()) if (!r.invite) for (const u of joined(r)) if (m.size < 300 && !skip(u)) m.set(u, nameOf(r, u));
  return [...m];
};
const seals = new Map<string, string>();

async function makeSpace(c: MatrixClient) {
  const n = field('공간 이름', 40), kind = select('쓰는 곳', (Object.keys(SPACE) as SpaceKind[]).map((k) => [k, SPACE[k][0]]), 'company'), p = checks('함께 쓸 사람', known(c, (u) => u === c.session.userId));
  kind.onchange = () => { p.el.hidden = kind.value === 'me'; };
  dialog('업무 공간 만들기', [n, kind, p.el], async () => {
    const free = Object.fromEntries([...Object.values(W), W_PAGE, W_CLOCK].map((t) => [t, 0])), k = kind.value as SpaceKind;
    location.hash = href(await c.create({ name: need(n.value, '공간 이름을', 40), preset: 'private_chat', invite: k === 'me' ? [] : p.get(), initial_state: [kindState('work'), { type: W_SET, state_key: '', content: { kind: k } }], power_level_content_override: { ...SHARED, events: { ...SHARED.events, ...free, [W_SET]: 50 } } }));
  });
}

export function workPage(id?: string, first = '', code = '') {
  let tab = (first === 'admin' || Object.hasOwn(PARTS, first) ? first : '') as Part | 'admin' | '', find = '', openDone = false;
  return talkPage('업무', (c) => {
    const me = c.session.userId, root = h('div', { class: 'club wk' }), add = (...x: (Node | null)[]) => root.append(...x.filter((y): y is Node => !!y)), redraw = () => c.onChange();
    if (!id) {
      const mine = [...c.rooms.values()].filter((r) => kindOf(r) === 'work' && !r.encrypted), name = (r: Room) => raw(str(r.title, 40) || '업무 공간');
      add(none(first === 'clock' ? '출퇴근은 업무 공간마다 기록해요. 공간을 고르면 바로 출근과 퇴근을 찍을 수 있어요.' : '할 일, 결재, 출퇴근, 회의실, 문서를 한곳에서 해요. 쓰지 않는 기능은 공간마다 끌 수 있어요.'),
        h('ul', { class: 'wk-list' }, ...mine.map((r) => h('li', {}, r.invite ? h('div', {}, h('b', {}, name(r)), inviteButton(c, r)) : h('a', { href: href(r.id) + (first === 'clock' ? '?do=clock' : '') }, h('b', {}, name(r)), h('small', {}, `${SPACE[readSet(stateOf(r, W_SET)).kind][0]} · ${joined(r).length}명`))))),
        mine.length ? null : blank(icBag, '아직 업무 공간이 없어요.'), action('업무 공간 만들기', () => makeSpace(c), 'btn--primary'));
      return [root];
    }
    const r = c.rooms.get(id);
    if (!r || r.encrypted || kindOf(r) !== 'work') { add(none('열 수 없는 업무 공간이에요.'), link('업무 공간 목록', href())); return [root]; }
    if (r.invite) { add(h('h2', {}, raw(str(r.title, 40))), inviteButton(c, r)); return [root]; }
    const boss = power(r, me) >= 50, set = readSet(stateOf(r, W_SET)), all = joined(r), others = all.filter((u) => u !== me), now = Date.now(), today = dayOf(now), on = (p: Part) => set.on.includes(p), n = (u: string) => nameOf(r, u);
    const mates: [string, string][] = others.map((u) => [u, n(u)]), idOf = (x: { key: string; by: string }) => x.key.slice(x.by.length + 1);
    const tasks = tasksOf(entries(r, W.task), entries(r, W.done)), signs = entries(r, W.sign), docs = entries(r, W.doc).map(docOf).filter((d) => d.title).sort((a, b) => b.at - a.at), plan = books(entries(r, W.book));
    const save = (type: string, v: object, k: string = txnId()) => c.setShared(r, type, k, v), drop = (type: string, k: string, ask: string) => action('지우기', async () => confirmAction(ask, () => c.setShared(r, type, k, null)));
    const setup = (v: Partial<typeof set>) => c.setState(r.id, W_SET, { ...set, ...v });
    const stateFor = (d: Doc) => { const k = JSON.stringify(d), seal = seals.get(k); if (seal) return docState(d, seal, signs); void sealOf(d).then((x) => { seals.set(k, x); redraw(); }); return null; };
    const off = docs.filter((d) => d.kind === 'leave' && stateFor(d)?.state === 'ok'), away = off.filter((d) => dayOf(d.from) <= today && dayOf(d.to) >= today), turn = docs.filter((d) => stateFor(d)?.next === me);
    const tabs: [typeof tab, string][] = [['', '오늘'], ...(Object.keys(PARTS) as Part[]).filter(on).map((p): [typeof tab, string] => [p, PARTS[p]]), ...(boss ? [['admin', '관리'] as [typeof tab, string]] : [])];
    if (!tabs.some(([k]) => k === tab)) tab = '';
    const go = (k: typeof tab) => () => { tab = k; redraw(); };
    add(h('h2', {}, raw(str(r.title, 40))), h('nav', { class: 'pc-pills', 'aria-label': '업무 메뉴' }, ...tabs.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(tab === k), onclick: go(k) }, t))));
    const managers = mates.filter(([u]) => power(r, u) >= 50), okOf = (kind: Doc['kind']) => docs.filter((d) => d.kind === kind && d.line.some((u) => power(r, u) >= 50) && stateFor(d)?.state === 'ok'); // 고치기와 추가 근무는 관리자가 결재한 것만
    const askDoc = async (first: Doc['kind'] = 'leave') => {
      const k = select('문서 종류', Object.entries(DOCS), first), t = field('제목', 80), b = field('내용', 3000, true), how = select('쉬는 방식', [['', '연차 (하루 이상)'], ['am', '오전 반차'], ['pm', '오후 반차'], ['off', '연차에서 빼지 않는 휴가']].map(([v, x]) => [v!, tr(x!)])), won = h('input', { type: 'number', class: 'inp', min: 0, inputmode: 'numeric', 'aria-label': '금액 (원)', placeholder: '금액 (원)' });
      const from = pick('date', '첫날'), to = pick('date', '마지막 날'), begin = pick('datetime-local', '시작한 때'), end = pick('datetime-local', '끝난 때'), last = h('label', {}, '마지막 날', to), line = [1, 2, 3].map((i) => h('select', { class: 'inp', 'aria-label': `${i}번째 결재` }));
      const days = h('div', { class: 'wk-two' }, h('label', {}, '첫날', from), last), span = h('div', { class: 'wk-two' }, h('label', {}, '시작한 때', begin), h('label', {}, '끝난 때', end)), hint = none('');
      const shape = () => {
        const timed = k.value === 'over' || k.value === 'fix', people = timed ? managers : mates; days.hidden = how.hidden = k.value !== 'leave'; span.hidden = !timed; won.hidden = k.value !== 'spend' && k.value !== 'buy'; last.hidden = how.value === 'am' || how.value === 'pm';
        hint.hidden = !timed; hint.textContent = tr(people.length ? k.value === 'fix' ? '그날의 바른 출근과 퇴근 시각을 적어 주세요. 승인되면 기록이 바뀌고, 고치기 전 기록도 남아요.' : '추가로 일할(일한) 시간을 적어 주세요. 관리자가 결재해요.' : '결재할 다른 관리자가 없어요.');
        line.forEach((x, i) => { const v = x.value; x.replaceChildren(...[['', tr(i ? '없음' : '고르세요')] as [string, string], ...people].map(([u, n]) => h('option', { value: u }, raw(n)))); x.value = people.some(([u]) => u === v) ? v : ''; });
      };
      k.onchange = how.onchange = shape; shape();
      dialog('결재 올리기', [k, t, how, days, span, hint, won, b, ...line.map((x, i) => h('label', {}, `${i + 1}번째 결재`, x))], async () => {
        const signers = [...new Set(line.map((x) => x.value).filter(Boolean))], timed = !span.hidden, a = timed ? Date.parse(begin.value) : kst(from.value), z = timed ? Date.parse(end.value) : kst(last.hidden ? from.value : to.value, true), amount = won.hidden ? 0 : Number(won.value || 0);
        if (!signers.length) throw new KitError('required', '결재할 사람을 골라 주세요.');
        if (!days.hidden && (!a || z < a)) throw new KitError('invalid', '쉬는 날짜를 확인해 주세요.');
        if (timed && !(z > a && z - a < SHIFT_MAX)) throw new KitError('invalid', '시작과 끝 시각을 확인해 주세요. 16시간보다 짧아야 해요.');
        if (k.value === 'fix' && z > Date.now()) throw new KitError('invalid', '지난 시각만 고칠 수 있어요.');
        if (timed && closedAt(set, a)) throw new KitError('invalid', '마감한 달이에요. 관리자에게 마감을 풀어 달라고 해 주세요.');
        if (!Number.isSafeInteger(amount) || amount < 0) throw new KitError('invalid', '금액을 확인해 주세요.');
        await save(W.doc, { kind: k.value, title: clean(t.value, 80) || (timed || !days.hidden ? DOCS[k.value as Doc['kind']] : need(t.value, '제목을', 80)), body: clean(b.value, 3000), line: signers, ...(days.hidden && !timed ? {} : { from: a, to: z }), ...(!days.hidden && how.value ? { how: how.value } : {}), ...(amount ? { amount } : {}) });
        toast('결재를 올렸어요.');
      });
    };
    const fresh = () => applyFix(clockOf(r), okOf('fix').sort((a, b) => a.at - b.at)), time_ = { c, r, me, boss, all, set, name: n, shift: on('clock') ? fresh() : [], fresh, leave: off, over: okOf('over'), now, redraw, setup, ask: on('doc') ? askDoc : null };

    if (tab === '') {
      const due = tasks.filter((t) => t.to.includes(me) && t.state !== 'done' && t.due && dayOf(t.due) <= today), soon = plan.filter((b) => !b.lost && b.end > now && dayOf(b.start) <= today), line = (k: Part, t: string) => on(k) ? h('button', { type: 'button', class: 'wk-line', onclick: go(k) }, t) : null;
      add(card('오늘 챙길 일', line('task', due.length ? `오늘까지 할 일 ${due.length}개` : '오늘까지인 할 일이 없어요'), line('doc', turn.length ? `내가 결재할 문서 ${turn.length}개` : '결재할 문서가 없어요'), line('book', soon.length ? `오늘 일정 ${soon.length}개` : '오늘 일정이 없어요'), away.length ? h('p', {}, raw(`오늘 쉬는 사람: ${away.map((d) => n(d.by) + (d.how === 'am' ? ` (${tr('오전 반차')})` : d.how === 'pm' ? ` (${tr('오후 반차')})` : '')).join(', ')}`)) : null),
        on('clock') ? card('출퇴근', punchBox(time_, code, () => { code = ''; })) : null);
      const q = readQuiet(r.mine.get(W_QUIET));
      if (set.kind !== 'me') add(card('퇴근 뒤 조용히', h('p', {}, q.on ? `${hm(q.from)}부터 ${hm(q.to)}까지${q.weekend ? ', 주말은 온종일' : ''} 이 공간의 알림을 울리지 않아요.` : '정한 시간에는 이 공간과 업무 대화방의 알림을 울리지 않아요.'), action(q.on ? '시간 바꾸기' : '켜기', async () => {
        const a = pick('time', '조용해지는 시각', hm(q.from)), b = pick('time', '다시 울리는 시각', hm(q.to)), o = h('input', { type: 'checkbox' }), w = h('input', { type: 'checkbox' }); o.checked = true; w.checked = q.weekend;
        dialog('퇴근 뒤 조용히', [h('label', {}, o, '조용히 쓰기'), h('label', {}, '조용해지는 시각', a), h('label', {}, '다시 울리는 시각', b), h('label', {}, w, '주말은 온종일')], () => c.setAccount(W_QUIET, { on: o.checked, from: min(a.value), to: min(b.value), weekend: w.checked }, r.id));
      })));
    }

    if (tab === 'task') {
      const row = (t: (typeof tasks)[number]) => h('li', {}, h('div', {}, h('b', {}, raw(t.title)), h('small', { 'data-late': String(!!t.due && t.state !== 'done' && dayOf(t.due) < today) }, raw([t.due ? `${dayName(t.due)}까지` : '', t.to.map(n).join(', ')].filter(Boolean).join(' · '))), t.note ? h('p', {}, raw(t.note)) : null),
        h('div', { class: 'club-row' }, h('span', { class: 'wk-tag' }, { todo: '시작 전', doing: '하는 중', done: '끝' }[t.state]),
          t.to.includes(me) && t.state === 'todo' ? action('시작하기', () => save(W.done, { s: 'doing' }, t.key)) : null,
          t.to.includes(me) ? action(t.state === 'done' ? '되돌리기' : '다 했어요', () => t.state === 'done' ? c.setShared(r, W.done, t.key, null) : save(W.done, { s: 'done' }, t.key)) : null,
          t.by === me ? drop(W.task, idOf(t), '이 할 일을 지울까요?') : null));
      const live = tasks.filter((t) => t.state !== 'done'), done = tasks.filter((t) => t.state === 'done');
      add(action('할 일 적기', async () => {
        const t = field('할 일', 100), b = field('덧붙일 말 (선택)', 1000, true), d = pick('date', '언제까지 (선택)'), p = checks('맡길 사람 (안 고르면 나)', [[me, '나'], ...mates]);
        dialog('할 일 적기', [t, b, h('label', {}, '언제까지 (선택)', d), p.el], () => save(W.task, { title: need(t.value, '할 일을'), note: clean(b.value, 1000), due: d.value ? kst(d.value, true) : 0, to: p.get() }));
      }, 'btn--primary'), live.length ? rows(live.map(row)) : none('남은 할 일이 없어요.'), done.length ? action(openDone ? '끝난 일 접기' : `끝난 일 ${done.length}개 보기`, async () => { openDone = !openDone; redraw(); }) : null, openDone ? rows(done.map(row)) : null, set.keep ? none(`끝난 지 ${set.keep}일이 지난 할 일은 저절로 정리돼요.`) : null);
    }

    if (tab === 'doc') {
      const view = (d: Doc) => {
        const s = stateFor(d), label = !s ? '확인 중' : s.state === 'ok' ? '승인' : s.state === 'no' ? '반려' : `${n(s.next)} 차례`;
        const sign = (ok: boolean) => action(ok ? '승인' : '반려', async () => {
          if (ok && (d.kind === 'fix' || d.kind === 'over') && d.from && closedAt(set, d.from)) throw new KitError('invalid', '마감한 달이라 승인할 수 없어요. 마감을 푼 뒤 승인해 주세요.');
          const t = field(ok ? '한마디 (선택)' : '반려하는 까닭', 100);
          dialog(ok ? '승인할까요?' : '반려할까요?', [h('p', {}, raw(d.title)), t], async () => { const note = ok ? clean(t.value, 100) : need(t.value, '까닭을'); await save(W.sign, { ok, note, seal: await sealOf(d) }, d.key); });
        });
        return h('li', {}, h('div', {}, h('b', {}, raw(d.title)), h('small', {}, raw([DOCS[d.kind], n(d.by), d.amount ? `${d.amount.toLocaleString('ko-KR')}원` : '', d.how ? tr({ am: '오전 반차', pm: '오후 반차', off: '연차에서 빼지 않는 휴가' }[d.how]) : '', d.from ? d.kind === 'fix' || d.kind === 'over' ? `${dayName(d.from)} ${clockName(d.from)} ~ ${clockName(d.to)}` : dayOf(d.from) === dayOf(d.to) ? dayName(d.from) : `${dayName(d.from)}부터 ${dayName(d.to)}까지` : ''].filter(Boolean).join(' · '))), d.body ? h('p', {}, raw(d.body)) : null,
          h('ol', { class: 'wk-sign' }, ...d.line.map((u) => { const x = s?.done.find((y) => y.user === u); return h('li', { 'data-s': x ? x.ok ? 'ok' : 'no' : '' }, raw(n(u)), x ? h('small', {}, raw(`${x.ok ? '승인' : '반려'}${x.note ? `: ${x.note}` : ''}`)) : null); })), s?.stale ? none('결재한 뒤 내용이 바뀌어 다시 결재해야 해요.') : null),
        h('div', { class: 'club-row' }, h('span', { class: 'wk-tag', 'data-s': s?.state ?? '' }, raw(label)), ...(s?.next === me ? [sign(true), sign(false)] : []), d.by === me && s && !s.done.length ? drop(W.doc, idOf(d), '이 문서를 지울까요?') : null));
      };
      add(action('결재 올리기', () => askDoc(), 'btn--primary'), turn.length ? card('내 차례', rows(turn.map(view))) : null, card('모든 문서', docs.length ? rows(docs.filter((d) => !turn.includes(d)).map(view)) : none('올린 문서가 없어요.')));
    }

    if (tab === 'clock') add(...clockTab(time_, code, () => { code = ''; }));

    if (tab === 'book') {
      const item = (at: number, title: string, sub: string, ...more: (HTMLElement | null)[]) => ({ at, el: h('li', {}, h('div', {}, h('b', {}, raw(title)), h('small', {}, raw(sub))), ...more) });
      const list = [...plan.filter((b) => b.end > now).map((b) => item(b.start, b.title, [`${dayName(b.start)} ${clockName(b.start)}부터 ${dayOf(b.start) === dayOf(b.end) ? '' : `${dayName(b.end)} `}${clockName(b.end)}까지`, b.room, n(b.by)].filter(Boolean).join(' · '), b.lost ? none('먼저 잡은 예약이 있어요. 다른 시간을 골라 주세요.') : null, b.by === me ? drop(W.book, idOf(b), '이 일정을 지울까요?') : null)),
        ...off.filter((d) => d.to > now).map((d) => item(d.from, `${n(d.by)} 휴가`, `${dayName(d.from)}부터 ${dayName(d.to)}까지`)), ...tasks.filter((t) => t.due > now && t.state !== 'done').map((t) => item(t.due, t.title, `할 일 · ${dayName(t.due)}까지`))].sort((a, b) => a.at - b.at).slice(0, 100);
      add(action('일정·회의실 잡기', async () => {
        const t = field('무슨 일정인가요?', 60), a = pick('datetime-local', '시작'), b = pick('datetime-local', '끝'), room = select('회의실', [['', '회의실 없음'], ...set.rooms.map((x): [string, string] => [x, x])]);
        dialog('일정·회의실 잡기', [t, h('label', {}, '시작', a), h('label', {}, '끝', b), room, ...(set.rooms.length ? [] : [h('p', {}, '회의실은 관리 화면에서 적을 수 있어요.')])], async () => {
          const start = Date.parse(a.value), end = Date.parse(b.value), hit = plan.find((x) => !x.lost && room.value && x.room === room.value && start < x.end && x.start < end);
          if (!(end > start)) throw new KitError('invalid', '시작과 끝 시각을 확인해 주세요.');
          if (hit) throw new KitError('invalid', `그 시간에는 이미 예약이 있어요: ${hit.title}`);
          await save(W.book, { title: need(t.value, '일정 이름을', 60), start, end, room: room.value });
        });
      }, 'btn--primary'), list.length ? rows(list.map((x) => x.el)) : none('다가오는 일정이 없어요.'));
    }

    if (tab === 'talk') {
      const chats = set.links.map((x) => c.rooms.get(x)).filter((x): x is Room => !!x && !x.encrypted && isChat(x)), notes = entries(r, W.note).sort((a, b) => b.at - a.at);
      add(chats.length ? rows(chats.map((x) => h('li', {}, h('div', {}, h('b', {}, raw(roomTitle(x, me))), h('small', {}, `${joined(x).length}명`)), h('div', { class: 'club-row' }, ...(x.invite ? [action('들어가기', async () => { await c.join(x.id); location.hash = roomHref(x.id); })] : [link('대화하기', roomHref(x.id)), action('화상 회의', async () => { await (await import('../talk/call-ui.ts')).startCall(c, x, true); }), action('오늘 업무 알리기', async () => confirmAction(`${roomTitle(x, me)}에 오늘 업무를 올릴까요?`, async () => { await c.send(x.id, await todayText(r, Date.now()), txnId()); toast('대화방에 올렸어요.'); }))]))))) : none('업무 대화방이 아직 없어요.'),
        boss ? action('업무 대화방 만들기', async () => { const t = field('대화방 이름', 60), p = checks('들어올 사람', mates); dialog('업무 대화방 만들기', [t, p.el], async () => { const room = await c.openGroup(need(t.value, '이름을', 60), p.get()); await setup({ links: [...set.links, room] }); }); }) : null,
        chats.length || set.bot ? card('업무 봇', h('p', {}, set.bot ? raw(`${tr(set.bot.weekday ? '평일' : '매일')} ${hm(set.bot.at)}, ${c.rooms.get(set.bot.room) ? roomTitle(c.rooms.get(set.bot.room)!, me) : tr('대화방')} (${n(set.bot.by)})`) : '정한 시각에 오늘 할 일, 일정, 쉬는 사람을 대화방에 스스로 올려요.'),
          h('p', { class: 'bd-note' }, '봇을 켠 사람이 앱을 닫아도 올라가요. 하루에 한 번은 앱을 열어 주세요. 글은 마지막으로 앱을 열었을 때의 업무예요.'),
          boss ? h('div', { class: 'club-row' }, chats.some((x) => !x.invite) ? action(set.bot ? '봇 바꾸기' : '봇 켜기', async () => {
            const room = select('올릴 대화방', chats.filter((x) => !x.invite).map((x): [string, string] => [x.id, roomTitle(x, me)]), set.bot?.room), at = pick('time', '올릴 시각', hm(set.bot?.at ?? 540)), w = h('input', { type: 'checkbox' }); w.checked = set.bot?.weekday ?? true; if (!room.value) room.selectedIndex = 0;
            dialog('업무 봇', [h('label', {}, '올릴 대화방', room), h('label', {}, '올릴 시각', at), h('label', {}, w, '주말에는 쉬기')], async () => {
              const m = min(at.value), late = m <= min(clock24(Date.now())); await dropPlan(c, r.id); await c.setAccount(W_BOT, { day: late ? dayOf(Date.now()) : 0, room: room.value }, r.id); // 오늘 시각이 지났으면 내일부터
              await setup({ bot: { by: me, at: m, room: room.value, weekday: w.checked } }); toast(late ? '봇을 켰어요. 내일부터 올려요.' : '봇을 켰어요.');
            });
          }) : null, set.bot ? action('봇 끄기', async () => confirmAction('업무 봇을 끌까요?', async () => { await setup({ bot: null }); if (set.bot?.by === me) await dropPlan(c, r.id); })) : null) : null) : null,
        none('화상 회의에서 화면을 함께 볼 수 있어요. 휴대폰은 화면 보여 주기를 지원하지 않는 기기가 많아요.'),
        card('회의록', action('회의록 쓰기', async () => { const t = field('회의 이름', 60), b = field('나눈 이야기 (한 줄에 하나씩)', 1000, true); dialog('회의록 쓰기', [t, b], () => save(W.note, { title: need(t.value, '회의 이름을', 60), body: need(b.value, '내용을', 1000) })); }), rows(notes.map((e) => {
          const sum = str(e.v.sum, 400), body = str(e.v.body, 1000);
          return h('li', {}, h('div', {}, h('b', {}, raw(str(e.v.title, 60))), h('small', {}, raw(`${n(e.by)} · `), time(e.at)), sum ? h('p', { class: 'wk-sum' }, raw(sum)) : null, h('details', {}, h('summary', {}, '모두 보기'), h('p', {}, raw(body)))), e.by === me ? h('div', { class: 'club-row' }, action(sum ? '다시 요약' : 'AI 요약', async () => {
            const lines = body.split('\n').map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, 80);
            if (lines.length < 3) throw new KitError('invalid', '세 줄 이상 적으면 요약할 수 있어요.');
            const [{ askAi }, { summaryLines }] = await Promise.all([import('../talk/ai.ts'), import('../talk/kit/together.ts')]), { text } = await askAi<{ text: string }>(c, { kind: 'note', lines, lang: 'ko' });
            await save(W.note, { title: str(e.v.title, 60), body, sum: summaryLines(text).join('\n') }, e.id);
          }), drop(W.note, e.id, '이 회의록을 지울까요?')) : null);
        }))));
    }

    if (tab === 'file') {
      const make = async () => {
        const t = field('문서 이름', 60);
        dialog('새 문서', [t], async () => { const k = txnId(), made = await c.setState(r.id, W_PAGE, { title: need(t.value, '이름을', 60), body: '' }, k); setTimeout(() => void openDoc(c, r, k, made.event_id).catch((e) => toast(message(e), 'err'))); }); // 이름 창이 닫히며 커서를 되돌린 다음에 연다
      };
      const pages = statesOf(r, W_PAGE).filter((e) => str(e.content.title, 60)).sort((a, b) => b.origin_server_ts - a.origin_server_ts), files = entries(r, W.file).sort((a, b) => b.at - a.at);
      add(card('함께 쓰는 문서', action('새 문서', make), pages.length ? rows(pages.map((e) => h('li', {}, h('div', {}, h('b', {}, raw(str(e.content.title, 60))), h('small', {}, raw(`${n(e.sender)} 고침 · `), time(e.origin_server_ts))), action('열기', async () => openDoc(c, r, e.state_key))))) : none('아직 문서가 없어요.')),
        card('파일함', action('파일 올리기', async () => { const f = fileInput(), t = field('설명 (선택)', 100); dialog('파일 올리기', [f, t], async () => { const up = await uploadFiles(c, f); if (!up.length) throw new KitError('required', '파일을 골라 주세요.'); await save(W.file, { files: up, note: clean(t.value, 100) }); }); }),
          files.length ? rows(files.map((e) => h('li', {}, h('div', {}, h('small', {}, raw([n(e.by), str(e.v.note, 100)].filter(Boolean).join(' · '))), ...readFiles(e.v.files).map((f) => fileRow(c, f))), e.by === me ? drop(W.file, e.id, '이 파일을 목록에서 지울까요?') : null))) : none('올린 파일이 없어요.')));
    }

    if (tab === 'people') {
      const q = field('이름, 부서, 직함으로 찾기', 30), of = (u: string) => set.people[u] ?? { dept: '', title: '' }; q.value = find; q.onchange = () => { find = q.value.trim(); redraw(); };
      const hit = all.filter((u) => `${n(u)} ${of(u).dept} ${of(u).title}`.toLowerCase().includes(find.toLowerCase())), rest = hit.filter((u) => !set.depts.some((d) => d.name === of(u).dept));
      const line = (u: string) => h('li', {}, who(r, u, raw([of(u).title, away.some((d) => d.by === u) ? '오늘 휴가' : ''].filter(Boolean).join(' · '))), h('div', { class: 'club-row' }, u === me ? null : action('대화', async () => { location.hash = roomHref(await c.openDm(u)); }), boss ? action('부서·직함', async () => {
        const d = select('부서', [['', '부서 없음'], ...set.depts.map((x): [string, string] => [x.name, x.name])], of(u).dept), t = field('직함', 30); t.value = of(u).title;
        dialog('부서와 직함', [d, t], async () => { await setup({ people: { ...set.people, [u]: { ...of(u), dept: d.value, title: clean(t.value, 30) } } }); });
      }) : null));
      add(q, ...tree(set.depts).map((d) => { const mine = hit.filter((u) => of(u).dept === d.name); return h('section', { class: 'wk-dept', style: `--d:${Math.min(d.depth, 4)}` }, h('h3', {}, raw(d.name), h('small', {}, `${mine.length}명`)), rows(mine.map(line))); }), rest.length ? h('section', {}, set.depts.length ? h('h3', {}, '부서 없음') : null, rows(rest.map(line))) : null);
    }

    if (tab === 'admin') {
      const parts = Object.keys(PARTS) as Part[], last = set.depts.at(-1)?.name;
      add(card('쓰는 기능', h('div', { class: 'wk-pick' }, ...parts.map((p) => { const x = h('input', { type: 'checkbox' }); x.checked = on(p); x.onchange = () => { void setup({ on: parts.filter((y) => y === p ? x.checked : on(y)) }).catch(() => { x.checked = !x.checked; toast('바꾸지 못했어요.', 'err'); }); }; return h('label', {}, x, PARTS[p]); }))),
        on('clock') ? card('근태 방식', h('div', { class: 'wk-pick' }, ...([['qr', '매장 QR로 확인하고 출퇴근하기', set.qr], ['rest', '쉬는 시간을 빼고 셈하기', set.rest]] as const).map(([key, t, v]) => { const x = h('input', { type: 'checkbox' }); x.checked = v; x.onchange = () => { void setup({ [key]: x.checked }).catch(() => { x.checked = !x.checked; toast('바꾸지 못했어요.', 'err'); }); }; return h('label', {}, x, t); })), none('매장 QR은 근태 화면에서 띄워요.')) : null,
        card('부서', h('p', {}, raw(set.depts.map((d) => d.up ? `${d.name} (${d.up})` : d.name).join(', ') || tr('아직 없어요.'))), h('div', { class: 'club-row' }, action('부서 더하기', async () => {
          const t = field('부서 이름', 30), up = select('위 부서', [['', '맨 위'], ...set.depts.map((d): [string, string] => [d.name, d.name])]);
          dialog('부서 더하기', [t, h('label', {}, '위 부서', up)], async () => { const name = need(t.value, '부서 이름을', 30); if (set.depts.some((d) => d.name === name)) throw new KitError('invalid', '이미 있는 부서예요.'); await setup({ depts: [...set.depts, { name, up: up.value }] }); });
        }), last ? action('마지막 부서 지우기', async () => confirmAction(`${last} 부서를 지울까요?`, async () => { await setup({ depts: set.depts.slice(0, -1) }); })) : null)),
        card('회의실', h('p', {}, raw(set.rooms.join(', ') || tr('아직 없어요.'))), action('회의실 적기', async () => { const t = field('회의실 이름 (쉼표로 구분)', 400); t.value = set.rooms.join(', '); dialog('회의실 적기', [t], async () => { await setup({ rooms: t.value.split(',').map((x) => clean(x, 30)).filter(Boolean) }); }); })),
        card('보관 기간', h('p', {}, set.keep ? `끝난 지 ${set.keep}일이 지난 할 일과 일정을 목록에서 저절로 지워요.` : '끝난 할 일과 지난 일정을 지우지 않고 모두 둬요.'), h('p', { class: 'bd-note' }, '결재, 출퇴근, 회의록, 문서, 파일은 지우지 않아요. 각자 까까바톡을 열었을 때 자기가 올린 것부터 정리돼요.'), action('보관 기간 바꾸기', async () => {
          const k = select('보관 기간', KEEP.map((x): [string, string] => [String(x), tr(x ? `${x}일` : '지우지 않기')]), String(set.keep));
          dialog('보관 기간', [k, h('p', {}, '정리한 할 일과 일정은 되돌릴 수 없어요.')], () => setup({ keep: Number(k.value) }));
        })),
        set.kind === 'me' ? null : card('사람 관리', h('div', { class: 'club-row' }, action('사람 부르기', async () => { const p = checks('부를 사람', known(c, (u) => /^(join|invite|ban)$/.test(r.members[u]?.membership ?? ''))); dialog('사람 부르기', [p.el], async () => { for (const u of p.get()) await c.invite(r.id, u); }); }), action('퇴사 처리', async () => {
          const u = select('나가는 사람', [['', '고르세요'], ...mates.filter(([x]) => power(r, x) < power(r, me))]);
          dialog('퇴사 처리', [h('p', {}, '이 업무 공간과 업무 대화방에서 바로 내보내요. 이미 내려받은 파일은 지울 수 없어요.'), u], async () => {
            if (!u.value) throw new KitError('required', '나가는 사람을 골라 주세요.');
            const left: string[] = [];
            for (const x of [...set.links.map((y) => c.rooms.get(y)), r]) if (x && /^(join|invite)$/.test(x.members[u.value]?.membership ?? '')) await c.ban(x.id, u.value).catch(() => { left.push(roomTitle(x, me)); });
            if (left.length) throw new KitError('invalid', `내보내지 못한 곳: ${left.join(', ')}`);
            toast('모든 업무 방에서 내보냈어요.');
          });
        }))));
    }
    return [root];
  });
}
