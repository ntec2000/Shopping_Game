/** 축하 화면과 축하 카드. 움직임 줄이기를 켠 기기에서는 종이가루가 날리지 않는다 */
import '../cheer.css';
import { acts, h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { playTone } from '../ui/tones.ts';
import { actBtn, avatar, roomHref, txnId } from './session.ts';
import { isChat, roomTitle, type MatrixClient, type Msg, type Room } from './matrix.ts';
import { bannedWord } from './app/safety.ts';
import { CARD, DESIGNS, readCard, WISH, wishesOf, type Card, type Design } from './app/anniv.ts';
import { ALIGNS, FACES, fromDesign, FX, GROUPS, INKS, PLAIN, quiet, readLook, SIZES, TPL, TPLS, type Look, type Tpl } from './app/greet.ts';
import { LINES_PAGE, linesFor, toggleLine } from './app/greet-lines.ts';
import { loadPostFonts } from '../ui/rich.ts';
import { whenPick, whenText } from '../ui/when-pick.ts';
import { lang } from './i18n/index.ts';
import { book } from './later.ts';

const COLORS = ['#d8f54a', '#ff7aa8', '#5ec8ff', '#ffd23f', '#b18cff', '#50d9a0'];
function confetti(box: HTMLElement) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = h('canvas', { class: 'cheer-rain', 'aria-hidden': 'true' }), g = c.getContext('2d')!; box.prepend(c); c.width = box.clientWidth; c.height = box.clientHeight;
  const bits = Array.from({ length: 90 }, (_, i) => ({ x: Math.random() * c.width, y: -Math.random() * c.height, s: 5 + Math.random() * 7, v: 1.5 + Math.random() * 2.5, r: Math.random() * 6, c: COLORS[i % COLORS.length]! })), end = performance.now() + 6000;
  const step = (t: number) => { g.clearRect(0, 0, c.width, c.height); if (t > end || !c.isConnected) { c.remove(); return; } for (const b of bits) { b.y += b.v; b.r += .06; b.x += Math.sin(b.r) * .8; if (b.y > c.height && t < end - 2500) b.y = -10; g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore(); } requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
const art = (t: Tpl) => h('img', { src: `./greet/${t}.svg`, alt: '', width: 320, height: 240, loading: 'lazy' });
/** 글자마다 나누어 움직이게 한다. 읽어 주는 기기에는 통째로 들려준다 */
function words(text: string, fx: Look['fx']): (Node | string)[] {
  if (!fx || fx === 'shine') return [raw(text)]; let n = 0; const step = fx === 'type' ? Math.min(70, 6000 / text.length) : 45;
  return [h('span', { class: 'sr-only' }, raw(text)), h('span', { 'aria-hidden': 'true' }, ...text.split(/(\s+)/).map((w) => /^\s*$/.test(w) ? raw(w) : h('span', { class: 'gc-w' }, ...[...w].map((ch) => h('i', { style: `animation-delay:${Math.round(n++ * step)}ms` }, raw(ch))))))];
}
/** 카드 한 장: 그림, 받는 사람, 글 */
export function face(t: Tpl, title: string, text: string, st: Look = PLAIN, ...more: (HTMLElement | null)[]) {
  if (st.font) loadPostFonts();
  return h('div', { class: `gc${quiet(t) ? ' is-quiet' : ''}`, 'data-tpl': t, 'data-fx': st.fx }, h('div', { class: 'gc-art' }, art(t)), h('div', { class: `gc-text gc-${st.size}${st.bold ? ' is-bold' : ''}${st.font ? ` pf-${st.font}` : ''}`, 'data-ink': st.ink, 'data-align': st.align }, title ? h('h2', {}, raw(title)) : null, h('p', {}, ...words(text, st.fx))), ...more);
}
/** 온 화면으로 카드를 연다. 깜짝 카드는 별을 눌러야 열리고, 추모 카드는 조용히 보여 준다 */
export function openCard(t: Tpl, title: string, text: string, o: { st?: Look; gift?: boolean; from?: string } = {}, ...more: (HTMLElement | null)[]) {
  let stop = () => {}; const box = h('div', { class: 'cheer' }), show = () => { set(box, face(t, title, text, o.st, ...more, h('button', { type: 'button', class: 'btn btn--ghost btn--block gc-close', onclick: () => m.close() }, '닫기'))); if (quiet(t)) return; stop = playTone('lullaby', { once: true, volume: .5 }); requestAnimationFrame(() => confetti(box)); };
  const m = openModal(box, { label: tr('축하 카드'), onClose: () => stop() });
  if (!o.gift || quiet(t)) { show(); return m; }
  const star = h('button', { type: 'button', class: 'gc-star', 'aria-label': '별을 눌러 카드 열기', onclick: () => { star.disabled = true; cover.classList.add('is-open'); navigator.vibrate?.(30); window.setTimeout(() => { if (box.isConnected) show(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 750); } }, svgStar());
  const cover = h('div', { class: 'gc gc-cover', 'data-tpl': 'star' }, h('div', { class: 'gc-sky' }, ...Array.from({ length: 16 }, (_, i) => h('i', { style: `left:${(i * 37 + 9) % 97}%;top:${(i * 53 + 5) % 91}%;animation-delay:${(i * 290) % 2600}ms` })), star), h('div', { class: 'gc-text' }, h('h2', {}, title ? tr('{0}님께 온 깜짝 카드').replace('{0}', () => title) : tr('깜짝 카드가 왔어요')), h('p', {}, o.from ? tr('{0}님이 별 속에 마음을 담아 두었어요. 별을 살짝 눌러 보세요.').replace('{0}', () => o.from!) : tr('별을 살짝 눌러 보세요.'))));
  set(box, cover); star.focus({ preventScroll: true }); return m;
}
const svgStar = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '-52 -52 104 104'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', `M${Array.from({ length: 10 }, (_, i) => `${(Math.sin(i * Math.PI / 5) * (i % 2 ? 22 : 43)).toFixed(1)} ${(-Math.cos(i * Math.PI / 5) * (i % 2 ? 22 : 43)).toFixed(1)}`).join('L')}Z`); s.append(p); return s; };
/** 기념일 화면에서 바로 여는 축하 */
export const celebrate = (design: Design, title: string, text: string) => openCard(fromDesign[design], title, text);

const pills = <K extends string>(label: string, list: Readonly<Record<K, string>>, now: () => K, put: (k: K) => void) => { const el = h('div', { class: 'gc-pills', role: 'group', 'aria-label': label }), draw = () => set(el, h('span', {}, label), ...(Object.entries(list) as [K, string][]).map(([k, v]) => h('button', { type: 'button', 'aria-pressed': String(now() === k), onclick: () => { put(k); draw(); } }, v))); draw(); return el; };
/** 축하 카드 쓰기. room이나 user가 없으면 보낼 곳을 고른다. at을 주면 그 시각 예약으로 시작한다 */
export function writeCard(c: MatrixClient, o: { room?: Room; user?: string; to?: string; tpl?: Tpl; at?: number; /** 예약을 마친 뒤 */ booked?: () => void } = {}) {
  let tpl: Tpl = o.tpl ?? 'cake', group: string = TPL[tpl][0], from = 0, st: Look = { ...PLAIN }, when: ReturnType<typeof whenPick> | null = null;
  const to = h('input', { class: 'inp', maxlength: 30, value: o.to ?? '', placeholder: '받는 사람', 'aria-label': '받는 사람', oninput: () => look() }), text = h('textarea', { class: 'inp', rows: 3, maxlength: 300, 'aria-label': '축하 글', placeholder: '축하 글', oninput: () => { look(); picks(); } }), open = h('input', { type: 'checkbox' }), gift = h('input', { type: 'checkbox' }), giftRow = h('label', { class: 'cheer-check' }, gift, '별을 눌러야 열리는 깜짝 카드로 보내기');
  const rooms = [...c.rooms.values()].filter((r) => isChat(r) && !r.invite && !r.encrypted), where = o.room || o.user ? null : h('select', { class: 'inp', 'aria-label': '보낼 대화방' }, ...rooms.map((r) => h('option', { value: r.id }, raw(roomTitle(r, c.session.userId)))));
  const see = h('div', { class: 'gc-see' }), groups = h('div', { class: 'gc-pills', role: 'group', 'aria-label': '카드 종류' }), pics = h('div', { class: 'gc-pick', role: 'group', 'aria-label': '카드 그림' }), ready = h('div', { class: 'cheer-ready', role: 'group', 'aria-label': '추천 글' }), tools = h('div', {}), later = h('section', { class: 'when-box', hidden: true }, h('h3', {}, '보낼 때'));
  /** 추천 글 열 개씩. 누르면 글에 더하고 다시 누르면 뺀다 */
  const picks = () => { const all = linesFor(tpl).filter((t, i) => i < 2 || lang() === 'ko' || tr(t) !== t), rows = text.value.split('\n'); if (from >= all.length) from = 0;
    set(ready, h('b', {}, '추천 글'), h('small', {}, '누르면 글에 더해지고, 다시 누르면 빠져요.'), ...all.slice(from, from + LINES_PAGE).map((t) => h('button', { type: 'button', class: 'gc-line', 'aria-pressed': String(rows.includes(tr(t))), onclick: () => { const v = toggleLine(text.value, tr(t)); if (v === null) { toast('축하 글은 300자까지 쓸 수 있어요.', 'err'); return; } text.value = v; look(); picks(); } }, t)),
      all.length > LINES_PAGE ? h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => { from += LINES_PAGE; picks(); } }, '다른 글 보기') : null); };
  const look = () => set(see, face(tpl, to.value.trim(), text.value.trim() || tr(TPL[tpl][3][0]), st)), draw = () => {
    set(groups, ...GROUPS.map((g) => h('button', { type: 'button', 'aria-pressed': String(g === group), onclick: () => { group = g; if (TPL[tpl][0] !== g) { tpl = TPLS.find((k) => TPL[k][0] === g)!; st = readLook(st, tpl); from = 0; } draw(); } }, g)));
    set(pics, ...TPLS.filter((k) => TPL[k][0] === group).map((k) => h('button', { type: 'button', 'aria-pressed': String(k === tpl), onclick: () => { tpl = k; st = readLook(st, k); from = 0; draw(); } }, art(k), h('span', {}, TPL[k][1]))));
    picks(); giftRow.hidden = quiet(tpl);
    const pick = <K extends keyof Look>(k: K) => (v: Look[K]) => { st = { ...st, [k]: v }; look(); };
    set(tools, pills('글꼴', FACES, () => st.font, pick('font')), pills('크기', SIZES, () => st.size, pick('size')), pills('굵기', { '': '보통', b: '굵게' }, () => st.bold ? 'b' : '', (v) => pick('bold')(v === 'b')), pills('자리', ALIGNS, () => st.align, pick('align')), ...(tpl === 'star' ? [] : [pills('글자색', INKS, () => st.ink, pick('ink'))]), ...(quiet(tpl) ? [] : [pills('움직임', FX, () => st.fx, pick('fx'))])); look();
  };
  draw(); if (!o.room?.encrypted) void c.supportsSchedule().then(async (yes) => { if (yes) { when = whenPick(await c.scheduleLimit(), o.at); later.append(when.el); later.hidden = false; } }).catch(() => {});
  const m = openModal(h('div', { class: 'sheet talk-ask gc-write' }, h('h2', {}, '축하 카드'), see, groups, pics, to, text, ready, h('details', { class: 'gc-tools' }, h('summary', {}, '글 꾸미기'), tools), where, giftRow, h('label', { class: 'cheer-check' }, open, '방 사람들이 한마디씩 함께 쓰기'), later,
    acts(h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => openCard(tpl, to.value.trim(), text.value.trim() || tr(TPL[tpl][3][0]), { st, gift: gift.checked, from: c.me.name }) }, '받는 화면 보기'),
    actBtn('보내기', 'btn--primary btn--block', async () => {
      const card = readCard({ id: txnId().replace('kkb', 'card'), design: TPL[tpl][2], tpl, st, gift: gift.checked, to: to.value, text: text.value, open: open.checked }); if (!card) throw new Error('축하 글을 넣어 주세요.'); if (bannedWord(card.text)) throw new Error('내용을 확인해 주세요.');
      const at = when?.value() ?? 0, id = o.room?.id ?? (o.user ? await c.openDm(o.user) : where!.value); if (!id) throw new Error('보낼 대화방을 골라 주세요.');
      const content = { msgtype: 'm.text', body: card.gift ? ['🌟', tr('깜짝 카드가 왔어요')].join(' ') : `${DESIGNS[card.design][1]} ${card.to ? `${card.to} · ` : ''}${card.text}`, [CARD]: card };
      if (at) { await book(c, id, content, at); m.close(); toast(tr('{0}에 보내요').replace('{0}', whenText(at))); o.booked?.(); return; }
      await c.event(id, 'm.room.message', content, txnId()); m.close(); toast('축하 카드를 보냈어요.'); if (!o.room) location.hash = roomHref(id);
    }))), { label: '축하 카드' });
}
/** 대화방에 그리는 카드 */
export function cheerCard(c: MatrixClient, r: Room, m: Msg): HTMLElement | null {
  const card: Card | null = m.deleted ? null : readCard(m.content?.[CARD]); if (!card) return null;
  const wishes = card.open ? wishesOf(r.extra, card.id) : [], name = (u: string) => r.members[u]?.name ?? u;
  const list = () => wishes.length ? h('ul', { class: 'cheer-wishes' }, ...wishes.map((w) => h('li', {}, avatar(name(w.user), r.members[w.user]?.avatar, w.user), h('span', {}, h('b', {}, raw(name(w.user))), raw(w.text))))) : null;
  return h('div', { class: 'talk-file cheer-mini', 'data-tpl': card.gift ? 'star' : card.tpl }, art(card.gift ? 'star' : card.tpl), card.gift ? h('b', {}, '깜짝 카드가 왔어요') : card.to ? h('b', {}, raw(card.to)) : null, h('p', {}, card.gift ? '별을 누르면 열려요' : raw(card.text)), card.open ? h('small', {}, `함께 쓴 사람 ${wishes.length}명`) : null,
    h('div', {}, h('button', { type: 'button', class: 'btn btn--sm', onclick: () => openCard(card.tpl, card.to, card.text, { st: card.st, gift: card.gift, from: name(m.sender) }, list()) }, card.gift ? '열어 보기' : '카드 열기'),
      card.open ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => {
        const t = h('input', { class: 'inp', maxlength: 100, 'aria-label': '한마디', value: wishes.find((w) => w.user === c.session.userId)?.text ?? '' });
        const box = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '한마디 쓰기'), t, actBtn('저장', 'btn--block', async () => { const v = t.value.trim(); if (!v || bannedWord(v)) throw new Error('내용을 확인해 주세요.'); await c.event(r.id, WISH, { [WISH]: { card: card.id, text: v } }, txnId()); box.close(); })), { label: '한마디 쓰기' });
      } }, '한마디 쓰기') : null));
}
