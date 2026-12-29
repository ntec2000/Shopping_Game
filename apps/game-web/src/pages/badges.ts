import { badgeTiles } from './tops-talk.ts';
import { TALK } from '../talk/flag.ts';
import { api } from '../api/index.ts';
import { fmtNum, h, set } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { BADGES, badgeLevel, TIER } from './badges-data.ts';
import { loading, retryView } from './common.ts';

export function badgesPage(): Page {
  const el = h('div', {});
  async function load() {
    set(el, loading(3));
    try {
      const { stats } = await api.badges();
      const list = BADGES.filter((b) => stats[b.key] !== undefined), got = list.reduce((a, b) => a + badgeLevel(stats[b.key]!, b.tiers), 0), all = list.length * 4;
      set(el, TALK ? badgeTiles(list.map((b) => ({ icon: b.icon, name: b.name, got: badgeLevel(stats[b.key]!, b.tiers) > 0 }))) : null,
        h('section', { class: 'sheet' },
          h('div', { class: 'sheet__head' }, h('h2', {}, '내 배지'), h('span', { class: 'muted num' }, `${got} / ${all}단계`)),
          h('p', { class: 'muted' }, '놀면서 쌓인 기록으로 배지가 자라요. 배지는 포인트를 주지 않는 기념품이에요.')),
        h('ul', { class: 'bdg' }, ...list.map((b) => {
          const v = stats[b.key]!, lv = badgeLevel(v, b.tiers), next = b.tiers[lv];
          const prev = lv ? b.tiers[lv - 1]! : 0;
          const p = next === undefined ? 1 : (v - prev) / (next - prev);
          return h('li', { class: `bdg__item lv-${lv}` },
            h('span', { class: 'bdg__icon', 'aria-hidden': 'true' }, b.icon),
            h('div', { class: 'bdg__text' },
              h('b', {}, b.name, lv ? h('span', { class: 'bdg__tier' }, TIER[lv - 1]) : null),
              h('small', { class: 'num' }, next === undefined ? `${fmtNum(v)}${b.unit} · 모두 모았어요` : `${fmtNum(v)}${b.unit} · 다음 단계 ${fmtNum(next)}`),
              h('span', { class: 'bdg__bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(p * 100)), 'aria-label': `${b.name} 다음 단계까지` },
                h('i', { style: `--p:${Math.max(0, Math.min(1, p))}` }))));
        })));
    } catch { set(el, retryView(load)); }
  }
  void load();
  return { el, title: '내 배지' };
}
