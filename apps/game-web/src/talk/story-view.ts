import { h, raw, toast, tr } from '../ui/dom.ts';
import { icClose, icPause, icPlay } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { seen as count } from '../stats/seen.ts';
import { avatar, dataUrl, message, time } from './session.ts';
import type { MatrixClient } from './matrix.ts';
import { FEELS } from '../pages/post-count.ts';
import { readSeen, SEEN, startAt, type Ring } from './story-ring.ts';
import './story-view.css';

const STAY = 5000;
export interface ViewHooks { name: (user: string) => string; face: (user: string) => string | undefined; href: (roomId: string, id: string) => string; closed: (roomId: string) => boolean; /** 내가 누른 반응 */ mine: (roomId: string, id: string) => string; react: (roomId: string, id: string, key: string) => Promise<void>; comments: (roomId: string, id: string, closed: () => void) => void; write: () => void; done: () => void }

/** 스토리를 화면 가득 한 장씩 보여 준다. 끝나면 다음 친구로 넘어가고, 누르고 있으면 멈춘다 */
export function openStories(c: MatrixClient, list: readonly Ring[], first: number, o: ViewHooks) {
  const me = c.session.userId, seen = readSeen(c.account.get(SEEN), Date.now()), pics = new Map<string, Promise<string>>();
  let wait = false, who = first, at = startAt(list[first]!, seen), hold = false, ready = false, left = STAY, tick = 0, long = STAY, changed = false, turn = 0;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches; // 움직임을 줄인 사람에게는 저절로 넘기지 않는다
  const bars = h('div', { class: 'sv-bars', 'aria-hidden': 'true' }), head = h('div', { class: 'sv-who' }), stage = h('div', { class: 'sv-stage', 'aria-live': 'polite' }), foot = h('div', { class: 'sv-foot' });
  const btn = (label: string, cls: string, run: () => void, ...kids: (Node | string)[]) => h('button', { type: 'button', class: cls, 'aria-label': label, onclick: run }, ...kids);
  let clip: HTMLVideoElement | null = null, clipUrl = '';
  const play = () => { if (!clip) return; if (paused || hold || wait || document.hidden) clip.pause(); else if (clip.paused) void clip.play().catch(() => { clip!.muted = true; void clip!.play().catch(() => {}); }); };
  const dropClip = () => { clip?.pause(); clip = null; if (clipUrl) URL.revokeObjectURL(clipUrl); clipUrl = ''; };
  const stop = btn('멈추기', 'sv-btn', () => { paused = !paused; sync(); });
  const sync = () => { stop.replaceChildren(paused ? icPlay() : icPause()); stop.setAttribute('aria-label', tr(paused ? '이어 보기' : '멈추기')); play(); };
  const root = h('div', { class: 'sv' }, stage, btn('이전', 'sv-side sv-side--l', () => go(-1)), btn('다음', 'sv-side sv-side--r', () => go(1)), h('header', {}, bars, h('div', { class: 'sv-top' }, head, stop, btn('닫기', 'sv-btn', () => m.close(), icClose()))), foot);
  const pic = (url: string) => { let p = pics.get(url); if (!p) { p = c.image(url).then(dataUrl); pics.set(url, p); p.catch(() => pics.delete(url)); } return p; };

  function go(step: 1 | -1) {
    at += step;
    if (at < 0) { if (who === 0) at = 0; else { who--; at = list[who]!.slides.length - 1; } }
    else if (at >= list[who]!.slides.length) { if (++who >= list.length) { m.close(); return; } at = startAt(list[who]!, seen); }
    show();
  }
  /** 옆으로 밀기: 다음·이전 친구 */
  function person(step: 1 | -1) { const n = who + step; if (n < 0) return; if (n >= list.length) { m.close(); return; } who = n; at = startAt(list[n]!, seen); show(); }
  function show() {
    const r = list[who]!, s = r.slides[at]!, mine = r.owner === me, name = o.name(r.owner), n = ++turn; ready = false; left = long = STAY; dropClip();
    bars.replaceChildren(...r.slides.map((_, i) => h('i', { class: i < at ? 'is-done' : '' })));
    head.replaceChildren(avatar(name, o.face(r.owner), r.owner), h('b', {}, raw(name)), h('small', {}, time(s.item.ts)), o.closed(s.item.roomId) ? h('small', { class: 'sv-lock' }, '비밀') : '');
    const media = s.photo ?? s.video, text = [...s.item.text].slice(0, media ? 160 : 400).join('') + ([...s.item.text].length > (media ? 160 : 400) ? '…' : '');
    if (s.video) {
      const f = s.video, v = h('video', { playsinline: true, 'aria-label': tr('{0}님의 스토리 영상').replace('{0}', name) }) as HTMLVideoElement; stage.className = 'sv-stage'; stage.replaceChildren(h('p', { class: 'sv-wait' }, '영상 불러오는 중'));
      const fail = () => { if (n === turn) { stage.replaceChildren(h('p', { class: 'sv-wait' }, '영상을 불러오지 못했어요')); ready = true; } };
      v.onloadeddata = () => { if (n !== turn) return; if (Number.isFinite(v.duration)) left = long = Math.min(60_000, Math.max(1000, v.duration * 1000)); stage.replaceChildren(v, text ? h('p', { class: 'sv-cap' }, raw(text)) : ''); ready = true; play(); };
      v.onerror = fail; void c.media(f.url).then((b) => { if (n !== turn) return; clipUrl = URL.createObjectURL(new Blob([b], { type: f.type })); clip = v; v.src = clipUrl; }).catch(fail);
    } else if (s.photo) {
      const img = h('img', { alt: tr('{0}님의 스토리 사진').replace('{0}', name) }); stage.className = 'sv-stage'; stage.replaceChildren(h('p', { class: 'sv-wait' }, '사진 불러오는 중'));
      void pic(s.photo).then(async (src) => { img.src = src; await img.decode(); if (n === turn) { stage.replaceChildren(img, text ? h('p', { class: 'sv-cap' }, raw(text)) : ''); ready = true; } })
        .catch(() => { if (n === turn) { stage.replaceChildren(h('p', { class: 'sv-wait' }, '사진을 불러오지 못했어요')); ready = true; } });
      const next = r.slides[at + 1]?.photo ?? list[who + 1]?.slides[0]?.photo; if (next) void pic(next).catch(() => {});
    } else { stage.className = 'sv-stage is-text'; stage.replaceChildren(h('p', {}, raw(text || ' '))); ready = true; }
    foot.replaceChildren(h('a', { href: o.href(s.item.roomId, s.item.id), onclick: () => m.close() /* 이미 그 글에 있으면 주소가 그대로라 저절로 닫히지 않는다 */ }, mine ? '댓글과 공감 보기' : '글과 댓글 보기'), mine ? btn('새 글 올리기', '', () => { m.close(); o.write(); }, '새 글 올리기')
      : btn('댓글', '', () => { wait = true; o.comments(s.item.roomId, s.item.id, () => { wait = false; tick = performance.now(); }); }, '댓글 달기'), mine ? '' : feels(s.item.roomId, s.item.id));
    if (!mine) count('story', r.owner, 'read', s.item.id);
    if (s.item.ts > (seen[r.owner] ?? 0)) { seen[r.owner] = s.item.ts; changed = true; }
  }
  /** 반응 한 줄: 누르면 보내고, 같은 것을 다시 누르면 거둔다 */
  function feels(room: string, id: string) {
    let now = o.mine(room, id), busy = false; const row = h('div', { class: 'sv-feels', role: 'group', 'aria-label': '반응' }), mark = () => { for (const b of row.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.k === now)); };
    row.append(...FEELS.map(([k, name]) => h('button', { type: 'button', 'data-k': k, 'aria-label': name, onclick: () => { if (busy) return; busy = true; const old = now; now = now === k ? '' : k; mark(); void o.react(room, id, k).catch((e: unknown) => { now = old; mark(); toast(message(e), 'err'); }).finally(() => { busy = false; }); } }, k))); mark(); return row;
  }
  const run = () => {
    const now = performance.now(), gone = Math.min(now - tick, 250); tick = now; if (clip && ready) play();
    if (ready && !paused && !hold && !wait && !document.hidden) left -= gone;
    (bars.children[at] as HTMLElement | undefined)?.style.setProperty('--p', String(paused ? 1 : 1 - Math.max(0, left) / long));
    if (left <= 0) go(1);
  };
  let downAt = 0, x0 = 0, y0 = 0, slid = false;
  root.addEventListener('pointerdown', (e) => { hold = true; downAt = Date.now(); x0 = e.clientX; y0 = e.clientY; slid = false; });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) root.addEventListener(t, () => { hold = false; });
  root.addEventListener('pointerup', (e) => { const dx = e.clientX - x0, dy = e.clientY - y0; if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) { slid = true; person(dx < 0 ? 1 : -1); } else if (dy > 96 && dy > Math.abs(dx) * 1.5) { slid = true; m.close(); } }); // 옆으로 밀면 다음 친구, 아래로 밀면 닫기
  root.addEventListener('click', (e) => { if (slid || Date.now() - downAt > 400 && downAt && (e.target as Element).closest('.sv-side')) { e.stopPropagation(); e.preventDefault(); } downAt = 0; slid = false; }, true); // 길게 눌러 멈춘 것은 넘기기가 아니다
  root.addEventListener('contextmenu', (e) => e.preventDefault());
  const key = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
  document.addEventListener('keydown', key);
  const m = openModal(root, { label: '스토리', onClose: () => {
    clearInterval(timer); document.removeEventListener('keydown', key); turn++; dropClip();
    if (changed) void c.setAccount(SEEN, { at: seen }).catch(() => {}).then(o.done); // 저장하지 못하면 다음에 새 글로 다시 보일 뿐이다
  } });
  m.box.parentElement!.classList.add('mdl--story', 'mdl--vv');
  sync(); show(); tick = performance.now(); const timer = window.setInterval(run, 50);
}
