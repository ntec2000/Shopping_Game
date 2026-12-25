/**
 * 사진 보여 주기 부품. 고르는 기준은 docs/사진_보여주기.md.
 * 라이트박스 openPics, 메이슨리 masonry, 비포애프터 compare, 핫스팟 spotView. 모두 누르거나 밀어서 쓰고, 마우스를 올려야 보이는 것은 없다.
 */
import './photo-show.css';
import { h, raw, set, tr } from './dom.ts';
import { zoomPage } from './zoom.ts';
import { bricks, slidePct } from './bricks.ts';

/** src는 주소이거나, 볼 때 받아 오는 함수 */
export interface Pic { src: string | (() => Promise<string>); alt?: string }
/** 라이트박스: 검은 바탕에 크게. 옆으로 밀어 넘기고, 두 손가락이나 두 번 누르기로 키우고, 아래로 내려 닫는다. 앞뒤 사진은 미리 받는다. thumbs는 화면의 작은 사진(이나 그 단추)들: 주면 보던 사진이 거기서 자라고 거기로 돌아간다 */
export function openPics(list: readonly Pic[], start = 0, label = '사진', thumbs?: ArrayLike<Element>) {
  if (!list.length) return;
  let at = Math.min(list.length - 1, Math.max(0, start)); const got = new Map<number, Promise<string>>(), many = list.length > 1;
  const load = (i: number) => { let p = got.get(i); if (!p) { const s = list[i]!.src; got.set(i, p = typeof s === 'string' ? Promise.resolve(s) : s()); p.catch(() => got.delete(i)); } return p; };
  const ahead = (i: number) => { if (list[i]) void load(i).then((s) => { new Image().src = s; }, () => {}); };
  const go = (n: number) => { if (list[at + n]) at += n; draw(); };
  const step = (n: 1 | -1, name: string, sign: string) => h('button', { type: 'button', class: 'zm-ic', 'aria-label': name, onclick: () => go(n) }, raw(sign)), prev = step(-1, '이전 사진', '‹'), next = step(1, '다음 사진', '›'), count = h('span', { role: 'status' });
  function draw() {
    const now = at, img = h('img', {}); img.alt = list[at]!.alt || tr(label);
    count.textContent = `${at + 1} / ${list.length}`; prev.disabled = !at; next.disabled = at === list.length - 1; page.show(img);
    load(at).then((s) => { img.src = s; }, () => { if (now === at) set(page.stage, h('p', { role: 'alert' }, '사진을 불러오지 못했어요')); }); ahead(at + 1); ahead(at - 1);
  }
  const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); }; if (many) document.addEventListener('keydown', keys);
  const page = zoomPage(label, many ? h('span', { class: 'zm-count' }, prev, count, next) : null, null, { from: () => { const t = thumbs?.[at]; return t instanceof HTMLImageElement ? t : t?.querySelector('img') ?? null; }, swipe: go, onClose: () => document.removeEventListener('keydown', keys) });
  draw(); page.come();
}

/** 메이슨리: 상자의 자식을 벽돌처럼 쌓는다. 읽는 순서는 그대로고, 사진이 오는 대로 제 높이를 찾는다 */
export function masonry<T extends HTMLElement>(box: T, min = 150, gap = 8): T {
  box.classList.add('msn'); let wide = 0, frame = 0;
  const lay = () => {
    wide = box.clientWidth; if (!wide) return; const kids = [...box.children] as HTMLElement[];
    const { at, height } = bricks(kids.map((k) => { const i = k instanceof HTMLImageElement ? k : k.querySelector('img'); return i?.naturalWidth ? i.naturalHeight / i.naturalWidth : 1; }), wide, Math.max(2, Math.floor((wide + gap) / (min + gap))), gap);
    kids.forEach((k, i) => { const b = at[i]!; k.style.left = `${b.x}px`; k.style.top = `${b.y}px`; k.style.width = `${b.w}px`; k.style.height = `${b.h}px`; }); box.style.height = `${height}px`;
  };
  box.addEventListener('load', () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(lay); }, true); // load는 위로 올라오지 않아 내려가는 길에 받는다
  new ResizeObserver(() => { if (box.clientWidth !== wide) lay(); }).observe(box); return box;
}

/** 비포애프터: 손잡이나 사진을 옆으로 밀어 견준다. 위아래로 미는 것은 화면 넘기기로 남긴다. 두 그림은 같은 크기로 겹친다 */
export function compare(before: HTMLElement, after: HTMLElement, label = '전후 비교') {
  const range = h('input', { type: 'range', min: 0, max: 100, value: 50, class: 'cmp__r', 'aria-label': label }), top = h('div', { class: 'cmp__a' }, before), bar = h('i', { class: 'cmp__bar', 'aria-hidden': 'true' });
  const el = h('div', { class: 'cmp' }, after, top, h('span', { class: 'cmp__t', 'aria-hidden': 'true' }, '전'), h('span', { class: 'cmp__t is-after', 'aria-hidden': 'true' }, '후'), bar, range);
  const put = (v: number) => { range.value = String(v); range.setAttribute('aria-valuetext', tr('전 사진 {0}%').replace('{0}', String(v))); top.style.clipPath = `inset(0 ${100 - v}% 0 0)`; bar.style.left = `${v}%`; };
  const to = (e: PointerEvent) => { const b = el.getBoundingClientRect(); put(slidePct(e.clientX, b.left, b.width)); }; let id = -1, x0 = 0, on = false;
  const stop = () => { id = -1; on = false; el.classList.remove('is-on'); };
  el.addEventListener('pointerdown', (e) => { if (id >= 0 || e.button) return; e.preventDefault(); id = e.pointerId; x0 = e.clientX; el.setPointerCapture(id); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId !== id || (!on && Math.abs(e.clientX - x0) < 4)) return; on = true; el.classList.add('is-on'); to(e); });
  el.addEventListener('pointerup', (e) => { if (e.pointerId === id) { stop(); to(e); } }); el.addEventListener('pointercancel', stop);
  range.addEventListener('input', () => put(Number(range.value))); put(50); return el;
}

/** 핫스팟: 사진 위 번호를 누르면 아래에 그 설명이 나온다. 자리는 사진의 백분율 */
export type Spot = [x: number, y: number, title: string, text: string];
export function spotView(img: HTMLElement, spots: readonly Spot[]) {
  let on = 0; const say = h('div', { class: 'spt__say', role: 'status' });
  const dots = spots.map(([x, y, title], i) => { const b = h('button', { type: 'button', class: 'spt__dot', onclick: () => { on = i; draw(); } }, h('span', { class: 'num' }, String(i + 1))); b.setAttribute('aria-label', `${i + 1}. ${title}`); b.style.left = `${x}%`; b.style.top = `${y}%`; return b; });
  const draw = () => { dots.forEach((b, i) => b.setAttribute('aria-pressed', String(i === on))); const s = spots[on]; set(say, s ? h('b', {}, raw(`${on + 1}. ${s[2]}`)) : null, s?.[3] ? h('p', {}, raw(s[3])) : null); }; draw();
  return h('div', { class: 'spt' }, h('div', { class: 'spt__pic' }, img, ...dots), spots.length ? say : null);
}
