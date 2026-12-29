/** 이모티콘 샵: 둘러보기, 포인트로 받기, 친구에게 선물하기 */
import { fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { api } from '../api/index.ts';
import { loading } from './common.ts';
import { actBtn, client, message, txnId } from '../talk/session.ts';
import { contacts } from '../talk/new-chat.ts';
import { emoImg, loadShop, type EmoShop } from '../talk/emoticon.ts';
import { isRich } from '../talk/emo-live-data.ts';
import { chosen, EACH, EMOTICON, emoText, EVERY, LIVE, SETS, setOf, starred, THEME, toggleStar, WHO, type EmoSet, type Theme } from '../talk/emoticon-data.ts';
import { lucide } from '../ui/lucide.ts';

const TABS = { home: '홈', hot: '인기', fresh: '신규', free: '무료', mine: '내 이모티콘' } as const; type Tab = keyof typeof TABS;
/** start: 'mine'이면 내 이모티콘, 묶음 번호면 그 묶음을 바로 연다 */
export function emoticonsPage(start = ''): Page {
  const tabs = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '이모티콘 샵' }), body = h('div', { class: 'emo-shop__body' }, loading());
  let shop: EmoShop = { on: false, owned: [], popular: [] }, tab: Tab = start === 'mine' ? 'mine' : 'home', theme: Theme | '' = '', who = '';
  const has = (s: EmoSet) => shop.owned.includes(s.id), cost = (s: EmoSet) => !s.price ? tr('무료') : has(s) ? '가지고 있어요' : `${fmtNum(s.price)}P`;
  const tile = (s: EmoSet, i = 0) => { const b = h('button', { type: 'button', class: 'emo-tile', onclick: () => detail(s) }, emoImg(s, 0, !!s.live && i < 9, 6), h('b', {}, s.name), h('small', {}, cost(s))); b.style.setProperty('--tone', s.tone); return b; };
  const list = (sets: readonly EmoSet[]) => h('ul', { class: 'emo-list' }, ...sets.map((s) => h('li', {}, h('button', { type: 'button', onclick: () => detail(s) }, h('span', { class: 'emo-list__t' }, h('b', {}, s.name), h('small', {}, `${tr(s.live ? '움직이는 글자' : THEME[s.theme])} · ${cost(s)}`)), emoImg(s, 0), emoImg(s, 1), emoImg(s, 4)))));
  const account = () => client?.account.get(EMOTICON), all = () => EVERY.filter(has), using = () => chosen(account(), all()), save = async (v: Record<string, unknown>) => { if (!client) throw new Error(tr('톡에 로그인하면 고를 수 있어요.')); await client.setAccount(EMOTICON, v); };
  const keep = async (list: EmoSet[]) => { await save({ ...account(), use: list.map((s) => s.id) }); draw(); };
  /** 대화방 이모티콘 창에 보일 묶음과 순서 */
  const mineList = () => { const use = using(), rest = all().filter((s) => !use.includes(s)), swap = (i: number, j: number) => { const x = [...use]; [x[i], x[j]] = [x[j]!, x[i]!]; return keep(x); };
    const act = (name: 'chevron-up' | 'chevron-down', label: string, off: boolean, fn: () => Promise<unknown>) => { const b = actBtn('', 'emo-mine__mv', fn); b.setAttribute('aria-label', label); b.disabled = off; b.append(lucide(name)); return b; };
    const row = (s: EmoSet, i: number) => h('li', {}, h('button', { type: 'button', class: 'emo-mine__t', onclick: () => detail(s) }, emoImg(s, 0), h('b', {}, s.name)), ...(i < 0 ? [actBtn('담기', 'btn--line btn--sm', () => keep([s, ...use]))] : [act('chevron-up', '위로', !i, () => swap(i, i - 1)), act('chevron-down', '아래로', i === use.length - 1, () => swap(i, i + 1)), actBtn('빼기', 'btn--ghost btn--sm', () => keep(use.filter((x) => x !== s)))]));
    return [h('p', { class: 'muted' }, '대화방 이모티콘 창에 이 순서로 보여요.'), h('ul', { class: 'emo-mine' }, ...use.map(row)), use.length ? null : h('p', {}, '담은 이모티콘이 없어요. 아래에서 담아 주세요.'), rest.length ? h('h3', {}, '담지 않은 이모티콘') : null, h('ul', { class: 'emo-mine' }, ...rest.map((s) => row(s, -1)))]; };
  const draw = () => {
    set(tabs, ...(Object.keys(TABS) as Tab[]).filter((t) => t !== 'hot' || shop.popular.length).map((t) => h('button', { type: 'button', 'aria-pressed': String(t === tab), onclick: () => { tab = t; draw(); } }, TABS[t])));
    const note = shop.on ? null : h('p', { class: 'muted' }, '지금은 모두 무료로 쓸 수 있어요.');
    if (tab === 'mine') { set(body, ...mineList()); return; }
    if (tab !== 'home') { const sets = tab === 'hot' ? shop.popular.flatMap((id) => setOf(id) ?? []) : tab === 'free' ? EVERY.filter((s) => !s.price) : [...LIVE, ...SETS.slice(0, 12)]; set(body, note, list(sets)); return; }
    const rich = LIVE.filter((s) => isRich(s.live!)), top = rich[0]!, picked = theme || who, sets = SETS.filter((s) => (!theme || s.theme === theme) && (!who || s.who === who)), shown = picked ? sets : sets.slice(0, 30), hero = h('button', { type: 'button', class: 'emo-hero', onclick: () => detail(top) }, h('span', {}, h('small', {}, '새로 나왔어요'), h('b', {}, raw(tr('고급 움직이는 이모티콘 {0}개').replace('{0}', String(rich.length * EACH))))), emoImg(top, 1, true)); hero.style.setProperty('--tone', top.tone);
    set(body, hero, h('h3', {}, '고급 이모티콘'), h('div', { class: 'emo-live' }, ...rich.map(tile)), h('h3', {}, '움직이는 이모티콘'), h('div', { class: 'emo-live' }, ...LIVE.filter((s) => !rich.includes(s)).map((s) => tile(s, 9))), h('h3', {}, '캐릭터 이모티콘'), note, h('div', { class: 'pc-pills', role: 'group', 'aria-label': '주제' }, ...(['', ...Object.keys(THEME)] as (Theme | '')[]).map((t) => h('button', { type: 'button', 'aria-pressed': String(t === theme), onclick: () => { theme = t; draw(); } }, t ? THEME[t] : '모두'))),
      h('div', { class: 'emo-who', role: 'group', 'aria-label': '캐릭터' }, ...Object.keys(WHO).map((w) => h('button', { type: 'button', 'aria-label': WHO[w]!, 'aria-pressed': String(w === who), onclick: () => { who = w === who ? '' : w; draw(); } }, emoImg(setOf(`${w}-day`)!, 0)))),
      picked ? null : h('p', { class: 'muted' }, '주제나 캐릭터를 고르면 더 많은 이모티콘을 볼 수 있어요.'),
      h('div', { class: 'emo-pager', tabindex: 0, role: 'region', 'aria-label': '이모티콘 세트' }, ...Array.from({ length: Math.ceil(shown.length / 6) }, (_, i) => h('div', {}, ...shown.slice(i * 6, i * 6 + 6).map(tile)))));
  };
  const buy = async (s: EmoSet, to?: string) => { await api.raw('POST', `/v1/emoticons/${s.id}/buy`, to ? { to } : {}); void refreshPoints(); };
  function detail(s: EmoSet) {
    const locked = !shop.on || !s.price, m = openModal(h('section', { class: 'sheet emo-detail' }, h('h2', {}, s.name), h('p', { class: 'muted' }, s.live?.lines[0]!.includes('|@') ? `입체 그림 이모티콘 ${EACH}개 · ${cost(s)} · 그림 Microsoft Fluent Emoji (MIT)` : `직접 그린 이모티콘 ${EACH}개 · ${cost(s)}`),
      has(s) && client ? h('p', { class: 'muted' }, '누르면 즐겨찾기에 넣어요. 다시 누르면 빼요.') : null,
      h('div', { class: `emo-grid${s.live ? ' emo-grid--live' : ''}` }, ...Array.from({ length: EACH }, (_, n) => { const inside = [emoImg(s, n, true), s.live ? null : h('small', { 'aria-hidden': 'true' }, emoText(s, n))]; if (!has(s) || !client) return h('div', {}, ...inside);
        const b = h('button', { type: 'button', class: 'emo-star', 'aria-label': `${tr(emoText(s, n))} ${tr('즐겨찾기')}`, 'aria-pressed': String(starred(account(), s, n)), onclick: async () => { try { const next = toggleStar(account(), s, n); await save(next); b.setAttribute('aria-pressed', String(starred(next, s, n))); } catch (e) { toast(message(e), 'err'); } } }, ...inside, lucide('star')); return b; })),
      has(s) ? using().includes(s) ? h('a', { class: 'btn btn--block', href: '#/talk', onclick: () => m.close() }, '대화에서 쓰기') : actBtn('내 이모티콘에 담기', 'btn--block', async () => { await keep([s, ...using()]); m.close(); toast('담았어요. 대화방 이모티콘 창에서 쓸 수 있어요.'); }) : shop.on ? actBtn(`${fmtNum(s.price)}P로 받기`, 'btn--block', async () => { await buy(s); shop.owned.push(s.id); if (Array.isArray(account()?.use)) await keep([s, ...using()]); m.close(); draw(); toast('이모티콘을 받았어요. 대화방에서 바로 쓸 수 있어요.'); }) : h('p', {}, '포인트로 받기를 준비하고 있어요.'),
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
  const load = async () => { try { shop = await loadShop(); draw(); const s = setOf(start); start = ''; if (s && body.isConnected) detail(s); } catch { set(body, h('p', {}, '이모티콘 샵을 열지 못했어요.'), h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => void load() }, '다시 불러오기')); } };
  void load(); return { el: h('div', { class: 'emo-shop' }, tabs, body), title: '이모티콘 샵' };
}
