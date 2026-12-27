/** 글쓰기 도구: 스토리, 게시판, 쇼핑몰, 톡이 함께 쓰는 하나뿐인 쓰는 칸. 도구는 워드처럼 글자·문단·넣기 탭으로 나눈다 */
import './rich-editor.css';
import { h, raw, set, svg, toast, tr } from './dom.ts';
import { openModal } from './modal.ts';
import { canTranslateHere, translateHere } from '../talk/device-translate.ts';
import { ytIdOf } from '../talk/app/clip-link.ts';
import { capOf, cardNode, EDITORS, FONTS, FXS, hex, LH, loadPostFonts, readEditor, renderRich, richText, stickerNode, ytFrame, ytLink, type CardRef, type Para } from './rich.ts';

const COLORS = ['#111111', '#6b7280', '#e11d48', '#ea580c', '#a16207', '#16a34a', '#0f766e', '#2563eb', '#9333ea', '#db2777'], MARKS = ['#fef08a', '#fed7aa', '#bbf7d0', '#bfdbfe', '#e9d5ff', '#fbcfe8'], SIZES = [12, 15, 18, 22, 26, 30, 36, 48];
/* 도구 막대 아이콘 (선 하나 두께로 통일) */
const I: Record<string, string[]> = {
  undo: ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3'], redo: ['M15 14l5-5-5-5', 'M20 9H10a6 6 0 0 0 0 12h3'],
  font: ['M5 19h4', 'M7 19L12 5l5 14', 'M15 19h4', 'M9.5 13h5'], size: ['M4 18L9 6l5 12', 'M6 14h6', 'M15 18l3-7 3 7', 'M16 16h4'], bold: ['M7 5h6a3.5 3.5 0 0 1 0 7H7z', 'M7 12h7a3.5 3.5 0 0 1 0 7H7z'],
  italic: ['M10 5h8', 'M6 19h8', 'M14 5l-4 14'], underline: ['M7 4v7a5 5 0 0 0 10 0V4', 'M5 20h14'],
  color: ['M5 20L12 4l7 16', 'M8 14h8'], mark: ['M4 20h8', 'M14 4l6 6-8 8H8v-4z'],
  left: ['M4 6h16', 'M4 10h10', 'M4 14h16', 'M4 18h10'], center: ['M4 6h16', 'M7 10h10', 'M4 14h16', 'M7 18h10'], right: ['M4 6h16', 'M10 10h10', 'M4 14h16', 'M10 18h10'],
  ul: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01'], ol: ['M10 6h10', 'M10 12h10', 'M10 18h10', 'M4 5l1.5-1V9', 'M4 15.5a1.5 1.5 0 0 1 3 0c0 1.5-3 2-3 3.5h3'],
  quote: ['M7 7H4v5h3v-2', 'M7 12c0 3-1.5 4.5-3 5', 'M17 7h-3v5h3v-2', 'M17 12c0 3-1.5 4.5-3 5'], hr: ['M3 12h18', 'M8 7h8', 'M8 17h8'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  photo: ['M4 5h16v14H4z', 'M4 16l5-5 4 4 3-3 4 4', 'M15.5 9h.01'], video: ['M4 6h11v12H4z', 'M15 10l5-3v10l-5-3'],
  emoji: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M8.5 14a4 4 0 0 0 7 0', 'M9 9.5h.01', 'M15 9.5h.01'], clear: ['M6 6l12 12', 'M5 19h7', 'M9 5h10', 'M14 5l-3 9'],
  strike: ['M4 12h16', 'M16 7a4 3 0 0 0-8 0c0 2 2 3 4 3', 'M8 17a4 3 0 0 0 8 0'], sup: ['M4 8l8 10', 'M12 8l-8 10', 'M16 7a2 2 0 0 1 4 0c0 2-4 3-4 5h4'], sub: ['M4 6l8 10', 'M12 6l-8 10', 'M16 15a2 2 0 0 1 4 0c0 2-4 3-4 5h4'],
  head: ['M5 5v14', 'M13 5v14', 'M5 12h8', 'M17 9l2-1v11'], lh: ['M11 6h9', 'M11 12h9', 'M11 18h9', 'M6 4v16', 'M4 6l2-2 2 2', 'M4 18l2 2 2-2'],
  drop: ['M4 4h7v9H4z', 'M14 6h6', 'M14 10h6', 'M4 17h16', 'M4 21h12'], code: ['M9 7l-5 5 5 5', 'M15 7l5 5-5 5'], table: ['M4 5h16v14H4z', 'M4 10h16', 'M4 15h16', 'M10 5v14'],
  math: ['M4 13h3l3 6 4-14h6', 'M15 12l5 5', 'M20 12l-5 5'], char: ['M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6-4.5-4.2 6.1-.7z'],
  tr: ['M4 5h9', 'M8.5 3v2', 'M6 5c0 4 3 7 6 8', 'M11 5c0 4-3 7-6 8', 'M13 21l4-9 4 9', 'M14.5 18h5'], spell: ['M4 17L8 5l4 12', 'M5.5 13h5', 'M14 15l2.5 3L21 11'],
  card: ['M3 6h18v12H3z', 'M7 10h6', 'M7 14h10'], place: ['M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z', 'M12 10h.01'], cal: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  file: ['M14 3H6v18h12V7z', 'M14 3v4h4'], mine: ['M7 7h13v13H7z', 'M4 17V4h13', 'M7 16l4-4 3 3 2-2 4 4'], review: ['M5 4h14v16l-7-4-7 4z', 'M9 10l2 2 4-4'], idea: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z'],
  sticker: ['M5 4h14v10l-6 6H5z', 'M19 14h-6v6', 'M9 9h.01', 'M14 9h.01', 'M9 12.5a3 3 0 0 0 5 0'], tpl: ['M4 4h16v16H4z', 'M4 9h16', 'M10 9v11'], tag: ['M9 4L7 20', 'M17 4l-2 16', 'M4 9h16', 'M3 15h16'],
  justify: ['M4 6h16', 'M4 10h16', 'M4 14h16', 'M4 18h16'], fx: ['M4 20L10 5l6 15', 'M6.5 14h7', 'M19 4v4', 'M17 6h4', 'M20 12v2', 'M19 13h2'], html: ['M8 8l-4 4 4 4', 'M16 8l4 4-4 4', 'M13.5 6l-3 12'], down: ['M7 10l5 5 5-5'],
};
const icon = (k: string, size = 20) => svg('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' }, ...I[k]!.map((d) => svg('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })));
const EMOJI = ['😀', '😂', '🥰', '😎', '🤔', '😭', '👍', '👏', '🙏', '🎉', '❤️', '🔥', '✨', '🍀', '🍜', '☕', '🎂', '🌸'];
const BLOCK = /^(DIV|P|H\d|BLOCKQUOTE|UL|OL|PRE|TABLE|HR|FIGURE)$/;

export interface EditorOpts {
  label: string; start?: readonly Para[]; /** 댓글처럼 짧은 글: 글자 도구만 */ light?: boolean; /** 넣을 수 있는 카드 종류 */ cards?: readonly CardRef['t'][];
  media?: { photo?: () => void; /** 넣은 사진에 색연필로 그리기 */ draw?: (key: string, img: HTMLElement) => void; mine?: () => void; /** 내 영상 올리기 */ video?: () => void; /** 이미 있는 글 사이 사진 그리기(고칠 때) */ show?: (url: string) => HTMLElement; file?: () => void; review?: () => void };
}
export function richEditor(opts: EditorOpts) {
  const area = h('div', { class: 'rich rich-ed', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': opts.label, spellcheck: 'true' }), media = opts.media ?? {};
  const changed = () => area.dispatchEvent(new Event('input', { bubbles: true }));
  // 사진·영상: 통째로 하나처럼 다루고 빼기 단추가 있다. 단추 글자는 CSS로 넣어 본문으로 읽히지 않게 한다
  const x = (label: string, at: () => HTMLElement) => h('button', { type: 'button', class: 'rich-photo__x', 'aria-label': label, 'data-hint': tr(label), onclick: () => { at().remove(); changed(); } });
  const figure = (key: string, img: HTMLElement, cap = '') => { const f: HTMLElement = h('figure', { class: 'rich-photo', contenteditable: 'false', 'data-photo': key }, img, x('사진 빼기', () => f), media.draw && key.startsWith('local:') ? h('button', { type: 'button', class: 'rich-photo__d', 'aria-label': '그리기', 'data-hint': tr('그리기'), onclick: () => media.draw!(key, img) }) : null, h('figcaption', { contenteditable: 'plaintext-only', 'data-hint': tr('사진 설명 (선택)') }, raw(cap))); return f; };
  const video = (id: string) => { const f: HTMLElement = h('figure', { class: 'rich-video', contenteditable: 'false', 'data-yt': id }, ytFrame(id), x('영상 빼기', () => f)); return f; };
  const sticker = (emo: { set: string; n: number }, words: string) => { const f = stickerNode(emo, words); f.append(x('스티커 빼기', () => f)); return f; };
  /** 꾸민 글을 쓰는 칸의 요소로. 처음 내용도 붙여넣은 글도 textContent로 만든 요소로만 채운다 */
  const nodes = (ps: readonly Para[]) => ps.flatMap((p): Node[] => p.kind === 'photo' && p.photo ? media.show ? [figure(p.photo, media.show(p.photo), capOf(p))] : [] : p.kind === 'video' && p.yt ? [video(p.yt)] : p.kind === 'sticker' && p.emo ? [sticker(p.emo, richText([p]))] : [...renderRich([p]).childNodes]);
  if (opts.start?.length) area.append(...nodes(opts.start));

  // 고른 자리를 기억한다: 색 고르기나 주소 칸을 눌러도 하던 자리에 적용된다
  let last: Range | null = null;
  const inside = () => { const s = getSelection(); return !!s?.rangeCount && area.contains(s.anchorNode); };
  const back = () => { const s = getSelection(), r = inside() ? s!.getRangeAt(0).cloneRange() : last; if (document.activeElement === area && inside()) return; area.focus({ preventScroll: true }); if (s && r && area.contains(r.startContainer)) { s.removeAllRanges(); s.addRange(r); } }; // 다시 들어오면 브라우저가 커서를 옮겨 놓아 고른 자리를 되돌린다
  // 보안 규칙(CSP)이 style 속성으로 넣은 꾸밈을 막으므로 명령은 b·i·u·font 같은 태그로 꾸미게 하고, 나머지는 el.style로 직접 정한다
  const cmd = (name: string, value?: string) => { back(); document.execCommand('styleWithCSS', false, 'false'); document.execCommand(name, false, value); sync(); };
  /** 방금 커서만 두고 한 줄을 통째로 꾸몄는지. 더 쓰거나 커서를 옮기기 전에는 다음 단추도 같은 줄에 */
  let lined: [Node, number] | null = null;
  /** 커서만 있을 때 꾸밈이 닿을 곳: 이미 쓴 글자에 붙어 있으면 그 줄을 고르고 true. 빈칸 뒤·빈 줄이거나 이미 켜진 꾸밈이면 false(지금부터 쓰는 글자) */
  const reach = (on: boolean) => {
    back(); const s = getSelection(); if (!s?.rangeCount || !inside() || !s.isCollapsed) return false;
    const n = s.anchorNode!, o = s.anchorOffset, again = lined?.[0] === n && lined[1] === o; if (on && !again) return false;
    let top: Node = n.nodeType === 1 && n.childNodes.length ? n.childNodes[Math.max(0, o - 1)]! : n; while (top.parentNode !== area && !BLOCK.test(top.parentNode!.nodeName) && !/^(LI|TD|TH)$/.test(top.parentNode!.nodeName)) top = top.parentNode!;
    const r = document.createRange(); if (BLOCK.test(top.nodeName) || top.nodeName === 'BR') return false;
    const edge = (x: Node | null) => !x || x.nodeName === 'BR' || BLOCK.test(x.nodeName); let a = top, z = top; while (!edge(a.previousSibling)) a = a.previousSibling!; while (!edge(z.nextSibling)) z = z.nextSibling!;
    r.setStartBefore(a); r.setEndAfter(z); const mid = r.cloneRange(); mid.setEnd(n, o); const before = mid.toString().slice(-1), after = r.toString().slice(mid.toString().length, mid.toString().length + 1);
    if (!again && !/[^\s\u200b]/.test(before + after)) return false;
    s.removeAllRanges(); s.addRange(r); return true;
  };
  /** 줄을 꾸민 뒤 커서를 그 줄 끝에 둔다: 이어 쓰면 같은 모양 */
  const rest = () => { const s = getSelection()!; s.collapseToEnd(); lined = [s.anchorNode!, s.anchorOffset]; sync(); };
  /** 글자 꾸밈. 휴대폰 한글 입력은 '다음 글자부터'라는 브라우저 기억을 지우므로, 커서만 있으면 보이지 않는 글자를 하나 넣어 꾸밈을 실제로 만들어 둔다 */
  const style = (name: string, value?: string) => {
    const on = !value && state(name)(); if (reach(on)) { cmd(name, value); rest(); return; }
    const bare = !!getSelection()?.isCollapsed; cmd(name, value); if (bare && inside()) { document.execCommand('insertText', false, '\u200b'); sync(); }
  };
  const type = (t: string) => cmd('insertText', t);
  /** 고른 글자를 span으로 감싼다. 커서만 있으면 이어 쓸 빈 칸을 만든다 */
  const wrap = (put: (span: HTMLElement) => void, line = true) => {
    const whole = line && reach(false); back(); const sel = getSelection(); if (!sel?.rangeCount || !inside()) { area.focus(); return; }
    const range = sel.getRangeAt(0), span = h('span', {}); if (range.collapsed) span.textContent = '\u200b'; else span.append(range.extractContents());
    put(span); range.insertNode(span); sel.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(span); if (span.textContent === '\u200b') r.collapse(false); sel.addRange(r); changed(); if (whole) rest(); else sync();
  };
  /** 지금 커서가 있는 문단(쓰는 칸 바로 아래 요소). 글자만 있으면 문단으로 감싼다 */
  const blockOf = (): HTMLElement | null => { back(); let n: Node | null = getSelection()?.anchorNode ?? null; if (!n || !area.contains(n) || n === area) return null; while (n.parentNode && n.parentNode !== area) n = n.parentNode; if (n.nodeType === 3) { document.execCommand('formatBlock', false, 'div'); let m: Node | null = getSelection()?.anchorNode ?? null; while (m && m.parentNode !== area) m = m.parentNode; return m?.nodeType === 1 ? m as HTMLElement : null; } return n as HTMLElement; };
  /** 커서 문단 뒤에 덩어리를 넣고, 그 뒤에 이어 쓸 빈 줄을 둔다 */
  const put = (...list: Node[]) => {
    let at: ChildNode | null = blockOf(); while (at && !BLOCK.test(at.nodeName) && at.nextSibling && !BLOCK.test(at.nextSibling.nodeName)) at = at.nextSibling; // 줄 가운데가 아니라 그 줄 끝에 넣는다
    const next = h('div', {}, h('br')); if (at) { at.after(...list, next); if (at.nodeName === 'DIV' && !at.textContent && !(at as HTMLElement).querySelector('img,iframe')) at.remove(); } else area.append(...list, next);
    const r = document.createRange(); r.setStart(next, 0); r.collapse(true); const s = getSelection(); s?.removeAllRanges(); s?.addRange(r); next.scrollIntoView({ block: 'nearest' }); changed();
  };
  const block = (f: (el: HTMLElement) => void) => () => { const el = blockOf(); if (el) { f(el); changed(); sync(); } };
  const alignTo = (v: Para['align']) => () => { blockOf(); const r = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null; if (!r || !inside()) return; for (const el of area.children) if (r.intersectsNode(el) && el.tagName !== 'FIGURE') (el as HTMLElement).style.textAlign = v === 'left' ? '' : v; changed(); sync(); };
  const tryVideo = (t: string) => { const id = ytIdOf(t); if (id) put(video(id)); return !!id; };
  const paste = async (html: string) => { const { htmlToRich } = await import('./rich-html.ts'), got = htmlToRich(html); if (!got.rich.length) return got; const one = got.rich.length === 1 && got.rich[0]!.kind === 'p' && got.rich[0]!.align === 'left';
    if (one) { back(); const r = inside() ? getSelection()!.getRangeAt(0) : null; if (r) { r.deleteContents(); const f = document.createDocumentFragment(); f.append(...renderRich(got.rich).firstElementChild!.childNodes); const end = f.lastChild; r.insertNode(f); if (end) { r.setStartAfter(end); r.collapse(true); getSelection()!.removeAllRanges(); getSelection()!.addRange(r); } changed(); return got; } }
    put(...nodes(got.rich)); return got; };
  // 붙여넣기: 유튜브 주소·퍼가기 코드는 영상으로, 워드나 웹에서 복사한 글은 허락한 꾸밈만 남긴다
  area.addEventListener('paste', (e) => { e.preventDefault(); const t = e.clipboardData?.getData('text/plain') ?? '', html = opts.light ? '' : e.clipboardData?.getData('text/html') ?? ''; if (!opts.light && tryVideo(t)) return; if (html) void paste(html).then((g) => { if (!g.rich.length) type(t); }, () => type(t)); else type(t); });
  area.addEventListener('drop', (e) => e.preventDefault());

  /* 단추: 누를 때 쓰는 칸의 선택이 풀리지 않게 mousedown을 막는다 */
  const hold = (e: Event) => e.preventDefault(), on: [HTMLElement, () => boolean][] = [];
  const b = (ic: string, name: string, run: () => void, is?: () => boolean, label = '') => { const el = h('button', { type: 'button', class: label ? 'rich-tool has-name' : 'rich-tool', 'aria-label': name, title: name, onmousedown: hold, onclick: run }, icon(ic), label ? h('span', {}, label) : null); if (is) { el.setAttribute('aria-pressed', 'false'); on.push([el, is]); } return el; };
  // 고를 것이 있는 단추는 도구 아래에 한 줄을 연다
  const sub = h('div', { class: 'rich-sub', hidden: true }); let open = ''; const picks: HTMLElement[] = [];
  const shut = () => { sub.hidden = true; open = ''; for (const el of picks) el.setAttribute('aria-expanded', 'false'); };
  const pick = (ic: string, name: string, items: () => (HTMLElement | null)[], label = '') => { const el = b(ic, name, () => { if (open === name) { shut(); return; } shut(); open = name; set(sub, ...items()); sub.setAttribute('aria-label', name); sub.hidden = false; el.setAttribute('aria-expanded', 'true'); }, undefined, label); el.setAttribute('aria-expanded', 'false'); el.classList.add('is-pick'); picks.push(el); return el; };
  const chip = (label: string, name: string, run: () => void, cls = '') => h('button', { type: 'button', class: `rich-chip ${cls}`.trim(), 'aria-label': name, onmousedown: hold, onclick: () => { run(); shut(); } }, label);
  const swatch = (c: string, name: string, run: () => void) => { const el = chip('', `${name} ${c}`, run, 'is-dot'); el.style.setProperty('--dot', c); return el; };
  const anyColor = (name: string, run: (c: string) => void) => { const i = h('input', { type: 'color', value: '#e11d48', 'aria-label': name }); i.addEventListener('change', () => { run(i.value); shut(); }); return h('label', { class: 'rich-chip is-any', title: name }, i, h('span', {}, '다른 색')); };
  const line = (label: string, more: Record<string, unknown>, ok: string, run: (v: string) => void) => { const i = h('input', { class: 'inp', 'aria-label': label, placeholder: label, enterkeyhint: 'done', autocomplete: 'off', ...more }), go = () => { const v = i.value.trim(); if (v) run(v); }; i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } }); setTimeout(() => i.focus(), 0); return [i, h('button', { type: 'button', class: 'btn btn--primary btn--sm', onclick: go }, ok)]; };

  const at = () => { const n = getSelection()?.anchorNode; return n ? n.nodeType === 3 ? n.parentElement : n as HTMLElement : null; }, css = (k: 'fontWeight' | 'fontStyle' | 'textAlign' | 'fontSize') => { const el = at(); return el ? getComputedStyle(el)[k] : ''; };
  const state = (k: string) => () => { try { return document.queryCommandState(k); } catch { return false; } }, inTag = (t: string) => () => !!at()?.closest(t) && area.contains(at()!.closest(t)), align = (v: string) => () => css('textAlign') === v;
  const sizeNow = h('b', {}, '15'), size = pick('down', '글자 크기', () => SIZES.map((px) => { const el = chip(String(px), tr('글자 크기 {0}').replace('{0}', String(px)), () => wrap((s) => { s.style.fontSize = `${px}px`; })); if (sizeNow.textContent === String(px)) el.setAttribute('aria-pressed', 'true'); return el; })); size.prepend(sizeNow); size.classList.add('is-size');
  const fxs = () => [chip('없음', '글자 효과 없음', () => wrap((s) => { s.className = 'rich-fx-none'; })), ...FXS.map(([k, n]) => { const el = chip('', n, () => wrap((s) => { s.className = `rich-fx-${k}`; }), 'is-fx'); el.append(h('b', { class: `rich-fx-${k}`, 'aria-hidden': 'true' }, raw('가')), h('span', {}, n)); return el; })];
  const fonts = () => { loadPostFonts(); return [chip('기본', '기본 글꼴', () => wrap((s) => { s.className = 'pf-none'; })), ...FONTS.map(([k, n]) => chip(n, n, () => wrap((s) => { s.className = `pf-${k}`; }), `pf-${k}`))]; };
  const plain = () => { back(); const s = getSelection(); if (!s?.rangeCount || !inside() || s.isCollapsed) { toast('꾸밈을 지울 글자를 먼저 골라 주세요.'); return; } type(s.toString()); };
  // 표: 커서가 표 안에 있으면 줄과 칸을 늘리고 줄인다
  const table = () => { const td = at()?.closest('td,th') as HTMLTableCellElement | null, t = td && area.contains(td) ? td.closest('table')! : null; if (!t || !td) return [[2, 2], [3, 3], [4, 3], [5, 4]].map(([r, c]) => chip(`${r}×${c}`, tr('표 {0}줄 {1}칸').replace('{0}', String(r)).replace('{1}', String(c)), () => put(h('table', { class: 'rich-table' }, h('tbody', {}, ...Array.from({ length: r! }, (_, i) => h('tr', {}, ...Array.from({ length: c! }, () => h(i ? 'td' : 'th', {}, h('br')))))))))); 
    const rows = [...t.rows], col = td.cellIndex, row = td.closest('tr')!; return [
      rows.length < 10 ? chip('줄 더하기', '줄 더하기', () => { row.after(h('tr', {}, ...[...row.cells].map(() => h('td', {}, h('br'))))); changed(); }) : null, row.cells.length < 6 ? chip('칸 더하기', '칸 더하기', () => { rows.forEach((r, i) => r.cells[col]?.after(h(i ? 'td' : 'th', {}, h('br')))); changed(); }) : null,
      chip('줄 빼기', '줄 빼기', () => { row.remove(); if (!t.rows.length) t.remove(); changed(); }), chip('칸 빼기', '칸 빼기', () => { for (const r of rows) r.cells[col]?.remove(); if (!t.rows[0]?.cells.length) t.remove(); changed(); }), chip('표 지우기', '표 지우기', () => { t.remove(); changed(); })]; };
  const link = () => { back(); const s = getSelection(), words = s && inside() ? s.toString().trim() : ''; return line('https 주소', { type: 'url', inputmode: 'url' }, '링크 넣기', (v) => { let u: URL; try { u = new URL(/^[a-z]+:/i.test(v) ? v : `https://${v}`); } catch { toast('주소를 확인해 주세요.', 'err'); return; } if (u.protocol !== 'https:') { toast('https 주소만 넣을 수 있어요.', 'err'); return; } if (words) cmd('createLink', u.href); else { back(); const a = h('a', { href: u.href }, raw(v)); if (inside()) { const r = getSelection()!.getRangeAt(0); r.insertNode(a); r.setStartAfter(a); r.collapse(true); } else area.append(a); changed(); } shut(); }); };
  const videos = () => [...line('유튜브 주소나 퍼가기 코드', { maxlength: 2000 }, '영상 넣기', (v) => { if (tryVideo(v)) shut(); else toast('유튜브 주소나 유튜브 퍼가기 코드만 넣을 수 있어요.', 'err'); }), media.video ? chip('내 영상 올리기', '내 영상 올리기', media.video) : null];
  const place = () => line('장소 이름이나 주소', { maxlength: 80 }, '장소 넣기', (w) => { put(h('p', {}, h('a', { href: `https://www.openstreetmap.org/search?query=${encodeURIComponent(w)}` }, raw(w)))); shut(); });
  const when = () => { const i = h('input', { class: 'inp', type: 'datetime-local', 'aria-label': '일정 날짜와 시각' }); return [i, h('button', { type: 'button', class: 'btn btn--primary btn--sm', onclick: () => { const d = new Date(i.value); if (Number.isNaN(d.getTime())) return; put(h('p', {}, h('span', { style: 'font-weight:700' }, raw(`${tr('일정')}: ${new Intl.DateTimeFormat(document.documentElement.lang || 'ko', { dateStyle: 'full', timeStyle: 'short' }).format(d)}`)))); shut(); } }, '일정 넣기')]; };
  const quotes = () => [...['세로줄', '큰따옴표', '상자', '말풍선', '메모지', '모서리'].map((n, i) => chip(n, n, () => { cmd('formatBlock', 'blockquote'); const q = at()?.closest('blockquote'); if (q) q.className = `rich-d${i + 1}`; changed(); })), at()?.closest('blockquote') ? chip('인용 풀기', '인용 풀기', () => cmd('formatBlock', 'div')) : null];
  const rules = () => ['가는 선', '점선', '세 점', '짧은 선', '굵은 선', '마름모'].map((n, i) => chip(n, n, () => put(h('hr', { class: `rich-hr rich-d${i + 1}` })))), lines = () => ['좁게', '보통', '넓게'].map((n, i) => chip(n, n, block((el) => { el.style.lineHeight = LH[i]!; })));
  const chars = () => ['※', '★', '☆', '♥', '♡', '→', '←', '↑', '↓', '①', '②', '③', '℃', '㎡', '㎏', '·', '…', '「', '」', '『', '』', '±', '×', '÷'].map((c) => chip(c, c, () => type(c)));
  const ideas = () => ['오늘 가장 좋았던 순간', '요즘 자주 가는 가게', '써 보고 좋았던 물건', '주말에 한 일', '추천하고 싶은 길', '처음 해 본 일', '다시 가고 싶은 곳', '요즘 빠진 음식'].map((q) => chip(q, q, () => put(h('h3', {}, q))));
  /** 지금 글을 HTML로 보고 고치거나, 다른 곳의 HTML을 붙여 넣는다. 허락한 꾸밈만 남는다 */
  const source = async () => {
    const { htmlToRich, richToHtml } = await import('./rich-html.ts'), t = h('textarea', { class: 'inp rich-src', rows: 12, spellcheck: 'false', 'aria-label': 'HTML' }); t.value = richToHtml(readEditor(area));
    const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, 'HTML로 쓰기'), h('p', { class: 'muted' }, '글자 꾸밈, 목록, 표, https 링크, 유튜브 영상만 남기고 나머지는 지워요.'), t, h('button', { type: 'button', class: 'btn btn--primary btn--block', onclick: () => { const got = htmlToRich(t.value); area.replaceChildren(...nodes(got.rich)); changed(); m.close(); if (got.dropped) toast('넣을 수 없는 부분은 뺐어요. 그림은 사진 단추로 올려 주세요.'); } }, '글에 넣기')), { label: 'HTML로 쓰기' });
  };
  const translate = async () => { const t = getSelection()?.toString().trim() ?? ''; if (!t || !inside()) { toast('번역할 글을 먼저 골라 주세요.'); return; } const ko = /[가-힣]/.test(t), out = await translateHere(t, ko ? 'ko' : 'en', ko ? 'en' : 'ko').catch(() => null); if (out === null) toast('이 기기에서는 번역할 수 없어요.', 'err'); else type(out); };

  const group = (...l: (HTMLElement | null | false | undefined)[]) => h('div', { class: 'rich-group' }, ...l.map((v) => v || null));
  const text = [group(size, pick('font', '글꼴', fonts)), group(b('bold', '굵게', () => style('bold'), () => Number(css('fontWeight')) >= 600), b('italic', '기울임', () => style('italic'), () => css('fontStyle') === 'italic'), b('underline', '밑줄', () => style('underline'), state('underline')), b('strike', '취소선', () => style('strikeThrough'), state('strikeThrough'))),
    group(pick('color', '글자 색', () => [chip('자동', '기본 글자 색', () => style('foreColor', hex(getComputedStyle(area).color))), ...COLORS.map((c) => swatch(c, '글자 색', () => style('foreColor', c))), anyColor('다른 글자 색', (c) => style('foreColor', c))]), pick('mark', '글자 배경색', () => [chip('없음', '글자 배경색 없음', () => wrap((s) => { s.style.backgroundColor = 'transparent'; })), ...MARKS.map((c) => swatch(c, '글자 배경색', () => wrap((s) => { s.style.backgroundColor = c; })))]), pick('fx', '글자 효과', fxs)),
    group(b('sup', '위 첨자', () => wrap((s) => { s.style.verticalAlign = 'super'; s.style.fontSize = '.75em'; }, false)), b('sub', '아래 첨자', () => wrap((s) => { s.style.verticalAlign = 'sub'; s.style.fontSize = '.75em'; }, false)), b('clear', '꾸밈 지우기', plain))];
  const para = [group(b('head', '큰 제목', block((el) => { cmd('formatBlock', /^H\d$/.test(el.tagName) ? 'div' : 'h3'); }), inTag('h3'))), group(b('left', '왼쪽 정렬', alignTo('left')), b('center', '가운데 정렬', alignTo('center'), align('center')), b('right', '오른쪽 정렬', alignTo('right'), align('right')), b('justify', '양쪽 정렬', alignTo('justify'), align('justify'))),
    group(b('ul', '점 목록', () => cmd('insertUnorderedList'), inTag('ul')), b('ol', '번호 목록', () => cmd('insertOrderedList'), inTag('ol')), pick('lh', '줄 간격', lines)), group(pick('quote', '인용구', quotes), b('drop', '첫 글자 크게', block((el) => { el.classList.toggle('rich-drop'); }), inTag('.rich-drop')), canTranslateHere() && b('tr', '고른 글 번역(기기 안)', () => void translate()))];
  const n = (ic: string, name: string, run: () => void) => b(ic, name, run, undefined, name), np = (ic: string, name: string, items: () => (HTMLElement | null)[]) => pick(ic, name, items, name);
  const insert = [group(media.photo && n('photo', '사진', media.photo), !!opts.media && n('sticker', '스티커', () => void import('./rich-extra.ts').then((m) => m.pickSticker((emo, words) => put(sticker(emo, words))))), n('tpl', '템플릿', () => void import('./rich-extra.ts').then((m) => m.pickTemplate(() => readEditor(area), (ps) => put(...nodes(ps)))))),
    group( media.mine && n('mine', '내 사진', media.mine), np('video', '영상', videos), np('link', '링크', link), np('table', '표', table), np('emoji', '이모지', () => EMOJI.map((e) => chip(e, e, () => type(e))))),
    group(n('spell', '맞춤법', () => void import('./rich-extra.ts').then((m) => m.checkSpell(area, changed))), np('quote', '인용구', quotes), np('hr', '구분선', rules), n('tag', '태그', () => type('#')), np('char', '특수 문자', chars), n('code', '코드', () => put(h('pre', { class: 'rich-code' }, '코드를 여기에 적어요'))), np('math', '수식', () => line('수식 (예: a² + b² = c²)', { maxlength: 500 }, '수식 넣기', (t) => { put(h('p', { class: 'rich-math', role: 'math' }, raw(t))); shut(); })), np('place', '장소', place), np('cal', '일정', when)),
    group(media.file && n('file', '파일', media.file), media.review && n('review', '후기', media.review), np('idea', '글감', ideas), n('card', '카드', () => void import('./card-pick.ts').then((m) => m.pickCard(opts.cards)).then((c) => { if (c) put(cardNode(c)); })), n('html', 'HTML', () => void source()))];

  // 인용구에서 줄을 바꾸면 빈 인용구가 또 생기지 않고 보통 글로 나온다
  area.addEventListener('input', (e) => { if ((e as InputEvent).inputType !== 'insertParagraph') return; const q = at()?.closest('blockquote'); if (q && !q.textContent?.trim() && q.previousElementSibling?.nodeName === 'BLOCKQUOTE') cmd('formatBlock', 'div'); });
  const small = () => matchMedia('(max-width: 719px)').matches; area.addEventListener('focus', () => { if (small() && boxes[2]?.hidden === false) show(0); });
  const panels = opts.light ? [['글자', text] as const] : [['글자', text], ['문단', para], ['넣기', insert]] as const, tabs = h('div', { class: 'rich-tabs', role: 'tablist', 'aria-label': '글쓰기 도구' }), bar = h('div', { class: 'rich-bar' }, tabs);
  const show = (k: number) => { shut(); heads.forEach((t, i) => t.setAttribute('aria-selected', String(i === k))); boxes.forEach((p, i) => { p.hidden = i !== k; }); };
  const boxes = panels.map(([name, groups]) => h('div', { class: 'rich-tools', role: 'toolbar', 'aria-label': name, hidden: true }, ...groups));
  const heads = panels.map(([name], i) => h('button', { type: 'button', role: 'tab', class: 'rich-tab', 'aria-selected': 'false', onmousedown: hold, onclick: () => { show(i); if (i === 2 && small()) area.blur(); } }, name)); // 휴대폰에서 넣기는 자판을 내리고 판을 편다
  tabs.append(...(opts.light ? [] : heads), h('span', { class: 'rich-tabs__gap' }), h('div', { class: 'rich-undo' }, b('undo', '되돌리기', () => cmd('undo')), b('redo', '다시 하기', () => cmd('redo'))));
  bar.append(...boxes, sub); show(0);
  /** 커서 자리의 모양을 단추에 켜고 끈다 */
  function sync() { if (!inside()) return; last = getSelection()!.getRangeAt(0).cloneRange(); for (const [el, is] of on) el.setAttribute('aria-pressed', String(is())); sizeNow.textContent = String(Math.round(parseFloat(css('fontSize')) || 15)); }
  let shown = false; const watch = () => { if (area.isConnected) { shown = true; sync(); } else if (shown) document.removeEventListener('selectionchange', watch); }; document.addEventListener('selectionchange', watch);
  EDITORS.set(area, { read: () => readEditor(area), fill: (ps) => area.replaceChildren(...nodes(ps)) });
  const el = h('div', { class: 'rich-box' }, bar, area);
  return { el, area, bar, read: () => readEditor(area), putPhoto: (key: string, img: HTMLElement) => put(figure(key, img)),
    /** 보통 글로 읽은 내용. 그림으로 바뀐 스티커는 이름으로, 영상은 주소로 남겨 꾸밈을 모르는 화면에서도 열 수 있다 */
    text: () => [area.innerText.replace(/[\u200b-\u200d\ufeff]/g, '').trim(), ...[...area.querySelectorAll<HTMLElement>('.rich-sticker')].flatMap((f) => f.querySelector('img') ? [f.dataset.words ?? ''] : []), ...readEditor(area).flatMap((p) => p.yt ? [ytLink(p.yt)] : [])].filter(Boolean).join('\n'), clear: () => area.replaceChildren() };
}
