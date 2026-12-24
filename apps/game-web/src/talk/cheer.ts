/** 축하 화면과 축하 카드. 움직임 줄이기를 켠 기기에서는 종이가루가 날리지 않는다 */
import '../cheer.css';
import { acts, h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { playTone } from '../ui/tones.ts';
import { actBtn, avatar, roomHref, txnId } from './session.ts';
import { isChat, roomTitle, type MatrixClient, type Msg, type Room } from './matrix.ts';
import { bannedWord } from './app/safety.ts';
import { CARD, DESIGNS, readCard, WISH, wishesOf, type Card, type Design } from './app/anniv.ts';

const COLORS = ['#d8f54a', '#ff7aa8', '#5ec8ff', '#ffd23f', '#b18cff', '#50d9a0'];
function confetti(box: HTMLElement) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = h('canvas', { class: 'cheer-rain', 'aria-hidden': 'true' }), g = c.getContext('2d')!; box.prepend(c); c.width = box.clientWidth; c.height = box.clientHeight;
  const bits = Array.from({ length: 90 }, (_, i) => ({ x: Math.random() * c.width, y: -Math.random() * c.height, s: 5 + Math.random() * 7, v: 1.5 + Math.random() * 2.5, r: Math.random() * 6, c: COLORS[i % COLORS.length]! })), end = performance.now() + 6000;
  const step = (t: number) => { g.clearRect(0, 0, c.width, c.height); if (t > end || !c.isConnected) { c.remove(); return; } for (const b of bits) { b.y += b.v; b.r += .06; b.x += Math.sin(b.r) * .8; if (b.y > c.height && t < end - 2500) b.y = -10; g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore(); } requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
/** 온 화면 축하. 추모 카드는 조용히 보여 준다 */
export function celebrate(design: Design, title: string, text: string, ...more: (HTMLElement | null)[]) {
  const quiet = design === 'candle', box = h('div', { class: 'cheer', 'data-design': design }, h('span', { class: 'cheer-art', 'aria-hidden': 'true' }, DESIGNS[design][1]), title ? h('h2', {}, raw(title)) : null, h('p', {}, raw(text)), ...more);
  const stop = quiet ? () => {} : playTone('lullaby', { once: true, volume: .5 }); const m = openModal(box, { label: tr('축하 카드'), onClose: stop }); if (!quiet) requestAnimationFrame(() => confetti(box)); return m;
}
const READY: Record<string, readonly string[]> = { cake: ['생일 축하해요! 오늘 하루 마음껏 행복하세요.', '태어나 줘서 고마워요. 늘 건강하세요!'], heart: ['우리의 오늘을 축하해. 앞으로도 함께하자!', '늘 곁에 있어 줘서 고마워.'], ring: ['결혼을 진심으로 축하해요. 오래오래 행복하세요!'], baby: ['건강하고 밝게 자라길 바라요. 축하해요!'], trophy: ['그동안의 노력이 빛났어요. 정말 축하해요!'], candle: ['함께 기억하며 마음을 전합니다.'] };
/** 축하 카드 쓰기. room이 없으면 보낼 곳을 고른다 */
export function writeCard(c: MatrixClient, o: { room?: Room; user?: string; to?: string; design?: Design } = {}) {
  let design: Design = o.design ?? 'cake';
  const to = h('input', { class: 'inp', maxlength: 30, value: o.to ?? '', placeholder: '받는 사람', 'aria-label': '받는 사람' }), text = h('textarea', { class: 'inp', rows: 3, maxlength: 300, 'aria-label': '축하 글', placeholder: '축하 글' }), open = h('input', { type: 'checkbox' });
  const rooms = [...c.rooms.values()].filter((r) => isChat(r) && !r.invite && !r.encrypted), where = o.room || o.user ? null : h('select', { class: 'inp', 'aria-label': '보낼 대화방' }, ...rooms.map((r) => h('option', { value: r.id }, raw(roomTitle(r, c.session.userId)))));
  const ready = h('div', { class: 'cheer-ready' }), designs = h('div', { class: 'cheer-pick', role: 'group', 'aria-label': '카드 그림' });
  const draw = () => { set(designs, ...(Object.keys(DESIGNS) as Design[]).map((k) => h('button', { type: 'button', 'data-design': k, 'aria-pressed': String(k === design), 'aria-label': DESIGNS[k][0], onclick: () => { design = k; draw(); } }, DESIGNS[k][1]))); set(ready, ...(READY[design] ?? ['진심으로 축하해요! 좋은 일만 가득하길 바라요.']).map((t) => h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { text.value = tr(t); } }, t))); };
  draw();
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '축하 카드 보내기'), designs, to, text, ready, where, h('label', { class: 'cheer-check' }, open, '방 사람들이 한마디씩 함께 쓰기'),
    acts(h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => celebrate(design, to.value, text.value || tr('축하 글')) }, '미리 보기'),
    actBtn('보내기', 'btn--block', async () => {
      const card = readCard({ id: txnId().replace('kkb', 'card'), design, to: to.value, text: text.value, open: open.checked }); if (!card) throw new Error('축하 글을 넣어 주세요.'); if (bannedWord(card.text)) throw new Error('내용을 확인해 주세요.');
      const id = o.room?.id ?? (o.user ? await c.openDm(o.user) : where!.value); if (!id) throw new Error('보낼 대화방을 골라 주세요.');
      await c.event(id, 'm.room.message', { msgtype: 'm.text', body: `${DESIGNS[design][1]} ${card.to ? `${card.to} · ` : ''}${card.text}`, [CARD]: card }, txnId()); m.close(); toast('축하 카드를 보냈어요.'); if (!o.room) location.hash = roomHref(id);
    }))), { label: '축하 카드' });
}
/** 대화방에 그리는 카드 */
export function cheerCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const card: Card | null = m.deleted ? null : readCard(m.content?.[CARD]); if (!card) return null;
  const wishes = card.open ? wishesOf(r.extra, card.id) : [], name = (u: string) => r.members[u]?.name ?? u;
  const list = () => wishes.length ? h('ul', { class: 'cheer-wishes' }, ...wishes.map((w) => h('li', {}, avatar(name(w.user), r.members[w.user]?.avatar, w.user), h('span', {}, h('b', {}, raw(name(w.user))), raw(w.text))))) : null;
  return h('div', { class: 'talk-file cheer-mini', 'data-design': card.design }, h('span', { 'aria-hidden': 'true' }, DESIGNS[card.design][1]), card.to ? h('b', {}, raw(card.to)) : null, h('p', {}, raw(card.text)), card.open ? h('small', {}, `함께 쓴 사람 ${wishes.length}명`) : null,
    h('div', {}, h('button', { type: 'button', class: 'btn btn--sm', onclick: () => celebrate(card.design, card.to, card.text, list()) }, '카드 열기'),
      card.open ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => {
        const t = h('input', { class: 'inp', maxlength: 100, 'aria-label': '한마디', value: wishes.find((w) => w.user === c.session.userId)?.text ?? '' });
        const box = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '한마디 쓰기'), t, actBtn('저장', 'btn--block', async () => { const v = t.value.trim(); if (!v || bannedWord(v)) throw new Error('내용을 확인해 주세요.'); await c.event(r.id, WISH, { [WISH]: { card: card.id, text: v } }, txnId()); box.close(); })), { label: '한마디 쓰기' });
      } }, '한마디 쓰기') : null));
}
