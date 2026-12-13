// Lucian UX/UI Prompt #242 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#242
// 칩 바: 위에 붙어 있는 가로 칩 줄. 칩을 누르면 그 구역으로 가고, 스크롤하면 지금 보는 구역의 칩이 켜진다.
import { h } from './dom.ts';

export function chipBar(sections: { id: string; label: string; count?: number }[], label = '구역 바로 가기') {
  const chips = sections.map((s) => h('a', { class: 'chipbar__chip', href: `#${s.id}`, 'data-id': s.id,
    onclick: (e: Event) => { e.preventDefault(); document.getElementById(s.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); setOn(s.id); } },
    s.label, s.count !== undefined ? h('span', { class: 'num' }, String(s.count)) : null));
  const el = h('nav', { class: 'chipbar', 'aria-label': label }, ...chips);
  function setOn(id: string) {
    for (const c of chips) {
      const on = c.dataset.id === id;
      c.toggleAttribute('aria-current', on);
      if (on) c.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
  }
  let io: IntersectionObserver | null = null;
  /** 구역 요소가 화면에 붙은 뒤 부른다 */
  function watch() {
    io?.disconnect();
    io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setOn((vis.target as HTMLElement).id);
    }, { rootMargin: '-120px 0px -60% 0px' });
    for (const s of sections) { const t = document.getElementById(s.id); if (t) io.observe(t); }
  }
  if (sections[0]) setOn(sections[0].id);
  return { el, watch, dispose: () => io?.disconnect() };
}
