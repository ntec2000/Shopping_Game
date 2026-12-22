/** 꾸민 글: 문단과 글 조각(굵게·기울임·밑줄·크기·색·형광펜·링크). 서버 계약 docs/API-RICH-CONTENT.md와 같은 모양.
 *  HTML을 저장하지 않고, 그릴 때도 textContent와 style만 쓴다 */
import { h } from './dom.ts';

/** 톡 글에 꾸민 글을 함께 담는 이벤트 키. body에는 같은 글이 그대로 있어 다른 앱에서도 읽힌다 */
export const RICH = 'com.kkakkabatalk.rich';
/** 꾸밈이 하나라도 있는지. 없으면 그냥 글로 보낸다 */
export const styled = (ps: readonly Para[]) => ps.some((p) => p.align !== 'left' || p.kind !== 'p' || p.runs.some((r) => Object.keys(r).length > 1));
export interface Run { text: string; bold?: true; italic?: true; underline?: true; size?: number; color?: string; highlight?: string; link?: string }
export interface Para { align: 'left' | 'right' | 'center' | 'justify'; kind: 'p' | 'quote' | 'ul' | 'ol'; runs: Run[] }
const ALIGN = ['left', 'right', 'center', 'justify'] as const, KIND = ['p', 'quote', 'ul', 'ol'] as const, HEX = /^#[0-9a-fA-F]{6}$/;
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const https = (v: unknown) => { if (typeof v !== 'string' || v.length > 500) return undefined; try { const u = new URL(v); return u.protocol === 'https:' ? u.href : undefined; } catch { return undefined; } };

/** 받은 값을 계약에 맞는 것만 남긴다. 문단 100개, 조각 글자 합 2만 자까지 */
export function readRich(v: unknown): Para[] {
  let left = 20_000;
  return (Array.isArray(v) ? v : []).slice(0, 100).map(obj).map((p) => ({
    align: (ALIGN as readonly unknown[]).includes(p.align) ? p.align as Para['align'] : 'left',
    kind: (KIND as readonly unknown[]).includes(p.kind) ? p.kind as Para['kind'] : 'p',
    runs: (Array.isArray(p.runs) ? p.runs : []).slice(0, 200).map(obj).filter((r) => typeof r.text === 'string' && r.text).map((r) => {
      const text = (r.text as string).slice(0, Math.max(0, left)); left -= text.length; const link = https(r.link);
      return { text, ...(r.bold === true && { bold: true as const }), ...(r.italic === true && { italic: true as const }), ...(r.underline === true && { underline: true as const }),
        ...(Number.isInteger(r.size) && (r.size as number) >= 10 && (r.size as number) <= 48 && { size: r.size as number }), ...(typeof r.color === 'string' && HEX.test(r.color) && { color: r.color }),
        ...(typeof r.highlight === 'string' && HEX.test(r.highlight) && { highlight: r.highlight }), ...(link && { link }) };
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

/** 쓰는 칸 안의 화면 요소를 꾸민 글로. 글자마다 계산된 모양을 읽는다 */
export function readEditor(root: HTMLElement): Para[] {
  const out: Para[] = [], base = getComputedStyle(root), baseColor = hex(base.color), baseSize = Math.round(parseFloat(base.fontSize));
  const blocks = [...root.childNodes].length ? [...root.childNodes] : [];
  const para = (node: Node, kind: Para['kind'], align: Para['align']) => {
    const runs: Run[] = [], walk = (n: Node) => {
      if (n.nodeType === 3) { const t = (n.textContent ?? '').replace(/\u200b/g, ''); if (!t) return; const el = n.parentElement!, s = getComputedStyle(el), a = el.closest('a');
        const size = Math.round(parseFloat(s.fontSize)), color = hex(s.color), bg = hex(s.backgroundColor), link = a?.getAttribute('href') ?? undefined;
        runs.push(readRich([{ runs: [{ text: t, bold: Number(s.fontWeight) >= 600 || undefined, italic: s.fontStyle === 'italic' || undefined, underline: s.textDecorationLine.includes('underline') || undefined, size: size !== baseSize ? Math.min(48, Math.max(10, size)) : undefined, color: color && color !== baseColor ? color : undefined, highlight: bg && s.backgroundColor !== 'rgba(0, 0, 0, 0)' && bg !== '#000000' ? bg : undefined, link }] }])[0]?.runs[0] ?? { text: t }); return; }
      if (n.nodeName === 'BR') { runs.push({ text: '\n' }); return; } n.childNodes.forEach(walk);
    };
    walk(node); if (runs.length) out.push({ align, kind, runs });
  };
  for (const n of blocks) {
    const el = n.nodeType === 1 ? n as HTMLElement : null, align = (el && (['left', 'right', 'center', 'justify'] as const).find((x) => getComputedStyle(el).textAlign === x)) || 'left';
    if (el && (el.tagName === 'UL' || el.tagName === 'OL')) { for (const li of el.children) para(li, el.tagName === 'UL' ? 'ul' : 'ol', align); continue; }
    para(n, el?.tagName === 'BLOCKQUOTE' ? 'quote' : 'p', align);
  }
  return readRich(out);
}

/** 도구 막대가 달린 쓰는 칸. light는 톡처럼 굵게·크기·색만 */
export function richEditor(opts: { label: string; start?: readonly Para[]; light?: boolean } ) {
  const area = h('div', { class: 'rich rich-ed', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': opts.label });
  if (opts.start?.length) area.append(...renderRich(opts.start).childNodes); // 처음 내용도 textContent로 만든 요소로만 채운다
  area.addEventListener('paste', (e) => { e.preventDefault(); const t = e.clipboardData?.getData('text/plain') ?? ''; document.execCommand('insertText', false, t); }); // 남의 HTML은 받지 않는다
  const cmd = (name: string, value?: string) => { area.focus(); document.execCommand('styleWithCSS', false, 'true'); document.execCommand(name, false, value); };
  const b = (label: string, aria: string, run: () => void, cls = '') => h('button', { type: 'button', class: `rich-tool ${cls}`.trim(), 'aria-label': aria, onmousedown: (e: Event) => e.preventDefault(), onclick: run }, label);
  // 글자 모양은 고른 부분을 span으로 감싸 직접 정한다(서식 명령은 브라우저마다 결과가 달라서). 커서만 있으면 이어 쓸 빈 칸을 만든다
  const wrap = (set: (s: CSSStyleDeclaration, at: HTMLElement) => void) => {
    const sel = getSelection(); if (!sel?.rangeCount || !area.contains(sel.anchorNode)) { area.focus(); return; }
    const range = sel.getRangeAt(0), at = (range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer as HTMLElement) ?? area, span = h('span', {});
    if (range.collapsed) span.textContent = '\u200b'; else span.append(range.extractContents());
    set(span.style, at); range.insertNode(span); sel.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(span); if (span.textContent === '\u200b') r.collapse(false); sel.addRange(r);
  };
  const size = (n: number) => wrap((st) => { st.fontSize = `${n}px`; });
  const tools = [b('B', '굵게', () => wrap((st, at) => { st.fontWeight = Number(getComputedStyle(at).fontWeight) >= 600 ? '400' : '700'; }), 'is-b'), b('I', '기울임', () => wrap((st, at) => { st.fontStyle = getComputedStyle(at).fontStyle === 'italic' ? 'normal' : 'italic'; }), 'is-i'), b('U', '밑줄', () => wrap((st) => { st.textDecoration = 'underline'; }), 'is-u'),
    ...SIZES.map(([n, px]) => b(n, `글자 ${n}`, () => size(px))), ...COLORS.map((c) => { const x = b('', `글자 색 ${c}`, () => wrap((st) => { st.color = c; }), 'is-color'); x.style.background = c; return x; }),
    ...(opts.light ? [] : [...MARKS.map((c) => { const x = b('형', `형광펜 ${c}`, () => wrap((st) => { st.backgroundColor = c; }), 'is-mark'); x.style.background = c; return x; }),
      b('왼', '왼쪽 정렬', () => cmd('justifyLeft')), b('가운데', '가운데 정렬', () => cmd('justifyCenter')), b('오른', '오른쪽 정렬', () => cmd('justifyRight')),
      b('• 목록', '점 목록', () => cmd('insertUnorderedList')), b('1. 목록', '번호 목록', () => cmd('insertOrderedList')), b('“ 인용', '인용', () => cmd('formatBlock', 'blockquote')),
      b('링크', '링크', () => { const u = prompt('https 주소를 넣어 주세요'); if (u && /^https:\/\//.test(u)) cmd('createLink', u); })]),
    b('지우기', '꾸밈 지우기', () => { const sel = getSelection(); if (!sel?.rangeCount || !area.contains(sel.anchorNode)) return; const r = sel.getRangeAt(0), t = document.createTextNode(r.toString()); r.deleteContents(); r.insertNode(t); })];
  const el = h('div', { class: 'rich-box' }, h('div', { class: 'rich-tools', role: 'toolbar', 'aria-label': '글 꾸미기' }, ...tools), area);
  return { el, area, read: () => readEditor(area), text: () => area.innerText.trim(), clear: () => area.replaceChildren() };
}
