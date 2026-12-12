import { h, toast } from '../ui/dom.ts';
import { haptic } from '../bridge.ts';
import { play } from '../ui/sfx.ts';
import type { Page } from '../ui/shell.ts';
import { CROPS, MISSION_DROPS, STAGES, claimDaily, harvest, kstDay, newFarm, plant, progress, water, type FarmState } from '../farm/farm.ts';

const KEY = 'kkb-farm-preview';
const load = (): FarmState => { try { return { ...newFarm(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return newFarm(); } };
const save = (s: FarmState) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장 불가 기기 */ } };
const STAGE_ICON = ['🟤', '🌱', '🌿', '🪴', '🌼'];

/** 까까 텃밭 (미리보기): 활동으로 물방울을 모아 작물을 키우면 할인권. 지금은 이 기기에만 저장, 보상 없음 */
export function farmPage(): Page {
  let s = load();
  const el = h('div', {});
  const set = (n: FarmState) => { s = n; save(s); render(); };
  const act = (f: () => void) => { try { f(); } catch (e) { toast((e as Error).message, 'err'); haptic('error'); } };

  function render() {
    const p = progress(s), c = CROPS.find((x) => x.id === s.crop);
    const today = kstDay();
    const plantBox = h('div', { class: 'farm-pick' }, ...CROPS.map((x) => h('button', { type: 'button', class: 'farm-seed', onclick: () => act(() => { set(plant(s, x.id)); play('coin'); toast(`${x.name} 씨앗을 심었어요`); }) },
      h('span', { class: 'farm-seed__icon', 'aria-hidden': 'true' }, x.icon), h('b', {}, x.name), h('small', {}, `물 ${x.goal / 10}번 → ${x.reward}`))));
    const field = c ? h('div', { class: `farm-field${p.ready ? ' is-ready' : ''}` },
      h('span', { class: 'farm-plant', 'aria-hidden': 'true' }, p.stage >= STAGES.length - 1 ? c.icon : STAGE_ICON[p.stage]!),
      h('p', { class: 'farm-stage' }, `${c.name} · ${STAGES[p.stage]}`),
      h('div', { class: 'farm-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(p.pct * 100) }, h('span', { style: `width:${(p.pct * 100).toFixed(1)}%` })),
      h('p', { class: 'muted num' }, p.ready ? '다 자랐어요! 수확하세요' : `수확까지 물 ${p.left}번`)) : null;

    const daily = h('button', { type: 'button', class: 'btn btn--line', disabled: s.lastDay === today, onclick: () => { const r = claimDaily(s, today); set(r.state); play('coin'); toast(`물방울 ${r.got}개를 받았어요${r.state.streak >= 3 ? ' (연속 보너스)' : ''}`); } },
      s.lastDay === today ? '오늘 물방울 받음' : '오늘 물방울 받기');
    const w1 = h('button', { type: 'button', class: 'btn', disabled: !c || p.ready || s.drops < 1, onclick: () => act(() => { set(water(s, 1)); play('tap'); haptic('light', false); }) }, '물 주기');
    const w10 = h('button', { type: 'button', class: 'btn btn--line', disabled: !c || p.ready || s.drops < 2, onclick: () => act(() => { set(water(s, 10)); play('tap'); }) }, '10번 주기');
    const harv = h('button', { type: 'button', class: 'btn btn--mint btn--block btn--lg', onclick: () => act(() => { const r = harvest(s); set(r.state); play('win'); haptic('success'); toast(`수확 완료! ${r.reward} (미리보기라 실제로 주지 않아요)`); }) }, '수확하기');

    el.replaceChildren(
      h('section', { class: 'sheet', 'aria-labelledby': 'farm-h' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'farm-h' }, '까까 텃밭'), h('span', { class: 'pill' }, '미리보기')),
        h('div', { class: 'farm-stats num' }, h('span', {}, `💧 ${s.drops}`), h('span', {}, `🔥 ${s.streak}일 연속`), h('span', {}, `🧺 수확 ${s.harvests}번`)),
        c ? field : h('div', {}, h('p', { class: 'muted' }, '키울 작물을 골라 심어 주세요. 다 키우면 할인권을 받아요.'), plantBox),
        c ? (p.ready ? harv : h('div', { class: 'lrow' }, w1, w10)) : null,
        h('div', { class: 'lrow' }, daily)),
      h('section', { class: 'sheet', 'aria-labelledby': 'farm-m' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'farm-m' }, '물방울 모으는 법')),
        h('ul', { class: 'farm-missions' }, h('li', {}, h('span', {}, '매일 들르기'), h('b', { class: 'num' }, '💧10 (3일 연속 +5)')),
          ...MISSION_DROPS.map(([n, d]) => h('li', {}, h('span', {}, n), h('b', { class: 'num' }, `💧${d}`)))),
        h('p', { class: 'muted' }, '미션 물방울은 정식 연결 때 들어가요. 지금은 매일 받기만 돼요.')),
      h('p', { class: 'notice' }, '미리보기예요. 기록은 이 기기에만 남고, 할인권·포인트는 아직 주지 않아요.'));
  }
  render();
  return { title: '까까 텃밭', el };
}
