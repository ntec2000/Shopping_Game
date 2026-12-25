/** 습관 정원(#/garden): 습관마다 화분 하나. 지킨 날이 쌓이면 자란다. 기록은 이 기기에만 */
import '../club.css';
import '../life.css';
import { h, locale, raw, set, toast } from '../ui/dom.ts';
import { routeOn } from '../ui/features.ts';
import { lucide } from '../ui/lucide.ts';
import { client, talkPage } from '../talk/session.ts';
import { action, confirmAction, field } from './club.ts';
import { sheet } from './own.ts';
import { streak } from '../tools/data.ts';
import { kindOf, KINDS, loadHabits, MAX_HABITS, PLANTS, saveHabits, STEP_NAMES, stageOf, thirsty, toggleDay, toNext, weeks, type Habit, type PlantKind } from '../life/habits.ts';
import { plantArt } from '../life/plant-art.ts';
import { day } from '../life/day.ts';

/** 정원, 식물 일지, 하루 기록을 오가는 줄 */
export const lifeNav = (at: string) => h('nav', { class: 'pc-pills', 'aria-label': '기록하기' }, ...[['#/garden', '습관 정원'], ['#/plants', '식물 일지'], ['#/diary', '하루 기록']].map(([href, t]) => h('a', { href, 'aria-current': href === at ? 'page' : undefined }, t)));
const many = (n: number) => n >= 60 ? 3 : n >= 35 ? 2 : 1;
export const habitArt = (x: Habit, i: number, today: string) => plantArt(kindOf(x, i), stageOf(x.days.length), { many: many(x.days.length), dry: thirsty(x, today) });
const IDEAS = ['물 여덟 잔 마시기', '10분 걷기', '책 다섯 쪽 읽기', '일찍 자기'];

/** 식물 고르기. 다 자란 모습을 보여 준다 */
function plantPick(now: PlantKind) {
  let v = now; const el = h('div', { class: 'lf-kinds', role: 'group', 'aria-label': '식물 고르기' }, ...KINDS.map((k) => h('button', { type: 'button', 'aria-pressed': String(k === v), onclick: (e: Event) => { v = k; for (const x of el.children) x.setAttribute('aria-pressed', String(x === e.currentTarget)); } }, plantArt(k, 4), h('span', {}, PLANTS[k]))));
  return { el, value: () => v };
}

export function gardenPage() {
  let root: HTMLElement | null = null;
  return talkPage('습관 정원', () => {
    if (root) return [root];
    const me = client?.session.userId ?? '', body = h('div', { class: 'club life' }); root = body; let list = loadHabits(me), wet = -1;
    const keep = (next: Habit[]) => { list = next; if (!saveHabits(me, list)) toast('이 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요.', 'err'); draw(); };
    const put = (i: number, x: Habit) => keep(list.map((y, j) => j === i ? x : y));
    const water = (i: number) => { const x = list[i]!, t = day(), on = !x.days.includes(t), before = stageOf(x.days.length), next = toggleDay(x, t), after = stageOf(next.days.length); wet = on ? i : -1; put(i, next); wet = -1;
      if (on && after > before) toast(after === 4 ? '꽃이 활짝 피었어요!' : '한 단계 자랐어요!'); (body.querySelectorAll<HTMLElement>('.lf-water')[i])?.focus(); };
    const add = (name = '') => {
      if (list.length >= MAX_HABITS) { toast(`화분은 ${MAX_HABITS}개까지 놓을 수 있어요.`, 'err'); return; }
      const n = field('습관 (예: 물 마시기)', 30), kind = plantPick(KINDS[list.length % KINDS.length]!); n.value = name;
      const m = sheet('새 습관 심기', h('div', { class: 'lf-sheet life' }, h('label', {}, '매일 지키고 싶은 것', n), kind.el, action('심기', async () => { const v = n.value.trim(); if (!v) throw new Error('습관 이름을 적어 주세요.'); if (list.some((x) => x.name === v)) throw new Error('같은 이름의 습관이 있어요.'); m.close(); keep([...list, { name: v, days: [], plant: kind.value() }]); }, 'btn--primary btn--block')));
    };
    const detail = (i: number) => {
      const box = h('div', { class: 'lf-sheet life' }), m = sheet('화분 보기', box), date = new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric', weekday: 'long' }), short = new Intl.DateTimeFormat(locale(), { weekday: 'narrow' });
      const show = () => {
        const x = list[i]; if (!x) { m.close(); return; } const today = day(), w = weeks(today), on = new Set(x.days), n = x.days.length, s = stageOf(n), left = toNext(n), last7 = w.flat().filter(Boolean).slice(-7);
        set(box, h('div', { class: 'lf-hero' }, habitArt(x, i, today), h('b', {}, raw(x.name)), h('p', { class: 'muted' }, left ? `${left}일 더 지키면 ${STEP_NAMES[s + 1]!} 모습이 돼요` : '다 자랐어요. 이어 갈수록 꽃이 늘어요')),
          h('h3', {}, '이번 주'), h('div', { class: 'lf-days' }, ...last7.map((d) => h('button', { type: 'button', 'aria-pressed': String(on.has(d)), 'aria-label': date.format(new Date(`${d}T00:00`)), onclick: () => { put(i, toggleDay(list[i]!, d)); show(); } }, raw(short.format(new Date(`${d}T00:00`)))))),
          h('h3', {}, '최근 12주'), h('div', { class: 'lf-weeks', role: 'img', 'aria-label': `최근 12주 가운데 ${w.flat().filter((d) => on.has(d)).length}일을 지켰어요` }, ...w.flat().map((d) => h('i', { class: !d ? 'is-no' : `${on.has(d) ? 'is-on' : ''}${d === today ? ' is-now' : ''}`.trim() }))),
          h('p', { class: 'muted' }, `지금까지 ${n}일, 이어서 ${streak(x.days, today)}일`),
          h('div', { class: 'mr-acts' }, action('이름·식물 바꾸기', async () => { const f = field('습관 이름', 30), k = plantPick(kindOf(x, i)); f.value = x.name; m.close(); const e = sheet('이름·식물 바꾸기', h('div', { class: 'lf-sheet life' }, h('label', {}, '습관 이름', f), k.el, action('저장', async () => { const v = f.value.trim(); if (!v) throw new Error('습관 이름을 적어 주세요.'); e.close(); put(i, { ...list[i]!, name: v, plant: k.value() }); }, 'btn--primary btn--block'))); }),
            action('지우기', async () => confirmAction('이 화분과 기록을 모두 지울까요? 되돌릴 수 없어요.', async () => { m.close(); keep(list.filter((_, j) => j !== i)); }))));
      }; show();
    };
    const draw = () => {
      const today = day(), done = list.filter((x) => x.days.includes(today)).length;
      set(body, lifeNav('#/garden'), ...(list.length ? [
        h('div', { class: 'lf-lead' }, h('b', {}, done === list.length ? '오늘 화분에 물을 다 줬어요' : `오늘 물 줄 화분이 ${list.length - done}개 남았어요`), done && routeOn('#/buddy') ? h('p', {}, h('a', { href: '#/buddy' }, `지킨 습관 ${done}개로 펫 간식을 받을 수 있어요`)) : null),
        h('ul', { class: 'lf-shelf' }, ...list.map((x, i) => { const on = x.days.includes(today), n = streak(x.days, today); return h('li', { class: wet === i ? 'is-wet' : undefined }, h('button', { class: 'lf-pot', type: 'button', onclick: () => detail(i) }, habitArt(x, i, today)), h('div', { class: 'lf-name' }, h('b', {}, raw(x.name)), h('small', {}, n ? `${n}일째 이어 가는 중` : thirsty(x, today) ? '물이 필요해요' : '오늘 시작해요')),
          h('button', { class: 'lf-water', type: 'button', 'aria-pressed': String(on), onclick: () => water(i) }, lucide(on ? 'check-check' : 'droplets'), on ? '물 줬어요' : '물 주기', h('span', { class: 'sr-only' }, raw(` ${x.name}`)))); })),
      ] : [h('div', { class: 'lf-hero' }, plantArt('sunflower', 1)), h('div', { class: 'lf-lead' }, h('b', {}, '습관 하나를 심어 보세요'), h('p', {}, '매일 지킬 때마다 물을 주면 21일째에 꽃이 펴요. 며칠 빠져도 시들기만 하고 죽지는 않아요.')), h('div', { class: 'mr-acts' }, ...IDEAS.map((t) => action(t, async () => add(t))))]),
        action('새 습관 심기', async () => add(), list.length ? 'btn--ghost btn--block' : 'btn--primary btn--block'), h('p', { class: 'bd-note' }, '기록은 이 기기에만 남아요.'));
    };
    draw(); return [body];
  });
}
