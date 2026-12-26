/** 꾸민 글: 문단과 글 조각(굵게·기울임·밑줄·크기·색·형광펜·링크). 서버 계약 docs/API-RICH-CONTENT.md와 같은 모양.
 *  HTML을 저장하지 않고, 그릴 때도 textContent와 style만 쓴다 */
import { h, raw } from './dom.ts';
import { outsideGate } from './outside.ts';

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
/** 글자 효과(워드아트처럼). 모양은 design.css의 rich-fx-이름 */
export const FXS = [['shadow', '그림자'], ['outline', '외곽선'], ['glow', '빛남'], ['lift', '입체'], ['gold', '금빛'], ['silver', '은빛'], ['sunset', '노을'], ['ocean', '바다']] as const;
export type TextFx = typeof FXS[number][0];
export interface Run { font?: Font; fx?: TextFx; text: string; bold?: true; italic?: true; underline?: true; strike?: true; script?: 'sup' | 'sub'; size?: number; color?: string; highlight?: string; link?: string }
/** 인용구와 구분선 모양. 모양은 design.css의 rich-d번호 */
export type Deco = 1 | 2 | 3 | 4 | 5 | 6;
/** h 제목, code 소스 코드(보여 주기만), hr 구분선, table 표(rows), math 수식(글자로). runs에는 늘 읽을 수 있는 글을 함께 둔다(옛 앱·다른 앱용) */
export interface Para { align: 'left' | 'right' | 'center' | 'justify'; kind: 'p' | 'quote' | 'ul' | 'ol' | 'h' | 'code' | 'hr' | 'table' | 'math' | 'card' | 'photo' | 'video' | 'sticker'; runs: Run[]; /** 글 사이 유튜브 영상 번호. 주소나 퍼가기 코드에서 번호만 남긴다 */ yt?: string; /** 글 사이 사진: 올린 주소(쓰는 동안은 local:번호). 설명은 runs에 */ photo?: string; lh?: 1 | 2 | 3; deco?: Deco; /** 글 사이 스티커(우리 이모티콘 묶음 이름과 번호) */ emo?: { set: string; n: number }; drop?: true; rows?: string[][]; card?: CardRef }
/** 우리 앱 카드: 매장·상품·행사·음악. 누르면 정해진 화면으로만 간다 */
export interface CardRef { t: 'shop' | 'item' | 'event' | 'song'; id: string; name: string }
const CARD_T = ['shop', 'item', 'event', 'song'] as const, CARD_NAME: Record<CardRef['t'], string> = { shop: '매장', item: '상품', event: '행사', song: '음악' };
export const cardHref = (c: CardRef) => c.t === 'shop' ? `#/store/${encodeURIComponent(c.id)}` : c.t === 'item' ? `#/mall/i/${encodeURIComponent(c.id)}` : c.t === 'event' ? '#/events' : '#/music';
const cardOf = (v: unknown): CardRef | undefined => { const o = obj(v); return (CARD_T as readonly unknown[]).includes(o.t) && typeof o.id === 'string' && /^[\w.:-]{1,80}$/.test(o.id) && typeof o.name === 'string' && o.name.trim() && o.name.length <= 60 ? { t: o.t as CardRef['t'], id: o.id, name: o.name } : undefined; };
const ALIGN = ['left', 'right', 'center', 'justify'] as const, KIND = ['p', 'quote', 'ul', 'ol', 'h', 'code', 'hr', 'table', 'math', 'card', 'photo', 'video', 'sticker'] as const, YT = /^[\w-]{11}$/, PHOTO = /^(mxc:\/\/[\w.:-]+\/[\w-]+|local:\d{1,4})$/, HEX = /^#[0-9a-fA-F]{6}$/;
export const LH = ['1.4', '1.7', '2.1'], ONE = (v: unknown): 1 | 2 | 3 | undefined => v === 1 || v === 2 || v === 3 ? v : undefined, DECO = (v: unknown): Deco | undefined => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 6 ? v as Deco : undefined;
const emoOf = (v: unknown) => { const o = obj(v); return typeof o.set === 'string' && /^[\w-]{1,40}$/.test(o.set) && Number.isInteger(o.n) && (o.n as number) >= 0 && (o.n as number) < 100 ? { set: o.set, n: o.n as number } : undefined; };
const cells = (v: unknown): string[][] | undefined => { if (!Array.isArray(v)) return undefined; const rows = v.slice(0, 10).map((r) => (Array.isArray(r) ? r : []).slice(0, 6).map((c) => (typeof c === 'string' ? c : '').slice(0, 200))).filter((r) => r.length); return rows.length ? rows : undefined; };
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const https = (v: unknown) => { if (typeof v !== 'string' || v.length > 500) return undefined; try { const u = new URL(v); return u.protocol === 'https:' ? u.href : undefined; } catch { return undefined; } };

/** 받은 값을 계약에 맞는 것만 남긴다. 문단 100개, 조각 글자 합 2만 자까지. 옛 글의 흰 '형광펜'은 버린다 */
export function readRich(v: unknown): Para[] {
  let left = 20_000;
  return (Array.isArray(v) ? v : []).slice(0, 100).map(obj).map((p) => ({
    align: (ALIGN as readonly unknown[]).includes(p.align) ? p.align as Para['align'] : 'left',
    kind: (KIND as readonly unknown[]).includes(p.kind) ? p.kind as Para['kind'] : 'p',
    ...(ONE(p.lh) && { lh: ONE(p.lh) }), ...(DECO(p.deco) && { deco: DECO(p.deco) }), ...(p.kind === 'sticker' && emoOf(p.emo) && { emo: emoOf(p.emo) }), ...(p.drop === true && { drop: true as const }), ...(p.kind === 'table' && cells(p.rows) && { rows: cells(p.rows) }), ...(p.kind === 'card' && cardOf(p.card) && { card: cardOf(p.card) }), ...(p.kind === 'photo' && typeof p.photo === 'string' && PHOTO.test(p.photo) && { photo: p.photo }), ...(p.kind === 'video' && typeof p.yt === 'string' && YT.test(p.yt) && { yt: p.yt }),
    runs: (Array.isArray(p.runs) ? p.runs : []).slice(0, 200).map(obj).filter((r) => typeof r.text === 'string' && r.text).map((r) => {
      const text = (r.text as string).slice(0, Math.max(0, left)); left -= text.length; const link = https(r.link);
      return { text, ...(r.bold === true && { bold: true as const }), ...(r.italic === true && { italic: true as const }), ...(r.underline === true && { underline: true as const }),
        ...(r.strike === true && { strike: true as const }), ...((r.script === 'sup' || r.script === 'sub') && { script: r.script as 'sup' | 'sub' }),
        ...(Number.isInteger(r.size) && (r.size as number) >= 10 && (r.size as number) <= 48 && { size: r.size as number }), ...(isFont(r.font) && { font: r.font }), ...(FXS.some(([k]) => k === r.fx) && { fx: r.fx as TextFx }), ...(typeof r.color === 'string' && HEX.test(r.color) && { color: r.color }),
        ...(typeof r.highlight === 'string' && HEX.test(r.highlight) && r.highlight.toLowerCase() !== '#ffffff' && { highlight: r.highlight }), ...(link && { link }) };
    }).filter((r) => r.text),
  })).filter((p) => p.runs.length && (p.kind !== 'card' || p.card) && (p.kind !== 'photo' || p.photo) && (p.kind !== 'video' || p.yt) && (p.kind !== 'sticker' || p.emo));
}
/** 설명을 쓰지 않은 사진 자리에 두는 글(글 사이 사진을 모르는 옛 앱용) */
export const NO_CAP = '[사진]';
export const capOf = (p: Para) => { const t = p.runs.map((r) => r.text).join('').trim(); return t === NO_CAP ? '' : t; };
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
  if (r.font) { el.classList.add(`pf-${r.font}`); loadPostFonts(); } if (r.fx) el.classList.add(`rich-fx-${r.fx}`);
  if (r.size) s.fontSize = `${r.size}px`; if (r.color) s.color = r.color; if (r.highlight) s.backgroundColor = r.highlight;
  return el;
};
export const cardNode = (c: CardRef) => h('a', { class: 'rich-card', href: cardHref(c), 'data-t': c.t, 'data-id': c.id, contenteditable: 'false' }, h('small', {}, CARD_NAME[c.t]), h('b', {}, c.name));
/** 글 사이 유튜브 영상: 번호로 만든 공식 주소만 쓰고, 플레이어에 꼭 필요한 것만 열어 준다 */
export const ytFrame = (id: string) => outsideGate(() => h('iframe', { title: '유튜브 영상', loading: 'lazy', src: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0`, sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups', allow: 'encrypted-media; fullscreen; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }));
/** 스티커 그림은 이모티콘 묶음에서 부른다(글쓰기 화면을 무겁게 하지 않으려고 그때 불러온다). 모르는 묶음이면 글로 남는다 */
export const stickerNode = (e: { set: string; n: number }, words: string) => { const f = h('figure', { class: 'rich-sticker', 'data-set': e.set, 'data-n': e.n, 'data-words': words, contenteditable: 'false' }, raw(words)); void import('../talk/emoticon.ts').then((m) => m.stickerImg(e)).then((x) => { if (x) f.replaceChildren(x, ...f.querySelectorAll('button')); }).catch(() => {}); return f; };
export const ytLink = (id: string) => `https://youtu.be/${id}`;
/** 꾸민 글을 화면 요소로. 목록 문단이 이어지면 한 목록으로 묶는다. photo가 없으면 글 사이 사진은 건너뛴다 */
export function renderRich(ps: readonly Para[], onLink?: (e: Event, href: string, shown: string) => void, photo?: (url: string) => HTMLElement): HTMLElement {
  const box = h('div', { class: 'rich' }); let list: HTMLElement | null = null, listKind = '';
  for (const p of ps) {
    const inner = p.runs.map((r) => runNode(r, onLink));
    if (p.kind === 'ul' || p.kind === 'ol') { if (!list || listKind !== p.kind) { list = h(p.kind, {}); listKind = p.kind; box.append(list); } const li = h('li', {}, ...inner); li.style.textAlign = p.align; list.append(li); continue; }
    list = null; let el: HTMLElement;
    if (p.kind === 'photo') { if (photo && p.photo) { const cap = capOf(p); box.append(h('figure', { class: 'rich-photo' }, photo(p.photo), cap ? h('figcaption', {}, raw(cap)) : null)); } continue; }
    if (p.kind === 'video' && p.yt) { box.append(h('figure', { class: 'rich-video' }, ytFrame(p.yt))); continue; }
    if (p.kind === 'sticker' && p.emo) { box.append(stickerNode(p.emo, richText([p]))); continue; }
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

/** 쓰는 칸마다 꾸밈째 읽고 채우는 길: 임시 저장이 쓴다 */
export const EDITORS = new WeakMap<Element, { read: () => Para[]; fill: (ps: readonly Para[]) => void }>();
/** 목록과 '최근 흔적'에 줄여 보이는 꾸민 글: 글자 꾸밈만 남기고 링크·영상·표는 글로. one이면 한 줄이라 글자 크기도 뺀다 */
export const richBrief = (ps: readonly Para[], one = false): Node[] => ps.slice(0, 12).filter((p) => p.kind !== 'photo' || capOf(p)).flatMap((p, i) => [...(i ? [raw(one ? ' ' : '\n')] : []), ...p.runs.map(({ link: _, size, ...r }) => runNode(one || !size ? r : { ...r, size: Math.min(size, 22) }))]);

/* ── 쓰는 칸: contenteditable에 서식 명령을 주고, 저장할 때 화면 요소를 거꾸로 읽어 조각으로 만든다 ── */
export const hex = (c: string) => { const m = c.match(/\d+/g); return m && m.length >= 3 ? `#${m.slice(0, 3).map((x) => Number(x).toString(16).padStart(2, '0')).join('')}` : ''; };

/** 쓰는 칸 안의 화면 요소를 꾸민 글로. 글자마다 계산된 모양을 읽는다. 형광펜은 직접 칠한 바탕만 */
export function readEditor(root: HTMLElement): Para[] {
  const out: Para[] = [], base = getComputedStyle(root), baseColor = hex(base.color), baseSize = Math.round(parseFloat(base.fontSize));
  const blocks = [...root.childNodes].length ? [...root.childNodes] : [];
  const para = (nodes: Node | readonly Node[], kind: Para['kind'], align: Para['align'], more: Partial<Para> = {}) => {
    const runs: Run[] = [], walk = (n: Node) => {
      if (n.nodeType === 3) { const t = (n.textContent ?? '').replace(/\u200b/g, ''); if (!t) return; const el = n.parentElement!, s = getComputedStyle(el), a = el.closest('a');
        const size = Math.round(parseFloat(s.fontSize)), color = hex(s.color), link = a?.getAttribute('href') ?? undefined;
        let deco = '', bg: string | undefined; for (let x: HTMLElement | null = el; x && x !== root; x = x.parentElement) { bg ??= x.style?.backgroundColor ? hex(x.style.backgroundColor) : undefined; /* 직접 칠한 것만: 쓰는 칸의 바탕은 형광펜이 아니다 */ if (x !== a) deco += ` ${getComputedStyle(x).textDecorationLine}`; } // 밑줄·취소선은 물려받지 않아 위로 올라가며 본다
        const script = s.verticalAlign === 'super' ? 'sup' : s.verticalAlign === 'sub' ? 'sub' : undefined;
        const pf = /\bpf-(gowun|myeongjo|jua|pen|none)\b/.exec(String(el.closest('[class*="pf-"]')?.className ?? ''))?.[1];
        const fx = /\brich-fx-(\w+)/.exec(String(el.closest('[class*="rich-fx-"]')?.className ?? ''))?.[1];
        runs.push(readRich([{ runs: [{ text: t, fx, ...(pf && pf !== 'none' && { font: pf }), bold: (Number(s.fontWeight) >= 600 && !el.closest('h1,h2,h3,h4,h5,h6')) || undefined, italic: s.fontStyle === 'italic' || undefined, underline: deco.includes('underline') || undefined, strike: deco.includes('line-through') || undefined, script, size: !script && !el.closest('h1,h2,h3,h4,h5,h6') && size !== baseSize ? Math.min(48, Math.max(10, size)) : undefined, color: color && color !== baseColor && !a ? color : undefined, /* 링크의 기본 파란색·밑줄은 꾸밈이 아니다 */ highlight: bg || undefined, link }] }])[0]?.runs[0] ?? { text: t }); return; }
      if (n.nodeName === 'BR') { runs.push({ text: '\n' }); return; } n.childNodes.forEach(walk);
    };
    (Array.isArray(nodes) ? nodes : [nodes]).forEach(walk); if (runs.length) out.push({ align, kind, runs, ...more });
  };
  // 문단 요소 밖에 이어진 글자·span·b 등은 한 문단으로 묶는다(굵게 한 낱말마다 줄이 나뉘지 않게)
  const BLOCK = new Set(['DIV', 'P', 'UL', 'OL', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'PRE', 'HR', 'TABLE', 'FIGURE']);
  const deco = (el: Element) => DECO(Number(/rich-d([1-6])/.exec(String(el.className ?? ''))?.[1])), lh = (el: HTMLElement) => ONE(LH.indexOf(el.style?.lineHeight ?? '') + 1);
  const group = (nodes: readonly Node[]) => {
    let inline: Node[] = []; const flush = () => { if (inline.length) para(inline, 'p', 'left'); inline = []; };
    for (const n of nodes) {
      if (!(n.nodeType === 1 && (BLOCK.has((n as HTMLElement).tagName) || (n as HTMLElement).classList?.contains('rich-card')))) { inline.push(n); continue; } flush();
      const el = n as HTMLElement, align = (['left', 'right', 'center', 'justify'] as const).find((x) => getComputedStyle(el).textAlign === x) || 'left';
      if (el.tagName === 'UL' || el.tagName === 'OL') { for (const li of el.children) para(li, el.tagName === 'UL' ? 'ul' : 'ol', align); continue; }
      if (el.tagName === 'HR') { out.push({ align: 'center', kind: 'hr', runs: [{ text: '⸻' }], ...(deco(el) && { deco: deco(el) }) }); continue; }
      if (el.tagName === 'FIGURE' && el.dataset.yt) { out.push({ align: 'center', kind: 'video', yt: el.dataset.yt, runs: [{ text: ytLink(el.dataset.yt) }] }); continue; }
      if (el.tagName === 'FIGURE' && el.dataset.set) { out.push({ align: 'center', kind: 'sticker', emo: { set: el.dataset.set, n: Number(el.dataset.n) }, runs: [{ text: el.dataset.words || '(스티커)' }] }); continue; }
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
  while (out.length && out.at(-1)!.kind === 'p' && !out.at(-1)!.runs.some((r) => r.text.trim())) out.pop(); // 영상·표 뒤에 이어 쓰라고 둔 빈 줄은 남기지 않는다
  return readRich(out);
}
