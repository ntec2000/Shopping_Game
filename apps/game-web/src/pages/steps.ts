/** 걸음 수 (#/steps): 오늘 고리, 주·달 막대, 걸음·거리·칼로리·시간. 건강 체크와 같은 기록을 쓰고 이 기기에만 남는다 */
import '../steps.css';
import { acts, fmtNum, h, locale, raw, set, svg, toast, tr, type Child } from '../ui/dom.ts';
import { kstDay } from '../config.ts';
import { lucide } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { clamp, empty, loadHealth, MEASURES, periodOf, setGoals, updateDay, type Measure } from '../health/health.ts';
import { walkBox } from '../health/walk.ts';
import type { Page } from '../ui/shell.ts';

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', ...o }), at = (day: string) => new Date(`${day}T00:00:00Z`);
const show = (v: number, m: Measure) => m === 'km' ? v.toFixed(1) : fmtNum(Math.round(v));

export function stepsPage(): Page {
  const el = h('div', { class: 'wlk' }), today = () => kstDay(Date.now()); let m: Measure = 'step', span: 'week' | 'month' = 'week', back = 0;
  const now = h('b', { class: 'num' }), said = h('span'), arc = svg('circle', { cx: 60, cy: 60, r: 52, pathLength: 100, class: 'wlk-arc' }), facts = h('ul', { class: 'wlk-facts' }), report = h('section', { class: 'wlk-card' });
  const put = (steps: number) => { const g = loadHealth().goals.steps, part = Math.min(100, steps / g * 100); now.textContent = fmtNum(steps); said.textContent = steps >= g ? tr('목표를 채웠어요') : tr('목표까지 {0}보').replace('{0}', fmtNum(g - steps)); arc.setAttribute('stroke-dasharray', `${part} 100`); arc.toggleAttribute('hidden', part < .5);
    set(facts, ...(['km', 'kcal', 'min'] as const).map((k) => h('li', {}, h('b', { class: 'num' }, raw(show(steps * MEASURES[k].by, k))), h('small', {}, `${tr(MEASURES[k].name)} (${tr(MEASURES[k].unit)})`)))); };
  const have = () => loadHealth().days[today()]?.steps ?? 0, walk = walkBox((n, min) => { updateDay(today(), (d) => ({ ...d, steps: Math.min(100_000, d.steps + n), walkMin: (d.walkMin ?? 0) + min })); draw(); }, () => put(have()), (n) => put(have() + n));
  const chart = () => {
    const s = loadHealth(), days = periodOf(span, back, today()), by = MEASURES[m].by, v = days.map((d) => (s.days[d]?.steps ?? 0) * by), goal = s.goals.steps * by, top = Math.max(goal * 1.2, ...v) || 1, past = v.filter((x) => x > 0), sum = v.reduce((a, b) => a + b, 0), t = today();
    const name = span === 'week' ? `${fmt({ month: 'numeric', day: 'numeric' }).format(at(days[0]!))} ~ ${fmt({ month: 'numeric', day: 'numeric' }).format(at(days.at(-1)!))}` : fmt({ year: 'numeric', month: 'long' }).format(at(days[0]!));
    const bars = days.map((d, i) => { const b = h('i'); b.style.height = `${v[i]! / top * 100}%`; return h('span', { class: `${v[i]! >= goal ? 'is-goal' : ''}${d === t ? ' is-now' : ''}`, title: `${fmt({ month: 'long', day: 'numeric' }).format(at(d))} ${show(v[i]!, m)}` }, b, h('small', {}, raw(span === 'week' ? fmt({ weekday: 'narrow' }).format(at(d)) : (i + 1) % 5 === 0 || !i ? String(i + 1) : ''))); });
    const line = h('div', { class: 'wlk-goal' }, h('small', { class: 'num' }, raw(show(goal, m)))); line.style.bottom = `${goal / top * 100}%`;
    const turn = (by2: number, say: string) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': say, disabled: back + by2 < 0, onclick: () => { back += by2; draw(); } }, lucide(by2 > 0 ? 'chevron-left' : 'chevron-right'));
    set(report, h('div', { class: 'wlk-tabs', role: 'group', 'aria-label': '무엇을 볼까요' }, ...(Object.keys(MEASURES) as Measure[]).map((k) => h('button', { type: 'button', 'aria-pressed': String(k === m), onclick: () => { m = k; draw(); } }, MEASURES[k].name))),
      h('div', { class: 'wlk-sum' }, h('span', {}, h('small', {}, '합계'), h('b', { class: 'num' }, raw(show(sum, m)))), h('span', {}, h('small', {}, '하루 평균'), h('b', { class: 'num' }, raw(show(past.length ? sum / past.length : 0, m))))),
      h('div', { class: 'wlk-when' }, turn(1, '이전'), h('b', { class: 'num', 'aria-live': 'polite' }, raw(name)), turn(-1, '다음')),
      h('div', { class: `wlk-chart is-${span}`, role: 'img', 'aria-label': `${tr(MEASURES[m].name)}: ${days.map((d, i) => `${fmt({ month: 'numeric', day: 'numeric' }).format(at(d))} ${show(v[i]!, m)}`).join(', ')}` }, h('div', { class: 'wlk-plot', 'aria-hidden': 'true' }, line, ...bars)),
      h('div', { class: 'wlk-span', role: 'group', 'aria-label': '기간' }, ...([['week', '한 주'], ['month', '한 달']] as const).map(([k, t2]) => h('button', { type: 'button', 'aria-pressed': String(k === span), onclick: () => { span = k; back = 0; draw(); } }, t2))));
  };
  const draw = () => { put(have()); chart(); };
  const ask = (title: string, say: string, value: number, max: number, done: (n: number) => void) => { const i = h('input', { class: 'inp', type: 'number', inputmode: 'numeric', min: 0, max, value, 'aria-label': title }), mo = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, title), h('p', { class: 'muted' }, say), i, h('button', { type: 'button', class: 'btn btn--block', onclick: () => { done(clamp(Number(i.value), 0, max)); mo.close(); draw(); toast('저장했어요.'); } }, '저장')), { label: title }); };
  const kids: Child[] = [h('section', { class: 'wlk-now' }, h('div', { class: 'wlk-ring' }, svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, svg('circle', { cx: 60, cy: 60, r: 52, class: 'wlk-track' }), arc), h('div', {}, lucide('footprints'), now, said)), facts), h('section', { class: 'wlk-card' }, walk.el),
    acts(h('button', { type: 'button', class: 'btn btn--line', onclick: () => ask('오늘 걸음 넣기', '휴대폰 건강 앱에 나온 걸음 수를 넣어 주세요.', have(), 100_000, (n) => updateDay(today(), (d) => ({ ...empty(), ...d, steps: n }))) }, '오늘 걸음 넣기'), h('button', { type: 'button', class: 'btn btn--line', onclick: () => ask('하루 목표', '1,000보부터 30,000보까지 정할 수 있어요.', loadHealth().goals.steps, 30_000, (n) => setGoals({ ...loadHealth().goals, steps: n })) }, '하루 목표')),
    report, h('p', { class: 'muted' }, '걷기 시작을 누르고 이 화면을 켜 둔 동안만 걸음을 세요. 하루 종일 저절로 세는 기능은 나중에 나올 휴대폰 앱에서 할 수 있어요. 거리, 칼로리, 시간은 걸음으로 어림한 값이고 기록은 이 기기에만 남아요.')];
  set(el, ...kids); draw(); return { el, title: '걸음 수', dispose: () => walk.stop() };
}
