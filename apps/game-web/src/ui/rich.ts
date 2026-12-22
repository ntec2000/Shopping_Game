/** 꾸민 글: 문단과 글 조각(굵게·기울임·밑줄·크기·색·형광펜·링크). 서버 계약 docs/API-RICH-CONTENT.md와 같은 모양.
 *  HTML을 저장하지 않고, 그릴 때도 textContent와 style만 쓴다 */
import { h, set, svg } from './dom.ts';

/** 톡 글에 꾸민 글을 함께 담는 이벤트 키. body에는 같은 글이 그대로 있어 다른 앱에서도 읽힌다 */
export const RICH = 'com.kkakkabatalk.rich';
/** 꾸밈이 하나라도 있는지. 없으면 그냥 글로 보낸다 */
export const styled = (ps: readonly Para[]) => ps.some((p) => p.align !== 'left' || p.kind !== 'p' || p.runs.some((r) => Object.keys(r).length > 1));
export interface Run { text: string; bold?: true; italic?: true; underline?: true; size?: number; color?: string; highlight?: string; link?: string }
export interface Para { align: 'left' | 'right' | 'center' | 'justify'; kind: 'p' | 'quote' | 'ul' | 'ol'; runs: Run[] }
const ALIGN = ['left', 'right', 'center', 'justify'] as const, KIND = ['p', 'quote', 'ul', 'ol'] as const, HEX = /^#[0-9a-fA-F]{6}$/;
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const https = (v: unknown) => { if (typeof v !== 'string' || v.length > 500) return undefined; try { const u = new URL(v); return u.protocol === 'https:' ? u.href : undefined; } catch { return undefined; } };

/** 받은 값을 계약에 맞는 것만 남긴다. 문단 100개, 조각 글자 합 2만 자까지. 옛 글의 흰 '형광펜'은 버린다 */
export function readRich(v: unknown): Para[] {
  let left = 20_000;
  return (Array.isArray(v) ? v : []).slice(0, 100).map(obj).map((p) => ({
    align: (ALIGN as readonly unknown[]).includes(p.align) ? p.align as Para['align'] : 'left',
    kind: (KIND as readonly unknown[]).includes(p.kind) ? p.kind as Para['kind'] : 'p',
    runs: (Array.isArray(p.runs) ? p.runs : []).slice(0, 200).map(obj).filter((r) => typeof r.text === 'string' && r.text).map((r) => {
      const text = (r.text as string).slice(0, Math.max(0, left)); left -= text.length; const link = https(r.link);
      return { text, ...(r.bold === true && { bold: true as const }), ...(r.italic === true && { italic: true as const }), ...(r.underline === true && { underline: true as const }),
        ...(Number.isInteger(r.size) && (r.size as number) >= 10 && (r.size as number) <= 48 && { size: r.size as number }), ...(typeof r.color === 'string' && HEX.test(r.color) && { color: r.color }),
        ...(typeof r.highlight === 'string' && HEX.test(r.highlight) && r.highlight.toLowerCase() !== '#ffffff' && { highlight: r.highlight }), ...(link && { link }) };
    }).filter((r) => r.text),
  })).filter((p) => p.runs.length);
}
export const richText = (ps: readonly Para[]) => ps.map((p) => p.runs.map((r) => r.text).join('')).join('\n');
export const plainRich = (text: string): Para[] => text.split('\n').map((t) => ({ align: 'left' as const, kind: 'p' as const, runs: t ? [{ text: t }] : [{ text: ' ' }] }));

const runNode = (r: Run, onLink?: (e: Event, href: string, shown: string) => void) => {
  const el = r.link ? h('a', { href: r.link, target: '_blank', rel: 'noopener noreferrer nofollow', onclick: onLink ? (e: Event) => onLink(e, r.link!, r.text) : undefined }) : h('span', {});
  el.textContent = r.text; const s = el.style;
  if (r.bold) s.fontWeight = '700'; if (r.italic) s.fontStyle = 'italic'; if (r.underline) s.textDecoration = 'underline';
  if (r.size) s.fontSize = `${r.size}px`; if (r.color) s.color = r.color; if (r.highlight) s.backgroundColor = r.highlight;
  return el;
};
/** 꾸민 글을 화면 요소로. 목록 문단이 이어지면 한 목록으로 묶는다 */
export function renderRich(ps: readonly Para[], onLink?: (e: Event, href: string, shown: string) => void): HTMLElement {
  const box = h('div', { class: 'rich' }); let list: HTMLElement | null = null, listKind = '';
  for (const p of ps) {
    const inner = p.runs.map((r) => runNode(r, onLink));
    if (p.kind === 'ul' || p.kind === 'ol') { if (!list || listKind !== p.kind) { list = h(p.kind, {}); listKind = p.kind; box.append(list); } const li = h('li', {}, ...inner); li.style.textAlign = p.align; list.append(li); continue; }
    list = null; const el = h(p.kind === 'quote' ? 'blockquote' : 'p', {}, ...inner); el.style.textAlign = p.align; box.append(el);
  }
  return box;
}

/* ── 쓰는 칸: contenteditable에 서식 명령을 주고, 저장할 때 화면 요소를 거꾸로 읽어 조각으로 만든다 ── */
const COLORS = ['#111111', '#e11d48', '#2563eb', '#16a34a', '#9333ea', '#ea580c'], MARKS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8'], SIZES: [string, number][] = [['작게', 13], ['보통', 16], ['크게', 22], ['아주 크게', 30]];
const hex = (c: string) => { const m = c.match(/\d+/g); return m && m.length >= 3 ? `#${m.slice(0, 3).map((x) => Number(x).toString(16).padStart(2, '0')).join('')}` : ''; };

/** 쓰는 칸 안의 화면 요소를 꾸민 글로. 글자마다 계산된 모양을 읽는다. 형광펜은 도구의 색만(쓰는 칸의 흰 바탕을 형광펜으로 읽지 않게) */
export function readEditor(root: HTMLElement): Para[] {
  const out: Para[] = [], base = getComputedStyle(root), baseColor = hex(base.color), baseSize = Math.round(parseFloat(base.fontSize));
  const blocks = [...root.childNodes].length ? [...root.childNodes] : [];
  const para = (nodes: Node | readonly Node[], kind: Para['kind'], align: Para['align']) => {
    const runs: Run[] = [], walk = (n: Node) => {
      if (n.nodeType === 3) { const t = (n.textContent ?? '').replace(/\u200b/g, ''); if (!t) return; const el = n.parentElement!, s = getComputedStyle(el), a = el.closest('a');
        const size = Math.round(parseFloat(s.fontSize)), color = hex(s.color), bg = hex(s.backgroundColor), link = a?.getAttribute('href') ?? undefined;
        runs.push(readRich([{ runs: [{ text: t, bold: Number(s.fontWeight) >= 600 || undefined, italic: s.fontStyle === 'italic' || undefined, underline: s.textDecorationLine.includes('underline') || undefined, size: size !== baseSize ? Math.min(48, Math.max(10, size)) : undefined, color: color && color !== baseColor ? color : undefined, highlight: MARKS.includes(bg) ? bg : undefined, link }] }])[0]?.runs[0] ?? { text: t }); return; }
      if (n.nodeName === 'BR') { runs.push({ text: '\n' }); return; } n.childNodes.forEach(walk);
    };
    (Array.isArray(nodes) ? nodes : [nodes]).forEach(walk); if (runs.length) out.push({ align, kind, runs });
  };
  // 문단 요소 밖에 이어진 글자·span·b 등은 한 문단으로 묶는다(굵게 한 낱말마다 줄이 나뉘지 않게)
  const BLOCK = new Set(['DIV', 'P', 'UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE']);
  const group = (nodes: readonly Node[]) => {
    let inline: Node[] = []; const flush = () => { if (inline.length) para(inline, 'p', 'left'); inline = []; };
    for (const n of nodes) {
      if (!(n.nodeType === 1 && BLOCK.has((n as HTMLElement).tagName))) { inline.push(n); continue; } flush();
      const el = n as HTMLElement, align = (['left', 'right', 'center', 'justify'] as const).find((x) => getComputedStyle(el).textAlign === x) || 'left';
      if (el.tagName === 'UL' || el.tagName === 'OL') { for (const li of el.children) para(li, el.tagName === 'UL' ? 'ul' : 'ol', align); continue; }
      // 목록만 쓴 글은 브라우저가 DIV 안에 UL·OL을 넣는다: 안에 문단 요소가 있으면 한 겹 더 들어가 읽는다
      if (el.tagName === 'DIV' && [...el.children].some((c) => BLOCK.has(c.tagName))) { group([...el.childNodes]); continue; }
      para(n, el.tagName === 'BLOCKQUOTE' ? 'quote' : 'p', align);
    }
    flush();
  };
  group(blocks);
  return readRich(out);
}

/* 도구 막대 아이콘 (선 하나 두께로 통일) */
const I: Record<string, string[]> = {
  undo: ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3'], redo: ['M15 14l5-5-5-5', 'M20 9H10a6 6 0 0 0 0 12h3'],
  size: ['M4 18L9 6l5 12', 'M6 14h6', 'M15 18l3-7 3 7', 'M16 16h4'], bold: ['M7 5h6a3.5 3.5 0 0 1 0 7H7z', 'M7 12h7a3.5 3.5 0 0 1 0 7H7z'],
  italic: ['M10 5h8', 'M6 19h8', 'M14 5l-4 14'], underline: ['M7 4v7a5 5 0 0 0 10 0V4', 'M5 20h14'],
  color: ['M5 20L12 4l7 16', 'M8 14h8'], mark: ['M4 20h8', 'M14 4l6 6-8 8H8v-4z'],
  left: ['M4 6h16', 'M4 10h10', 'M4 14h16', 'M4 18h10'], center: ['M4 6h16', 'M7 10h10', 'M4 14h16', 'M7 18h10'], right: ['M4 6h16', 'M10 10h10', 'M4 14h16', 'M10 18h10'],
  ul: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4.5 6h.01', 'M4.5 12h.01', 'M4.5 18h.01'], ol: ['M10 6h10', 'M10 12h10', 'M10 18h10', 'M4 5l1.5-1V9', 'M4 15.5a1.5 1.5 0 0 1 3 0c0 1.5-3 2-3 3.5h3'],
  quote: ['M7 7H4v5h3v-2', 'M7 12c0 3-1.5 4.5-3 5', 'M17 7h-3v5h3v-2', 'M17 12c0 3-1.5 4.5-3 5'], hr: ['M3 12h18', 'M8 7h8', 'M8 17h8'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  photo: ['M4 5h16v14H4z', 'M4 16l5-5 4 4 3-3 4 4', 'M15.5 9h.01'], video: ['M4 6h11v12H4z', 'M15 10l5-3v10l-5-3'],
  emoji: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M8.5 14a4 4 0 0 0 7 0', 'M9 9.5h.01', 'M15 9.5h.01'], clear: ['M6 6l12 12', 'M5 19h7', 'M9 5h10', 'M14 5l-3 9'],
};
const icon = (k: string) => svg('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true' }, ...I[k]!.map((d) => svg('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })));
const EMOJI = ['😀', '😂', '🥰', '😎', '🤔', '😭', '👍', '👏', '🙏', '🎉', '❤️', '🔥', '✨', '🍀', '🍜', '☕', '🎂', '🌸'];

/** 도구 막대가 달린 쓰는 칸. light는 톡처럼 굵게·크기·색만. media를 주면 사진·동영상 단추가 생긴다 */
export function richEditor(opts: { label: string; start?: readonly Para[]; light?: boolean; media?: { photo?: () => void; video?: () => void } } ) {
  const area = h('div', { class: 'rich rich-ed', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': opts.label });
  if (opts.start?.length) area.append(...renderRich(opts.start).childNodes); // 처음 내용도 textContent로 만든 요소로만 채운다
  area.addEventListener('paste', (e) => { e.preventDefault(); const t = e.clipboardData?.getData('text/plain') ?? ''; document.execCommand('insertText', false, t); }); // 남의 HTML은 받지 않는다
  const cmd = (name: string, value?: string) => { area.focus(); document.execCommand('styleWithCSS', false, 'true'); document.execCommand(name, false, value); };
  // 누르는 크기 44px, 아이콘만 있는 단추는 이름을 읽어 준다. 누를 때 쓰는 칸의 선택이 풀리지 않게 mousedown을 막는다
  const b = (ic: string, aria: string, run: () => void, cls = '') => h('button', { type: 'button', class: `rich-tool ${cls}`.trim(), 'aria-label': aria, title: aria, onmousedown: (e: Event) => e.preventDefault(), onclick: run }, icon(ic));
  // 글자 모양은 고른 부분을 span으로 감싸 직접 정한다(서식 명령은 브라우저마다 결과가 달라서). 커서만 있으면 이어 쓸 빈 칸을 만든다
  const wrap = (set: (s: CSSStyleDeclaration, at: HTMLElement) => void) => {
    const sel = getSelection(); if (!sel?.rangeCount || !area.contains(sel.anchorNode)) { area.focus(); return; }
    const range = sel.getRangeAt(0), at = (range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer as HTMLElement) ?? area, span = h('span', {});
    if (range.collapsed) span.textContent = '\u200b'; else span.append(range.extractContents());
    set(span.style, at); range.insertNode(span); sel.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(span); if (span.textContent === '\u200b') r.collapse(false); sel.addRange(r);
  };
  // 색·크기·이모티콘은 막대 아래 한 줄을 열어 고른다
  const sub = h('div', { class: 'rich-sub', hidden: true }); let open = '';
  const pane = (key: string, items: HTMLElement[]) => () => { if (open === key) { sub.hidden = true; open = ''; return; } open = key; set(sub, ...items); sub.hidden = false; };
  const chip = (label: string, aria: string, run: () => void, bg = '') => { const x = h('button', { type: 'button', class: 'rich-chip', 'aria-label': aria, onmousedown: (e: Event) => e.preventDefault(), onclick: () => { run(); sub.hidden = true; open = ''; } }, label); if (bg) x.style.background = bg; return x; };
  const sizes = SIZES.map(([n, px]) => chip(n, `글자 ${n}`, () => wrap((st) => { st.fontSize = `${px}px`; })));
  const colors = COLORS.map((c) => chip('', `글자 색 ${c}`, () => wrap((st) => { st.color = c; }), c)), marks = MARKS.map((c) => chip('', `형광펜 ${c}`, () => wrap((st) => { st.backgroundColor = c; }), c));
  const emojis = EMOJI.map((e) => chip(e, e, () => { area.focus(); document.execCommand('insertText', false, e); }));
  const tools = [b('undo', '되돌리기', () => cmd('undo')), b('redo', '다시 하기', () => cmd('redo')), b('size', '글자 크기', pane('size', sizes)),
    b('bold', '굵게', () => wrap((st, at) => { st.fontWeight = Number(getComputedStyle(at).fontWeight) >= 600 ? '400' : '700'; })), b('italic', '기울임', () => wrap((st, at) => { st.fontStyle = getComputedStyle(at).fontStyle === 'italic' ? 'normal' : 'italic'; })),
    b('underline', '밑줄', () => wrap((st) => { st.textDecoration = 'underline'; })), b('color', '글자 색', pane('color', colors)),
    ...(opts.light ? [] : [b('mark', '형광펜', pane('mark', marks)), b('left', '왼쪽 정렬', () => cmd('justifyLeft')), b('center', '가운데 정렬', () => cmd('justifyCenter')), b('right', '오른쪽 정렬', () => cmd('justifyRight')),
      b('ul', '점 목록', () => cmd('insertUnorderedList')), b('ol', '번호 목록', () => cmd('insertOrderedList')), b('quote', '인용', () => cmd('formatBlock', 'blockquote')),
      // shortcut: 구분선은 가운데 정렬한 '⸻' 문단으로 넣는다(꾸민 글 계약·쇼핑 서버 검사에 새 종류를 늘리지 않으려고). 진짜 선이 필요하면 계약에 'hr'을 더한다
      b('hr', '구분선', () => { area.focus(); document.execCommand('insertParagraph'); document.execCommand('insertText', false, '⸻'); cmd('justifyCenter'); document.execCommand('insertParagraph'); cmd('justifyLeft'); }),
      b('link', '링크', () => { const u = prompt('https 주소를 넣어 주세요'); if (u && /^https:\/\//.test(u)) cmd('createLink', u); }),
      ...(opts.media?.photo ? [b('photo', '사진', opts.media.photo)] : []), ...(opts.media?.video ? [b('video', '동영상', opts.media.video)] : []),
      b('emoji', '이모티콘', pane('emoji', emojis))]),
    b('clear', '꾸밈 지우기', () => { const sel = getSelection(); if (!sel?.rangeCount || !area.contains(sel.anchorNode)) return; const r = sel.getRangeAt(0), t = document.createTextNode(r.toString()); r.deleteContents(); r.insertNode(t); })];
  const bar = h('div', { class: 'rich-bar' }, sub, h('div', { class: 'rich-tools', role: 'toolbar', 'aria-label': '글 꾸미기' }, ...tools));
  const el = h('div', { class: 'rich-box' }, bar, area);
  return { el, area, bar, read: () => readEditor(area), text: () => area.innerText.replace(/[\u200b-\u200d\ufeff]/g, '').trim(), clear: () => area.replaceChildren() };
}
