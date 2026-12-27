/** 글 안에 넣는 우리 앱 카드(매장·상품·행사·음악) 고르기. 글쓰기 도구에서 누를 때만 불러온다(ui/rich.ts).
 *  저장은 {t, id, name}만: 읽을 때 정해진 화면 주소로만 이어진다 */
import { h, set, tr } from './dom.ts';
import { openModal } from './modal.ts';
import type { CardRef } from './rich.ts';

type Row = { id: string; name: string; sub?: string };
const ALL: [CardRef['t'], string][] = [['shop', '매장'], ['item', '상품'], ['event', '행사'], ['song', '음악']];

async function rows(t: CardRef['t']): Promise<Row[]> {
  if (t === 'song') { const { SONGS } = await import('./songs.ts'); return Object.entries(SONGS).map(([id, s]) => ({ id, name: s.n, sub: s.by })); }
  if (t === 'shop') { const { api } = await import('../api/index.ts'); return (await api.stores()).stores.map((s) => ({ id: s.id, name: s.name, sub: s.type })); }
  if (t === 'item') { const { mall } = await import('../mall/api.ts'); return (await mall.front()).products.map((p) => ({ id: p.id, name: p.name })); }
  const { api } = await import('../api/index.ts'); return (await api.events({})).items.map((e) => ({ id: e.id, name: e.title, sub: e.place }));
}

/** only: 고를 수 있는 종류(상품 설명은 매장·상품만, 서버가 그 밖은 뺀다) */
export function pickCard(only: readonly CardRef['t'][] = ['shop', 'item', 'event', 'song']): Promise<CardRef | null> {
  const TABS = ALL.filter(([t]) => only.includes(t));
  return new Promise((done) => {
    let tab: CardRef['t'] = 'shop', all: Row[] = [], picked: CardRef | null = null;
    const q = h('input', { type: 'search', 'aria-label': '이름으로 찾기', placeholder: '이름으로 찾기' }) as HTMLInputElement;
    const list = h('ul', { class: 'cardpick-list' }), tabs = h('div', { class: 'cardpick-tabs', role: 'tablist' });
    const draw = () => {
      const k = q.value.trim().toLowerCase(), shown = all.filter((r) => !k || r.name.toLowerCase().includes(k)).slice(0, 30);
      set(list, ...(shown.length ? shown.map((r) => h('li', {}, h('button', { type: 'button', onclick: () => { picked = { t: tab, id: r.id, name: r.name.slice(0, 60) }; m.close(); } }, h('b', {}, r.name), r.sub ? h('small', {}, r.sub) : null))) : [h('li', { class: 'cardpick-empty' }, tr('보여 줄 것이 없어요.'))]));
    };
    const load = async (t: CardRef['t']) => {
      tab = t; [...tabs.children].forEach((b, i) => b.setAttribute('aria-selected', String(TABS[i]![0] === t)));
      set(list, h('li', { class: 'cardpick-empty' }, tr('불러오고 있어요')));
      all = await rows(t).catch(() => []); if (tab === t) draw();
    };
    tabs.append(...TABS.map(([t, n]) => h('button', { type: 'button', role: 'tab', onclick: () => { void load(t); } }, n)));
    q.addEventListener('input', draw);
    const m = openModal(h('div', { class: 'sheet cardpick' }, h('h2', {}, '카드 넣기'), tabs, q, list), { label: '카드 넣기', onClose: () => done(picked) });
    void load('shop');
  });
}
