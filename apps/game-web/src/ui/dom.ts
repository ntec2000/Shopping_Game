/** 작은 DOM 헬퍼. 사용자·서버 데이터는 항상 textContent로 넣는다 (innerHTML 금지). */
export type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | EventListener | undefined> & { class?: string };

/** 화면 글 번역. 톡에서 다른 언어를 고르면 바뀐다(talk/i18n). 사람이 쓴 글은 raw()로 넣어 그대로 둔다 */
export let tr = (s: string) => s;
export const setTr = (f: (s: string) => string) => { tr = f; };
/** 언어를 불러오기 전에 만들어 둔 화면을 다시 번역한다 */
export function retr(root: Node) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n: Node | null = root; n; n = w.nextNode()) {
    if (n.nodeType === 3) { const to = tr(n.nodeValue ?? ''); if (to !== n.nodeValue) n.nodeValue = to; }
    else if (n instanceof Element) for (const a of SPOKEN) { const v = n.getAttribute(a); if (v) n.setAttribute(a, tr(v)); }
  }
}
export const raw = (s: string) => document.createTextNode(s);
export const locale = () => (typeof document !== 'undefined' && document.documentElement.lang) || 'ko-KR';
const SPOKEN = new Set(['aria-label', 'placeholder', 'title', 'alt']);

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) { if (typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener); continue; } // 문자열 on* 속성 금지
    if (k === 'style') { el.style.cssText = String(v); continue; } // CSP(style-src 'self'): 속성 대신 CSSOM으로
    if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, SPOKEN.has(k) ? tr(String(v)) : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(typeof c === 'object' ? c : tr(String(c)));
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, string | number> = {}, ...children: SVGElement[]): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

const won = new Intl.NumberFormat('ko-KR');
export const fmtWon = (v: bigint | number | string) => `${won.format(typeof v === 'string' ? BigInt(v) : v)}원`;
export const fmtNum = (v: number) => won.format(v);
export const fmtPoint = (v: number) => `${won.format(v)}P`;

export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60), r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let toastTimer = 0;
/** 아직 켜지지 않은 기능을 눌렀을 때: 막지 않고 한 가지 안내로 알린다 */
export const updating = () => toast('업데이트 중이에요. 곧 쓸 수 있어요.');
/** 지금 일하는 단추(가장 늦게 누른 것이 맨 뒤). 그동안 나온 안내가 '…했어요'면 체크, 오류면 흔들림으로 단추도 같이 답한다 */
const working: HTMLButtonElement[] = [];
/** 끝났다는 안내인지. '이미 있어요', '없어요' 같은 안내에는 체크를 붙이지 않는다 */
export const saidDone = (s: string) => /[했됐렸졌꿨았었겼냈갔왔놨췄뺐쳤켰났랐웠줬껐눴뒀](어요|습니다)|완료/.test(s) && !/이미|아직|없|못|않|먼저/.test(s);
export function toast(message: string, tone: 'ok' | 'err' = 'ok') {
  const b = working.at(-1); if (b) b.dataset.say = tone === 'err' ? 'fail' : saidDone(message) ? 'done' : '';
  let el = document.getElementById('toast');
  if (!el) {
    el = h('div', { id: 'toast', role: 'status' });
    document.body.append(el);
  }
  el.textContent = tr(message);
  el.className = 'toast'; void el.offsetWidth; // 처음 뜰 때도 올라오고, 이어서 뜨면 체크를 다시 그린다
  el.className = `toast toast--${tone}${tone === 'ok' && saidDone(message) ? ' toast--done' : ''} is-on`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('is-on'), 2600);
}

/** 단추에 결과를 잠깐 보여 준다. 모양은 alive.css의 [data-st] */
export function answer(btn: HTMLElement, st: string) {
  btn.dataset.st = st; setTimeout(() => { if (btn.dataset.st === st) delete btn.dataset.st; }, 900);
}
/** 일하는 동안 단추를 잠그고(두 번 눌리지 않게) 빙글 표시, 끝나면 체크나 흔들림. 체크가 보이는 동안 누른 것도 한 번으로 친다 */
export async function withBusy(btn: HTMLButtonElement, fn: () => Promise<void>) {
  if (btn.disabled || btn.dataset.st === 'done') return;
  btn.disabled = true; btn.dataset.st = 'busy'; btn.dataset.say = '';
  btn.setAttribute('aria-busy', 'true'); working.push(btn);
  try { await fn(); } catch (e) { btn.dataset.say = 'fail'; throw e; } finally {
    working.splice(working.indexOf(btn), 1); btn.disabled = false; btn.removeAttribute('aria-busy');
    const { say } = btn.dataset; delete btn.dataset.say; delete btn.dataset.st; if (say) answer(btn, say);
  }
}

/** null/false를 건너뛰고 자식을 교체한다. */
export function set(el: Element, ...children: Child[]) {
  el.replaceChildren(...children.filter((c): c is Node | string | number => c !== null && c !== undefined && c !== false).map((c) => (typeof c === 'object' ? c : tr(String(c)))));
}
/** 단추 묶음: 두 개씩 한 줄, 홀수면 첫 단추가 한 줄을 다 쓴다. 모양은 design.css의 '단추 배치' */
export const acts = (...b: Parameters<typeof h>[2][]) => h('div', { class: 'k-acts' }, ...b);
