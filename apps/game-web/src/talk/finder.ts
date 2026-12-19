/** 매장 화면의 AI 쇼핑 도우미: 질문과 우리 상품 목록만 보내고, 답에서도 우리 상품만 보여 준다. */
import type { Store } from '../api/index.ts';
import { fmtWon, h, set } from '../ui/dom.ts';
import { assistantPicks, assistantRequest, type CatalogItem } from './app/store.ts';
import { askAi } from './ai.ts';
import { actBtn, client, restore } from './session.ts';

export function finder(stores: readonly Store[]): HTMLElement | null {
  restore();
  if (!client) return null;
  const items: CatalogItem[] = stores.flatMap((s) => s.items.map((i) => ({ id: `${s.id}/${i.id}`, name: i.name, price: i.price, category: s.type, storeId: s.id })));
  const name = new Map(stores.map((s) => [s.id, s.name]));
  const q = h('input', { class: 'inp', maxlength: 300, 'aria-label': 'AI에게 물어볼 말', placeholder: '예: 만원 안쪽으로 든든한 점심', autocomplete: 'off' });
  const out = h('div', { role: 'status' });
  const ask = actBtn('AI에게 물어보기', 'btn--block', async () => {
    const c = client, req = assistantRequest(q.value, items); if (!c) return;
    set(out, h('p', { class: 'muted' }, '고르고 있어요. 길면 1분쯤 걸려요.'));
    try {
      const picks = assistantPicks(await askAi(c, { kind: 'assistant', question: req.question, lang: req.lang, items: req.items }), items);
      set(out, picks.length ? h('ul', { class: 'talk-list' }, ...picks.map(({ item, why }) => h('li', {}, h('a', { class: 'talk-row', href: `#/store/${item.storeId}` }, h('span', { class: 'talk-row__t' }, h('b', {}, `${item.name} · ${fmtWon(item.price)}`), h('small', {}, `${name.get(item.storeId!)}${why ? ` · ${why}` : ''}`)))))) : h('p', {}, '맞는 상품을 찾지 못했어요. 다르게 물어봐 주세요.'));
    } catch (e) { set(out); throw e; }
  });
  return h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, 'AI 쇼핑 도우미')), q, ask, out);
}
