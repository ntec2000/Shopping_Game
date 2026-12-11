import { api, type BadgeStats } from '../api/index.ts';
import { fmtNum, h, set } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';

/** 수집 배지: 포인트 없이 기록만 모은다. 숫자는 서버가 센다. 단계마다 색이 짙어진다(동·은·금·보라). */
export const BADGES: { key: keyof BadgeStats; icon: string; name: string; unit: string; tiers: number[] }[] = [
  { key: 'attendance', icon: '📅', name: '꾸준한 출석', unit: '일 출석', tiers: [1, 7, 30, 100] },
  { key: 'quizAnswered', icon: '🧠', name: '퀴즈 탐험가', unit: '문제 풀이', tiers: [10, 100, 1000, 5000] },
  { key: 'quizCorrect', icon: '✅', name: '척척박사', unit: '문제 정답', tiers: [10, 100, 1000, 3000] },
  { key: 'quizCategories', icon: '🗺️', name: '두루 아는 사람', unit: '분야 도전', tiers: [3, 10, 25, 45] },
  { key: 'quizPerfect', icon: '💯', name: '만점왕', unit: '번 만점', tiers: [1, 5, 20, 50] },
  { key: 'auctionWins', icon: '🔨', name: '깎기 고수', unit: '번 낙찰', tiers: [1, 5, 20, 50] },
  { key: 'liveEntries', icon: '⏰', name: '실시간 경매 단골', unit: '번 참여', tiers: [1, 10, 30, 100] },
  { key: 'liveWins', icon: '🏆', name: '실시간 경매 승자', unit: '번 낙찰', tiers: [1, 3, 10, 30] },
  { key: 'videos', icon: '🎬', name: '영상 감상가', unit: '편 시청', tiers: [1, 30, 100, 300] },
  { key: 'miniGames', icon: '🎮', name: '미니게임 마니아', unit: '판 완료', tiers: [10, 50, 200, 500] },
];
const TIER = ['동', '은', '금', '보라'];

export const badgeLevel = (v: number, tiers: number[]) => tiers.filter((t) => v >= t).length;

export function badgesPage(): Page {
  const el = h('div', {});
  async function load() {
    set(el, loading(3));
    try {
      const { stats } = await api.badges();
      const got = BADGES.reduce((a, b) => a + badgeLevel(stats[b.key], b.tiers), 0), all = BADGES.length * 4;
      set(el,
        h('section', { class: 'sheet' },
          h('div', { class: 'sheet__head' }, h('h2', {}, '내 배지'), h('span', { class: 'muted num' }, `${got} / ${all}단계`)),
          h('p', { class: 'muted' }, '놀면서 쌓인 기록으로 배지가 자라요. 배지는 포인트를 주지 않는 기념품이에요.')),
        h('ul', { class: 'bdg' }, ...BADGES.map((b) => {
          const v = stats[b.key], lv = badgeLevel(v, b.tiers), next = b.tiers[lv];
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
