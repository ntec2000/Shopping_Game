/** 이용 가이드: 지금 화면의 카드(실제 화면 그림, 누를 곳 동그라미와 손가락, 짧은 설명)를 한 장씩 넘긴다. 마지막 장의 [직접 해 보기]로 그 화면을 연다 */
import '../guide.css';
import { h, set, tr } from './dom.ts';
import { openModal } from './modal.ts';
import { push } from './turn.ts';
import { GUIDES, guideFor, slug, type Guide } from './guide-data.ts';

const SEEN = 'kkb-guide-seen';
const seen = (): string[] => { try { const v = JSON.parse(localStorage.getItem(SEEN) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } };
const markSeen = (key: string) => { try { localStorage.setItem(SEEN, JSON.stringify([...new Set([...seen(), key])].slice(-100))); } catch { /* 이번만 */ } document.querySelector('.guide-btn.is-new')?.classList.remove('is-new'); };
/** 그림 위 동그라미 자리(가로·세로·너비·높이, 백분율). 그림을 찍을 때 함께 만든다 */
let spots: Promise<Record<string, number[]>> | null = null;
const spotsOf = () => spots ??= fetch('./guide/spots.json').then((r) => r.ok ? r.json() as Promise<Record<string, number[]>> : {}).catch(() => ({})) as Promise<Record<string, number[]>>;

function show(key: string, g: Guide) {
  markSeen(key);
  let i = 0; const box = h('div', { class: 'gd' }), name = slug(key);
  const draw = async (by = 0) => {
    const s = g.steps[i]!, id = `${name}-${i + 1}`, spot = (await spotsOf())[id];
    const img = h('img', { src: `./guide/${id}.webp`, alt: tr('{0} 화면').replace('{0}', tr(g.name)), loading: 'lazy', decoding: 'async' });
    const fig = h('figure', { class: 'gd-fig' }, img, ...(spot?.length === 4 ? [h('span', { class: 'gd-ring', style: `left:${spot[0]}%;top:${spot[1]}%;width:${spot[2]}%;height:${spot[3]}%`, 'aria-hidden': 'true' }), h('span', { class: 'gd-tap', style: `left:${spot[0]! + spot[2]! / 2}%;top:${spot[1]! + spot[3]! / 2}%`, 'aria-hidden': 'true' })] : []));
    img.onerror = () => fig.remove(); // 아직 찍지 않은 그림은 글만 보인다
    const last = i === g.steps.length - 1;
    push(box, () => set(box, fig, h('p', { class: 'gd-n', 'aria-live': 'polite' }, `${i + 1} / ${g.steps.length}`), h('h3', {}, tr(s.t)), h('p', { class: 'gd-d' }, tr(s.d)),
      h('div', { class: 'gd-nav' }, i ? h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { i--; void draw(-1); } }, '이전') : h('span', {}),
        last ? (g.go ? h('button', { class: 'btn', type: 'button', onclick: () => { m.close(); if (location.hash.split('?')[0] !== g.go) location.hash = g.go!; } }, '직접 해 보기') : h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, '다 봤어요'))
          : h('button', { class: 'btn', type: 'button', onclick: () => { i++; void draw(1); } }, '다음'))), by);
  };
  const m = openModal(h('section', { class: 'sheet gd-sheet' }, h('h2', {}, tr('{0} 이용 가이드').replace('{0}', tr(g.name))), box, h('button', { class: 'gd-all', type: 'button', onclick: () => { m.close(); openAllGuides(); } }, '다른 화면 가이드 모아 보기')), { label: tr('{0} 이용 가이드').replace('{0}', tr(g.name)) });
  box.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' && i < g.steps.length - 1) { i++; void draw(); } else if (e.key === 'ArrowLeft' && i) { i--; void draw(); } });
  void draw();
}
/** 오른쪽 위 ? 단추가 부른다. 이 화면 가이드가 없으면 모아 보기를 연다 */
export function openGuide(route: string) {
  const g = guideFor(route);
  if (g) show(...g); else { markSeen(route); openAllGuides(); }
}
/** 설정과 전체 메뉴: 모든 가이드를 이름으로 찾기 */
export function openAllGuides() {
  const q = h('input', { class: 'inp', type: 'search', 'aria-label': '가이드 찾기', placeholder: '찾을 기능 (예: 친구, 포인트)' }), list = h('ul', { class: 'gd-list' });
  const draw = () => { const v = q.value.trim();
    set(list, ...Object.entries(GUIDES).filter(([, g]) => !v || [g.name, ...g.steps.flatMap((s) => [s.t, s.d])].some((x) => tr(x).includes(v) || x.includes(v)))
      .map(([key, g]) => h('li', {}, h('button', { class: 'talk-row', type: 'button', onclick: () => { m.close(); show(key, g); } }, h('span', { class: 'talk-row__t' }, h('b', {}, tr(g.name)), h('small', {}, g.steps.map((s) => tr(s.t)).join(', ')))))), list.childElementCount ? null : h('li', { class: 'muted' }, '찾는 가이드가 없어요.')); };
  q.addEventListener('input', draw); draw();
  const m = openModal(h('section', { class: 'sheet gd-sheet' }, h('h2', {}, '이용 가이드 모아 보기'), q, list), { label: '이용 가이드 모아 보기' });
}
