/** 대화방 사진 크게 보기: 앞뒤로 넘기고, 모아 보고, 저장한다. 불러온 대화의 사진만 */
import { h, raw, set, toast, withBusy } from '../ui/dom.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { zoomPage } from '../ui/zoom.ts';
import { saveFile } from '../ui/app-shell.ts';
import type { MatrixClient, Msg } from './matrix.ts';
import { mediaName } from './media-name.ts';
import { dataUrl, message } from './session.ts';

export function openPhotos(c: MatrixClient, list: readonly Msg[], id: string, jump: ((id: string) => void) | null, startGrid = false, extra?: (m: Msg) => HTMLElement[], from: HTMLImageElement | null = null) {
  const got = new Map<string, Promise<Blob>>(), load = (m: Msg) => { let p = got.get(m.id); if (!p) { got.set(m.id, p = c.image(m.image!.mxc)); p.catch(() => got.delete(m.id)); } return p; };
  let at = Math.max(0, list.findIndex((m) => m.id === id)), grid = startGrid, turn = 0;
  const count = h('span', { role: 'status' }), now = () => list[at]!;
  const go = (n: number) => { if (grid || !list[at + n]) return; at += n; draw(); };
  const fill = (m: Msg, img: HTMLImageElement) => load(m).then(dataUrl).then((s) => { img.src = s; });
  const tool = (icon: LucideName, label: string, run: () => Promise<unknown>) => { const b = h('button', { type: 'button', onclick: () => void withBusy(b, async () => { try { await run(); } catch (e) { toast(message(e), 'err'); } }) }, lucide(icon), h('span', {}, label)); return b; };
  const prev = h('button', { class: 'zm-ic', type: 'button', 'aria-label': '이전 사진', onclick: () => go(-1) }, raw('‹')), next = h('button', { class: 'zm-ic', type: 'button', 'aria-label': '다음 사진', onclick: () => go(1) }, raw('›'));
  const all = tool('layout-grid', '모아 보기', async () => { grid = !grid; draw(); });
  const side = h('span', { class: 'zm-side' });
  function draw() {
    if (extra) set(side, ...grid ? [] : extra(now()));
    const mine = ++turn; prev.disabled = grid || !at; next.disabled = grid || at === list.length - 1; count.textContent = grid ? String(list.length) : `${at + 1} / ${list.length}`; all.setAttribute('aria-pressed', String(grid));
    body.classList.toggle('is-grid', grid);
    if (!grid) {
      const img = h('img', { class: 'talk-full', alt: '사진' }); page.show(img); void fill(now(), img).catch((e) => { if (mine === turn) set(body, h('p', { role: 'alert' }, message(e))); });
      if (list[at + 1]) void load(list[at + 1]!).catch(() => {}); return;
    }
    const cells = list.map((m, i) => { const img = h('img', { alt: '' }); return { m, img, b: h('button', { type: 'button', 'aria-label': `${i + 1}번째 사진`, 'aria-current': i === at ? 'true' : undefined, onclick: () => { at = i; grid = false; draw(); } }, img) }; });
    set(body, h('div', { class: 'pv-grid' }, ...cells.map((x) => x.b)));
    const see = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { see.unobserve(e.target); const x = cells.find((y) => y.b === e.target)!; void fill(x.m, x.img).catch(() => { x.b.disabled = true; }); } }, { root: body, rootMargin: '200px' }); // 보이는 것만 받는다
    for (const x of cells) see.observe(x.b); cells[at]!.b.scrollIntoView({ block: 'nearest' });
  }
  const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); }; document.addEventListener('keydown', keys);
  const page = zoomPage('사진', h('span', { class: 'zm-count' }, prev, count, next), h('div', {}, side, h('div', { class: 'zm-foot' }, all,
    tool('palette', '꾸미기', async () => { const f = await (await import('../ui/photo-edit.ts')).openEdit(await load(now()), '저장'); if (f) { await saveFile(mediaName('image/jpeg'), f); toast('꾸민 사진을 기기에 저장했어요.'); } }),
    tool('download', '저장', async () => { const b = await load(now()); await saveFile(mediaName(b.type || 'image/jpeg', now().ts), b); toast('사진을 저장했어요.'); }),
    jump ? tool('message-circle', '대화로 가기', async () => { from = null; page.close(); jump(now().id); }) : null)), { from: () => !grid && now().id === id ? from : null, swipe: (n) => { if (list[at + n]) go(n); else draw(); }, onClose: () => document.removeEventListener('keydown', keys) }), body = page.stage;
  draw(); page.come();
}
