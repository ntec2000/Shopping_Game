/** HTML ↔ 꾸민 글. HTML은 저장하지 않는다: 허락한 태그와 모양만 꾸민 글 값으로 옮기고 나머지는 버린다 */
import { NO_CAP, readRich, richText, ytLink, type Deco, type Para, type Run } from './rich.ts';
import { ytIdOf } from '../talk/app/clip-link.ts';

/** 읽는 데 필요한 만큼의 노드 모양(시험에서는 가짜 노드를 쓴다) */
export interface N { nodeType: number; nodeName: string; textContent: string | null; childNodes: ArrayLike<N>; getAttribute?(k: string): string | null }
type Mark = Omit<Run, 'text'>;
const SKIP = new Set(['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'META', 'LINK', 'TEMPLATE', 'NOSCRIPT', 'OBJECT', 'EMBED', 'APPLET', 'SVG', 'MATH', 'CANVAS', 'AUDIO', 'VIDEO', 'FORM', 'INPUT', 'BUTTON', 'SELECT', 'TEXTAREA', 'FRAME', 'FRAMESET', 'BASE', 'PORTAL']);
const BLOCK = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'NAV', 'FIGURE', 'FIGCAPTION', 'CENTER', 'ADDRESS', 'DL', 'DT', 'DD', 'DETAILS', 'SUMMARY', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TR', 'TBODY']);
const NAMED: Record<string, string> = { red: 'ff0000', blue: '0000ff', green: '008000', orange: 'ffa500', purple: '800080', yellow: 'ffff00', pink: 'ffc0cb', gray: '808080', grey: '808080', brown: 'a52a2a', navy: '000080', teal: '008080' }, FONT_PX = [16, 10, 13, 16, 18, 24, 32, 48];
const color = (v: string | undefined) => {
  const s = (v ?? '').trim().toLowerCase(), m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s)?.[1], rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?/.exec(s);
  if (m) return `#${m.length === 3 ? [...m].map((c) => c + c).join('') : m}`; if (rgb) return rgb[4] !== undefined && Number(rgb[4]) < .5 ? undefined : `#${rgb.slice(1, 4).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}`;
  return NAMED[s] && `#${NAMED[s]}`;
};
const styleOf = (n: N) => Object.fromEntries((n.getAttribute?.('style') ?? '').split(';').flatMap((x) => { const i = x.indexOf(':'); return i > 0 ? [[x.slice(0, i).trim().toLowerCase(), x.slice(i + 1).trim()]] : []; })) as Record<string, string>;
function marks(n: N, was: Mark): Mark {
  const t = n.nodeName.toUpperCase(), s = styleOf(n), m: Mark = { ...was }, deco = `${s['text-decoration'] ?? ''} ${s['text-decoration-line'] ?? ''}`, w = s['font-weight'];
  if (t === 'B' || t === 'STRONG' || w === 'bold' || Number(w) >= 600) m.bold = true; else if (w === 'normal' || Number(w) < 600) delete m.bold;
  if (t === 'I' || t === 'EM' || s['font-style'] === 'italic') m.italic = true; if (t === 'U' || t === 'INS' || deco.includes('underline')) m.underline = true; if (['S', 'STRIKE', 'DEL'].includes(t) || deco.includes('line-through')) m.strike = true;
  if (t === 'SUP' || s['vertical-align'] === 'super') m.script = 'sup'; if (t === 'SUB' || s['vertical-align'] === 'sub') m.script = 'sub';
  const c = color(s.color ?? (t === 'FONT' ? n.getAttribute?.('color') ?? undefined : undefined)), bg = t === 'MARK' ? '#fef08a' : color(s['background-color'] ?? s.background); if (c) { if (c === '#000000') delete m.color; else m.color = c; } if (bg) m.highlight = bg;
  const fs = /^([\d.]+)(px|pt)$/.exec(s['font-size'] ?? ''), px = fs ? Math.round(Number(fs[1]) * (fs[2] === 'pt' ? 4 / 3 : 1)) : t === 'FONT' ? FONT_PX[Number(n.getAttribute?.('size'))] : undefined; if (px && !m.script) { if (px === 16) delete m.size; else m.size = Math.min(48, Math.max(10, px)); }
  if (t === 'A') { const u = (n.getAttribute?.('href') ?? '').trim(); if (/^https:\/\//i.test(u)) m.link = u; }
  const cls = n.getAttribute?.('class') ?? '', pf = /\bpf-(\w+)/.exec(cls)?.[1], fx = /\brich-fx-(\w+)/.exec(cls)?.[1]; return Object.assign(m, pf && { font: pf }, fx && { fx }); // 이상한 이름은 readRich가 버린다
}
export function nodesToRich(root: N): { rich: Para[]; dropped: number } {
  const out: Para[] = []; let runs: Run[] = [], dropped = 0, kind: Para['kind'] = 'p', align: Para['align'] = 'left', deco: Para['deco'];
  const flush = () => { while (runs.length && !runs.at(-1)!.text.trim()) runs.pop(); if (runs.length) { runs[0]!.text = runs[0]!.text.replace(/^[ \n]+/, ''); out.push({ align, kind, runs, ...(deco && { deco }) }); } runs = []; };
  const walk = (n: N, m: Mark) => {
    if (n.nodeType === 3) { const t = (n.textContent ?? '').replace(/[ \t\r\n]+/g, ' '); if (t && (runs.length || t.trim())) runs.push({ ...m, text: t }); return; } if (n.nodeType !== 1) return;
    const t = n.nodeName.toUpperCase(), kids = Array.from(n.childNodes);
    if (t === 'BR') { if (runs.length) runs.push({ text: '\n' }); return; }
    if (t === 'IFRAME') { const yt = ytIdOf(n.getAttribute?.('src') ?? ''); if (!yt) { dropped++; return; } flush(); out.push({ align: 'center', kind: 'video', yt, runs: [{ text: ytLink(yt) }] }); return; }
    if (t === 'IMG') { const photo = n.getAttribute?.('src') ?? ''; if (!/^(mxc:|local:)/.test(photo)) { dropped++; return; } flush(); out.push({ align: 'center', kind: 'photo', photo, runs: [{ text: (n.getAttribute?.('alt') ?? '').slice(0, 100) || NO_CAP }] }); return; }
    if (SKIP.has(t)) { if (!['HEAD', 'META', 'TITLE', 'STYLE', 'LINK'].includes(t)) dropped++; return; }
    const cls = n.getAttribute?.('class') ?? '', d = Number(/\brich-d([1-6])/.exec(cls)?.[1]) as Deco;
    if (t === 'FIGURE' && n.getAttribute?.('data-set')) { flush(); out.push({ align: 'center', kind: 'sticker', emo: { set: n.getAttribute('data-set')!, n: Number(n.getAttribute('data-n')) }, runs: [{ text: (n.textContent ?? '').trim().slice(0, 60) || '(스티커)' }] }); return; }
    if (t === 'HR') { flush(); out.push({ align: 'center', kind: 'hr', runs: [{ text: '⸻' }], ...(d && { deco: d }) }); return; }
    if (t === 'PRE') { flush(); const s = n.textContent ?? ''; if (s.trim()) out.push({ align: 'left', kind: 'code', runs: [{ text: s.slice(0, 4000) }] }); return; }
    if (t === 'TABLE') {
      const rows: string[][] = [], find = (x: N) => { for (const c of Array.from(x.childNodes)) { const k = c.nodeName.toUpperCase(); if (k === 'TR') rows.push(Array.from(c.childNodes).filter((y) => /^T[DH]$/i.test(y.nodeName)).map((y) => (y.textContent ?? '').replace(/\s+/g, ' ').trim())); else if (/^(TBODY|THEAD|TFOOT)$/.test(k)) find(c); } }; find(n);
      if (rows.some((r) => r.length > 1) && rows.some((r) => r.some(Boolean))) { flush(); out.push({ align: 'left', kind: 'table', rows, runs: [{ text: rows.map((r) => r.join(' | ')).join('\n') }] }); return; }
    }
    const now = marks(n, m); if (!BLOCK.has(t) && t !== 'TABLE') { kids.forEach((k) => walk(k, now)); return; }
    flush(); const old = [kind, align, deco] as const, a = (styleOf(n)['text-align'] ?? n.getAttribute?.('align') ?? (t === 'CENTER' ? 'center' : '')).toLowerCase();
    if (a === 'left' || a === 'right' || a === 'center' || a === 'justify') align = a; if (/^H\d$/.test(t)) kind = 'h'; else if (t === 'UL') kind = 'ul'; else if (t === 'OL') kind = 'ol'; else if (t === 'BLOCKQUOTE') { kind = 'quote'; deco = d || undefined; } else if (cls.includes('rich-math')) kind = 'math';
    kids.forEach((k) => walk(k, now)); flush(); [kind, align, deco] = old;
  };
  walk(root, {}); flush(); return { rich: readRich(out), dropped };
}
/** 따로 떨어진 문서로 풀어서 스크립트가 돌거나 그림을 받아 오지 않는다 */
export const htmlToRich = (html: string) => nodesToRich(new DOMParser().parseFromString(html.slice(0, 400_000), 'text/html').body);

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const runHtml = (r: Run) => {
  const css = [r.size && `font-size:${r.size}px`, r.color && `color:${r.color}`, r.highlight && `background-color:${r.highlight}`].filter(Boolean).join(';'), cls = [r.font && `pf-${r.font}`, r.fx && `rich-fx-${r.fx}`].filter(Boolean).join(' '); let t = esc(r.text).replace(/\n/g, '<br>');
  if (css || cls) t = `<span${cls ? ` class="${cls}"` : ''}${css ? ` style="${css}"` : ''}>${t}</span>`; for (const [on, tag] of [[r.bold, 'b'], [r.italic, 'i'], [r.underline, 'u'], [r.strike, 's'], [r.script, r.script]] as const) if (on) t = `<${tag}>${t}</${tag}>`;
  return r.link ? `<a href="${esc(r.link)}">${t}</a>` : t;
};
/** 카드처럼 HTML에 짝이 없는 것은 글로 나간다 */
export function richToHtml(ps: readonly Para[]): string {
  const out: string[] = []; let list = ''; const end = () => { if (list) out.push(`</${list}>`); list = ''; };
  for (const p of ps) {
    const at = p.align === 'left' ? '' : ` style="text-align:${p.align}"`, d = p.deco ? ` class="rich-d${p.deco}"` : '', t = p.runs.map(runHtml).join('');
    if (p.kind === 'ul' || p.kind === 'ol') { if (list !== p.kind) { end(); list = p.kind; out.push(`<${list}>`); } out.push(`<li${at}>${t}</li>`); continue; } end();
    out.push(p.kind === 'sticker' && p.emo ? `<figure data-set="${p.emo.set}" data-n="${p.emo.n}">${esc(richText([p]))}</figure>` : p.kind === 'video' ? `<iframe src="https://www.youtube-nocookie.com/embed/${p.yt}"></iframe>` : p.kind === 'photo' ? `<img src="${esc(p.photo ?? '')}" alt="${esc(richText([p]) === NO_CAP ? '' : richText([p]))}">` : p.kind === 'hr' ? `<hr${d}>` : p.kind === 'code' ? `<pre>${esc(richText([p]))}</pre>` : p.kind === 'math' ? `<p class="rich-math">${t}</p>`
      : p.kind === 'table' && p.rows ? `<table>\n${p.rows.map((r, i) => `<tr>${r.map((c) => `<${i ? 'td' : 'th'}>${esc(c)}</${i ? 'td' : 'th'}>`).join('')}</tr>`).join('\n')}\n</table>` : p.kind === 'quote' ? `<blockquote${d}${at}>${t}</blockquote>` : p.kind === 'h' ? `<h3${at}>${t}</h3>` : `<p${at}>${t}</p>`);
  }
  end(); return out.join('\n');
}
