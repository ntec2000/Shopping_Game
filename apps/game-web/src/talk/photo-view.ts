/** 대화방 사진 크게 보기: 앞뒤로 넘기고, 모아 보고, 저장한다. 불러온 대화의 사진만 */
import { h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { saveFile } from '../ui/app-shell.ts';
import { action } from '../pages/club.ts';
import type { MatrixClient, Msg } from './matrix.ts';
import { mediaName } from './media-name.ts';
import { dataUrl, message } from './session.ts';

export function openPhotos(c: MatrixClient, list: readonly Msg[], id: string, jump: ((id: string) => void) | null, startGrid = false, extra?: (m: Msg) => HTMLElement[]) {
  const got = new Map<string, Promise<Blob>>(), load = (m: Msg) => { let p = got.get(m.id); if (!p) { got.set(m.id, p = c.image(m.image!.mxc)); p.catch(() => got.delete(m.id)); } return p; };
  let at = Math.max(0, list.findIndex((m) => m.id === id)), grid = startGrid, turn = 0;
  const body = h('div', { class: 'pv-view' }), count = h('span', { role: 'status' }), now = () => list[at]!;
  const go = (n: number) => { if (grid || !list[at + n]) return; at += n; draw(); };
  const fill = (m: Msg, img: HTMLImageElement) => load(m).then(dataUrl).then((s) => { img.src = s; });
  const prev = h('button', { class: 'icon-btn', type: 'button', 'aria-label': '이전 사진', onclick: () => go(-1) }, raw('‹')), next = h('button', { class: 'icon-btn', type: 'button', 'aria-label': '다음 사진', onclick: () => go(1) }, raw('›'));
  const all = action('모아 보기', async () => { grid = !grid; draw(); }, 'btn--ghost btn--sm');
  const side = h('span', { class: 'club-row' });
  function draw() {
    if (extra) set(side, ...grid ? [] : extra(now()));
    const mine = ++turn; prev.disabled = grid || !at; next.disabled = grid || at === list.length - 1; count.textContent = grid ? String(list.length) : `${at + 1} / ${list.length}`; all.setAttribute('aria-pressed', String(grid));
    if (!grid) {
      const img = h('img', { class: 'talk-full', alt: '사진' }); set(body, img); void fill(now(), img).catch((e) => { if (mine === turn) set(body, h('p', { role: 'alert' }, message(e))); });
      if (list[at + 1]) void load(list[at + 1]!).catch(() => {}); return;
    }
    const cells = list.map((m, i) => { const img = h('img', { alt: '' }); return { m, img, b: h('button', { type: 'button', 'aria-label': `${i + 1}번째 사진`, 'aria-current': i === at ? 'true' : undefined, onclick: () => { at = i; grid = false; draw(); } }, img) }; });
    set(body, h('div', { class: 'pv-grid' }, ...cells.map((x) => x.b)));
    const see = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { see.unobserve(e.target); const x = cells.find((y) => y.b === e.target)!; void fill(x.m, x.img).catch(() => { x.b.disabled = true; }); } }, { root: body, rootMargin: '200px' }); // 보이는 것만 받는다
    for (const x of cells) see.observe(x.b); cells[at]!.b.scrollIntoView({ block: 'nearest' });
  }
  let x0 = 0, one = false; body.addEventListener('touchstart', (e) => { one = e.touches.length === 1; x0 = e.touches[0]!.clientX; }, { passive: true }); body.addEventListener('touchend', (e) => { const d = e.changedTouches[0]!.clientX - x0; if (one && Math.abs(d) > 50) go(d < 0 ? 1 : -1); });
  const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); }; document.addEventListener('keydown', keys);
  const m = openModal(h('div', { class: 'pv' }, body, h('div', { class: 'pv-bar' }, prev, count, next), h('div', { class: 'club-row' }, all,
    action('꾸미기', async () => { const f = await (await import('../ui/photo-edit.ts')).openEdit(await load(now()), '저장'); if (f) { await saveFile(mediaName('image/jpeg'), f); toast('꾸민 사진을 기기에 저장했어요.'); } }, 'btn--ghost btn--sm'),
    action('저장', async () => { const b = await load(now()); await saveFile(mediaName(b.type || 'image/jpeg', now().ts), b); toast('사진을 저장했어요.'); }, 'btn--ghost btn--sm'),
    jump ? action('대화로 가기', async () => { m.close(); jump(now().id); }, 'btn--ghost btn--sm') : null, side)), { label: '사진', onClose: () => document.removeEventListener('keydown', keys) });
  draw();
}
