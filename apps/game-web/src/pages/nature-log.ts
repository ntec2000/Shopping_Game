/** 식물 일지(#/plants)와 하루 기록(#/diary). 명함·가계부와 같은 자리에 이 기기에만 잠가 둔다 */
import '../life.css';
import { h, locale, raw, svg, toast, tr } from '../ui/dom.ts';
import { lucide } from '../ui/lucide.ts';
import { box } from '../talk/vault.ts';
import { action, confirmAction, field } from './club.ts';
import { dated, day, nice, ownPage, photoBox, pick, sheet } from './own.ts';
import { lifeNav } from './garden.ts';
import { plantArt } from '../life/plant-art.ts';
import { askOf, cleanDay, cleanPlant, cleanPlantLog, dueOf, MOODS, monthCells, PLOGS, shiftMonth, type DayNote, type Plant, type PlantLog, type PlantLogKind } from '../life/nature.ts';

const face = (c: { name: string; photo: string }) => c.photo ? h('img', { src: c.photo, alt: '' }) : h('span', { class: 'mr-face', 'aria-hidden': 'true' }, raw(c.name.slice(0, 1)));
const lab = (t: string, el: HTMLElement) => h('label', {}, t, el);

export function plantsPage() {
  let at = '';
  return ownPage<Plant | PlantLog>('식물 일지', 'plant', (c, rows, again) => {
    const store = box<Plant | PlantLog>(c.session.userId, 'plant'), plants = rows.filter((x): x is Plant => x.t === 'plant'), all = rows.filter((x): x is PlantLog => x.t === 'log'), today = day();
    const now = plants.find((x) => x.id === at) ?? plants[0], logs = all.filter((x) => x.plant === now?.id).sort((a, b) => b.date.localeCompare(a.date));
    const editPlant = (old?: Plant) => {
      const name = field('이름 (예: 거실 몬스테라)', 20), kind = field('종류 (선택)', 30), place = field('놓은 곳 (선택)', 20), from = dated('함께한 날 (선택)', old?.from ?? today), num = (v: number) => h('input', { class: 'inp', type: 'number', inputmode: 'numeric', min: 0, max: 365, value: v ? String(v) : '', placeholder: '알리지 않음' }), water = num(old ? old.water : 7), feed = num(old?.feed ?? 0), pic = photoBox('사진 고르기', old?.photo ?? '');
      name.value = old?.name ?? ''; kind.value = old?.kind ?? ''; place.value = old?.place ?? '';
      const m = sheet(old ? '고치기' : '식물 더하기', name, kind, place, from.row, h('div', { class: 'mr-two' }, lab('물 주는 간격 (일)', water), lab('비료 간격 (일)', feed)), pic.el, action('저장', async () => { const x = cleanPlant({ ...old, name: name.value, kind: kind.value, place: place.value, from: from.el.value, water: water.value, feed: feed.value, photo: pic.value() }); await store.put(x); at = x.id; m.close(); await again(); }, 'btn--primary'),
        old ? action('지우기', async () => confirmAction('이 식물의 기록을 모두 지울까요? 되돌릴 수 없어요.', async () => { for (const x of all.filter((y) => y.plant === old.id)) await store.del(x.id); await store.del(old.id); m.close(); await again(); })) : null);
    };
    const quick = async (p: Plant, kind: PlantLogKind) => { await store.put(cleanPlantLog({ plant: p.id, kind, date: today })); toast('적어 뒀어요.'); await again(); };
    const editLog = (old?: PlantLog) => {
      const kind = pick('무엇을 했나요?', PLOGS, old?.kind ?? 'water'), date = dated('날짜', old?.date ?? today), value = field('', 8), note = field('메모', 1000, true), pic = photoBox('사진 고르기', old?.photo ?? ''); value.inputMode = 'decimal'; value.value = old?.value ? String(old.value) : ''; note.value = old?.note ?? ''; note.rows = 3;
      const fit = () => { const unit = ({ grow: '키 (cm)', harvest: '거둔 양 (g)' } as Record<string, string>)[kind.value]; value.hidden = !unit; value.placeholder = unit ? tr(unit) : ''; value.setAttribute('aria-label', unit ? tr(unit) : ''); }; kind.onchange = fit; fit();
      const m = sheet(old ? '고치기' : '기록하기', kind, value, date.row, note, pic.el, action('저장', async () => { await store.put(cleanPlantLog({ ...old, plant: now!.id, kind: kind.value, date: date.el.value, value: value.hidden ? 0 : value.value, note: note.value, photo: pic.value() })); m.close(); await again(); }, 'btn--primary'), old ? action('지우기', async () => confirmAction('이 기록을 지울까요?', async () => { await store.del(old.id); m.close(); await again(); })) : null);
    };
    if (!now) return [lifeNav('#/plants'), h('div', { class: 'life' }, h('div', { class: 'lf-hero' }, plantArt('monstera', 4)), h('div', { class: 'lf-lead' }, h('b', {}, '집에 있는 식물을 적어 두세요'), h('p', {}, '물 줄 날을 챙겨 주고, 사진으로 자란 모습을 비교할 수 있어요.')), action('식물 더하기', async () => editPlant(), 'btn--primary btn--block'))];
    const due = dueOf(plants, all, today), todo = due.filter((x) => x.left <= 0), next = due.find((x) => x.left > 0), pics = logs.filter((x) => x.photo).slice(0, 6), tall = logs.filter((x) => x.kind === 'grow'), days = now.from && now.from <= today ? Math.round((Date.parse(today) - Date.parse(now.from)) / 864e5) + 1 : 0;
    const unit = (x: PlantLog) => x.kind === 'grow' ? `${x.value}cm` : x.kind === 'harvest' && x.value ? `${x.value}g` : '';
    return [lifeNav('#/plants'), h('div', { class: 'life' },
      h('section', {}, h('h2', {}, todo.length ? '오늘 할 일' : '오늘은 쉬어도 돼요'), todo.length ? h('ul', { class: 'lf-due' }, ...todo.map((x) => h('li', {}, h('div', {}, h('b', {}, raw(x.plant.name)), h('small', {}, PLOGS[x.kind], x.left ? h('span', {}, raw(' · '), `${-x.left}일 지났어요`) : null)), action('했어요', async () => quick(x.plant, x.kind), 'btn--primary')))) : next ? h('p', { class: 'muted' }, raw(`${next.plant.name} · `), PLOGS[next.kind], raw(' · '), `${next.left}일 뒤`) : null),
      h('div', { class: 'pc-pills' }, ...plants.map((x) => h('button', { type: 'button', 'aria-pressed': String(x === now), onclick: () => { at = x.id; void again(); } }, raw(x.name))), h('button', { type: 'button', onclick: () => editPlant() }, '+ 식물')),
      h('button', { class: 'mr-row', type: 'button', onclick: () => editPlant(now) }, face(now), h('span', {}, h('b', {}, raw(now.name)), h('small', {}, raw([now.kind, now.place].filter(Boolean).join(' · ')), now.kind || now.place ? raw(days ? ' · ' : '') : null, days ? `함께한 지 ${days}일` : now.kind || now.place ? null : '눌러서 고치기')), tall[0] ? h('strong', {}, raw(`${tall[0].value}cm`)) : null),
      action('기록하기', async () => editLog(), 'btn--primary btn--block'),
      pics.length > 1 ? h('section', {}, h('h2', {}, '자란 모습'), h('div', { class: 'lf-photos' }, ...pics.map((x) => h('figure', {}, h('img', { src: x.photo, alt: tr('{0} 사진').replace('{0}', nice(x.date)) }), h('figcaption', {}, raw(nice(x.date))))))) : null,
      h('ul', { class: 'mr-list' }, ...(logs.length ? logs.slice(0, 200).map((x) => h('li', {}, h('button', { class: 'mr-row', type: 'button', onclick: () => editLog(x) }, x.photo ? h('img', { src: x.photo, alt: '' }) : h('span', { class: 'mr-face', 'aria-hidden': 'true' }, raw(tr(PLOGS[x.kind]).slice(0, 1))), h('span', {}, h('b', {}, PLOGS[x.kind]), h('small', {}, raw(`${nice(x.date)}${x.note ? ` · ${x.note.slice(0, 80)}` : ''}`))), unit(x) ? h('strong', {}, raw(unit(x))) : null))) : [h('li', { class: 'bd-empty' }, '첫 기록을 남겨 보세요.')])))];
  });
}

/* ── 하루 기록 ── */
/** 기분 얼굴: 색을 못 가려도 눈과 입 모양으로 알 수 있게 */
function moodFace(n: number) {
  const mouth = ['M14 29Q20 23 26 29', 'M15 28Q20 25 25 28', 'M15 27H25', 'M14 25Q20 31 26 25', 'M12 24Q20 35 28 24Z'][n - 1]!, stroke = { stroke: 'var(--md-ink)', 'stroke-width': 2.4, 'stroke-linecap': 'round', fill: 'none' };
  return svg('svg', { viewBox: '0 0 40 40', class: 'lf-face', 'aria-hidden': 'true' }, svg('circle', { cx: 20, cy: 20, r: 18, fill: `var(--md-${n})` }), svg('path', { d: n === 5 ? 'M10 18Q13 13 16 18M24 18Q27 13 30 18' : n === 1 ? 'M10 15L16 18M30 15L24 18' : 'M13 16.5V18.5M27 16.5V18.5', ...stroke, 'stroke-width': n === 5 || n === 1 ? 2.4 : 3.4 }), svg('path', { d: mouth, ...stroke, ...(n === 5 && { fill: 'var(--md-ink)', 'stroke-linejoin': 'round' }) }));
}
export function diaryPage() {
  let ym = day().slice(0, 7);
  return ownPage<DayNote>('하루 기록', 'day', (c, rows, again) => {
    const store = box<DayNote>(c.session.userId, 'day'), today = day(), by = new Map(rows.map((x) => [x.id, x])), now = by.get(today), month = rows.filter((x) => x.id.startsWith(ym)).sort((a, b) => b.id.localeCompare(a.id));
    const write = (d: string) => {
      const old = by.get(d), text = field('자유롭게 적어 보세요', 3000, true), thanks = field('고마웠던 일 한 가지 (선택)', 200), pic = photoBox('사진 고르기', old?.photo ?? ''); text.value = old?.text ?? ''; thanks.value = old?.thanks ?? ''; let mood = old?.mood ?? 0;
      const moods = h('div', { class: 'lf-moods', role: 'group', 'aria-label': '기분' }, ...MOODS.map((t, i) => h('button', { type: 'button', 'aria-pressed': String(mood === i + 1), onclick: (e: Event) => { mood = i + 1; for (const x of moods.children) x.setAttribute('aria-pressed', String(x === e.currentTarget)); } }, moodFace(i + 1), h('span', {}, t))));
      const m = sheet(nice(d), moods, h('p', { class: 'bd-note' }, askOf(d)), text, thanks, pic.el, action('저장', async () => { await store.put(cleanDay({ id: d, mood, text: text.value, thanks: thanks.value, photo: pic.value() }, day())); m.close(); toast('저장했어요.'); await again(); }, 'btn--primary'), old ? action('지우기', async () => confirmAction('이 기록을 지울까요?', async () => { await store.del(d); m.close(); await again(); })) : null);
    };
    const move = (n: number) => { ym = shiftMonth(ym, n); void again(); }, week = new Intl.DateTimeFormat(locale(), { weekday: 'narrow' }), full = new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric', weekday: 'long' });
    return [lifeNav('#/diary'), h('div', { class: 'life' },
      now ? null : h('button', { class: 'lf-ask', type: 'button', onclick: () => write(today) }, h('small', {}, '오늘의 질문'), h('b', {}, askOf(today))),
      h('section', { class: 'life' }, h('div', { class: 'lf-month' }, h('button', { type: 'button', 'aria-label': '지난달', onclick: () => move(-1) }, lucide('chevron-left')), h('b', {}, raw(new Date(`${ym}-01T00:00`).toLocaleDateString(locale(), { year: 'numeric', month: 'long' }))), h('button', { type: 'button', 'aria-label': '다음 달', disabled: ym >= today.slice(0, 7), onclick: () => move(1) }, lucide('chevron-right'))),
        h('div', { class: 'lf-cal' }, ...Array.from({ length: 7 }, (_, i) => h('span', { 'aria-hidden': 'true' }, raw(week.format(new Date(2026, 2, 1 + i))))), ...monthCells(ym).map((d) => { if (!d) return h('span'); const x = by.get(d); return h('button', { type: 'button', disabled: d > today, 'aria-current': d === today ? 'date' : undefined, 'aria-label': `${full.format(new Date(`${d}T00:00`))}${x ? `, ${tr(MOODS[x.mood - 1]!)}` : ''}`, onclick: () => write(d) }, x ? moodFace(x.mood) : h('i'), raw(String(Number(d.slice(8))))); }))),
      month.length ? h('ul', { class: 'lf-list' }, ...month.map((x) => h('li', {}, h('button', { type: 'button', onclick: () => write(x.id) }, moodFace(x.mood), h('span', {}, h('small', {}, raw(nice(x.id)), raw(' · '), MOODS[x.mood - 1]!), x.text ? h('p', {}, raw(x.text)) : null, x.thanks ? h('small', {}, raw(`${tr('고마운 일')}: ${x.thanks}`)) : null))))) : h('p', { class: 'bd-empty' }, '이달의 첫 하루를 남겨 보세요.'),
      now ? action('오늘 기록 고치기', async () => write(today), 'btn--ghost btn--block') : null)];
  });
}
