/**
 * 살아 있는 단추 부품 한 벌. 모양은 alive.css, 로딩과 체크는 dom.ts의 withBusy.
 * 화면마다 새로 만들지 말고 여기 것을 쓴다: slideBtn(주문), holdBtn(되돌릴 수 없는 것), undo(지운 뒤), playIcon(재생), celebrate(마지막 완료)
 */
import { h, prefersReducedMotion, svg, toast, tr, withBusy } from './dom.ts';

const HOLD_MS = 1000, UNDO_MS = 5000;
const easy = () => document.documentElement.classList.contains('big-ui');
/** 손가락으로 누른 것이 아닌 누름(키보드, 화면 읽기 프로그램)은 밀거나 꾹 누를 수 없으니 바로 실행한다 */
function byHand(b: HTMLElement) {
  let at = -1e9; b.addEventListener('pointerdown', () => { at = performance.now(); });
  return (e: MouseEvent) => e.detail > 0 && performance.now() - at < 5000;
}

/** 밀어서 확정. 끝까지(85%) 밀어야 실행한다. 쉬운 화면에서는 보통 단추 */
export function slideBtn(label: string, run: () => Promise<unknown>, more: { disabled?: boolean; what?: string } = {}): HTMLButtonElement {
  const fire = () => void withBusy(b, async () => { await run(); }).finally(() => { if (!b.dataset.st) back(); else setTimeout(back, 900); });
  const b = h('button', { type: 'button', class: easy() ? 'btn btn--block btn--lg' : 'btn slide', disabled: more.disabled });
  const move = (x: number, max: number) => { b.style.setProperty('--x', `${x}px`); b.style.setProperty('--k', String(max ? Math.min(1, x / max * 1.4) : 0)); }, back = () => move(0, 0);
  if (easy()) { b.append(tr(label)); b.onclick = fire; return b; }
  const knob = h('span', { class: 'slide__knob', 'aria-hidden': 'true' }, arrow());
  b.append(h('span', { class: 'slide__bar', 'aria-hidden': 'true' }), knob, h('span', { class: 'slide__t' }, label));
  if (more.what) b.setAttribute('aria-label', tr(more.what));
  let from = 0, x = 0, max = 0, on = false; const hand = byHand(b);
  const end = (ok: boolean) => { if (!on) return; on = false; b.classList.remove('is-drag'); if (ok && x > max * .85) { move(max, max); navigator.vibrate?.(20); fire(); } else back(); };
  knob.addEventListener('pointerdown', (e) => { if (b.disabled || b.dataset.st) return; on = true; x = 0; from = e.clientX; max = b.clientWidth - 60; knob.setPointerCapture(e.pointerId); b.classList.add('is-drag'); });
  knob.addEventListener('pointermove', (e) => { if (on) { x = Math.max(0, Math.min(max, e.clientX - from)); move(x, max); } });
  knob.addEventListener('pointerup', () => end(true)); knob.addEventListener('pointercancel', () => end(false));
  b.onclick = (e) => { if (!hand(e)) { fire(); return; } if (x > 8 || b.dataset.st) { x = 0; return; } b.classList.remove('is-hint'); void b.offsetWidth; b.classList.add('is-hint'); };
  return b;
}
const arrow = () => svg('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg('path', { d: 'M5 12h14M13 6l6 6-6 6' }));

/** 꾹 눌러 확정. 1초를 채워야 실행하고, 중간에 떼면 취소 */
export function holdBtn(label: string, run: () => Promise<unknown>, cls = 'btn--block'): HTMLButtonElement {
  const b = h('button', { type: 'button', class: `btn hold ${cls}` }, label), hand = byHand(b); let t = 0, done = false;
  const fire = () => { stop(); done = true; navigator.vibrate?.(30); void withBusy(b, async () => { await run(); }); };
  const stop = () => { clearTimeout(t); t = 0; b.classList.remove('is-on'); };
  b.addEventListener('pointerdown', (e) => { if (b.disabled || b.dataset.st || e.button) return; done = false; b.classList.add('is-on'); t = window.setTimeout(fire, HOLD_MS); });
  for (const k of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(k, stop);
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  b.onclick = (e) => { if (done) { done = false; return; } if (hand(e)) toast('1초 동안 꾹 눌러 주세요.', 'err'); else fire(); };
  return b;
}

/** 복사 단추: 복사되면 그 자리에서 체크로 바뀐다. 안 되면 까닭(no)을 알려 준다 */
export function copyBtn(label: string, text: () => string, cls: string, yes = '복사했어요.', no = '복사하지 못했어요.'): HTMLButtonElement {
  const b = h('button', { type: 'button', class: `btn ${cls}` }, label);
  b.onclick = () => { const t = text(); if (t) void withBusy(b, async () => { try { await navigator.clipboard.writeText(t); toast(yes); } catch { toast(no, 'err'); } }); };
  return b;
}
/** 대화 보내기 단추: 보내지면 0.6초 동안 체크. 단추를 잠그지 않으니 바로 다음 글을 써도 된다 */
export function sent(b: HTMLElement) { b.classList.remove('is-sent'); void b.offsetWidth; b.classList.add('is-sent'); setTimeout(() => b.classList.remove('is-sent'), 600); }

/** 지운 뒤 5초 동안 되돌리기. '정말 지울까요?' 창 대신 쓴다 */
export function undo(message: string, back: () => unknown) {
  document.querySelector('.undo')?.remove();
  let left = UNDO_MS, from = Date.now(), t = 0; const close = () => { clearTimeout(t); box.remove(); };
  const go = h('button', { type: 'button', onclick: () => { close(); void Promise.resolve().then(back).then(() => toast('되돌렸어요.'), () => toast('되돌리지 못했어요. 다시 해 주세요.', 'err')); } }, '되돌리기');
  const box = h('div', { class: 'undo', role: 'status' }, h('span', {}, message), go);
  const run = () => { from = Date.now(); clearTimeout(t); t = window.setTimeout(close, left); }, wait = () => { clearTimeout(t); left -= Date.now() - from; };
  box.addEventListener('pointerenter', wait); box.addEventListener('pointerleave', run); box.addEventListener('focusin', wait); box.addEventListener('focusout', run);
  document.body.append(box); run();
}

const seen = new Map<string, boolean>();
/** 재생 ↔ 멈춤 그림. key를 주면 화면을 다시 그려도 앞 모양에서 이어서 바뀐다 */
export function playIcon(on: boolean, key = ''): HTMLElement {
  const el = h('span', { class: 'morph', 'aria-hidden': 'true' }, h('span'), h('span')), was = key ? seen.get(key) ?? on : on; if (key) seen.set(key, on);
  el.classList.toggle('is-on', was); if (was !== on) requestAnimationFrame(() => requestAnimationFrame(() => el.classList.toggle('is-on', on)));
  return el;
}

function pieces(at: DOMRect, n: number, far: number, ms: number, paper: boolean) {
  const box = h('span', { class: paper ? 'fx fx--paper' : 'fx', 'aria-hidden': 'true' }, ...Array.from({ length: n }, () => h('i')));
  box.style.left = `${at.left + at.width / 2}px`; box.style.top = `${at.top + at.height / 2}px`; document.body.append(box);
  [...box.children].forEach((p, i) => {
    const a = Math.PI * 2 * i / n + Math.random() * .4, d = far * (.6 + Math.random() * .4), x = Math.cos(a) * d * (paper ? 1.7 : 1), y = Math.sin(a) * d - (paper ? 30 : 0), r = paper ? Math.random() * 540 - 270 : 0;
    p.animate([{ transform: 'scale(.4)', opacity: 1 }, { transform: `translate(${x}px, ${y}px) rotate(${r}deg)`, opacity: 1, offset: .6 }, { transform: `translate(${x}px, ${y + (paper ? 34 : 0)}px) rotate(${r * 1.3}deg) scale(.6)`, opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
  });
  setTimeout(() => box.remove(), ms);
}
/** 흐름의 마지막 완료에서 한 번만. 단추 둘레에서 1.1초 */
export function celebrate(from: Element) { if (!prefersReducedMotion() && !easy()) pieces(from.getBoundingClientRect(), 18, 64, 1100, true); }

/** 하트 단추: 켜질 때만 두 번 통통 튀고 작은 알갱이가 터진다 */
const HEART = '.ml-like, .ml-heart, .mk-like, .fav, .cm-heart, .is-heart, .mu-like, .bd__watch, .emo-star';
/** 누른 상품 사진이 자라나 상품 화면의 큰 사진이 된다 */
const GROW = 'a[href^="#/mall/i/"]', INTO = '.ml-photos img';
function heart(b: HTMLElement) {
  if (b.getAttribute('aria-pressed') === 'true') return;
  const at = b.getBoundingClientRect(), spot = () => document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2)?.closest<HTMLElement>(HEART);
  let left = 20; const look = () => { // 서버 답을 받은 뒤 다시 그리는 하트도 있어 2초까지 켜지기를 기다린다
    const now = b.isConnected ? b : spot(); if (now?.getAttribute('aria-pressed') !== 'true') { if (left-- > 0) setTimeout(look, 100); return; }
    navigator.vibrate?.(10); if (prefersReducedMotion() || easy()) return;
    const pic = now.querySelector('svg') ?? now;
    pic.animate([{ scale: 1 }, { scale: 1.4, offset: .25 }, { scale: .88, offset: .5 }, { scale: 1.16, offset: .75 }, { scale: 1 }], { duration: 400, easing: 'ease-out' }); pieces(now.getBoundingClientRect(), 8, 30, 400, false);
  }; setTimeout(look, 0);
}
function grow(img: HTMLImageElement) {
  const at = img.getBoundingClientRect(); if (!at.width || !img.complete || !img.naturalWidth) return;
  const main = img.closest<HTMLElement>('.main')?.getBoundingClientRect(), wide = Math.min(innerWidth, main?.width ?? innerWidth), left = main?.left ?? 0;
  const pic = h('img', { class: 'grow', src: img.currentSrc || img.src, alt: '' }), head = document.querySelector('.topbar')?.getBoundingClientRect().height ?? 56;
  pic.style.width = pic.style.height = `${wide}px`; document.body.append(pic);
  const move = pic.animate([{ transform: `translate(${at.left}px, ${at.top}px) scale(${at.width / wide}, ${at.height / wide})`, borderRadius: '16px' }, { transform: `translate(${left}px, ${head}px) scale(1)`, borderRadius: '0' }], { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
  const began = performance.now(), off = () => void pic.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150 }).finished.then(() => pic.remove(), () => pic.remove());
  const wait = () => { const to = document.querySelector<HTMLImageElement>(INTO); if (to?.complete && to.naturalWidth || performance.now() - began > 1200) off(); else requestAnimationFrame(wait); };
  move.onfinish = wait;
}
/** 탭 표시가 누른 탭으로 미끄러진다. [탭, 지금 탭에서 ::before로 표시를 그리는 곳] */
const TABS = [['.tabbar a', ' .tab__i'], ['.talk-start--top a', ''], ['.tabpills :is(a, button)', '']] as const;
const calm = () => prefersReducedMotion() || easy(), GLIDE = 'cubic-bezier(.22,1,.36,1)';
let quit = () => {};
function slideMark(tab: Element, [sel, at]: typeof TABS[number]) {
  const now = () => document.querySelector(`${sel}[aria-current=page]${at}`), key = (x: Element) => x.closest('a')?.getAttribute('href') ?? x.textContent, was = now(); quit();
  if (!was || tab.contains(was)) return;
  const style = getComputedStyle(was, '::before'), a = was.getBoundingClientRect(), m = new DOMMatrix(style.transform), old = key(was); if (!a.width || style.content === 'none') return;
  // 화면을 다 불러온 뒤에야 새 탭이 켜지므로 2초까지 기다린다. 미끄러지는 중에 또 누르면 지금 자리에서 이어 간다
  const mo = new MutationObserver(() => {
    const to = now(); if (!to || key(to) === old) return; quit(); const b = to.getBoundingClientRect(); if (!b.width) return;
    to.animate([{ transformOrigin: '0 0', transform: `translate(${a.left + m.e - b.left}px, ${a.top + m.f - b.top}px) scaleX(${a.width * m.a / b.width})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 260, easing: GLIDE, pseudoElement: '::before' });
  }), t = setTimeout(() => quit(), 2000);
  quit = () => { mo.disconnect(); clearTimeout(t); quit = () => {}; };
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current'] });
}
/** 새 메시지가 왔을 때만 안 읽은 수가 한 번 커졌다 돌아온다: 아래 메뉴의 톡, 톡 목록의 그 방 */
function ding(href: string) {
  if (!calm()) for (const n of document.querySelectorAll(`.tabbar .tab__n, .talk-row[href="${CSS.escape(href)}"] .k-n`)) n.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)', offset: .35 }, { transform: 'scale(1)' }], { duration: 320, easing: GLIDE });
  // 홈에 있으면 알림함의 종도 한 번 흔들린다
  if (!calm()) document.querySelector('.tabhead .icon-btn[href="#/inbox"] svg')?.animate([0, 14, -11, 7, -3, 0].map((r) => ({ transformOrigin: '50% 12%', transform: `rotate(${r}deg)` })), { duration: 400, easing: 'ease-out' });
}
/** 담기 단추: 담긴 순간 가방이 한 번 살짝 뛴다 */
export function hop(b: Element) { if (!calm()) b.querySelector('svg')?.animate([{ transform: 'none' }, { transform: 'translateY(-5px) rotate(-8deg)', offset: .35 }, { transform: 'translateY(1px)', offset: .75 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }); }
/** 방금 그린 것이 한 번 커졌다 돌아온다 */
export function pop(b: Element) { if (!calm()) requestAnimationFrame(() => b.animate([{ transform: 'scale(.8)' }, { transform: 'scale(1.18)', offset: .45 }, { transform: 'none' }], { duration: 300, easing: GLIDE })); }
/** 수량: 바뀐 숫자가 늘면 아래에서, 줄면 위에서 들어온다 */
export function roll(n: Element, up: boolean) { if (!calm()) n.animate([{ transform: `translateY(${up ? 10 : -10}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: GLIDE }); }
/** 줄을 왼쪽으로 밀어 지우기. 손가락으로만 되고, 같은 일을 하는 단추를 꼭 함께 둔다. 지운 뒤에는 undo */
export function swipeAway(row: HTMLElement, gone: () => void) {
  let id = -1, x0 = 0, y0 = 0, at = 0, dx = 0, on = false; const put = () => { row.style.transform = dx ? `translateX(${dx}px)` : ''; row.style.opacity = String(1 + Math.min(0, dx) / 300); };
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return; id = -1; if (!on) return; const from = dx, out = e.type === 'pointerup' && (dx < -96 || dx < -30 && -dx / (e.timeStamp - at) > .5);
    row.addEventListener('click', (c) => { c.preventDefault(); c.stopPropagation(); }, { capture: true, once: true, signal: AbortSignal.timeout(300) }); // 밀다가 상품이 열리지 않게
    dx = 0; if (!out) { put(); if (!calm()) row.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], { duration: 200, easing: GLIDE }); return; }
    if (calm()) gone(); else row.animate([{ transform: `translateX(${from}px)`, opacity: .6 }, { transform: 'translateX(-100%)', opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' }).onfinish = gone;
  };
  row.classList.add('swipe'); row.addEventListener('pointerdown', (e) => { if (id >= 0 || e.pointerType !== 'touch') return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; at = e.timeStamp; on = false; dx = 0; });
  row.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return; const x = e.clientX - x0; if (!on) { if (Math.abs(x) < 10 || Math.abs(x) < Math.abs(e.clientY - y0)) return; on = true; row.setPointerCapture(id); }
    dx = Math.min(0, x); put();
  });
  row.addEventListener('pointerup', end); row.addEventListener('pointercancel', end);
}
let came = false;
/** 목록의 첫 칸들이 차례로 나타난다(스태거드). 앱을 연 뒤 한 번만, 화면에 보이는 여섯 칸까지, 0.04초 간격 */
export function arrive(list: Element) {
  if (came || calm()) return;
  const run = () => { if (came || !list.isConnected) return; came = true;
    [...list.children].slice(0, 6).forEach((x, i) => x.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: i * 40, easing: GLIDE, fill: 'backwards' })); };
  requestAnimationFrame(() => { // 이미 보이면 그리기 전에 바로, 아래에 있으면 거의 다 내려왔을 때
    const near = list.getBoundingClientRect().top - innerHeight; if (near < 0) { run(); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); run(); } }, { rootMargin: '0px 0px 40px' }); io.observe(list);
  });
}
let started = false;
/** 앱을 열 때 한 번: 하트, 사진 자라기, + 단추를 문서 전체에서 듣는다 */
export function startAlive() {
  if (started) return; started = true;
  document.addEventListener('click', (e) => {
    const t = e.target as Element, kind = e.detail && !e.ctrlKey && !e.metaKey && !calm() ? TABS.find(([sel]) => t.closest?.(sel)) : undefined; if (kind) slideMark(t.closest(kind[0])!, kind); // 키보드로 옮길 때는 바로 바뀐다
    const b = t.closest?.<HTMLElement>(HEART); if (b) { heart(b); return; }
    const a = t.closest?.(GROW), img = a?.querySelector('img'); if (img && !e.ctrlKey && !e.metaKey && !prefersReducedMotion() && !easy()) grow(img);
  }, true);
  addEventListener('kkb-ding', (e) => requestAnimationFrame(() => requestAnimationFrame(() => ding((e as CustomEvent<string>).detail)))); // 안 읽은 수를 다시 그린 뒤에
  let plus: Element | null = null; // 더하기로 연 창이 닫히면 X를 +로 돌린다
  document.addEventListener('click', (e) => { plus = (e.target as Element).closest?.('.talk-pic') ?? plus; });
  document.addEventListener('kkb-modal', (e) => { if ((e as CustomEvent).detail === 'open') plus?.setAttribute('aria-expanded', 'true'); else { plus?.setAttribute('aria-expanded', 'false'); plus = null; } });
}
