/** 이모티콘 샵: 둘러보기, 포인트로 받기, 친구에게 선물하기 */
import { fmtNum, h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { api } from '../api/index.ts';
import { loading } from './common.ts';
import { actBtn, client, txnId } from '../talk/session.ts';
import { contacts } from '../talk/new-chat.ts';
import { emoImg, loadShop, type EmoShop } from '../talk/emoticon.ts';
import { EACH, emoText, SETS, setOf, THEME, WHO, type EmoSet, type Theme } from '../talk/emoticon-data.ts';

const TABS = { home: '홈', hot: '인기', fresh: '신규', free: '무료', mine: '내 이모티콘' } as const; type Tab = keyof typeof TABS;
export function emoticonsPage(): Page {
  const tabs = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '이모티콘 샵' }), body = h('div', { class: 'emo-shop__body' }, loading());
  let shop: EmoShop = { on: false, owned: [], popular: [] }, tab: Tab = 'home', theme: Theme | '' = '', who = '';
  const has = (s: EmoSet) => shop.owned.includes(s.id), cost = (s: EmoSet) => has(s) ? '가지고 있어요' : `${fmtNum(s.price)}P`;
  const tile = (s: EmoSet) => { const b = h('button', { type: 'button', class: 'emo-tile', onclick: () => detail(s) }, emoImg(s, 0), h('b', {}, s.name), h('small', {}, cost(s))); b.style.setProperty('--tone', s.tone); return b; };
  const list = (sets: readonly EmoSet[]) => h('ul', { class: 'emo-list' }, ...sets.map((s) => h('li', {}, h('button', { type: 'button', onclick: () => detail(s) }, h('span', { class: 'emo-list__t' }, h('b', {}, s.name), h('small', {}, `${THEME[s.theme]} · ${cost(s)}`)), emoImg(s, 0), emoImg(s, 1), emoImg(s, 4)))));
  const draw = () => {
    set(tabs, ...(Object.keys(TABS) as Tab[]).filter((t) => t !== 'hot' || shop.popular.length).map((t) => h('button', { type: 'button', 'aria-pressed': String(t === tab), onclick: () => { tab = t; draw(); } }, TABS[t])));
    const note = shop.on ? null : h('p', { class: 'muted' }, '지금은 무료 이모티콘만 쓸 수 있어요. 나머지는 업데이트 중이에요.');
    if (tab !== 'home') { const sets = tab === 'hot' ? shop.popular.flatMap((id) => SETS.find((s) => s.id === id) ?? []) : tab === 'free' ? SETS.filter((s) => !s.price) : tab === 'mine' ? SETS.filter(has) : SETS.slice(0, 12); set(body, note, list(sets)); return; }
    const top = SETS[0]!, picked = theme || who, all = SETS.filter((s) => (!theme || s.theme === theme) && (!who || s.who === who)), shown = picked ? all : all.slice(0, 30), hero = h('button', { type: 'button', class: 'emo-hero', onclick: () => detail(top) }, h('span', {}, h('small', {}, '새로 나왔어요'), h('b', {}, top.name)), emoImg(top, 1, true)); hero.style.setProperty('--tone', top.tone);
    set(body, hero, note, h('div', { class: 'pc-pills', role: 'group', 'aria-label': '주제' }, ...(['', ...Object.keys(THEME)] as (Theme | '')[]).map((t) => h('button', { type: 'button', 'aria-pressed': String(t === theme), onclick: () => { theme = t; draw(); } }, t ? THEME[t] : '모두'))),
      h('div', { class: 'emo-who', role: 'group', 'aria-label': '캐릭터' }, ...Object.keys(WHO).map((w) => h('button', { type: 'button', 'aria-label': WHO[w]!, 'aria-pressed': String(w === who), onclick: () => { who = w === who ? '' : w; draw(); } }, emoImg(setOf(`${w}-day`)!, 0)))),
      picked ? null : h('p', { class: 'muted' }, '주제나 캐릭터를 고르면 더 많은 이모티콘을 볼 수 있어요.'),
      h('div', { class: 'emo-pager', tabindex: 0, role: 'region', 'aria-label': '이모티콘 세트' }, ...Array.from({ length: Math.ceil(shown.length / 6) }, (_, i) => h('div', {}, ...shown.slice(i * 6, i * 6 + 6).map(tile)))));
  };
  const buy = async (s: EmoSet, to?: string) => { await api.raw('POST', `/v1/emoticons/${s.id}/buy`, to ? { to } : {}); void refreshPoints(); };
  function detail(s: EmoSet) {
    const locked = !shop.on || !s.price, m = openModal(h('section', { class: 'sheet emo-detail' }, h('h2', {}, s.name), h('p', { class: 'muted' }, `직접 그린 이모티콘 ${EACH}개 · ${cost(s)}`),
      h('div', { class: 'emo-grid' }, ...Array.from({ length: EACH }, (_, n) => h('div', {}, emoImg(s, n, true), h('small', { 'aria-hidden': 'true' }, emoText(s, n))))),
      has(s) ? h('a', { class: 'btn btn--block', href: '#/talk', onclick: () => m.close() }, '대화에서 쓰기') : shop.on ? actBtn(`${fmtNum(s.price)}P로 받기`, 'btn--block', async () => { await buy(s); shop.owned.push(s.id); m.close(); draw(); toast('이모티콘을 받았어요. 대화방에서 바로 쓸 수 있어요.'); }) : h('p', {}, '포인트로 받기를 준비하고 있어요.'),
      locked ? null : actBtn(`친구에게 선물하기 ${fmtNum(s.price)}P`, 'btn--ghost btn--block', async () => { m.close(); gift(s); })), { label: s.name });
  }
  function gift(s: EmoSet) {
    const c = client, people = c ? contacts(c) : []; if (!c || !people.length) { toast('선물할 친구가 아직 없어요. 톡에서 친구를 추가해 주세요.'); return; }
    const to = h('select', { class: 'inp', 'aria-label': '받는 사람' }, ...people.map((x) => h('option', { value: x.id }, raw(x.name)))), txn = txnId(); let paid = '';
    const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '이모티콘 선물'), h('p', {}, `${s.name} · ${fmtNum(s.price)}P`), to, actBtn('선물 보내기', 'btn--block', async () => {
      if (!paid) { await buy(s, to.value); paid = to.value; to.disabled = true; } // 포인트는 한 번만 나간다. 글이 안 올라갔으면 다시 눌러 글만 보낸다
      await c.event(await c.openDm(paid), 'm.room.message', { msgtype: 'm.text', body: `🎁 이모티콘 '${s.name}'을 선물했어요. 이모티콘 샵의 내 이모티콘에서 확인해 주세요.` }, txn); m.close(); toast('이모티콘을 선물했어요.');
    })), { label: '이모티콘 선물' });
  }
  const load = async () => { try { shop = await loadShop(); draw(); } catch { set(body, h('p', {}, '이모티콘 샵을 열지 못했어요.'), h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => void load() }, '다시 불러오기')); } };
  void load(); return { el: h('div', { class: 'emo-shop' }, tabs, body), title: '이모티콘 샵' };
}
