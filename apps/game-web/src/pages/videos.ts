/** 영상: 위로 밀어 넘기는 세로 화면. 끝까지 보면 포인트(판정은 서버). 반복해서 틀지 않고 끝에서 받은 포인트와 다음 할 일을 보여 준다 */
import { api, type VideoItem } from '../api/index.ts';
import { closeOrBack } from '../bridge.ts';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { icBack, icDown, icMute, icon, icPlay, icSound, icUp } from '../ui/icons.ts';
import { goLink, srcOf, watch, type Watch } from '../ui/ad-watch.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import './videos.css';

const icShare = icon('M4 12v7h16v-7', 'M12 3v12', 'M8 7l4-4 4 4');

/** first: 이 영상부터(영상 광고 보기에서 고른 영상) */
export function videosPage(first = '', onlyAds = false): Page {
  const el = h('div', {}), feed = h('div', { class: 'vd', tabindex: '-1' });
  let all: VideoItem[] = [], ads = onlyAds, muted = true, now = -1, live: Watch | null = null, io: IntersectionObserver | null = null, gone = false, pay = { points: 0, adPoints: 0 };
  let reels: { v: VideoItem; root: HTMLElement; video: HTMLVideoElement; slot: HTMLElement; end: HTMLElement; bar: HTMLElement; play: HTMLElement }[] = [];

  const step = (d: number) => reels[now + d]?.root.scrollIntoView({ behavior: 'smooth' });
  function start(i: number) {
    if (i === now || gone) return; live?.stop(); reels[now]?.video.pause(); now = i; const r = reels[i]!; r.end.hidden = true;
    for (const n of [r, reels[i + 1]]) if (n && !n.video.src) n.video.src = srcOf(n.v); // 지금 것과 다음 것만 받는다
    r.video.currentTime = 0; r.video.muted = muted;
    live = watch(r.v, r.video, r.v.ad ? pay.adPoints : pay.points, { end: (say) => finish(r, i, say) }); r.slot.replaceChildren(live.ring);
    void r.video.play().catch(() => { r.play.hidden = false; }); // 자동 재생을 막는 기기에서는 재생 단추를 보인다
  }
  function finish(r: typeof reels[number], i: number, say: string) {
    const again = h('button', { type: 'button', class: 'btn btn--ghost' }, '다시 보기'), next = reels[i + 1] ? h('button', { type: 'button', class: 'btn btn--ghost' }, '다음 영상') : h('a', { class: 'btn btn--ghost', href: '#/video-ads' }, '영상 목록');
    again.onclick = () => { now = -1; start(i); }; next.addEventListener('click', () => step(1));
    set(r.end, h('b', { role: 'status' }, say), goLink(r.v.href ?? ''), h('div', { class: 'vd-two' }, again, next)); r.end.hidden = false;
  }
  function reel(v: VideoItem, i: number, n: number) {
    const video = h('video', { playsinline: true, preload: 'auto' }), bar = h('i', {}), slot = h('div', { class: 'vd-ring' }), end = h('div', { class: 'vd-end', hidden: true }), play = h('button', { type: 'button', class: 'vd-play', 'aria-label': '재생', hidden: true }, icPlay());
    video.muted = true; const flip = () => { if (video.ended) return; if (video.paused) void video.play().catch(() => {}); else video.pause(); };
    video.addEventListener('timeupdate', () => { bar.style.transform = `scaleX(${video.duration ? video.currentTime / video.duration : 0})`; }); video.addEventListener('play', () => { play.hidden = true; end.hidden = true; }); video.addEventListener('pause', () => { play.hidden = video.ended; });
    video.addEventListener('error', () => { if (video.src) { set(end, h('b', { role: 'status' }, '영상을 불러오지 못했어요.')); end.hidden = false; } });
    video.onclick = flip; play.onclick = flip;
    const sound = h('button', { type: 'button', class: 'vd-sound' }), paintSound = () => { sound.replaceChildren(muted ? icMute() : icSound(), h('span', {}, muted ? '소리 켜기' : '소리 끄기')); };
    sound.onclick = () => { muted = !muted; for (const r of reels) r.video.muted = muted; feed.dispatchEvent(new Event('vd-sound')); }; paintSound(); feed.addEventListener('vd-sound', paintSound);
    const share = h('button', { type: 'button' }, icShare(), h('span', {}, '공유')); share.onclick = async () => {
      const url = `${location.origin}${location.pathname}#/videos?v=${encodeURIComponent(v.id)}`; try { if (navigator.share) await navigator.share({ title: v.title, url }); else { await navigator.clipboard.writeText(url); toast(tr('주소를 복사했어요.')); } } catch { /* 그만둠 */ } };
    const root = h('section', { class: 'vd-one', 'data-i': i, 'aria-label': `${i + 1}/${n} ${v.title}` }, video, slot, play, h('div', { class: 'vd-rail' }, sound, share),
      h('div', { class: 'vd-say' }, v.ad ? h('small', {}, '광고') : null, h('b', {}, raw(v.store)), h('p', {}, raw(v.title)), goLink(v.href ?? '')), end, h('div', { class: 'vd-bar', 'aria-hidden': 'true' }, bar));
    return { v, root, video, slot, end, bar, play };
  }
  function build(from = '') {
    live?.stop(); live = null; io?.disconnect(); now = -1; const list = ads ? all.filter((v) => v.ad) : all;
    for (const b of tabs.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.k === (ads ? 'ad' : 'all')));
    reels = list.map((v, i) => reel(v, i, list.length));
    feed.replaceChildren(...(reels.length ? reels.map((r) => r.root) : [h('section', { class: 'vd-none' }, h('h2', {}, '지금 볼 수 있는 영상이 없어요'), h('a', { class: 'btn', href: '#/video-ads' }, '까까바 공식 영상 보기'))]));
    if (!reels.length) return; const i = Math.max(0, list.findIndex((v) => v.id === from)); if (i) reels[i]!.root.scrollIntoView();
    io = new IntersectionObserver((xs) => { for (const x of xs) if (x.isIntersecting) start(Number((x.target as HTMLElement).dataset.i)); }, { root: feed, threshold: 0.6 }); for (const r of reels) io.observe(r.root);
  }
  const tab = (k: string, t: string) => h('button', { type: 'button', 'data-k': k, onclick: () => { if (ads === (k === 'ad')) return; ads = k === 'ad'; build(); } }, t);
  const tabs = h('div', { class: 'vd-tabs', role: 'group', 'aria-label': '영상 종류' }, tab('all', '추천'), tab('ad', '광고'));
  const back = h('button', { type: 'button', class: 'vd-back', 'aria-label': '영상 닫기', onclick: () => closeOrBack() }, icBack());
  const nav = h('div', { class: 'vd-nav' }, h('button', { type: 'button', 'aria-label': '이전 영상', onclick: () => step(-1) }, icUp()), h('button', { type: 'button', 'aria-label': '다음 영상', onclick: () => step(1) }, icDown()));
  const key = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest?.('button, a')) return; if (e.key === 'ArrowDown') { e.preventDefault(); step(1); } if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); } if (e.key === ' ') { e.preventDefault(); reels[now]?.video.click(); } };
  document.addEventListener('keydown', key);
  async function load() {
    el.replaceChildren(loading(2));
    try { const [sum, list] = await Promise.all([api.summary(), api.videoFeed()]); if (gone) return; pay = sum.video; all = list.filter((v) => v.src); if (!all.length) { location.replace('#/video-ads'); return; } /* 올린 영상이 없으면 공식 SNS 영상으로 */ el.replaceChildren(h('div', { class: 'vd-wrap' }, feed, back, tabs, nav)); build(first); feed.focus(); }
    catch { if (!gone) el.replaceChildren(retryView(load)); }
  }
  void load();
  return { el, immersive: true, dispose: () => { gone = true; live?.stop(); io?.disconnect(); for (const r of reels) { r.video.pause(); r.video.removeAttribute('src'); } document.removeEventListener('keydown', key); } };
}
