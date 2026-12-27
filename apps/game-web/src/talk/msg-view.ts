/** 대화방에서 메시지를 보여 주는 작은 부품: 누를 수 있는 링크, 동영상·음성 재생, 배경과 글자 크기 */
import { h, raw } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { guardLink } from './guard/link-ui.ts';

/** 톡 글 꾸미기(가벼운 판): 글 전체를 굵게·크게·색으로. 받은 값은 정해진 것만 쓴다 */
export const TALK_LOOK = 'com.kkakkabatalk.look';
export const TALK_COLORS = ['#e11d48', '#2563eb', '#16a34a', '#9333ea', '#ea580c'] as const;
export interface TalkLook { b?: true; size?: 'lg' | 'xl'; color?: string }
export function readTalkLook(v: unknown): TalkLook {
  const x = v && typeof v === 'object' ? v as Record<string, unknown> : {};
  return { ...(x.b === true && { b: true as const }), ...((x.size === 'lg' || x.size === 'xl') && { size: x.size }), ...(typeof x.color === 'string' && (TALK_COLORS as readonly string[]).includes(x.color) && { color: x.color }) };
}
export const talkStyle = (l: TalkLook) => [l.b ? 'font-weight:700' : '', l.size ? `font-size:${l.size === 'lg' ? 1.25 : 1.6}em` : '', l.color ? `color:${l.color}` : ''].filter(Boolean).join(';') || undefined;

/** 글을 [글, 링크, 글…]로 나눈다. http·https만 링크로 본다 */
export function splitLinks(body: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = []; let at = 0;
  for (const m of body.matchAll(/\bhttps?:\/\/[^\s<>"']+/gi)) {
    let s = m[0].replace(/[.,!?;:…]+$/, '');
    while (s.endsWith(')') && s.split(')').length > s.split('(').length) s = s.slice(0, -1); // "(주소)"의 닫는 괄호
    let href: string; try { href = new URL(s).href; } catch { continue; }
    if (m.index > at) out.push({ text: body.slice(at, m.index) });
    out.push({ text: s, href }); at = m.index + s.length;
  }
  if (at < body.length) out.push({ text: body.slice(at) });
  return out;
}
export const bodyNodes = (body: string): Node[] => splitLinks(body).map((x) => x.href
  ? h('a', { href: x.href, target: '_blank', rel: 'noopener noreferrer nofollow', onclick: (e: Event) => guardLink(e, x.href!, x.text) }, raw(x.text)) : raw(x.text));

const PLAY = { video: /^video\/(mp4|webm|quicktime|ogg)$/, audio: /^audio\/(mpeg|mp4|aac|ogg|webm|wav|x-wav|x-m4a)$/ };
/** 보낼 파일의 종류. 브라우저가 재생할 수 있는 형식만 동영상·음성으로 보낸다 */
export const mediaKind = (mime: string): 'video' | 'audio' | null => { const m = mime.split(';')[0]!.trim().toLowerCase(); return PLAY.video.test(m) ? 'video' : PLAY.audio.test(m) ? 'audio' : null; };
/** 받은 파일을 재생기로. 형식이 다르면 null (내려받기로 보여 준다) */
export function player(kind: 'video' | 'audio', blob: Blob, name: string): HTMLMediaElement | null {
  if (mediaKind(blob.type) !== kind) return null;
  return h(kind, { class: 'talk-media', src: URL.createObjectURL(blob), controls: true, playsinline: true, preload: 'metadata', 'aria-label': name });
}

/** 이 사람이 마지막으로 읽은 뒤 처음 온 남의 글. 읽은 기록이 없으면 표시하지 않는다 */
export const firstUnread = (msgs: readonly { id: string; sender: string; ts: number; read: number /** 그 방에서 읽은 시각 */ }[], me: string): string =>
  msgs.find((m) => m.read > 0 && m.ts > m.read && m.sender !== me)?.id ?? '';

/* ── 배경·글자 크기 (이 기기에만 저장) ── */
const LOOK = 'kkb-talk-look';
const BG: [string, string][] = [['', '기본'], ['sky', '하늘'], ['mint', '민트'], ['sunset', '노을'], ['violet', '보라'], ['sand', '모래']];
const SIZE: [string, string][] = [['', '보통'], ['lg', '크게'], ['xl', '아주 크게']];
function readLook(): { bg: string; size: string } {
  let v: { bg?: unknown; size?: unknown } = {}; try { v = JSON.parse(localStorage.getItem(LOOK) ?? '{}') ?? {}; } catch { /* 저장소를 쓸 수 없는 환경 */ }
  return { bg: BG.find(([k]) => k === v.bg)?.[0] ?? '', size: SIZE.find(([k]) => k === v.size)?.[0] ?? '' };
}
export function applyLook(el: HTMLElement) { const v = readLook(); el.dataset.bg = v.bg; el.dataset.size = v.size; }
export function openLook(el: HTMLElement) {
  const row = (key: 'bg' | 'size', list: [string, string][]) => h('div', { class: 'talk-looks', role: 'group' }, ...list.map(([v, name]) => {
    const b = h('button', { class: 'talk-look', type: 'button', [key === 'bg' ? 'data-bg' : 'data-size']: v, 'aria-pressed': String(readLook()[key] === v) }, name);
    b.addEventListener('click', () => {
      try { localStorage.setItem(LOOK, JSON.stringify({ ...readLook(), [key]: v })); } catch { /* 저장은 안 돼도 지금 화면에는 적용 */ }
      applyLook(el); el.dataset[key] = v; for (const x of b.parentElement!.children) x.setAttribute('aria-pressed', String(x === b));
    });
    return b;
  }));
  openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '배경과 글자 크기'), h('p', { class: 'muted' }, '이 기기의 모든 대화방에 적용돼요.'), h('b', {}, '배경'), row('bg', BG), h('b', {}, '글자 크기'), row('size', SIZE)), { label: '배경과 글자 크기' });
}
