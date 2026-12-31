import { api, type FarmView } from '../api/index.ts';
import { fmtNum, h, toast, withBusy } from '../ui/dom.ts';
import { haptic } from '../bridge.ts';
import { play } from '../ui/sfx-game.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';
import { CROPS, MISSION_DROPS, STAGES, kstDay, progress } from '../farm/farm.ts';

const STAGE_ICON = ['🟤', '🌱', '🌿', '🪴', '🌼'];

/** 까까 텃밭: 매일 들르고 활동하면 물방울 → 작물이 자라면 수확해 포인트. 판정은 서버 */
export function farmPage(): Page {
  const el = h('div', {});
  let s: FarmView;
  async function load() {
    el.replaceChildren(loading(2));
    try { s = await api.farm(); render(); } catch { el.replaceChildren(retryView(load)); }
  }
  const act = (btn: HTMLButtonElement, fn: () => Promise<FarmView>, after?: (v: FarmView) => void) => withBusy(btn, async () => {
    try { s = await fn(); after?.(s); render(); } catch (e) { showError(e); haptic('error'); }
  });

  function render() {
    const st = { ...s, crop: s.crop }, p = progress(st), c = CROPS.find((x) => x.id === s.crop);
    const btn = (label: string, cls: string, fn: () => Promise<FarmView>, after?: (v: FarmView) => void, disabled = false) => {
      const b = h('button', { type: 'button', class: cls, disabled }, label); b.addEventListener('click', () => void act(b, fn, after)); return b;
    };
    const plantBox = h('div', { class: 'farm-pick' }, ...CROPS.map((x) => {
      const b = h('button', { type: 'button', class: 'farm-seed' }, h('span', { class: 'farm-seed__icon', 'aria-hidden': 'true' }, x.icon), h('b', {}, x.name), h('small', {}, `물 ${x.goal / 10}번 → ${fmtNum(x.points)}P`));
      b.addEventListener('click', () => void act(b, () => api.farmPlant(x.id), () => { play('coin'); toast(`${x.name} 씨앗을 심었어요`); }));
      return b;
    }));
    const field = c ? h('div', { class: `farm-field${p.ready ? ' is-ready' : ''}` },
      h('span', { class: 'farm-plant', 'aria-hidden': 'true' }, p.stage >= STAGES.length - 1 ? c.icon : STAGE_ICON[p.stage]!),
      h('p', { class: 'farm-stage' }, `${c.name} · ${STAGES[p.stage]}`),
      h('div', { class: 'farm-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(p.pct * 100) }, h('span', { style: `width:${(p.pct * 100).toFixed(1)}%` })),
      h('p', { class: 'muted num' }, p.ready ? `다 자랐어요! 수확하면 ${fmtNum(c.points)}P` : `수확까지 물 ${p.left}번 · 수확하면 ${fmtNum(c.points)}P`)) : null;
    const today = kstDay();
    const daily = btn(s.lastDay === today ? '오늘 물방울 받음' : '💧 오늘 물방울 받기', 'btn btn--line', () => api.farmDaily(), (v) => { play('coin'); toast(`물방울 ${v.got}개를 받았어요${v.streak >= 3 ? ' (연속 보너스)' : ''}`); }, s.lastDay === today);
    const activity = btn(s.activityReady ? `✨ 활동 물방울 ${s.activityReady}개 받기` : '활동하면 물방울이 생겨요', 'btn btn--line', () => api.farmActivity(), (v) => { play('coin'); toast(`활동 물방울 ${v.got}개를 받았어요`); }, !s.activityReady);
    const w1 = btn('물 주기', 'btn', () => api.farmWater(1), () => { play('tap'); haptic('light', false); }, !c || p.ready || s.drops < 1);
    const w10 = btn('10번 주기', 'btn btn--line', () => api.farmWater(10), () => play('tap'), !c || p.ready || s.drops < 2);
    const harv = btn('수확하기', 'btn btn--mint btn--block btn--lg', () => api.farmHarvest(), (v) => {
      play('win'); haptic('success'); void refreshPoints();
      toast(v.credited ? `수확 완료! ${fmtNum(v.credited)}P를 받았어요` : '수확 완료! 오늘 포인트 한도에 걸려 포인트는 내일 다시 모아요');
    });
    el.replaceChildren(h('div', {},
      h('section', { class: 'sheet', 'aria-labelledby': 'farm-h' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'farm-h' }, '까까 텃밭'), h('span', { class: 'muted' }, '키우면 포인트')),
        h('div', { class: 'farm-stats num' }, h('span', {}, `💧 ${s.drops}`), h('span', {}, `🔥 ${s.streak}일 연속`), h('span', {}, `🧺 수확 ${s.harvests}번`)),
        c ? field : h('div', {}, h('p', { class: 'muted' }, '키울 작물을 골라 심어 주세요. 다 키우면 포인트를 받아요.'), plantBox),
        c ? (p.ready ? harv : h('div', { class: 'lrow' }, w1, w10)) : null,
        h('div', { class: 'lrow' }, daily), h('div', { class: 'lrow' }, activity)),
      h('section', { class: 'sheet', 'aria-labelledby': 'farm-m' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'farm-m' }, '물방울 모으는 법'), h('span', { class: 'muted num' }, `오늘 활동 ${s.activityToday}개 받음`)),
        h('ul', { class: 'farm-missions' }, h('li', {}, h('span', {}, '매일 들르기'), h('b', { class: 'num' }, '💧10 (3일 연속 +5)')),
          ...Object.values(MISSION_DROPS).map(([n, d, max]) => h('li', {}, h('span', {}, n), h('b', { class: 'num' }, `💧${d} (하루 ${max})`))))),
      h('p', { class: 'notice' }, '물방울은 텃밭에서만 쓰는 것이라 포인트로 바꿀 수 없어요. 수확 포인트도 하루 적립 한도 안에서 들어가요.')));
  }
  void load();
  return { title: '까까 텃밭', el };
}
