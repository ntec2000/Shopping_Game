/** 이모티콘 그리기, 대화방에서 고르기. 가진 세트는 서버가 정한다 (docs/API-EMOTICON.md) */
import '../emoticon.css';
import { fmtNum, h, set, toast, tr } from '../ui/dom.ts';
import { lucide } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import type { MatrixClient, Msg } from './matrix.ts';
import { message } from './session.ts';
import { allEmoji, chosen, EACH, EMOTICON, emoMotion, emoSvg, emoText, EVERY, findEmo, LIVE, PRICE, readEmo, recentOf, setPaid, starOf, usedEmo, type EmoRef, type EmoSet } from './emoticon-data.ts';
import { liveOf, picOf } from './emo-live-data.ts';
import { blockedSearch } from './app/safety.ts';

export interface EmoShop { on: boolean; owned: string[]; popular: string[] }
let have: string[] = [], known = false;
/** 샵이 켜져 있는데 아직 답을 못 받았으면 움직이는 묶음을 공짜로 풀지 않는다 */
const openNow = () => { if (!known) setPaid(featureOn('emoticon') ? Object.keys(PRICE) : undefined); return EVERY.filter((s) => !s.price || have.includes(s.id)); };
/** 무료 세트는 서버 없이도 쓴다. 포인트로 받는 묶음은 서버가 알려 준다 */
export async function loadShop(): Promise<EmoShop> {
  await loadFeatures(); const on = featureOn('emoticon'); openNow();
  const x = on ? await api.raw<{ owned: string[]; popular?: string[]; paid?: string[] }>('GET', '/v1/emoticons') : null; setPaid(x?.paid); have = x?.owned ?? []; known = true;
  return { on, owned: [...new Set([...EVERY.filter((s) => !s.price).map((s) => s.id), ...have])], popular: x?.popular ?? [] };
}
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
let art: Promise<typeof import('./emo-live.ts')> | undefined;
const pics = new Map<string, Promise<string>>();
/** 입체 그림을 글자와 한 장에 담으려고 data: 주소로 바꾼다 (그림 속 그림은 바깥 파일을 못 부른다) */
const picture = (id: string) => { let p = pics.get(id); if (!p) pics.set(id, p = fetch(`./emoji-anim/${id}.webp`).then((r) => r.ok ? r.blob() : Promise.reject(new Error('emoji-anim'))).then((b) => new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = no; f.readAsDataURL(b); }))); return p; };
/** secs: 이만큼만 움직이고 멈춘다. 0이면 계속 움직인다 */
export function emoImg(s: EmoSet, n: number, move = false, secs = 0) {
  const live = s.live, img = h('img', { class: `emo${live ? ' emo--live' : move ? ` emo--${emoMotion(s, n)}` : ''}`, src: live ? BLANK : `data:image/svg+xml,${encodeURIComponent(emoSvg(s, n))}`, alt: tr(emoText(s, n)), width: 96, height: 96, draggable: 'false' });
  if (live) { const x = liveOf(live, n), id = picOf(x); void Promise.all([art ??= import('./emo-live.ts'), id ? picture(id) : '']).then(([a, pic]) => { img.src = `data:image/svg+xml,${encodeURIComponent(a.liveSvg(x, { still: !move, secs, pic }))}`; }, () => { art = undefined; pics.delete(id); }); }
  return img;
}
/** 글 사이 스티커: 멈춘 그림 한 장 */
export const stickerImg = (v: unknown) => { const x = readEmo(v); return x && emoImg(x.set, x.n); };
/** 대화 속 이모티콘. 움직이는 것은 8초 뒤 멈추고, 누르면 다시 움직인다 */
export function emoCard(m: Msg): HTMLElement | null {
  const x = m.deleted ? null : readEmo(m.content?.[EMOTICON]); if (!x) return null;
  if (!x.set.live) return h('div', { class: 'emo-msg' }, emoImg(x.set, x.n, true), h('small', { 'aria-hidden': 'true' }, emoText(x.set, x.n)));
  const b = h('button', { type: 'button', class: 'emo-msg emo-msg--live', 'aria-label': `${tr(emoText(x.set, x.n))}. ${tr('다시 움직이기')}`, onclick: () => b.replaceChildren(emoImg(x.set, x.n, true, 8)) }, emoImg(x.set, x.n, true, 8)); return b;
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
type Part = 'find' | 'emo' | 'mini' | 'look';
export function pickEmoticon(c: MatrixClient, send: (s: EmoSet, n: number) => Promise<unknown>, basic: (close: () => void) => HTMLElement, sendAnim?: (i: number, glyph: string) => Promise<unknown>, sendMine?: (png: Blob, size: number, text: string) => Promise<unknown>, secret = false) {
  const mine = () => c.account.get(EMOTICON), typing = !!document.querySelector('textarea[aria-label="메시지"]');
  const parts = h('div', { class: 'emo-parts', role: 'group', 'aria-label': '이모티콘 창' }), tabs = h('div', { class: 'emo-tabs', role: 'group', 'aria-label': '이모티콘 묶음' }), body = h('div', { class: 'emo-body' });
  let part: Part = 'emo', tab = '', mini = sendAnim ? 'anim' : 'basic', owned = openNow(), busy = false, stopMine = () => {};
  const cell = ({ set: s, n }: EmoRef) => h('button', { type: 'button', onclick: async () => {
    if (busy) return; busy = true;
    try { await send(s, n); m.close(); if (!secret) void c.setAccount(EMOTICON, usedEmo(mine(), s, n)).catch(() => {}); } catch (e) { toast(message(e), 'err'); } finally { busy = false; }
  } }, emoImg(s, n, !!s.live), s.live ? null : h('small', { 'aria-hidden': 'true' }, emoText(s, n)));
  const grid = (list: EmoRef[]) => h('div', { class: `emo-grid${list.every((x) => x.set.live) ? ' emo-grid--live' : ''}` }, ...list.map(cell)), full = (s: EmoSet) => Array.from({ length: EACH }, (_, n) => ({ set: s, n }));
  const find = h('input', { class: 'inp', type: 'search', maxlength: 20, placeholder: '이모티콘 찾기', 'aria-label': '이모티콘 찾기', oninput: () => hits() }), found = h('div', {});
  const hits = () => { const q = find.value.trim(); if (!q) { set(found, h('div', { class: 'emo-words' }, ...['안녕', '사랑', '축하', '고마워', '파이팅', '화났어', '배고파', '잘 자', '퇴근'].map((w) => h('button', { type: 'button', onclick: () => { find.value = tr(w); hits(); } }, w)))); return; }
    const hit = blockedSearch(q) ? null : findEmo(q, owned, tr); set(found, hit?.length ? grid(hit) : h('p', { class: 'muted', role: 'status' }, hit ? '가진 이모티콘에는 없어요. 샵에서 찾아보세요.' : '이 말은 찾을 수 없어요. 다른 말로 찾아보세요.')); };
  /** 내 아바타 칸: 누를 때만 그림을 받는다 */
  const avatarTab = () => { const box = h('div', {}, h('p', { class: 'muted' }, '스티커를 그리고 있어요')); let off = false; stopMine = () => { off = true; };
    void import('./avatar-sticker.ts').then((x) => { if (off) return; const t = x.stickerTab(async (png, size, text) => { await sendMine!(png, size, text); m.close(); }, () => { m.close(); void import('./avatar-studio.ts').then(async (y) => y.openMyAvatar(c, async (jpeg, virtual) => { await (await import('./profile-home.ts')).changePhoto(c, jpeg, virtual); })); }); stopMine = t.stop; box.replaceChildren(t.el); }).catch((e: unknown) => toast(message(e), 'err')); return box; };
  const icon = (now: string, id: string, label: string, face: Node | string, go: () => void) => h('button', { type: 'button', 'aria-label': label, 'aria-pressed': String(id === now), onclick: () => { go(); draw(); } }, face);
  const draw = () => { stopMine(); stopMine = () => {}; const use = chosen(mine(), owned), star = starOf(mine()).filter((x) => owned.includes(x.set)), recent = recentOf(mine()).filter((x) => owned.includes(x.set)); body.scrollTop = 0;
    set(parts, ...([['find', '검색'], ['emo', '이모티콘'], ['mini', '이모지'], ['look', '둘러보기']] as [Part, string][]).filter(([p]) => p !== 'look' || !secret).map(([p, label]) => h('button', { type: 'button', 'aria-pressed': String(p === part), onclick: () => { part = p; draw(); if (p === 'find') find.focus(); } }, label)));
    if (!tab || (setGone(tab) && !use.some((s) => s.id === tab))) tab = star.length ? 'star' : recent.length ? 'recent' : use[0]?.id ?? 'recent';
    tabs.hidden = part === 'find' || part === 'look';
    if (part === 'find') { set(body, find, found); hits(); return; }
    if (part === 'look') { set(body, h('p', { class: 'muted' }, owned.length < EVERY.length ? '값이 적힌 묶음은 누르면 포인트로 받을 수 있어요. 나머지는 바로 써요.' : '묶음을 누르면 그 묶음을 바로 쓸 수 있어요.'), ...LIVE.map((s) => { const b = h('button', { type: 'button', class: 'emo-look', onclick: () => { if (!owned.includes(s)) { m.close(); location.hash = `#/emoticons/${s.id}`; return; } if (!use.includes(s)) void c.setAccount(EMOTICON, { ...mine(), use: [s.id, ...use.map((x) => x.id)] }).catch(() => {}); part = 'emo'; tab = s.id; owned = [...new Set([s, ...owned])]; draw(); if (!use.includes(s)) set(body, grid(full(s))); } }, h('span', {}, h('b', {}, s.name), h('small', {}, !s.price ? '무료' : owned.includes(s) ? '가지고 있어요' : `${fmtNum(s.price)}P`)), emoImg(s, 0), emoImg(s, 1), emoImg(s, 2)); b.style.setProperty('--tone', s.tone); return b; }), h('a', { class: 'btn btn--ghost btn--block', href: '#/emoticons', onclick: () => m.close() }, '이모티콘 샵 열기')); return; }
    if (part === 'mini') { const t = (id: string, label: string, face: Node | string) => icon(mini, id, label, face, () => { mini = id; });
      set(tabs, sendAnim ? t('anim', '움직이는 이모지', animImg(0, '')) : null, t('basic', '이모지', '😊'), typing ? t('kao', '글자 이모티콘과 특수문자', '(^ᴗ^)') : null);
      set(body, mini === 'anim' ? h('div', { class: 'emo-grid' }, ...ANIM.map(([e, name], i) => h('button', { type: 'button', 'aria-label': name, onclick: () => { m.close(); void sendAnim?.(i, e); } }, animImg(i, name)))) : mini === 'kao' ? kaoTab(() => m.close()) : h('div', {}, basic(() => m.close()), typing ? kaoTab(() => m.close(), allEmoji(), 'emo-kao emo-all') : null)); return; }
    const t = (id: string, label: string, face: Node | string) => icon(tab, id, label, face, () => { tab = id; });
    set(tabs, t('star', '즐겨찾기', lucide('star')), t('recent', '최근 사용', lucide('history')), sendMine ? t('mine', '내 아바타 스티커', lucide('user-round')) : null, ...use.map((s) => t(s.id, s.name, emoImg(s, 0))), secret ? null : h('a', { href: '#/emoticons/mine', 'aria-label': '내 이모티콘 고르기', onclick: () => m.close() }, lucide('settings')));
    const now = use.find((s) => s.id === tab), list = now ? full(now) : tab === 'star' ? star : recent;
    set(body, tab === 'mine' ? avatarTab() : list.length ? grid(list) : h('p', { class: 'muted' }, tab === 'star' ? '이모티콘 샵에서 별을 누른 이모티콘이 여기 모여요.' : '아직 보낸 이모티콘이 없어요.'));
    tabs.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const setGone = (id: string) => !['star', 'recent', 'mine'].includes(id);
  const m = openModal(h('section', { class: 'sheet talk-ask emo-pick' }, h('h2', {}, '이모티콘'), parts, tabs, body), { label: '이모티콘', onClose: () => stopMine() }); draw();
  void loadShop().then((x) => { owned = EVERY.filter((s) => x.owned.includes(s.id)).sort((a, b) => Number(!!b.live) - Number(!!a.live) || Number(!a.price) - Number(!b.price)); if (part === 'emo') draw(); }).catch(() => {}); // 샵 서버가 쉬어도 무료 세트는 보낼 수 있다
}
