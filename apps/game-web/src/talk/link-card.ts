/** 대화 속 첫 링크를 대표 그림·제목·설명 카드로. 우리 서버가 대신 읽어 와서 그 사이트에는 보는 사람이 드러나지 않는다. 비밀 대화의 주소는 서버로 보내지 않는다(부르는 쪽에서 뺀다) */
import './link-card.css';
import { h, raw } from '../ui/dom.ts';
import { appLink, checkLink } from './guard/link.ts';
import { guardLink } from './guard/link-ui.ts';
import { splitLinks } from './msg-view.ts';

export interface LinkCard { title: string; text: string; host: string; image: string | null }
const seen = new Map<string, Promise<LinkCard | null>>(); let off = false;

/** 카드로 보여 줄 주소. 수상한 주소와 이 앱 안의 주소는 글자 그대로 둔다 */
export function cardLink(body: string, here: string): { href: string; only: boolean } | null {
  const x = splitLinks(body), at = x.find((y) => y.href); if (!at?.href?.startsWith('https:') || appLink(at.href, here) || checkLink(at.href, at.text).level !== 'ok') return null;
  return { href: at.href, only: x.every((y) => y === at || !y.text.trim()) };
}
export function readCard(v: unknown): LinkCard | null {
  const c = v && typeof v === 'object' ? v as Record<string, unknown> : {}; if (typeof c.title !== 'string' || !c.title || typeof c.host !== 'string') return null;
  return { title: c.title, host: c.host, text: typeof c.text === 'string' && c.text !== c.title ? c.text : '', image: typeof c.image === 'string' && /^data:image\/(jpeg|png|webp|gif);base64,/.test(c.image) ? c.image : null };
}
async function load(href: string, token: string): Promise<LinkCard | null> {
  if (off) return null;
  const r = await fetch('/talk-api/link-card.php', { method: 'POST', redirect: 'error', cache: 'no-store', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ url: href }), signal: AbortSignal.timeout(25_000) }).catch(() => null);
  if (r?.status === 404) off = true; // 서버에 아직 없으면 더 묻지 않는다
  if (!r?.ok) { seen.delete(href); return null; }
  return readCard(((await r.json().catch(() => null)) as { card?: unknown } | null)?.card);
}
const view = (href: string, c: LinkCard) => h('a', { class: 'lkc', href, target: '_blank', rel: 'noopener noreferrer nofollow', onclick: (e: Event) => guardLink(e, href) },
  c.image ? h('img', { src: c.image, alt: '', decoding: 'async' }) : null, h('span', {}, h('b', {}, raw(c.title)), c.text ? h('span', {}, raw(c.text)) : null, h('small', {}, raw(c.host))));

const wait = new WeakMap<Element, () => void>();
const eye = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((l) => { for (const x of l) if (x.isIntersecting) { eye!.unobserve(x.target); wait.get(x.target)?.(); } }, { rootMargin: '300px' });
/** 글 상자가 화면 가까이 오면 카드를 붙인다. 글이 주소뿐이면 카드가 글 자리에 들어간다 */
export function addCard(p: HTMLElement, body: string, token: string) {
  const at = cardLink(body, location.href); if (!at || off || !eye) return;
  wait.set(p, () => {
    let job = seen.get(at.href); if (!job) { if (seen.size > 200) seen.clear(); seen.set(at.href, job = load(at.href, token)); }
    void job.then((c) => { if (!c || !p.isConnected) return; const card = view(at.href, c); if (at.only) p.replaceWith(card); else p.closest('.talk-line')?.after(card); });
  });
  eye.observe(p);
}
