/** 달력: 내 일정과 대화방에서 함께 쓰는 일정. 내 일정은 톡 계정에 저장돼 다른 기기에서도 보인다. */
import { saveFile } from '../ui/app-shell.ts';
import '../calendar.css';
import { acts, h, set, toast, raw, locale, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { lucide } from '../ui/lucide.ts';
import type { Page } from '../ui/shell.ts';
import { actBtn, roomHref, talkPage } from '../talk/session.ts';
import { roomTitle, type MatrixClient } from '../talk/matrix.ts';
import { CAL, expand, monthGrid, toIcs, upsert, type CalEvent, type Freq } from '../talk/app/calendar.ts';
import { krDays, keyOf, type KrDay } from '../talk/app/kr-days.ts';
import { myEvents, roomEvents } from '../talk/remind.ts';
import { undo } from '../ui/alive.ts';
import { sure } from '../ui/sure.ts';

/** 그날의 공휴일·절기·기념일 */
const named = (ms: number): readonly KrDay[] => { const d = new Date(ms); return krDays(d.getFullYear()).get(keyOf(d.getFullYear(), d.getMonth() + 1, d.getDate())) ?? []; };
const KIND = { off: '공휴일', term: '절기', day: '기념일' } as const;
const DAY = 86_400_000, two = (n: number) => String(n).padStart(2, '0');
const localInput = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`; };
const clock = new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }), dayText = new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric', weekday: 'long' });
const select = (opts: [string, string][], value: string) => { const s = h('select', { class: 'inp' }, ...opts.map(([v, t]) => h('option', { value: v }, t))); s.value = value; return s; };
const save = async (c: MatrixClient, events: CalEvent[]) => { const was = c.account.get(CAL)?.events, more = events.length > (Array.isArray(was) ? was.length : 0); await c.setAccount(CAL, { events }); if (more) void import('../talk/talk-points.ts').then((m) => m.evt('plan', `cal${Date.now()}`)).catch(() => {}); };

function edit(c: MatrixClient, day: number, old?: CalEvent) {
  const now = new Date(), start = old?.start ?? new Date(day).setHours(now.getHours() + 1, 0, 0, 0);
  const title = h('input', { class: 'inp', maxlength: 60, value: old?.title ?? '' }), when = h('input', { class: 'inp', type: 'datetime-local', value: localInput(start) }), place = h('input', { class: 'inp', maxlength: 80, value: old?.place ?? '' });
  const repeat = select([['', '반복 안 함'], ['daily', '매일'], ['weekly', '매주'], ['monthly', '매달'], ['yearly', '매년']], old?.repeat?.freq ?? '');
  const remind = select([['', '알림 없음'], ['0', '정각'], ['10', '10분 전'], ['60', '1시간 전'], ['1440', '하루 전']], old?.remind?.length ? String(old.remind[0]) : old ? '' : '10');
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, old ? '일정 고치기' : '일정 만들기'),
    h('label', { class: 'field' }, '이름', title), h('label', { class: 'field' }, '언제', when), h('label', { class: 'field' }, '어디서', place), h('label', { class: 'field' }, '반복', repeat), h('label', { class: 'field' }, '알림', remind),
    h('p', { class: 'muted' }, '알림은 까까바톡이 열려 있을 때 울려요.'),
    acts(actBtn('저장', 'btn--block', async () => {
      const e: CalEvent = { id: old?.id ?? crypto.randomUUID(), kind: 'personal', title: title.value, start: new Date(when.value).getTime(), place: place.value || undefined, repeat: repeat.value ? { freq: repeat.value as Freq } : undefined, remind: remind.value ? [Number(remind.value)] : [] };
      if (!Number.isFinite(e.start)) throw new Error('언제인지 골라 주세요.');
      // 같은 시간(앞뒤 1시간 안)에 다른 일정이 있으면 한 번 묻는다
      const clash = expand([...myEvents(c), ...roomEvents(c)].filter((x) => x.id !== e.id), e.start - 3_600_000, e.start + 3_600_000).filter((o) => Math.abs(o.start - e.start) < 3_600_000);
      if (clash.length && !await sure(`${tr('같은 시간에 일정이 있어요')}: ${clash.map((o) => o.ev.title).slice(0, 3).join(', ')}. ${tr('그래도 저장할까요?')}`)) return;
      await save(c, upsert(myEvents(c), e)); m.close(); toast('일정을 저장했어요');
    }),
    old ? actBtn('지우기', 'btn--ghost btn--block', async () => { await save(c, myEvents(c).filter((x) => x.id !== old.id)); m.close(); undo('일정을 지웠어요.', () => c.setAccount(CAL, { events: [...myEvents(c), old] })); }) : null)), { label: '일정' });
}

export function calendarPage(): Page {
  const t = new Date(); let y = t.getFullYear(), mo = t.getMonth(), picked = new Date(y, mo, t.getDate()).getTime();
  let redraw = () => {};
  const box = h('div', {});
  const move = (by: number) => { const d = new Date(y, mo + by, 1); y = d.getFullYear(); mo = d.getMonth(); picked = d.getTime(); redraw(); };
  return talkPage('달력', (c) => {
    redraw = () => {
      const focus = (document.activeElement as HTMLElement | null)?.dataset.cal;
      const mine = myEvents(c), all = [...mine, ...roomEvents(c)], grid = monthGrid(y, mo), occ = expand(all, grid[0]!.ms, grid[41]!.ms + DAY);
      const on = (ms: number) => { const next = new Date(new Date(ms).setDate(new Date(ms).getDate() + 1)).getTime(); return occ.filter((o) => o.start < next && Math.max(o.end, o.start + 1) > ms); };
      const today = new Date().setHours(0, 0, 0, 0), rows = on(picked);
      const nav = (label: string, ic: 'chevron-left' | 'chevron-right', by: number) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, 'data-cal': label, onclick: () => move(by) }, lucide(ic)), here = new Date(today);
      const ics = () => void saveFile('kkakkabatalk.ics', new Blob([toIcs(mine)], { type: 'text/calendar' })).catch((e: Error) => toast(e.message, 'err'));
      set(box, h('section', { class: 'cal' },
        h('div', { class: 'cal-head' }, h('h2', { 'aria-live': 'polite' }, h('b', {}, raw(new Intl.DateTimeFormat(locale(), { month: 'long' }).format(new Date(y, mo, 1)))), h('small', { class: 'num' }, raw(String(y)))),
          y === here.getFullYear() && mo === here.getMonth() ? null : h('button', { type: 'button', class: 'btn btn--ghost btn--sm', 'data-cal': 'today', onclick: () => { y = here.getFullYear(); mo = here.getMonth(); picked = today; redraw(); } }, '오늘'), nav('지난달', 'chevron-left', -1), nav('다음 달', 'chevron-right', 1)),
        h('div', { class: 'cal-grid' }, ...[1, 2, 3, 4, 5, 6, 7].map((d) => h('span', { class: 'cal-w', 'aria-hidden': 'true' }, raw(new Intl.DateTimeFormat(locale(), { weekday: 'narrow' }).format(new Date(2023, 0, d))))),
          ...grid.map((g) => { const day = on(g.ms), n = day.length, names = named(g.ms), first = names[0]; return h('button', { type: 'button', class: `cal-d${g.inMonth ? '' : ' is-out'}${g.ms === today ? ' is-today' : ''}${first?.kind === 'off' ? ' is-off' : ''}`, 'data-cal': String(g.ms), 'aria-pressed': String(g.ms === picked), 'aria-label': `${g.m + 1}월 ${g.d}일${names.map((x) => `, ${tr(x.name)}`).join('')}${n ? `, 일정 ${n}개` : ''}`, onclick: () => { picked = g.ms; redraw(); } }, h('span', {}, raw(String(g.d))), first ? h('em', { 'aria-hidden': 'true' }, raw(tr(first.name))) : null, ...day.slice(0, first ? 1 : 2).map((o) => h('i', { class: o.ev.roomId ? 'is-room' : '', 'aria-hidden': 'true' }, raw(o.ev.title))), n > (first ? 1 : 2) ? h('small', { 'aria-hidden': 'true' }, raw(`+${n - (first ? 1 : 2)}`)) : null); }))),
      h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, dayText.format(picked)), h('button', { type: 'button', class: 'btn btn--sm', 'data-cal': 'add', onclick: () => edit(c, picked) }, '일정 추가')),
        named(picked).length ? h('ul', { class: 'cal-names' }, ...named(picked).map((x) => h('li', { class: x.kind === 'off' ? 'is-off' : '' }, h('b', {}, raw(tr(x.name))), h('small', {}, KIND[x.kind])))) : null,
        rows.length ? h('ul', { class: 'cal-list' }, ...rows.map((o) => {
          const room = o.ev.roomId ? c.rooms.get(o.ev.roomId) : undefined, text = h('span', { class: `cal-ev${room ? ' is-room' : ''}` }, h('span', { class: 'num' }, raw(clock.format(o.start))), h('b', {}, raw(o.ev.title)), h('small', {}, [o.ev.place, room ? roomTitle(room, c.session.userId) : '', o.ev.repeat ? '반복' : ''].filter(Boolean).join(' · ')));
          return h('li', {}, room ? h('a', { class: 'cal-row', href: roomHref(room.id) }, text) : h('button', { type: 'button', class: 'cal-row', onclick: () => edit(c, picked, o.ev) }, text));
        })) : h('p', { class: 'muted' }, '이날은 일정이 없어요.')),
      mine.length ? h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: ics }, '다른 달력 앱으로 내보내기') : null);
      if (focus) box.querySelector<HTMLElement>(`[data-cal="${CSS.escape(focus)}"]`)?.focus();
    };
    redraw();
    return [box];
  });
}
