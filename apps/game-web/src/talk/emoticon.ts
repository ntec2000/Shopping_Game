/** 이모티콘 그리기, 대화방에서 고르기. 가진 세트는 서버가 정한다 (docs/API-EMOTICON.md) */
import '../emoticon.css';
import { h, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import type { MatrixClient, Msg } from './matrix.ts';
import { message } from './session.ts';
import { allEmoji, EACH, EMOTICON, emoMotion, emoSvg, emoText, findEmo, readEmo, recentOf, SETS, usedEmo, type EmoRef, type EmoSet } from './emoticon-data.ts';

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
/** 움직이는 이모지: Microsoft Fluent Emoji Animated(MIT)에서 고른 것. 그림은 public/emoji-anim/번호.webp (누를 때만 받는다) */
export const ANIM: [string, string][] = [
  ['😀', '웃음'],
  ['😃', '활짝웃음'],
  ['😁', '눈웃음'],
  ['😂', '웃다울다'],
  ['🤣', '데굴데굴'],
  ['🥰', '하트볼'],
  ['😍', '하트눈'],
  ['🤩', '반함'],
  ['😘', '뽀뽀'],
  ['😉', '윙크'],
  ['😎', '선글라스'],
  ['🥳', '파티'],
  ['🤗', '포옹'],
  ['🤔', '생각중'],
  ['🤭', '입가림'],
  ['🤫', '쉿'],
  ['🫠', '녹아내림'],
  ['😌', '안도'],
  ['😴', '잠'],
  ['🥺', '부탁해'],
  ['😢', '눈물'],
  ['😭', '엉엉'],
  ['😡', '뿔남'],
  ['😤', '씩씩'],
  ['🤯', '머리폭발'],
  ['😲', '놀람'],
  ['😳', '빨개짐'],
  ['😨', '무서움'],
  ['😱', '비명'],
  ['😕', '갸웃'],
  ['😐', '무표정'],
  ['🙄', '눈굴림'],
  ['🥱', '하품'],
  ['🤢', '메스꺼움'],
  ['🥵', '더워'],
  ['🥶', '추워'],
  ['🤪', '장난'],
  ['🙃', '거꾸로'],
  ['🤑', '돈'],
  ['❤️', '빨간하트'],
  ['💖', '반짝하트'],
  ['💗', '커지는하트'],
  ['💕', '두하트'],
  ['❤️‍🔥', '불하트'],
  ['💔', '상처'],
  ['🔥', '불'],
  ['🎉', '축하'],
  ['🎂', '생일케이크'],
  ['👏', '박수'],
  ['👋', '안녕'],
  ['👍', '최고'],
  ['🙏', '감사'],
  ['🙌', '만세'],
  ['✌️', '브이'],
  ['💪', '힘'],
  ['💯', '백점'],
  ['⭐', '별'],
  ['🌟', '반짝별'],
  ['🌈', '무지개'],
  ['☀️', '해'],
  ['❄️', '눈송이'],
  ['🚀', '로켓'],
  ['🎶', '음악'],
  ['🐱', '고양이'],
  ['🐶', '강아지'],
  ['🐰', '토끼'],
  ['🐻', '곰'],
  ['🐼', '판다'],
  ['☕', '커피'],
  ['🍺', '맥주'],
  ['🥂', '건배'],
  ['👻', '유령'],
  ['👽', '외계인']];
export const animImg = (i: number, alt: string) => h('img', { class: 'emo-anim', src: `./emoji-anim/${String(i).padStart(2, '0')}.webp`, alt, loading: 'lazy', width: 96, height: 96 });
/** 글자 이모티콘과 특수문자: 누르면 대화 글 칸에 들어간다 (직접 고른 목록) */
const KAO: [string, string[]][] = [
  ['기쁨', ['(๑>ᴗ<๑)', '(*´▽`*)', '٩(ˊᗜˋ*)و', '(≧▽≦)', 'ヽ(•‿•)ノ', '(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧', '٩(◕‿◕)۶', '(^▽^)']],
  ['사랑', ['(♡˙︶˙♡)', '(っ˘з(˘⌣˘ )', '(´｡• ω •｡`) ♡', '♡(ӦｖӦ｡)', '(づ￣ ³￣)づ', '( ˘ ³˘)♥']],
  ['인사', ['(・ω・)ノ', 'ヾ(＾∇＾)', '(´• ω •`)ﾉ', '( ´ ▽ ` )ﾉ', '(*・ω・)ﾉ', 'm(_ _)m']],
  ['슬픔', ['(╥﹏╥)', '(ಥ﹏ಥ)', '(´；ω；`)', '｡ﾟ(ﾟ´Д｀ﾟ)ﾟ｡', '(っ˘̩╭╮˘̩)っ', '(T_T)']],
  ['화남', ['(╬ Ò﹏Ó)', '(｀Д´)', '(ノಠ益ಠ)ノ', 'ヽ(`⌒´)ﾉ', '(눈_눈)', '(¬_¬)']],
  ['놀람', ['(⊙_⊙)', 'Σ(°ロ°)', '(゜o゜;)', '(°ー°〃)', '∑(O_O;)', '(O_O)']],
  ['기호', ['♡', '♥', '★', '☆', '✿', '❀', '♪', '♬', '☀', '☁', '☂', '❄', '✓', '✔', '→', '←', '↑', '↓', '※', '◎', '●', '○', '◆', '◇', '■', '□', '▲', '△', '▶', '◀', '☎', '✉', '♨', '∞', '±', '×', '÷', '≠', '≒', '°', '℃', '㎝', '㎏', '₩', '¥', '€', '…', '·', '「」', '『』', '【】', '《》']],
];
const kaoTab = (close: () => void, groups = KAO, cls = 'emo-kao') => h('div', { class: cls }, ...groups.map(([name, list]) => h('section', {}, h('h3', {}, name), h('div', {}, ...list.map((x) => h('button', { type: 'button', onclick: () => {
  const box = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="메시지"]'); if (!box) return;
  const at = box.selectionStart ?? box.value.length; box.setRangeText(x, at, box.selectionEnd ?? at, 'end'); box.dispatchEvent(new Event('input', { bubbles: true })); close(); box.focus();
} }, x))))));
export function pickEmoticon(c: MatrixClient, send: (s: EmoSet, n: number) => Promise<unknown>, basic: (close: () => void) => HTMLElement, sendAnim?: (i: number, glyph: string) => Promise<unknown>, sendMine?: (png: Blob, size: number, text: string) => Promise<unknown>, secret = false) {
  const tabs = h('div', { class: 'emo-tabs', role: 'group', 'aria-label': '이모티콘 묶음' }), body = h('div', { class: 'emo-body' }); let tab = recentOf(c.account.get(EMOTICON)).length ? 'recent' : '', owned = SETS.filter((s) => !s.price), busy = false, stopMine = () => {};
  const cell = ({ set: s, n }: EmoRef) => h('button', { type: 'button', onclick: async () => {
    if (busy) return; busy = true;
    try { await send(s, n); m.close(); if (!secret) void c.setAccount(EMOTICON, usedEmo(c.account.get(EMOTICON), s, n)).catch(() => {}); } catch (e) { toast(message(e), 'err'); } finally { busy = false; }
  } }, emoImg(s, n), h('small', { 'aria-hidden': 'true' }, emoText(s, n)));
  const find = h('input', { class: 'inp', type: 'search', maxlength: 20, placeholder: '이모티콘 찾기', 'aria-label': '이모티콘 찾기', oninput: () => draw() });
  /** 내 아바타 칸: 누를 때만 그림을 받는다 */
  const mine = () => { const box = h('div', {}, h('p', { class: 'muted' }, '스티커를 그리고 있어요')); let off = false; stopMine = () => { off = true; };
    void import('./avatar-sticker.ts').then((x) => { if (off) return; const t = x.stickerTab(async (png, size, text) => { await sendMine!(png, size, text); m.close(); }, () => { m.close(); void import('./avatar-studio.ts').then(async (y) => y.openMyAvatar(c, async (jpeg, virtual) => { await (await import('./profile-home.ts')).changePhoto(c, jpeg, virtual); })); }); stopMine = t.stop; box.replaceChildren(t.el); }).catch((e: unknown) => toast(message(e), 'err')); return box; };
  const draw = () => { stopMine(); stopMine = () => {};
    if (!tab) tab = owned[0]!.id; const now = owned.find((s) => s.id === tab);
    const t = (id: string, label: string, face: Node | string) => h('button', { type: 'button', 'aria-label': label, 'aria-pressed': String(id === tab), onclick: () => { tab = id; find.value = ''; draw(); } }, face);
    set(tabs, t('recent', '최근 사용', '🕘'), sendMine ? t('mine', '내 아바타 스티커', '🧑') : null, ...owned.map((s) => t(s.id, s.name, emoImg(s, 0))), sendAnim ? t('anim', '움직이는 이모지', animImg(0, '')) : null, t('basic', '이모지', '😊'), document.querySelector('textarea[aria-label="메시지"]') ? t('kao', '글자 이모티콘과 특수문자', '(^ᴗ^)') : null, h('a', { href: '#/emoticons', onclick: () => m.close() }, '샵'));
    if (find.value.trim()) { const hit = findEmo(find.value, owned, tr); set(body, hit.length ? h('div', { class: 'emo-grid' }, ...hit.map(cell)) : h('p', { class: 'muted' }, '가진 이모티콘에는 없어요. 샵에서 찾아보세요.')); body.scrollTop = 0; return; }
    const list = now ? Array.from({ length: EACH }, (_, n) => ({ set: now, n })) : recentOf(c.account.get(EMOTICON));
    set(body, tab === 'mine' ? mine() : tab === 'basic' ? h('div', {}, basic(() => m.close()), document.querySelector('textarea[aria-label="메시지"]') ? kaoTab(() => m.close(), allEmoji(), 'emo-kao emo-all') : null) : tab === 'kao' ? kaoTab(() => m.close()) : tab === 'anim' ? h('div', { class: 'emo-grid' }, ...ANIM.map(([e, name], i) => h('button', { type: 'button', 'aria-label': name, onclick: () => { m.close(); void sendAnim?.(i, e); } }, animImg(i, name)))) : list.length ? h('div', { class: 'emo-grid' }, ...list.map(cell)) : h('p', { class: 'muted' }, '아직 보낸 이모티콘이 없어요.')); body.scrollTop = 0;
  };
  const m = openModal(h('section', { class: 'sheet talk-ask emo-pick' }, h('h2', {}, '이모티콘'), find, tabs, body), { label: '이모티콘', onClose: () => stopMine() }); draw();
  void loadShop().then((x) => { owned = SETS.filter((s) => x.owned.includes(s.id)).sort((a, b) => Number(!a.price) - Number(!b.price)); draw(); }).catch(() => {}); // 샵 서버가 쉬어도 무료 세트는 보낼 수 있다
}
