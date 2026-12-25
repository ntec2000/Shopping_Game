/** 화면 어디서나 그림을 두 손가락으로 벌리면 크게 본다. 글이 있는 자리는 브라우저의 확대가 그대로 일한다. 큰 화면 코드는 쓸 때만 받는다 */
const SKIP = '.zm, .pen, .av, .bt-view, .live-stage, .e3d, .emo, .talk-av, .tabbar, .topbar';
export function pictureAt(e: TouchEvent): HTMLImageElement | null {
  const all = [...e.touches].map((t) => { const x = t.target as Element | null, box = x?.closest?.('img, figure, picture, button, a, li') ?? x; return x instanceof HTMLImageElement ? x : box?.querySelector?.('img') ?? null; });
  const img = all.find((x): x is HTMLImageElement => !!x) ?? null; if (!img || img.closest(SKIP) || !(img.currentSrc || img.src)) return null;
  const b = img.getBoundingClientRect(); return b.width >= 96 && b.height >= 96 && [...e.touches].every((t) => t.clientX > b.left - 40 && t.clientX < b.right + 40 && t.clientY > b.top - 40 && t.clientY < b.bottom + 40) ? img : null;
}
export function startPinch() {
  let busy = false;
  document.addEventListener('touchstart', (e) => {
    if (busy || e.touches.length !== 2 || (window.visualViewport?.scale ?? 1) > 1.05) return; const img = pictureAt(e); if (!img) return;
    e.preventDefault(); busy = true; let last: TouchEvent | null = e, api: { feed: (e: TouchEvent) => void } | null = null;
    const move = (x: TouchEvent) => { x.preventDefault(); if (api) api.feed(x); else if (x.touches.length === 2) last = x; };
    const end = (x: TouchEvent) => { api?.feed(x); if (!x.touches.length) { busy = false; last = null; for (const t of ['touchmove', 'touchend', 'touchcancel'] as const) document.removeEventListener(t, t === 'touchmove' ? move : end, true); } };
    document.addEventListener('touchmove', move, { capture: true, passive: false }); document.addEventListener('touchend', end, true); document.addEventListener('touchcancel', end, true);
    void import('./zoom.ts').then((m) => { api = m.openPicture(img.currentSrc || img.src, img.alt); if (last?.touches.length === 2) { api.feed(e); if (last !== e) api.feed(last); } }).catch(() => {});
  }, { capture: true, passive: false });
}
