/** 지역 고르기 창: 찾기, 추천 동네, 시·도 → 시·군·구 → 읍·면·동. 자료: 행정안전부 주민등록 인구통계(2026-11-30 기준) 행정동 이름 */
import { h, raw, set, toast, tr } from './dom.ts';
import { setTown, town, townIn } from './deal-tile.ts';
import { openModal } from './modal.ts';

interface Regions { p: string[]; g: [number, string, string[]][] }
export interface Spot { name: string; wide: string }
let data: Promise<Regions> | null = null;
export const regions = () => (data ??= fetch('./places/regions.json').then((r) => { if (!r.ok) throw new Error('regions'); return r.json() as Promise<Regions>; }).catch((e) => { data = null; throw e; }));
/** '서울특별시' → '서울', '충청북도' → '충북' */
export const shortSido = (s: string) => s.replace(/^(충청|전라|경상)(.)도$/, (_, a: string, b: string) => a[0]! + b).replace(/^전북특별자치도$/, '전북').replace(/(특별자치시|특별자치도|특별시|광역시|도)$/, '');
/** 찾는 말이 모두 들어간 곳. 이름이 그 말로 시작하는 곳이 먼저 */
export function findSpots(R: Regions, q: string, max = 60): Spot[] {
  const words = q.trim().split(/\s+/).filter(Boolean); if (!words.length) return [];
  const last = words.at(-1)!, out: Spot[] = [];
  for (const p of R.p) if (words.every((w) => p.includes(w) || shortSido(p).includes(w))) out.push({ name: shortSido(p), wide: p });
  for (const [i, g, dongs] of R.g) { const p = `${R.p[i]!} ${shortSido(R.p[i]!)}`, wide = shortSido(R.p[i]!);
    if (words.every((w) => `${p} ${g}`.includes(w))) out.push({ name: g, wide });
    for (const d of dongs) if (d.includes(last) && words.every((w) => `${p} ${g} ${d}`.includes(w))) out.push({ name: d, wide: `${wide} ${g}` }); }
  return out.sort((a, b) => Number(b.name.startsWith(last)) - Number(a.name.startsWith(last))).slice(0, max);
}
/** 기다리는 동안 단추를 잠그고, 안 되면 까닭을 알린다 */
export const tap = (fn: () => Promise<unknown>) => async (e: Event) => { const b = e.currentTarget as HTMLButtonElement; if (b.getAttribute('aria-busy') === 'true') return; b.setAttribute('aria-busy', 'true'); try { await fn(); } catch (x) { toast(x instanceof Error ? x.message : '잠시 뒤 다시 눌러 주세요.', 'err'); } finally { b.removeAttribute('aria-busy'); } };
const LAST = 'kkb-town-last';
const recent = (): Spot[] => { try { const l: unknown = JSON.parse(localStorage.getItem(LAST) ?? '[]'); return Array.isArray(l) ? l.filter((x): x is Spot => typeof x?.name === 'string' && typeof x?.wide === 'string').slice(0, 6) : []; } catch { return []; } };

export function openRegion(done: () => void) {
  const q = h('input', { class: 'inp', type: 'search', enterkeyhint: 'search', autocomplete: 'off', maxlength: 30, 'aria-label': '지역 검색', placeholder: '지역 검색 (예: 부산, 금천구, 독산동)' }), out = h('div', { class: 'ly-reg', 'aria-live': 'polite' }), form = h('form', { class: 'ly-find', role: 'search' }, q, h('button', { type: 'submit', class: 'btn' }, '검색'));
  let R: Regions | null = null, sido = -1, sgg = -1;
  const pick = (s: Spot | null) => {
    setTown(s?.name ?? '', s?.wide ?? '');
    if (s) try { localStorage.setItem(LAST, JSON.stringify([s, ...recent().filter((x) => x.name !== s.name || x.wide !== s.wide)].slice(0, 6))); } catch { /* 최근 동네만 기억하지 못한다 */ }
    toast(s ? tr('지역을 {0}(으)로 바꿨어요').replace('{0}', s.name) : '전체 지역으로 바꿨어요'); m.close(); done();
  };
  const row = (s: Spot) => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(town() === s.name && townIn() === s.wide), onclick: () => pick(s) }, h('b', {}, raw(s.name)), h('small', {}, raw(s.wide === s.name ? '' : s.wide)), h('i', { class: 'go', 'aria-hidden': 'true' })));
  const chip = (t: string, on: boolean, go: () => void) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: go }, raw(t));
  const draw = () => {
    if (!R) return; const word = q.value.trim(), last = recent();
    if (word) { const l = findSpots(R, word); set(out, l.length ? h('ul', { class: 'ly-spots' }, ...l.map(row)) : h('p', { class: 'muted' }, '찾는 지역이 없어요. 동 이름만 짧게 적어 보세요.'), l.length ? null : h('button', { type: 'button', class: 'btn btn--line', onclick: () => pick({ name: word.slice(0, 20), wide: '' }) }, tr('"{0}"(으)로 정하기').replace('{0}', word.slice(0, 20)))); return; }
    const wide = sido < 0 ? '' : shortSido(R.p[sido]!), gs = R.g.filter((g) => g[0] === sido), g = gs[sgg];
    set(out, last.length ? h('h3', {}, '최근에 고른 동네') : null, last.length ? h('ul', { class: 'ly-spots' }, ...last.map(row)) : null,
      h('h3', {}, '시·도'), h('div', { class: 'ly-pick', role: 'group', 'aria-label': '시·도' }, chip(tr('전체 지역'), !town(), () => pick(null)), ...R.p.map((p, i) => chip(shortSido(p), sido === i, () => { sido = sido === i ? -1 : i; sgg = -1; draw(); }))),
      wide ? h('h3', {}, '시·군·구') : null, wide ? h('div', { class: 'ly-pick', role: 'group', 'aria-label': '시·군·구' }, chip(tr('{0} 전체').replace('{0}', wide), false, () => pick({ name: wide, wide })), ...gs.map((x, i) => chip(x[1], sgg === i, () => { sgg = i; draw(); }))) : null,
      g ? h('h3', {}, '읍·면·동') : null, g ? h('ul', { class: 'ly-spots' }, row({ name: g[1], wide }), ...g[2].map((d) => row({ name: d, wide: `${wide} ${g[1]}` }))) : null);
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); draw(); q.blur(); }); q.addEventListener('input', draw);
  const m = openModal(h('div', { class: 'ly-sheet' }, h('h2', {}, '지역 고르기'), h('div', { class: 'ly-two' }, h('button', { type: 'button', class: 'btn', 'aria-pressed': 'true' }, '📍 ', '선택한 지역'), h('button', { type: 'button', class: 'btn btn--line', onclick: tap(async () => { const { hereNow } = await import('./here.ts'); const { spot } = await hereNow(); pick({ name: spot.name, wide: spot.wide }); }) }, '🎯 ', '내 현재 위치')), form, out, h('p', { class: 'muted small' }, '고른 지역은 이 기기에만 저장해요. 현재 위치는 누를 때만 이 기기에서 확인하고 어디에도 보내지 않아요. 지역 이름은 행정안전부 자료(2026년 11월)예요.')), { label: '지역 고르기' });
  set(out, h('p', { role: 'status' }, '지역 목록을 불러오고 있어요.'));
  regions().then((r) => { R = r; draw(); }, () => set(out, h('p', { role: 'alert' }, '지역 목록을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.')));
}
