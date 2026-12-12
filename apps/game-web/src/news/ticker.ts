/**
 * 한 줄 뉴스 티커 (의존성 없음). 리워드 앱과 다른 페이지 삽입용(news-ticker.js)이 같은 코드를 쓴다.
 * - 그림자 DOM + 생성형 스타일시트(adoptedStyleSheets): 바깥 페이지 CSS와 섞이지 않고, CSP style-src 'self'에서도 동작.
 * - 글자는 textContent로만 넣는다 (innerHTML 없음). 링크는 https·앱 경로(#/)만.
 * - 움직이는 내용이라 일시정지 버튼을 둔다 (WCAG 2.2.2). 마우스를 올리거나 포커스가 들어와도 멈춘다.
 * - "움직임 줄이기" 설정이면 흐르지 않고 5초마다 한 건씩 바꿔 보여 준다.
 * - 꺼져 있거나 기사가 없으면 아무것도 보이지 않는다(자리도 차지하지 않음).
 */
export interface NewsItem { title: string; href?: string | null; source: string; urgent: boolean; at?: string | null }
export interface NewsItem2 extends NewsItem { cat?: string }
export interface NewsFeed { on: boolean; speed?: 'slow' | 'normal' | 'fast'; cats?: { id: string; name: string }[]; items: NewsItem2[] }
export interface TickerOptions {
  /** 뉴스를 가져오는 함수 (앱: api.news, 삽입용: fetch) */
  load: (cat?: string) => Promise<NewsFeed>;
  /** 처음 고를 분야 (general·economy·entertainment·sports·life·urgent). 없으면 전체 */
  cat?: string;
  /** 분야 탭 보이기 (전체·긴급 + 연결된 분야) */
  tabs?: boolean;
  /** 다시 가져오는 간격 (기본 5분) */
  refreshMs?: number;
  /** 왼쪽 이름표 (기본 '뉴스') */
  label?: string;
}

const PX_PER_SEC = { slow: 45, normal: 70, fast: 100 } as const;

const CSS = `
:host { display: block; contain: content; }
:host([hidden]) { display: none; }
.bar[hidden] { display: none; }
.bar { display: flex; align-items: center; gap: 0; height: var(--kg-news-h, 36px); border-radius: var(--kg-news-radius, 12px); overflow: hidden;
  background: var(--kg-news-bg, #160e38); color: var(--kg-news-fg, #f4f1ff); border: 1px solid var(--kg-news-line, #2e2558);
  font: 600 13px/1 var(--kg-news-font, 'Pretendard Variable', 'Pretendard', system-ui, sans-serif); }
.tag { flex: none; display: flex; align-items: center; gap: 6px; height: 100%; padding: 0 10px 0 12px; font-weight: 800; letter-spacing: -.01em;
  background: var(--kg-news-tag-bg, #241a52); color: var(--kg-news-tag-fg, #4fe3c6); }
.dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 0 currentColor; }
.view { position: relative; flex: 1; min-width: 0; height: 100%; overflow: hidden;
  -webkit-mask-image: linear-gradient(90deg, transparent, #000 16px, #000 calc(100% - 16px), transparent);
  mask-image: linear-gradient(90deg, transparent, #000 16px, #000 calc(100% - 16px), transparent); }
.track { position: absolute; inset: 0 auto 0 0; display: flex; align-items: center; white-space: nowrap; will-change: transform; }
.it { display: inline-flex; align-items: center; gap: 6px; padding: 0 22px 0 6px; color: inherit; text-decoration: none; height: 100%; }
a.it:hover .t, a.it:focus-visible .t { text-decoration: underline; }
a.it:focus-visible { outline: 2px solid var(--kg-news-tag-fg, #4fe3c6); outline-offset: -2px; border-radius: 6px; }
.urgent { flex: none; padding: 3px 6px; border-radius: 6px; font-size: 11px; font-weight: 800; background: var(--kg-news-urgent, #ff3d5f); color: #fff; }
.src { color: var(--kg-news-sub, #8f86b8); font-weight: 500; font-size: 12px; }
.sep { color: var(--kg-news-sub, #8f86b8); padding-right: 22px; }
.btn { flex: none; width: 36px; height: 100%; display: grid; place-items: center; border: 0; padding: 0; cursor: pointer;
  background: transparent; color: var(--kg-news-sub, #b9b0da); }
.btn:focus-visible { outline: 2px solid var(--kg-news-tag-fg, #4fe3c6); outline-offset: -4px; border-radius: 8px; }
.btn svg { width: 14px; height: 14px; fill: currentColor; }
.one { position: absolute; inset: 0; display: flex; align-items: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.one .t { overflow: hidden; text-overflow: ellipsis; }
.tabs { display: flex; gap: 6px; margin: 0 0 6px; overflow-x: auto; scrollbar-width: none; }
.tab { flex: none; height: 28px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--kg-news-line, #2e2558); cursor: pointer;
  background: transparent; color: var(--kg-news-sub, #b9b0da); font: 700 12px/1 var(--kg-news-font, 'Pretendard Variable', 'Pretendard', system-ui, sans-serif); }
.tab[aria-pressed="true"] { background: var(--kg-news-tag-bg, #241a52); color: var(--kg-news-tag-fg, #4fe3c6); border-color: transparent; }
.tab:focus-visible { outline: 2px solid var(--kg-news-tag-fg, #4fe3c6); outline-offset: 1px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`;

let sheet: CSSStyleSheet | null = null;
function styleInto(root: ShadowRoot) {
  try {
    sheet ??= new CSSStyleSheet();
    if (!sheet.cssRules.length) sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
  } catch { // 아주 오래된 브라우저: <style> (CSP가 막으면 모양만 단순해짐)
    const s = document.createElement('style'); s.textContent = CSS; root.append(s);
  }
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const SVG = 'http://www.w3.org/2000/svg';
const icon = (d: string) => { const s = document.createElementNS(SVG, 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); s.append(p); return s; };
const PAUSE = 'M4 2h3v12H4zM9 2h3v12H9z', PLAY = 'M4 2l10 6-10 6z';

const safeHref = (u?: string | null) => (u && (/^https:\/\/[^\s"<>]+$/.test(u) || /^#\/[\w\-/?=&]*$/.test(u)) ? u : null);
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function itemEl(it: NewsItem, tabbable: boolean): HTMLElement {
  const href = safeHref(it.href);
  const a = el(href ? 'a' : 'span', 'it');
  if (href && a instanceof HTMLAnchorElement) {
    a.href = href;
    if (href.startsWith('https://')) { a.target = '_blank'; a.rel = 'noopener noreferrer nofollow'; }
    if (!tabbable) a.tabIndex = -1;
  }
  if (it.urgent) a.append(el('span', 'urgent', '속보'));
  a.append(el('span', 't', it.title), el('span', 'src', it.source));
  return a;
}

/** host 안에 티커를 만든다. 반환값으로 멈추고 치울 수 있다. */
export function mountTicker(host: HTMLElement, opts: TickerOptions): { destroy(): void; refresh(): Promise<void> } {
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  styleInto(root);
  host.hidden = true;
  const bar = el('div', 'bar');
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', `${opts.label ?? '뉴스'} 한 줄 소식`);
  const tag = el('span', 'tag'); tag.append(el('span', 'dot'), document.createTextNode(opts.label ?? '뉴스'));
  tag.setAttribute('aria-hidden', 'true');
  const view = el('div', 'view');
  const btn = el('button', 'btn'); btn.type = 'button';
  bar.append(tag, view, btn);
  const tabs = el('div', 'tabs'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', '뉴스 분야');
  tabs.hidden = !opts.tabs;
  root.replaceChildren(...[...root.childNodes].filter((n) => n.nodeName === 'STYLE'), tabs, bar);
  let cat = opts.cat ?? '';
  function paintTabs() {
    if (!opts.tabs) return;
    const list = [{ id: '', name: '전체' }, { id: 'urgent', name: '긴급' }, ...(feed.cats ?? []).filter((c) => c.id !== 'notice')];
    tabs.replaceChildren(...list.map((c) => {
      const b = el('button', 'tab', c.name); b.type = 'button'; b.setAttribute('aria-pressed', String(c.id === cat));
      b.addEventListener('click', () => { if (cat === c.id) return; cat = c.id; idx = 0; void refresh(); });
      return b;
    }));
  }

  let feed: NewsFeed = { on: false, items: [] };
  let anim: Animation | null = null, swap = 0, idx = 0, userPaused = false, hover = false;
  const paused = () => userPaused || hover;
  const paintBtn = () => {
    btn.replaceChildren(icon(userPaused ? PLAY : PAUSE), el('span', 'sr', userPaused ? '뉴스 다시 흐르기' : '뉴스 멈추기'));
    btn.setAttribute('aria-pressed', String(userPaused));
  };
  const apply = () => { if (anim) { if (paused()) anim.pause(); else anim.play(); } };

  function render() {
    anim?.cancel(); anim = null; clearInterval(swap);
    const items = feed.items;
    host.hidden = !feed.on || !items.length;
    bar.hidden = !items.length;
    if (host.hidden || !items.length) { view.replaceChildren(); return; }
    // 화면 읽기 프로그램용: 움직이지 않는 목록 (보이는 줄은 aria-hidden)
    const list = el('ul', 'sr'); for (const it of items) { const li = el('li'); li.append(itemEl(it, true)); list.append(li); }
    if (reduced()) {
      const one = el('div', 'one'); one.setAttribute('aria-hidden', 'true');
      const show = () => { one.replaceChildren(itemEl(items[idx % items.length]!, false)); };
      show();
      swap = window.setInterval(() => { if (document.hidden || paused()) return; idx++; show(); }, 5000);
      view.replaceChildren(one, list);
      return;
    }
    const track = el('div', 'track'); track.setAttribute('aria-hidden', 'true');
    for (let copy = 0; copy < 2; copy++) for (const it of items) track.append(itemEl(it, false), el('span', 'sep', '•'));
    view.replaceChildren(track, list);
    const half = track.scrollWidth / 2;
    const pps = PX_PER_SEC[feed.speed ?? 'normal'] ?? PX_PER_SEC.normal;
    anim = track.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-half}px)` }], { duration: Math.max(8000, (half / pps) * 1000), iterations: Infinity });
    apply();
  }

  const onEnter = () => { hover = true; apply(); };
  const onLeave = () => { hover = bar.matches(':focus-within'); apply(); };
  bar.addEventListener('pointerenter', onEnter); bar.addEventListener('pointerleave', onLeave);
  bar.addEventListener('focusin', onEnter); bar.addEventListener('focusout', () => setTimeout(onLeave));
  btn.addEventListener('click', () => { userPaused = !userPaused; paintBtn(); apply(); });
  paintBtn();

  let alive = true;
  async function refresh() {
    let cats = feed.cats;
    try { feed = await opts.load(cat || undefined); } catch { /* 실패하면 직전 내용을 그대로 둔다 */ return; }
    if (!alive) return;
    if (!Array.isArray(feed?.items)) feed = { on: false, items: [] };
    if (cat && feed.on && !feed.cats?.length) feed.cats = cats; // 분야 목록은 전체 기준을 유지
    render(); paintTabs();
    if (opts.tabs) host.hidden = !feed.on; // 탭이 있으면 고른 분야가 비어도 탭은 남긴다
  }
  const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, opts.refreshMs ?? 300_000);
  // 글꼴이 늦게 오면 줄 길이가 바뀌므로 한 번 다시 잰다
  void document.fonts?.ready.then(() => { if (alive && anim) render(); });
  void refresh();
  return {
    refresh,
    destroy() { alive = false; clearInterval(timer); clearInterval(swap); anim?.cancel(); root.replaceChildren(); host.hidden = true; },
  };
}
