/** 이모티콘 그리기, 대화방에서 고르기. 가진 세트는 서버가 정한다 (docs/API-EMOTICON.md) */
import '../emoticon.css';
import { h, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import type { MatrixClient, Msg } from './matrix.ts';
import { message } from './session.ts';
import { EACH, EMOTICON, emoMotion, emoSvg, emoText, findEmo, readEmo, recentOf, SETS, usedEmo, type EmoRef, type EmoSet } from './emoticon-data.ts';

export interface EmoShop { on: boolean; owned: string[]; popular: string[] }
/** 무료 세트는 서버 없이도 쓴다 */
export async function loadShop(): Promise<EmoShop> {
  const free = SETS.filter((s) => !s.price).map((s) => s.id); await loadFeatures();
  if (!featureOn('emoticon')) return { on: false, owned: free, popular: [] };
  const x = await api.raw<{ owned: string[]; popular?: string[] }>('GET', '/v1/emoticons'); return { on: true, owned: [...free, ...x.owned], popular: x.popular ?? [] };
}
export const emoImg = (s: EmoSet, n: number, move = false) => h('img', { class: `emo${move ? ` emo--${emoMotion(s, n)}` : ''}`, src: `data:image/svg+xml,${encodeURIComponent(emoSvg(s, n))}`, alt: tr(emoText(s, n)), width: 96, height: 96, draggable: 'false' });

export function emoCard(m: Msg): HTMLElement | null {
  const x = m.deleted ? null : readEmo(m.content?.[EMOTICON]); return x && h('div', { class: 'emo-msg' }, emoImg(x.set, x.n, true), h('small', { 'aria-hidden': 'true' }, emoText(x.set, x.n)));
}
/** 고르면 바로 보낸다. basic: 예전부터 있던 글자 이모티콘 */
export function pickEmoticon(c: MatrixClient, send: (s: EmoSet, n: number) => Promise<unknown>, basic: (close: () => void) => HTMLElement) {
  const tabs = h('div', { class: 'emo-tabs', role: 'group', 'aria-label': '이모티콘 묶음' }), body = h('div', { class: 'emo-body' }); let tab = recentOf(c.account.get(EMOTICON)).length ? 'recent' : '', owned = SETS.filter((s) => !s.price), busy = false;
  const cell = ({ set: s, n }: EmoRef) => h('button', { type: 'button', onclick: async () => {
    if (busy) return; busy = true;
    try { await send(s, n); m.close(); void c.setAccount(EMOTICON, usedEmo(c.account.get(EMOTICON), s, n)).catch(() => {}); } catch (e) { toast(message(e), 'err'); } finally { busy = false; }
  } }, emoImg(s, n), h('small', { 'aria-hidden': 'true' }, emoText(s, n)));
  const find = h('input', { class: 'inp', type: 'search', maxlength: 20, placeholder: '이모티콘 찾기', 'aria-label': '이모티콘 찾기', oninput: () => draw() });
  const draw = () => {
    if (!tab) tab = owned[0]!.id; const now = owned.find((s) => s.id === tab);
    const t = (id: string, label: string, face: Node | string) => h('button', { type: 'button', 'aria-label': label, 'aria-pressed': String(id === tab), onclick: () => { tab = id; find.value = ''; draw(); } }, face);
    set(tabs, t('recent', '최근 사용', '🕘'), ...owned.map((s) => t(s.id, s.name, emoImg(s, 0))), t('basic', '글자 이모티콘', '😊'), h('a', { href: '#/emoticons', onclick: () => m.close() }, '샵'));
    if (find.value.trim()) { const hit = findEmo(find.value, owned, tr); set(body, hit.length ? h('div', { class: 'emo-grid' }, ...hit.map(cell)) : h('p', { class: 'muted' }, '가진 이모티콘에는 없어요. 샵에서 찾아보세요.')); body.scrollTop = 0; return; }
    const list = now ? Array.from({ length: EACH }, (_, n) => ({ set: now, n })) : recentOf(c.account.get(EMOTICON));
    set(body, tab === 'basic' ? basic(() => m.close()) : list.length ? h('div', { class: 'emo-grid' }, ...list.map(cell)) : h('p', { class: 'muted' }, '아직 보낸 이모티콘이 없어요.')); body.scrollTop = 0;
  };
  const m = openModal(h('section', { class: 'sheet talk-ask emo-pick' }, h('h2', {}, '이모티콘'), find, tabs, body), { label: '이모티콘' }); draw();
  void loadShop().then((x) => { owned = SETS.filter((s) => x.owned.includes(s.id)); draw(); }).catch(() => {}); // 샵 서버가 쉬어도 무료 세트는 보낼 수 있다
}
