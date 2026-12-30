/** 영상: 위로 밀어 넘기는 세로 화면. 추천에는 포인트 영상과 회원 영상이 번갈아 나오고, 친구와 커뮤니티에는 회원 영상만 나온다. 끝까지 보면 포인트(판정은 서버). 반복해서 틀지 않고 끝에서 받은 포인트와 다음 할 일을 보여 준다 */
import { playLoud, startMuted } from '../ui/loud.ts';
import { api, type VideoItem } from '../api/index.ts';
import { closeOrBack } from '../bridge.ts';
import { h, prefersReducedMotion, raw, set, toast, tr } from '../ui/dom.ts';
import { icBack, icDown, icMute, icon, icPlay, icSound, icUp } from '../ui/icons.ts';
import { goLink, srcOf, watch, type Watch } from '../ui/ad-watch.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import { TALK } from '../talk/flag.ts';
import type { MemberClip } from './video-member.ts';
import './videos.css';

const icPlus = icon('M12 5v14', 'M5 12h14'), icShare = icon('M4 12v7h16v-7', 'M12 3v12', 'M8 7l4-4 4 4');

type Tab = 'all' | 'friend' | 'club' | 'ad';
interface Reel { id: string; v?: VideoItem; x?: MemberClip; root: HTMLElement; video: HTMLVideoElement; slot: HTMLElement; end: HTMLElement; bar: HTMLElement; play: HTMLElement; paint?: () => void; url?: string }
/** first: 이 영상부터(영상 광고 보기에서 고른 영상) */
export function videosPage(first = '', onlyAds = false, open: Tab = 'all'): Page {
  const el = h('div', {}), feed = h('div', { class: 'vd', tabindex: '-1' });
  let all: VideoItem[] = [], clips: MemberClip[] = [], member: typeof import('./video-member.ts') | null = null, talk: import('../talk/matrix.ts').MatrixClient | null = null, deaf = () => {}, kind: Tab = onlyAds ? 'ad' : open, muted = startMuted(), now = -1, live: Watch | null = null, io: IntersectionObserver | null = null, gone = false, pay = { points: 0, adPoints: 0 };
  let reels: Reel[] = [];

  const step = (d: number) => reels[now + d]?.root.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  /** 소리와 함께 튼다. 자동 재생을 막는 기기에서는 재생 단추를 보인다 */
  const run = (r: Reel, was = muted) => playLoud(r.video, was).then((m) => { if (gone || muted !== was || m === was) return; /* 기다리는 동안 회원이 바꾼 소리는 건드리지 않는다 */ muted = m; feed.dispatchEvent(new Event('vd-sound')); }, () => { if (reels[now] === r && r.video.paused) r.play.hidden = false; });
  function start(i: number) {
    if (i === now || gone) return; live?.stop(); reels[now]?.video.pause(); now = i; const r = reels[i]!; r.end.hidden = true;
    reels.forEach((n, k) => { if (Math.abs(k - i) > 2) drop(n); });
    for (const n of [r, reels[i + 1]]) if (n) fill(n); // 지금 것과 다음 것만 받는다
    r.video.currentTime = 0; r.video.muted = muted; live = null;
    if (r.v) live = watch(r.v, r.video, r.v.ad ? pay.adPoints : pay.points, { end: (say) => finish(r, i, say) }); if (live) r.slot.replaceChildren(live.ring);
    if (r.video.src) void run(r);
  }
  /** 영상 받기. 회원 영상은 로그인한 톡 연결로 받아 이 기기 안에서만 튼다 */
  function fill(n: Reel) {
    if (n.v) { if (!n.video.src) n.video.src = srcOf(n.v); return; }
    if (n.url !== undefined || !n.x || !talk) return; n.url = '';
    void talk.media(n.x.file.url).then((b) => { if (gone || n.url === undefined) return; n.url = URL.createObjectURL(new Blob([b], { type: n.x!.file.type })); n.video.src = n.url; if (reels[now] === n) void run(n); },
      () => { if (gone) return; n.url = undefined; set(n.end, h('b', { role: 'status' }, '영상을 불러오지 못했어요.')); n.end.hidden = false; });
  }
  /** 멀어진 회원 영상은 내려놓는다(메모리) */
  function drop(n: Reel) { if (!n.x || n.url === undefined) return; if (n.url) URL.revokeObjectURL(n.url); n.url = undefined; n.video.removeAttribute('src'); n.video.load(); }
  function finish(r: typeof reels[number], i: number, say: string) {
    const again = h('button', { type: 'button', class: 'btn btn--ghost' }, '다시 보기'), next = reels[i + 1] ? h('button', { type: 'button', class: 'btn btn--ghost' }, '다음 영상') : h('a', { class: 'btn btn--ghost', href: '#/video-ads' }, '영상 목록');
    again.onclick = () => { now = -1; start(i); }; next.addEventListener('click', () => step(1));
    set(r.end, h('b', { role: 'status' }, say), goLink(r.v?.href ?? ''), h('div', { class: 'vd-two' }, again, next)); r.end.hidden = false;
  }
  function reel(it: VideoItem | MemberClip, i: number, n: number): Reel {
    const x = 'room' in it ? it : undefined, v = 'room' in it ? undefined : it;
    const video = h('video', { playsinline: true, preload: 'auto' }), bar = h('i', {}), slot = h('div', { class: 'vd-ring' }), end = h('div', { class: 'vd-end', hidden: true }), play = h('button', { type: 'button', class: 'vd-play', 'aria-label': '재생', hidden: true }, icPlay());
    video.muted = muted; video.loop = !!x; const flip = () => { if (video.ended) return; if (video.paused) void video.play().catch(() => {}); else video.pause(); };
    video.addEventListener('timeupdate', () => { bar.style.transform = `scaleX(${video.duration ? video.currentTime / video.duration : 0})`; }); video.addEventListener('play', () => { play.hidden = true; end.hidden = true; }); video.addEventListener('pause', () => { play.hidden = video.ended; });
    video.addEventListener('error', () => { if (video.src) { set(end, h('b', { role: 'status' }, '영상을 불러오지 못했어요.')); end.hidden = false; } });
    video.onclick = flip; play.onclick = flip;
    const sound = h('button', { type: 'button', class: 'vd-sound' }), paintSound = () => { sound.replaceChildren(muted ? icMute() : icSound(), h('span', {}, muted ? '소리 켜기' : '소리 끄기')); };
    sound.onclick = () => { muted = !muted; for (const r of reels) r.video.muted = muted; feed.dispatchEvent(new Event('vd-sound')); }; paintSound(); feed.addEventListener('vd-sound', paintSound);
    if (x && member && talk) {
      const f = member.clipFace(talk, x, sound), root = h('section', { class: 'vd-one', 'data-i': i, 'aria-label': `${i + 1}/${n} ${f.name} ${f.title}` }, video, play, f.rail, f.say, end, h('div', { class: 'vd-bar', 'aria-hidden': 'true' }, bar));
      video.addEventListener('loadedmetadata', () => root.classList.toggle('is-tall', video.videoHeight > video.videoWidth * 1.4)); // 세로 영상만 화면을 채운다
      return { id: x.id, x, root, video, slot, end, bar, play, paint: f.paint };
    }
    const ad = v!, share = h('button', { type: 'button' }, icShare(), h('span', {}, '공유')); share.onclick = async () => {
      const url = `${location.origin}${location.pathname}#/videos?v=${encodeURIComponent(ad.id)}`; try { if (navigator.share) await navigator.share({ title: ad.title, url }); else { await navigator.clipboard.writeText(url); toast(tr('주소를 복사했어요.')); } } catch { /* 그만둠 */ } };
    const root = h('section', { class: 'vd-one', 'data-i': i, 'aria-label': `${i + 1}/${n} ${ad.title}` }, video, slot, play, h('div', { class: 'vd-rail' }, sound, share),
      h('div', { class: 'vd-say' }, ad.ad ? h('small', {}, '광고') : null, h('b', {}, raw(ad.store)), h('p', {}, raw(ad.title)), goLink(ad.href ?? '')), end, h('div', { class: 'vd-bar', 'aria-hidden': 'true' }, bar));
    return { id: ad.id, v: ad, root, video, slot, end, bar, play };
  }
  /** 추천: 포인트 영상과 회원 영상을 하나씩 번갈아 */
  function pick(): (VideoItem | MemberClip)[] {
    if (kind === 'ad') return all.filter((v) => v.ad);
    if (kind !== 'all') return clips.filter((x) => x.from === kind);
    return Array.from({ length: Math.max(all.length, clips.length) }, (_, i) => [all[i], clips[i]]).flat().filter((x): x is VideoItem | MemberClip => !!x);
  }
  function none() {
    const [title, say, to, go] = kind === 'friend' ? ['친구가 올린 영상이 없어요', '마이 스토리에 영상을 올리면 친구에게 보여요.', '#/story', '영상 올리러 가기'] : kind === 'club' ? ['커뮤니티 영상이 없어요', '커뮤니티에 들어가면 게시판에 올라온 영상이 여기 모여요.', '#/club', '커뮤니티 둘러보기'] : ['지금 볼 수 있는 영상이 없어요', '', '#/video-ads', '까까바 공식 영상 보기'];
    return h('section', { class: 'vd-none' }, h('h2', {}, title!), say ? h('p', {}, say) : null, h('a', { class: 'btn', href: to! }, go!));
  }
  /** 톡에서 새 소식이 오면 단추 숫자만 새로. 새 영상은 맨 끝에 붙인다(보던 자리가 바뀌지 않게) */
  function hear(c: NonNullable<typeof talk>) {
    talk = c; const had = clips.length; clips = member!.memberClips(c); for (const r of reels) r.paint?.();
    if (!had && clips.length && feed.isConnected && kind !== 'ad' && (kind !== 'all' || now <= 0)) { build(reels[now]?.id ?? first); return; }
    if (!feed.isConnected || !reels.length || kind === 'ad') return;
    for (const y of pick()) if ('room' in y && !reels.some((r) => r.id === y.id)) { const r = reel(y, reels.length, reels.length + 1); reels.push(r); feed.append(r.root); io?.observe(r.root); }
  }
  function build(from = '') {
    live?.stop(); live = null; io?.disconnect(); now = -1; reels.forEach(drop); feed.scrollTop = 0; const list = pick();
    for (const b of tabs.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.k === kind));
    reels = list.map((y, i) => reel(y, i, list.length));
    feed.replaceChildren(...(reels.length ? reels.map((r) => r.root) : [none()]));
    if (!reels.length) return; const i = Math.max(0, list.findIndex((y) => y.id === from)); if (i) reels[i]!.root.scrollIntoView();
    io = new IntersectionObserver((xs) => { for (const x of xs) if (x.isIntersecting) start(Number((x.target as HTMLElement).dataset.i)); }, { root: feed, threshold: 0.6 }); for (const r of reels) io.observe(r.root);
  }
  const tab = (k: Tab, t: string) => h('button', { type: 'button', 'data-k': k, onclick: () => { if (kind === k) return; kind = k; build(); } }, t);
  const tabs = h('div', { class: 'vd-tabs', role: 'group', 'aria-label': '영상 종류' }, tab('all', '추천'), TALK ? tab('friend', '친구') : null, TALK ? tab('club', '커뮤니티') : null, tab('ad', '광고'), TALK ? h('button', { type: 'button', onclick: () => { location.hash = '#/onair'; } }, '라이브') : null);
  const back = h('button', { type: 'button', class: 'vd-back', 'aria-label': '영상 닫기', onclick: () => closeOrBack() }, icBack());
  const add = TALK ? h('button', { type: 'button', class: 'vd-add', 'aria-label': '영상 올리기', onclick: () => { if (!talk) { location.hash = '#/talk'; return; } const c = talk; reels[now]?.video.pause(); void import('./shorts.ts').then((m) => m.upload(c, (id) => { kind = 'friend'; first = id; clips = []; })); } }, icPlus()) : null;
  const nav = h('div', { class: 'vd-nav' }, h('button', { type: 'button', 'aria-label': '이전 영상', onclick: () => step(-1) }, icUp()), h('button', { type: 'button', 'aria-label': '다음 영상', onclick: () => step(1) }, icDown()));
  const key = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest?.('button, a')) return; if (e.key === 'ArrowDown') { e.preventDefault(); step(1); } if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); } if (e.key === ' ') { e.preventDefault(); reels[now]?.video.click(); } };
  document.addEventListener('keydown', key);
  async function load() {
    el.replaceChildren(loading(2));
    try { const [sum, list] = await Promise.all([api.summary(), api.videoFeed()]); if (gone) return; pay = sum.video; all = list.filter((v) => v.src);
      if (TALK && !member) { member = await import('./video-member.ts'); if (gone) return; deaf = member.whenReady(hear); }
      if (!all.length && !clips.length && !talk) { location.replace('#/video-ads'); return; } /* 올린 영상이 없으면 공식 SNS 영상으로 */ el.replaceChildren(h('div', { class: 'vd-wrap' }, feed, back, tabs, add, nav)); build(first); feed.focus(); }
    catch { if (!gone) el.replaceChildren(retryView(load)); }
  }
  void load();
  return { el, immersive: true, dispose: () => { gone = true; deaf(); live?.stop(); reels.forEach(drop); io?.disconnect(); for (const r of reels) { r.video.pause(); r.video.removeAttribute('src'); } document.removeEventListener('keydown', key); } };
}
