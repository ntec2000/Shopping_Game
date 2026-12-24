/** 꾸민 글: 문단과 글 조각(굵게·기울임·밑줄·크기·색·형광펜·링크). 서버 계약 docs/API-RICH-CONTENT.md와 같은 모양.
 *  HTML을 저장하지 않고, 그릴 때도 textContent와 style만 쓴다 */
import { h, raw, set, svg, tr } from './dom.ts';
import { canTranslateHere, translateHere } from '../talk/device-translate.ts';

/** 톡 글에 꾸민 글을 함께 담는 이벤트 키. body에는 같은 글이 그대로 있어 다른 앱에서도 읽힌다 */
export const RICH = 'com.kkakkabatalk.rich';
/** 꾸밈이 하나라도 있는지. 없으면 그냥 글로 보낸다 */
export const styled = (ps: readonly Para[]) => ps.some((p) => p.align !== 'left' || p.kind !== 'p' || p.lh || p.drop || p.runs.some((r) => Object.keys(r).length > 1));
/** 글 꾸미기 글꼴 (글 안에서만. 파일은 public/post-fonts, 쓰는 글자만 받는다) */
export const FONTS = [['gowun', '고운돋움'], ['myeongjo', '나눔명조'], ['jua', '주아'], ['pen', '나눔손글씨 펜']] as const;
export type Font = typeof FONTS[number][0];
const isFont = (v: unknown): v is Font => FONTS.some(([k]) => k === v);
let fontCss: HTMLLinkElement | null = null;
/** 글꼴을 쓰는 글이 보일 때 한 번만 글꼴 목록을 붙인다 */
export const loadPostFonts = () => { if (fontCss || typeof document === 'undefined') return; fontCss = h('link', { rel: 'stylesheet', href: `${import.meta.env?.BASE_URL ?? '/'}post-fonts/fonts.css` }) as HTMLLinkElement; document.head.append(fontCss); };
export interface Run { font?: Font; text: string; bold?: true; italic?: true; underline?: true; strike?: true; script?: 'sup' | 'sub'; size?: number; color?: string; highlight?: string; link?: string }
/** h 제목, code 소스 코드(보여 주기만), hr 구분선, table 표(rows), math 수식(글자로). runs에는 늘 읽을 수 있는 글을 함께 둔다(옛 앱·다른 앱용) */
export interface Para { align: 'left' | 'right' | 'center' | 'justify'; kind: 'p' | 'quote' | 'ul' | 'ol' | 'h' | 'code' | 'hr' | 'table' | 'math' | 'card' | 'photo'; runs: Run[]; /** 글 사이 사진: 올린 주소(쓰는 동안은 local:번호). 설명은 runs에 */ photo?: string; lh?: 1 | 2 | 3; deco?: 1 | 2 | 3; drop?: true; rows?: string[][]; card?: CardRef }
/** 우리 앱 카드: 매장·상품·행사·음악. 누르면 정해진 화면으로만 간다 */
export interface CardRef { t: 'shop' | 'item' | 'event' | 'song'; id: string; name: string }
const CARD_T = ['shop', 'item', 'event', 'song'] as const, CARD_NAME: Record<CardRef['t'], string> = { shop: '매장', item: '상품', event: '행사', song: '음악' };
export const cardHref = (c: CardRef) => c.t === 'shop' ? `#/store/${encodeURIComponent(c.id)}` : c.t === 'item' ? `#/mall/i/${encodeURIComponent(c.id)}` : c.t === 'event' ? '#/events' : '#/music';
const cardOf = (v: unknown): CardRef | undefined => { const o = obj(v); return (CARD_T as readonly unknown[]).includes(o.t) && typeof o.id === 'string' && /^[\w.:-]{1,80}$/.test(o.id) && typeof o.name === 'string' && o.name.trim() && o.name.length <= 60 ? { t: o.t as CardRef['t'], id: o.id, name: o.name } : undefined; };
const ALIGN = ['left', 'right', 'center', 'justify'] as const, KIND = ['p', 'quote', 'ul', 'ol', 'h', 'code', 'hr', 'table', 'math', 'card', 'photo'] as const, PHOTO = /^(mxc:\/\/[\w.:-]+\/[\w-]+|local:\d{1,4})$/, HEX = /^#[0-9a-fA-F]{6}$/;
const LH = ['1.4', '1.7', '2.1'], ONE = (v: unknown): 1 | 2 | 3 | undefined => v === 1 || v === 2 || v === 3 ? v : undefined;
const cells = (v: unknown): string[][] | undefined => { if (!Array.isArray(v)) return undefined; const rows = v.slice(0, 10).map((r) => (Array.isArray(r) ? r : []).slice(0, 6).map((c) => (typeof c === 'string' ? c : '').slice(0, 200))).filter((r) => r.length); return rows.length ? rows : undefined; };
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const https = (v: unknown) => { if (typeof v !== 'string' || v.length > 500) return undefined; try { const u = new URL(v); return u.protocol === 'https:' ? u.href : undefined; } catch { return undefined; } };

/** 받은 값을 계약에 맞는 것만 남긴다. 문단 100개, 조각 글자 합 2만 자까지. 옛 글의 흰 '형광펜'은 버린다 */
export function readRich(v: unknown): Para[] {
  let left = 20_000;
  return (Array.isArray(v) ? v : []).slice(0, 100).map(obj).map((p) => ({
    align: (ALIGN as readonly unknown[]).includes(p.align) ? p.align as Para['align'] : 'left',
    kind: (KIND as readonly unknown[]).includes(p.kind) ? p.kind as Para['kind'] : 'p',
    ...(ONE(p.lh) && { lh: ONE(p.lh) }), ...(ONE(p.deco) && { deco: ONE(p.deco) }), ...(p.drop === true && { drop: true as const }), ...(p.kind === 'table' && cells(p.rows) && { rows: cells(p.rows) }), ...(p.kind === 'card' && cardOf(p.card) && { card: cardOf(p.card) }), ...(p.kind === 'photo' && typeof p.photo === 'string' && PHOTO.test(p.photo) && { photo: p.photo }),
    runs: (Array.isArray(p.runs) ? p.runs : []).slice(0, 200).map(obj).filter((r) => typeof r.text === 'string' && r.text).map((r) => {
      const text = (r.text as string).slice(0, Math.max(0, left)); left -= text.length; const link = https(r.link);
      return { text, ...(r.bold === true && { bold: true as const }), ...(r.italic === true && { italic: true as const }), ...(r.underline === true && { underline: true as const }),
        ...(r.strike === true && { strike: true as const }), ...((r.script === 'sup' || r.script === 'sub') && { script: r.script as 'sup' | 'sub' }),
        ...(Number.isInteger(r.size) && (r.size as number) >= 10 && (r.size as number) <= 48 && { size: r.size as number }), ...(isFont(r.font) && { font: r.font }), ...(typeof r.color === 'string' && HEX.test(r.color) && { color: r.color }),
        ...(typeof r.highlight === 'string' && HEX.test(r.highlight) && r.highlight.toLowerCase() !== '#ffffff' && { highlight: r.highlight }), ...(link && { link }) };
    }).filter((r) => r.text),
  })).filter((p) => p.runs.length && (p.kind !== 'card' || p.card) && (p.kind !== 'photo' || p.photo));
}
/** 설명을 쓰지 않은 사진 자리에 두는 글(글 사이 사진을 모르는 옛 앱용) */
export const NO_CAP = '[사진]';
const capOf = (p: Para) => { const t = p.runs.map((r) => r.text).join('').trim(); return t === NO_CAP ? '' : t; };
export const richText = (ps: readonly Para[]) => ps.map((p) => p.runs.map((r) => r.text).join('')).join('\n');
/** 글 사이에 넣은 사진 이름들 */
export const photoUrls = (ps: readonly Para[]) => [...new Set(ps.flatMap((p) => p.kind === 'photo' && p.photo ? [p.photo] : []))];
/** 올리지 않은 사진 이름(local:번호)을 올린 주소로 바꾼다. 올리지 못한 자리는 뺀다 */
export const swapPhotos = (ps: readonly Para[], to: ReadonlyMap<string, string>): Para[] => ps.flatMap((p) => {
  if (p.kind !== 'photo' || !p.photo) return [p];
  const url = to.get(p.photo) ?? (p.photo.startsWith('mxc://') ? p.photo : ''); return url ? [{ ...p, photo: url }] : [];
});
export const plainRich = (text: string): Para[] => text.split('\n').map((t) => ({ align: 'left' as const, kind: 'p' as const, runs: t ? [{ text: t }] : [{ text: ' ' }] }));

const runNode = (r: Run, onLink?: (e: Event, href: string, shown: string) => void) => {
  const el = r.link ? h('a', { href: r.link, target: '_blank', rel: 'noopener noreferrer nofollow', onclick: onLink ? (e: Event) => onLink(e, r.link!, r.text) : undefined }) : h('span', {});
  el.textContent = r.text; const s = el.style;
  if (r.bold) s.fontWeight = '700'; if (r.italic) s.fontStyle = 'italic'; s.textDecorationLine = [r.underline && 'underline', r.strike && 'line-through'].filter(Boolean).join(' ');
  if (r.script) { s.verticalAlign = r.script === 'sup' ? 'super' : 'sub'; s.fontSize = '.75em'; }
  if (r.font) { el.classList.add(`pf-${r.font}`); loadPostFonts(); }
  if (r.size) s.fontSize = `${r.size}px`; if (r.color) s.color = r.color; if (r.highlight) s.backgroundColor = r.highlight;
  return el;
};
const cardNode = (c: CardRef) => h('a', { class: 'rich-card', href: cardHref(c), 'data-t': c.t, 'data-id': c.id, contenteditable: 'false' }, h('small', {}, CARD_NAME[c.t]), h('b', {}, c.name));
/** 꾸민 글을 화면 요소로. 목록 문단이 이어지면 한 목록으로 묶는다. photo가 없으면 글 사이 사진은 건너뛴다 */
export function renderRich(ps: readonly Para[], onLink?: (e: Event, href: string, shown: string) => void, photo?: (url: string) => HTMLElement): HTMLElement {
  const box = h('div', { class: 'rich' }); let list: HTMLElement | null = null, listKind = '';
  for (const p of ps) {
    const inner = p.runs.map((r) => runNode(r, onLink));
    if (p.kind === 'ul' || p.kind === 'ol') { if (!list || listKind !== p.kind) { list = h(p.kind, {}); listKind = p.kind; box.append(list); } const li = h('li', {}, ...inner); li.style.textAlign = p.align; list.append(li); continue; }
    list = null; let el: HTMLElement;
    if (p.kind === 'photo') { if (photo && p.photo) { const cap = capOf(p); box.append(h('figure', { class: 'rich-photo' }, photo(p.photo), cap ? h('figcaption', {}, raw(cap)) : null)); } continue; }
    if (p.kind === 'hr') el = h('hr', { class: `rich-hr rich-d${p.deco ?? 1}` });
    else if (p.kind === 'card' && p.card) el = cardNode(p.card);
    else if (p.kind === 'code') el = h('pre', { class: 'rich-code' }, h('code', {}, p.runs.map((r) => r.text).join(''))); // 보여 주기만 한다(실행하지 않음)
    else if (p.kind === 'math') el = h('p', { class: 'rich-math', role: 'math' }, p.runs.map((r) => r.text).join(''));
    else if (p.kind === 'table' && p.rows) el = h('table', { class: 'rich-table' }, h('tbody', {}, ...p.rows.map((r, i) => h('tr', {}, ...r.map((c) => h(i === 0 ? 'th' : 'td', {}, c))))));
    else el = h(p.kind === 'quote' ? 'blockquote' : p.kind === 'h' ? 'h3' : 'p', { class: [p.kind === 'quote' ? `rich-d${p.deco ?? 1}` : '', p.drop ? 'rich-drop' : ''].filter(Boolean).join(' ') || undefined }, ...inner);
    el.style.textAlign = p.align; if (p.lh) el.style.lineHeight = LH[p.lh - 1]!; box.append(el);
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
  const para = (nodes: Node | readonly Node[], kind: Para['kind'], align: Para['align'], more: Partial<Para> = {}) => {
    const runs: Run[] = [], walk = (n: Node) => {
      if (n.nodeType === 3) { const t = (n.textContent ?? '').replace(/\u200b/g, ''); if (!t) return; const el = n.parentElement!, s = getComputedStyle(el), a = el.closest('a');
        const size = Math.round(parseFloat(s.fontSize)), color = hex(s.color), bg = hex(s.backgroundColor), link = a?.getAttribute('href') ?? undefined;
        let deco = ''; for (let x: HTMLElement | null = el; x && x !== root; x = x.parentElement) deco += ` ${x.style?.textDecorationLine ?? ''} ${x.style?.textDecoration ?? ''}`; // 밑줄·취소선은 물려받지 않아 위로 올라가며 본다
        const script = s.verticalAlign === 'super' ? 'sup' : s.verticalAlign === 'sub' ? 'sub' : undefined;
        const pf = /\bpf-(gowun|myeongjo|jua|pen|none)\b/.exec(String(el.closest('[class*="pf-"]')?.className ?? ''))?.[1];
        runs.push(readRich([{ runs: [{ text: t, ...(pf && pf !== 'none' && { font: pf }), bold: Number(s.fontWeight) >= 600 || undefined, italic: s.fontStyle === 'italic' || undefined, underline: (!a && s.textDecorationLine.includes('underline')) || deco.includes('underline') || undefined, strike: s.textDecorationLine.includes('line-through') || deco.includes('line-through') || undefined, script, size: !script && !el.closest('h1,h2,h3,h4,h5,h6') && size !== baseSize ? Math.min(48, Math.max(10, size)) : undefined, color: color && color !== baseColor && !a ? color : undefined, /* 링크의 기본 파란색·밑줄은 꾸밈이 아니다 */ highlight: MARKS.includes(bg) ? bg : undefined, link }] }])[0]?.runs[0] ?? { text: t }); return; }
      if (n.nodeName === 'BR') { runs.push({ text: '\n' }); return; } n.childNodes.forEach(walk);
    };
    (Array.isArray(nodes) ? nodes : [nodes]).forEach(walk); if (runs.length) out.push({ align, kind, runs, ...more });
  };
  // 문단 요소 밖에 이어진 글자·span·b 등은 한 문단으로 묶는다(굵게 한 낱말마다 줄이 나뉘지 않게)
  const BLOCK = new Set(['DIV', 'P', 'UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE', 'HR', 'TABLE', 'FIGURE']);
  const deco = (el: Element) => ONE(Number(/rich-d([123])/.exec(String(el.className ?? ''))?.[1])), lh = (el: HTMLElement) => ONE(LH.indexOf(el.style?.lineHeight ?? '') + 1);
  const group = (nodes: readonly Node[]) => {
    let inline: Node[] = []; const flush = () => { if (inline.length) para(inline, 'p', 'left'); inline = []; };
    for (const n of nodes) {
      if (!(n.nodeType === 1 && (BLOCK.has((n as HTMLElement).tagName) || (n as HTMLElement).classList?.contains('rich-card')))) { inline.push(n); continue; } flush();
      const el = n as HTMLElement, align = (['left', 'right', 'center', 'justify'] as const).find((x) => getComputedStyle(el).textAlign === x) || 'left';
      if (el.tagName === 'UL' || el.tagName === 'OL') { for (const li of el.children) para(li, el.tagName === 'UL' ? 'ul' : 'ol', align); continue; }
      if (el.tagName === 'HR') { out.push({ align: 'center', kind: 'hr', runs: [{ text: '⸻' }], ...(deco(el) && { deco: deco(el) }) }); continue; }
      if (el.tagName === 'FIGURE') { const cap = (el.querySelector('figcaption')?.textContent ?? '').trim().slice(0, 100); out.push({ align: 'center', kind: 'photo', photo: el.dataset.photo, runs: [{ text: cap || NO_CAP }] }); continue; }
      if (el.tagName === 'PRE') { const t = el.textContent ?? ''; if (t.trim()) out.push({ align: 'left', kind: 'code', runs: [{ text: t }] }); continue; }
      if (el.tagName === 'TABLE') { const rows = [...el.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => (c.textContent ?? '').trim())); if (rows.some((r) => r.some(Boolean))) out.push({ align: 'left', kind: 'table', rows, runs: [{ text: rows.map((r) => r.join(' | ')).join('\n') }] }); continue; }
      if (el.classList?.contains('rich-card')) { const card = cardOf({ t: el.dataset.t, id: el.dataset.id, name: el.querySelector('b')?.textContent ?? '' }); if (card) out.push({ align: 'left', kind: 'card', card, runs: [{ text: `${CARD_NAME[card.t]}: ${card.name}` }] }); continue; }
      if (el.classList?.contains('rich-math')) { const t = (el.textContent ?? '').trim(); if (t) out.push({ align, kind: 'math', runs: [{ text: t }] }); continue; }
      // 목록만 쓴 글은 브라우저가 DIV 안에 UL·OL을 넣는다: 안에 문단 요소가 있으면 한 겹 더 들어가 읽는다
      if (el.tagName === 'DIV' && [...el.children].some((c) => BLOCK.has(c.tagName))) { group([...el.childNodes]); continue; }
      const more: Partial<Para> = { ...(lh(el) && { lh: lh(el) }), ...(el.classList?.contains('rich-drop') && { drop: true as const }), ...(el.tagName === 'BLOCKQUOTE' && deco(el) && { deco: deco(el) }) };
      para(n, el.tagName === 'BLOCKQUOTE' ? 'quote' : /^H[1-6]$/.test(el.tagName) ? 'h' : 'p', align, more);
    }
    flush();
  };
  group(blocks);
  return readRich(out);
}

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
  card: ['M3 6h18v12H3z', 'M7 10h6', 'M7 14h10'], more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'], place: ['M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z', 'M12 10h.01'], cal: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  file: ['M14 3H6v18h12V7z', 'M14 3v4h4'], mine: ['M7 7h13v13H7z', 'M4 17V4h13', 'M7 16l4-4 3 3 2-2 4 4'], review: ['M5 4h14v16l-7-4-7 4z', 'M9 10l2 2 4-4'], idea: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z'],
};
const icon = (k: string) => svg('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true' }, ...I[k]!.map((d) => svg('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })));
const EMOJI = ['😀', '😂', '🥰', '😎', '🤔', '😭', '👍', '👏', '🙏', '🎉', '❤️', '🔥', '✨', '🍀', '🍜', '☕', '🎂', '🌸'];

/** 도구 막대가 달린 쓰는 칸. light는 톡처럼 굵게·크기·색만. media를 주면 사진·동영상 단추가 생긴다 */
export function richEditor(opts: { label: string; start?: readonly Para[]; light?: boolean; /** 넣을 수 있는 카드 종류 */ cards?: readonly CardRef['t'][]; media?: { photo?: () => void; /** 넣은 사진에 색연필로 그리기 */ draw?: (key: string, img: HTMLElement) => void; mine?: () => void; video?: () => void; /** 이미 있는 글 사이 사진 그리기(고칠 때) */ show?: (url: string) => HTMLElement; file?: () => void; review?: () => void } } ) {
  const area = h('div', { class: 'rich rich-ed', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': opts.label });
  // 글 사이 사진 한 장: 통째로 하나처럼 다루고, 설명 칸과 빼기 단추가 있다
  const figure = (key: string, img: HTMLElement, cap = '') => { const f = h('figure', { class: 'rich-photo', contenteditable: 'false', 'data-photo': key }, img, h('button', { type: 'button', class: 'rich-photo__x', 'aria-label': '사진 빼기', onclick: () => { f.remove(); area.dispatchEvent(new Event('input', { bubbles: true })); } }), opts.media?.draw && key.startsWith('local:') ? h('button', { type: 'button', class: 'rich-photo__d', 'aria-label': '그리기', 'data-hint': tr('그리기'), onclick: () => opts.media!.draw!(key, img) }) : null, h('figcaption', { contenteditable: 'plaintext-only', 'data-hint': tr('사진 설명 (선택)') }, raw(cap))); return f; };
  if (opts.start?.length) { // 처음 내용도 textContent로 만든 요소로만 채운다
    const show = opts.media?.show, shots = opts.start.filter((p) => p.kind === 'photo' && p.photo); let i = 0;
    area.append(...renderRich(opts.start, undefined, show).childNodes);
    if (show) area.querySelectorAll('figure').forEach((x) => { const p = shots[i++]!; x.replaceWith(figure(p.photo!, x.firstElementChild as HTMLElement, capOf(p))); });
  }
  area.addEventListener('paste', (e) => { e.preventDefault(); const t = e.clipboardData?.getData('text/plain') ?? ''; document.execCommand('insertText', false, t); }); // 남의 HTML은 받지 않는다
  const cmd = (name: string, value?: string) => { area.focus(); document.execCommand('styleWithCSS', false, 'true'); document.execCommand(name, false, value); };
  // 누르는 크기 44px, 아이콘만 있는 단추는 이름을 읽어 준다. 누를 때 쓰는 칸의 선택이 풀리지 않게 mousedown을 막는다
  const b = (ic: string, aria: string, run: () => void, cls = '') => h('button', { type: 'button', class: `rich-tool ${cls}`.trim(), 'aria-label': aria, title: aria, onmousedown: (e: Event) => e.preventDefault(), onclick: run }, icon(ic));
  // 글자 모양은 고른 부분을 span으로 감싸 직접 정한다(서식 명령은 브라우저마다 결과가 달라서). 커서만 있으면 이어 쓸 빈 칸을 만든다
  const wrap = (set: (s: CSSStyleDeclaration, at: HTMLElement, span: HTMLElement) => void) => {
    const sel = getSelection(); if (!sel?.rangeCount || !area.contains(sel.anchorNode)) { area.focus(); return; }
    const range = sel.getRangeAt(0), at = (range.startContainer.nodeType === 3 ? range.startContainer.parentElement : range.startContainer as HTMLElement) ?? area, span = h('span', {});
    if (range.collapsed) span.textContent = '\u200b'; else span.append(range.extractContents());
    set(span.style, at, span); range.insertNode(span); sel.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(span); if (span.textContent === '\u200b') r.collapse(false); sel.addRange(r);
  };
  // 색·크기·이모티콘은 막대 아래 한 줄을 열어 고른다
  const sub = h('div', { class: 'rich-sub', hidden: true }); let open = '';
  const pane = (key: string, items: HTMLElement[]) => () => { if (open === key) { sub.hidden = true; open = ''; return; } open = key; set(sub, ...items); sub.hidden = false; };
  const chip = (label: string, aria: string, run: () => void, bg = '') => { const x = h('button', { type: 'button', class: 'rich-chip', 'aria-label': aria, onmousedown: (e: Event) => e.preventDefault(), onclick: () => { run(); sub.hidden = true; open = ''; } }, label); if (bg) x.style.background = bg; return x; };
  const sizes = SIZES.map(([n, px]) => chip(n, `글자 ${n}`, () => wrap((st) => { st.fontSize = `${px}px`; })));
  const fonts = [chip('기본', '기본 글꼴', () => wrap((_, __, sp) => { sp.className = 'pf-none'; })), ...FONTS.map(([k, n]) => { const x = chip(n, `글꼴 ${n}`, () => { loadPostFonts(); wrap((_, __, sp) => { sp.className = `pf-${k}`; }); }); x.classList.add(`pf-${k}`); return x; })];
  const colors = COLORS.map((c) => chip('', `글자 색 ${c}`, () => wrap((st) => { st.color = c; }), c)), marks = MARKS.map((c) => chip('', `형광펜 ${c}`, () => wrap((st) => { st.backgroundColor = c; }), c));
  const emojis = EMOJI.map((e) => chip(e, e, () => { area.focus(); document.execCommand('insertText', false, e); }));
  // 지금 커서가 있는 문단(쓰는 칸 바로 아래 요소). 글자만 있으면 문단으로 감싼다
  const blockOf = (): HTMLElement | null => { area.focus(); let n: Node | null = getSelection()?.anchorNode ?? null; if (!n || !area.contains(n)) return null; if (n === area) return null; while (n.parentNode && n.parentNode !== area) n = n.parentNode; if (n.nodeType === 3) { document.execCommand('formatBlock', false, 'div'); return blockOf(); } return n as HTMLElement; };
  /** 커서 문단 뒤에 덩어리(표·코드·구분선·수식)를 넣고, 그 뒤에 이어 쓸 빈 줄을 둔다 */
  const put = (node: HTMLElement) => { let at: ChildNode | null = blockOf(); while (at && !/^(DIV|P|H\d|BLOCKQUOTE|UL|OL|PRE|TABLE|HR|FIGURE)$/.test(at.nodeName) && at.nextSibling && !/^(DIV|P|H\d|BLOCKQUOTE|UL|OL|PRE|TABLE|HR|FIGURE)$/.test(at.nextSibling.nodeName)) at = at.nextSibling; /* 줄 가운데가 아니라 그 줄 끝에 넣는다 */ const next = h('div', {}, h('br')); if (at) at.after(node, next); else area.append(node, next); const r = document.createRange(); r.setStart(next, 0); r.collapse(true); getSelection()?.removeAllRanges(); getSelection()?.addRange(r); };
  const fmt = (label: string, aria: string, run: () => void) => chip(label, aria, run);
  const block = (f: (el: HTMLElement) => void) => () => { const el = blockOf(); if (el) f(el); };
  const lines = (['좁게', '보통', '넓게'] as const).map((n, i) => fmt(n, `줄 간격 ${n}`, block((el) => { el.style.lineHeight = LH[i]!; })));
  const quotes = [1, 2, 3].map((d) => fmt(['세로줄', '큰따옴표', '상자'][d - 1]!, `인용구 ${d}`, () => { cmd('formatBlock', 'blockquote'); const q = blockOf(); if (q?.tagName === 'BLOCKQUOTE') q.className = `rich-d${d}`; }));
  const rules = [1, 2, 3].map((d) => fmt(['가는 선', '점선', '세 점'][d - 1]!, `구분선 ${d}`, () => put(h('hr', { class: `rich-hr rich-d${d}` }))));
  const tables = [[2, 2], [3, 3], [4, 3], [5, 4]].map(([r, c]) => fmt(`${r}×${c}`, `표 ${r}줄 ${c}칸`, () => put(h('table', { class: 'rich-table' }, h('tbody', {}, ...Array.from({ length: r! }, (_, i) => h('tr', {}, ...Array.from({ length: c! }, () => h(i ? 'td' : 'th', {}, h('br'))))))))));
  const CHARS = ['※', '★', '☆', '♥', '♡', '→', '←', '↑', '↓', '①', '②', '③', '℃', '㎡', '㎏', '·', '…', '「', '」', '『', '』', '±', '×', '÷'];
  const chars = CHARS.map((c) => chip(c, c, () => { area.focus(); document.execCommand('insertText', false, c); }));
  const selected = () => { const sel = getSelection(); return sel?.rangeCount && area.contains(sel.anchorNode) ? sel.toString() : ''; };
  // 장소는 지도 검색 링크(https만), 일정은 날짜·시각을 굵은 한 줄로. 글감은 쓰기 시작할 물음
  const placeAt = () => { const w = prompt(tr('장소 이름이나 주소를 적어 주세요'))?.trim().slice(0, 80); if (!w) return; const a = h('a', { href: `https://www.openstreetmap.org/search?query=${encodeURIComponent(w)}` }, w);
    const sel = getSelection(); if (sel?.rangeCount && area.contains(sel.anchorNode)) { const r = sel.getRangeAt(0); r.collapse(false); r.insertNode(a); r.setStartAfter(a); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); } else area.append(a); };
  const when = h('input', { type: 'datetime-local', 'aria-label': '일정 날짜와 시각' }) as HTMLInputElement;
  const putWhen = () => { const d = new Date(when.value); if (!when.value || Number.isNaN(d.getTime())) return; const t = new Intl.DateTimeFormat(document.documentElement.lang || 'ko', { dateStyle: 'full', timeStyle: 'short' }).format(d); put(h('p', {}, h('span', { style: 'font-weight:700' }, `${tr('일정')}: ${t}`))); sub.hidden = true; open = ''; };
  const IDEAS = ['오늘 가장 좋았던 순간', '요즘 자주 가는 가게', '써 보고 좋았던 물건', '주말에 한 일', '추천하고 싶은 길', '처음 해 본 일', '다시 가고 싶은 곳', '요즘 빠진 음식'];
  const ideas = IDEAS.map((q) => chip(q, q, () => put(h('h3', {}, tr(q)))));
  const x = (btn: HTMLElement) => { btn.classList.add('rich-extra'); return btn; }; // 휴대폰에서는 '더 보기'를 눌러야 보인다
  const insertRow = opts.light ? [] : [
    ...(opts.media?.photo ? [b('photo', '사진', opts.media.photo)] : []), ...(opts.media?.mine ? [x(b('mine', '내 사진 (전에 올린 것)', opts.media.mine))] : []), ...(opts.media?.video ? [b('video', '동영상', opts.media.video)] : []),
    b('emoji', '이모티콘', pane('emoji', emojis)), x(b('quote', '인용구', pane('quote', quotes))), x(b('hr', '구분선', pane('hr', rules))),
    b('link', '링크', () => { const u = prompt(tr('https 주소를 넣어 주세요')); if (u && /^https:\/\//.test(u)) cmd('createLink', u); }),
    x(b('code', '소스 코드', () => put(h('pre', { class: 'rich-code' }, '코드를 여기에 적어요')))), x(b('table', '표', pane('table', tables))),
    x(b('math', '수식', () => { const t = prompt(tr('수식을 글로 적어 주세요 (예: a² + b² = c²)')); if (t?.trim()) put(h('p', { class: 'rich-math', role: 'math' }, t.trim().slice(0, 500))); })),
    x(b('char', '특수 문자', pane('char', chars))), x(b('place', '장소', placeAt)), x(b('cal', '일정', pane('cal', [when, chip('넣기', '일정 넣기', putWhen)]))),
    ...(opts.media?.file ? [x(b('file', '파일', opts.media.file))] : []), ...(opts.media?.review ? [x(b('review', '내돈내산 후기', opts.media.review))] : []), x(b('idea', '글감', pane('idea', ideas))), x(b('card', opts.cards ? '카드 넣기 (매장·상품)' : '카드 넣기 (매장·상품·행사·음악)', async () => { const card = await (await import('./card-pick.ts')).pickCard(opts.cards); if (card) put(cardNode(card)); }))];
  const formatRow = [b('undo', '되돌리기', () => cmd('undo')), x(b('redo', '다시 하기', () => cmd('redo'))),
    ...(opts.light ? [] : [x(b('head', '본문·제목 바꾸기', block((el) => { cmd('formatBlock', /^H\d$/.test(el.tagName) ? 'div' : 'h3'); })))]),
    b('size', '글자 크기', pane('size', sizes)), b('font', '글꼴', () => { loadPostFonts(); pane('font', fonts)(); }),
    b('bold', '굵게', () => wrap((st, at) => { st.fontWeight = Number(getComputedStyle(at).fontWeight) >= 600 ? '400' : '700'; })), x(b('italic', '기울임', () => wrap((st, at) => { st.fontStyle = getComputedStyle(at).fontStyle === 'italic' ? 'normal' : 'italic'; }))),
    x(b('underline', '밑줄', () => wrap((st) => { st.textDecoration = 'underline'; }))), ...(opts.light ? [] : [x(b('strike', '취소선', () => wrap((st) => { st.textDecoration = 'line-through'; })))]),
    b('color', '글자 색', pane('color', colors)),
    ...(opts.light ? [] : [x(b('mark', '글자 배경색', pane('mark', marks))), b('left', '왼쪽 정렬', () => cmd('justifyLeft')), b('center', '가운데 정렬', () => cmd('justifyCenter')), x(b('right', '오른쪽 정렬', () => cmd('justifyRight'))),
      x(b('lh', '줄 간격', pane('lh', lines))), b('ul', '점 목록', () => cmd('insertUnorderedList')), x(b('ol', '번호 목록', () => cmd('insertOrderedList'))),
      x(b('drop', '첫 글자 크게', block((el) => { el.classList.toggle('rich-drop'); }))), x(b('sup', '위 첨자', () => wrap((st) => { st.verticalAlign = 'super'; st.fontSize = '.75em'; }))), x(b('sub', '아래 첨자', () => wrap((st) => { st.verticalAlign = 'sub'; st.fontSize = '.75em'; }))),
      // 번역은 기기 안 번역기가 있을 때만(글을 밖으로 보내지 않는다). 맞춤법은 브라우저의 밑줄을 켜고 끈다(휴대폰은 자판이 맡는다)
      ...(canTranslateHere() ? [x(b('tr', '고른 글 번역(기기 안)', async () => { const t = selected().trim(); if (!t) { alert(tr('번역할 글을 먼저 골라 주세요.')); return; } const ko = /[가-힣]/.test(t); const out = await translateHere(t, ko ? 'ko' : 'en', ko ? 'en' : 'ko').catch(() => null); if (out === null) { alert(tr('이 기기에서는 번역할 수 없어요.')); return; } area.focus(); document.execCommand('insertText', false, out); }))] : []),
      ...(typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches ? [x((() => { const t = b('spell', '맞춤법 밑줄 켜고 끄기', () => { area.spellcheck = !area.spellcheck; t.setAttribute('aria-pressed', String(area.spellcheck)); }); t.setAttribute('aria-pressed', 'true'); return t; })())] : [])]),
    x(b('clear', '꾸밈 지우기', () => { const sel = getSelection(); if (!sel?.rangeCount || !area.contains(sel.anchorNode)) return; const r = sel.getRangeAt(0), t = document.createTextNode(r.toString()); r.deleteContents(); r.insertNode(t); }))];
  const bar = h('div', { class: 'rich-bar' }, sub);
  const more = h('button', { type: 'button', class: 'rich-tool rich-more', 'aria-label': '도구 더 보기', 'aria-expanded': 'false', onmousedown: (e: Event) => e.preventDefault(), onclick: () => { more.setAttribute('aria-expanded', String(bar.classList.toggle('is-more'))); } }, icon('more'));
  // 넓은 화면은 넣기·꾸미기 두 줄, 휴대폰은 한 줄과 '더 보기'
  bar.append(...(insertRow.length ? [h('div', { class: 'rich-tools rich-tools--ins', role: 'toolbar', 'aria-label': '넣기' }, ...insertRow)] : []), h('div', { class: 'rich-tools', role: 'toolbar', 'aria-label': '글 꾸미기' }, ...formatRow, opts.light ? null : more));
  area.spellcheck = true;
  const el = h('div', { class: 'rich-box' }, bar, area);
  return { el, area, bar, read: () => readEditor(area), putPhoto: (key: string, img: HTMLElement) => put(figure(key, img)), text: () => area.innerText.replace(/[\u200b-\u200d\ufeff]/g, '').trim(), clear: () => area.replaceChildren() };
}
