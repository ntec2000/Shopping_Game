/** 상세 페이지 블록을 화면으로. 편집기의 미리 보기와 손님 화면이 같은 것을 쓴다 */
import { h, raw, tr } from '../ui/dom.ts';
import { TALK } from '../talk/flag.ts';
import { blank, GO, goHref, type Block } from './blocks.ts';
import { renderRich } from '../ui/rich.ts';
import { compare, masonry, openPics, spotView } from '../ui/photo-show.ts';
import { guardLink } from '../talk/guard/link-ui.ts';

export const photoSrc = (s: string) => s.startsWith('data:') ? s : `./${s}`;
const img = (s: string, alt: string) => s ? h('img', { src: photoSrc(s), alt, loading: 'lazy', decoding: 'async' }) : null;
/** 누르면 라이트박스로 크게 보는 사진들 */
const openers = (list: readonly string[], alt = '') => list.map((s, i) => h('button', { type: 'button', class: 'pb-open', 'aria-label': tr('{0}번째 사진 크게 보기').replace('{0}', String(i + 1)), onclick: (e: Event) => openPics(list.map((x) => ({ src: photoSrc(x), alt })), i, '사진', (e.currentTarget as Element).parentElement!.children) }, img(s, alt)));
export function blockView(b: Block, act: (a: 'cart' | 'ask' | 'shop' | 'coupon') => void): HTMLElement {
  switch (b.t) {
    case 'head': return h('h3', { class: `pb-${b.align}` }, raw(b.text));
    case 'text': return h('p', { class: `pb-text pb-${b.align} pb-${b.size}${b.bold ? ' pb-bold' : ''}` }, raw(b.text));
    case 'photo': return h('figure', {}, ...(b.src ? openers([b.src], b.alt) : []), b.cap ? h('figcaption', {}, raw(b.cap)) : null);
    case 'gallery': return masonry(h('div', { class: 'pb-gal' }, ...openers(b.src)), 140);
    case 'compare': return h('figure', {}, b.src.length > 1 ? compare(img(b.src[0]!, '전 사진')!, img(b.src[1]!, '후 사진')!) : img(b.src[0] ?? '', ''), b.cap ? h('figcaption', {}, raw(b.cap)) : null);
    case 'spots': return spotView(img(b.src, b.alt) ?? h('p', {}), b.src ? b.spots.filter((x) => x[2].trim()) : []);
    case 'side': return h('div', { class: `pb-side${b.flip ? ' is-flip' : ''}` }, img(b.src, b.title), h('div', {}, h('h4', {}, raw(b.title)), h('p', {}, raw(b.text))));
    case 'list': case 'steps': return h(b.t === 'list' ? 'ul' : 'ol', { class: `pb-${b.t}` }, ...b.items.filter((x) => x.trim()).map((x) => h('li', {}, raw(x))));
    case 'table': return h('table', { class: 'pb-table' }, h('tbody', {}, ...b.rows.filter(([a, c]) => a || c).map(([a, c]) => h('tr', {}, h('th', { scope: 'row' }, raw(a)), h('td', {}, raw(c))))));
    case 'box': return h('p', { class: `pb-box pb-box--${b.tone}` }, raw(b.text));
    case 'quote': return h('blockquote', {}, h('p', {}, raw(b.text)), b.by ? h('cite', {}, raw(b.by)) : null);
    case 'faq': return h('div', { class: 'pb-faq' }, ...b.items.filter(([q]) => q.trim()).map(([q, a]) => h('details', {}, h('summary', {}, raw(q)), h('p', {}, raw(a)))));
    case 'video': return h('a', { class: 'pb-video', href: b.url, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' }, h('span', { 'aria-hidden': 'true' }, '▶'), h('span', {}, b.title ? raw(b.title) : '영상 보기', h('small', {}, raw(b.url ? new URL(b.url).hostname : ''))));
    case 'button': return h('button', { type: 'button', class: 'btn btn--block', onclick: () => act(b.act) }, raw(b.label));
    case 'go': { const [name, icon] = GO[b.to], out = b.to === 'club' && !TALK; return h('a', { class: 'pb-go', href: (out ? 'https://kkakkabatalk.com/' : '') + goHref(b), ...(out ? { target: '_blank', rel: 'noopener' } : {}) }, h('span', { 'aria-hidden': 'true' }, icon), h('span', {}, h('b', {}, b.title ? raw(b.title) : name), b.text ? h('small', {}, raw(b.text)) : null)); }
    case 'line': return h('hr');
    case 'rich': return renderRich(b.paragraphs, guardLink);
    case 'discount': return h('p', { class: 'pb-discount' }, h('b', { 'aria-hidden': 'true' }, '%'), raw(b.text));
    case 'gap': return h('div', { class: `pb-gap pb-gap--${b.h}`, 'aria-hidden': 'true' });
  }
}
export const pageView = (page: readonly Block[], act: Parameters<typeof blockView>[1]) => h('div', { class: 'pb' }, ...page.filter((b) => !blank(b)).map((b) => blockView(b, act)));
