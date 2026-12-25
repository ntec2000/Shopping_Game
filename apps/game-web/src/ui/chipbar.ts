// Lucian UX/UI Prompt #242 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#242
// 칩 바: 위에 붙어 있는 가로 칩 줄. 칩을 누르면 그 구역으로 가고, 스크롤하면 지금 보는 구역의 칩이 켜진다.
import { h, prefersReducedMotion } from './dom.ts';

const glide = () => prefersReducedMotion() ? 'auto' : 'smooth';

export function chipBar(sections: { id: string; label: string; count?: number }[], label = '구역 바로 가기') {
  const chips = sections.map((s) => h('a', { class: 'chipbar__chip', href: `#${s.id}`, 'data-id': s.id,
    onclick: (e: Event) => { e.preventDefault(); document.getElementById(s.id)?.scrollIntoView({ behavior: glide(), block: 'start' }); setOn(s.id); } },
    s.label, s.count !== undefined ? h('span', { class: 'num' }, String(s.count)) : null));
  const el = h('nav', { class: 'chipbar', 'aria-label': label }, ...chips);
  function setOn(id: string) {
    for (const c of chips) {
      const on = c.dataset.id === id;
      c.toggleAttribute('aria-current', on);
      if (on) c.scrollIntoView({ block: 'nearest', inline: 'center', behavior: glide() });
    }
  }
  let io: IntersectionObserver | null = null;
  /** 구역 요소가 화면에 붙은 뒤 부른다 */
  function watch() {
    io?.disconnect();
    const seen = new Set<string>(); // 알림에는 바뀐 구역만 오므로 지금 보이는 구역을 모두 기억하고 그중 맨 위 것을 고른다
    io = new IntersectionObserver((es) => {
      for (const e of es) { const id = (e.target as HTMLElement).id; if (e.isIntersecting) seen.add(id); else seen.delete(id); }
      const first = sections.find((s) => seen.has(s.id)); if (first) setOn(first.id);
    }, { rootMargin: '-120px 0px -60% 0px' });
    for (const s of sections) { const t = document.getElementById(s.id); if (t) io.observe(t); }
  }
  if (sections[0]) setOn(sections[0].id);
  return { el, watch, dispose: () => io?.disconnect() };
}
