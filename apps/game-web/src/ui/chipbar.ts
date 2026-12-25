// Lucian UX/UI Prompt #242 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#242
// 칩 바: 위에 붙어 있는 가로 칩 줄. 칩을 누르면 그 구역으로 가고, 스크롤하면 지금 보는 구역의 칩이 켜진다.
import { h, prefersReducedMotion } from './dom.ts';

const glide = () => prefersReducedMotion() ? 'auto' : 'smooth';

export function chipBar(sections: { id: string; label: string; count?: number }[], label = '구역 바로 가기', cls = 'chipbar', top = 120) {
  const chips = sections.map((s) => h('a', { class: `${cls}__chip`, href: `#${s.id}`, 'data-id': s.id,
    onclick: (e: Event) => { e.preventDefault(); document.getElementById(s.id)?.scrollIntoView({ behavior: glide(), block: 'start' }); setOn(s.id); } },
    s.label, s.count !== undefined ? h('span', { class: 'num' }, String(s.count)) : null));
  const el = h('nav', { class: cls, 'aria-label': label }, ...chips);
  function setOn(id: string) {
    for (const c of chips) {
      const on = c.dataset.id === id;
      if (on) c.setAttribute('aria-current', 'location'); else c.removeAttribute('aria-current');
      if (on) el.scrollTo({ left: c.offsetLeft - (el.clientWidth - c.offsetWidth) / 2, behavior: glide() }); // 줄만 옆으로 넘긴다(화면이 구역으로 가던 것을 멈추지 않게)
    }
  }
  let io: IntersectionObserver | null = null;
  /** within: 구역이 든 상자. 없으면 화면 전체에서 찾으므로 화면에 붙은 뒤 부른다 */
  function watch(within: ParentNode = document) {
    io?.disconnect();
    const box = sections[0] && within.querySelector(`#${CSS.escape(sections[0].id)}`), seen = new Set<string>(); // 알림에는 바뀐 구역만 오므로 지금 보이는 구역을 모두 기억하고 그중 맨 위 것을 고른다
    io = new IntersectionObserver((es) => {
      for (const e of es) { const id = (e.target as HTMLElement).id; if (e.isIntersecting) seen.add(id); else seen.delete(id); }
      const first = sections.find((s) => seen.has(s.id)) ?? (box && box.getBoundingClientRect().top > top ? sections[0] : undefined); // 맨 위로 올라가 아직 어느 구역도 아니면 첫 칩
      if (first) setOn(first.id);
    }, { rootMargin: `-${top}px 0px -60% 0px` });
    for (const s of sections) { const t = within.querySelector(`#${CSS.escape(s.id)}`); if (t) io.observe(t); }
  }
  if (sections[0]) setOn(sections[0].id);
  return { el, watch, dispose: () => io?.disconnect() };
}
