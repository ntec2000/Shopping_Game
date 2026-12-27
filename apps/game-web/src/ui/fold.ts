/** 접는 메뉴(아코디언). 브라우저의 details를 그대로 써서 키보드와 화면 읽기가 저절로 된다. 모양은 nav.css, 쓰는 곳은 docs/메뉴_패턴.md */
import { h, type Child } from './dom.ts';

const kept = new Map<string, boolean>(); // 다른 화면에 갔다 와도 펴 둔 묶음은 그대로
/** id: 펴 둔 것을 기억할 이름. open: 처음에 펴 둘지. only: 같은 이름끼리는 하나만 펴진다 */
export function fold(title: Child, note: Child, body: Child[], o: { id: string; open?: boolean; only?: string; icon?: Node; cls?: string }): HTMLDetailsElement {
  const d = h('details', { class: `fold ${o.cls ?? ''}`.trim(), name: o.only, open: kept.get(o.id) ?? o.open },
    h('summary', {}, o.icon, h('span', { class: 'fold__t' }, title, note ? h('small', {}, note) : null)), h('div', { class: 'fold__b' }, ...body));
  d.addEventListener('toggle', () => { if (!d.dataset.find) kept.set(o.id, d.open); });
  return d;
}
/** 찾는 동안에는 맞는 것이 있는 묶음만 펴서 보이고, 찾기를 지우면 원래대로 */
export function foldFind(d: HTMLDetailsElement, finding: boolean, hit: boolean) {
  if (finding && !d.dataset.find) d.dataset.find = d.open ? 'open' : 'shut';
  d.hidden = finding && !hit;
  if (finding) { d.open = hit; return; }
  if (d.dataset.find) { d.open = d.dataset.find === 'open'; requestAnimationFrame(() => requestAnimationFrame(() => { delete d.dataset.find; })); } // toggle 소식은 조금 늦게 온다
}
