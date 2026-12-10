import { api, type ExchangeItem } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { fmtNum, h, toast, withBusy, set } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';

export function exchangePage(): Page {
  const el = h('div', {});
  async function load() {
    set(el, loading(3));
    try {
      const [items, sum] = await Promise.all([api.exchangeCatalog(), api.summary()]);
      const row = (it: ExchangeItem) => {
        const btn = h('button', { class: 'btn', type: 'button', disabled: sum.points < it.costPoints }, sum.points < it.costPoints ? '포인트 부족' : '교환');
        btn.addEventListener('click', () => withBusy(btn, async () => {
          try { await api.exchange(it.id); haptic('success'); toast(`${it.title}으로 교환했어요`); void refreshPoints(); void load(); }
          catch (e) { showError(e); }
        }));
        return h('div', { class: 'row' },
          h('div', {}, h('p', { class: 'row__title' }, it.title), h('p', { class: 'row__meta num' }, `${fmtNum(it.costPoints)}P · 유효기간 ${it.validDays}일`)), btn);
      };
      set(el, h('section', { class: 'sheet', 'aria-labelledby': 'ex' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'ex' }, '할인권으로 교환')), ...items.map(row)),
        api.mode === 'mock' ? h('p', { class: 'mock-note' }, h('b', {}, '개발용 화면'), '교환해도 실제 할인권은 발급되지 않습니다.') : null);
    } catch { set(el, retryView(load)); }
  }
  void load();
  return { el, title: '교환' };
}
