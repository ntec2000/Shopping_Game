/** 영상 광고 보기: 올린 영상은 끝까지 보면, 링크 광고는 까까바 광고 글을 10초 보면 포인트. SNS 영상을 본 것에는 포인트를 주지 않는다(유튜브 규칙) */
import { TALK } from '../talk/flag.ts';
import { api, type VideoItem } from '../api/index.ts';
import { fmtClock, fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { icPlay } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { srcOf, timer } from '../ui/ad-watch.ts';
import { embedOf, snsName } from '../talk/app/clip-link.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import './videos.css';

interface Sns { id?: string; url: string; title: string; text?: string; rewarded?: boolean }
interface Links { list: Sns[]; points?: number; seconds?: number }
const CHANNELS = ['유튜브', '인스타그램', '틱톡', '스레드', '네이버 블로그'];
const HAVE = ['HF2DYjcrrGY', 'oTEhWTMz_tM', 'I7fpN-Fjt7E', 'KV8H3iMV8QU', 'MPPiDvcal38', 'FMKX3ish2jA', 'XppwKyP3_Ok']; // 표지를 앱에 넣어 둔 공식 영상(public/promo/sns-*)

/** 유튜브·틱톡은 공식 플레이어로 앱 안에서. 누르기 전에는 그쪽에 아무것도 부르지 않는다 */
function play(x: Sns, back = () => {}) {
  const e = embedOf(x.url)!;
  openModal(h('section', { class: 'sheet va-play' }, h('h2', {}, raw(x.title)), h('iframe', { class: e.tall ? 'is-tall' : '', src: e.src, title: x.title, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }),
    h('a', { class: 'btn btn--ghost btn--block', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, tr('{0}에서 열기').replace('{0}', tr(e.from)))), { label: x.title, onClose: back });
}
/** 링크 광고: 광고 글을 10초 보면 포인트. 영상은 따로 열려 끝까지 보거나 바로 닫을 수 있고, 여는 동안 타이머는 멈춘다 */
function openAd(x: Sns, pay: { points: number; seconds: number; full: boolean }, got: () => void) {
  const e = embedOf(x.url), ring = timer(), say = h('p', { class: 'va-now', role: 'status' }), need = pay.seconds * 1000; let spent = 0, last = 0, tick = 0, busy = false, state: 'wait' | 'run' | 'send' | 'done' | 'off' = 'wait';
  const paint = () => ring.paint(state === 'done' ? 1 : state === 'off' ? 0 : Math.min(1, spent / need), state === 'done' ? '✓' : state === 'off' ? '-' : String(Math.max(0, Math.ceil((need - spent) / 1000))), state === 'done' ? '받았어요' : state === 'off' ? '오늘은 끝' : `+${fmtNum(pay.points)}P`, state === 'done');
  const word = () => set(say, state === 'done' ? '포인트를 받았어요.' : state === 'off' ? '오늘 받을 수 있는 영상 포인트를 다 받았어요.' : tr('이 광고 글을 {0}초 보면 포인트가 쌓여요.').replace('{0}', String(pay.seconds)));
  const send = async () => {
    state = 'send'; clearInterval(tick);
    try { const r = await api.raw<{ credited: number; rewarded: boolean; points: number }>('POST', '/v1/videos/sns/done', { id: x.id }); state = r.rewarded ? 'done' : 'off'; if (r.rewarded) { x.rewarded = true; got(); } if (r.credited > 0) { toast(tr('포인트가 적립됐어요. +{0}P').replace('{0}', fmtNum(r.credited))); void refreshPoints(r.points); } word(); paint(); }
    catch (err) { state = 'wait'; set(say, err instanceof Error ? err.message : '지금은 확인하지 못했어요. 잠시 뒤 다시 해 주세요.'); }
  };
  const run = () => { const now = performance.now(); if (!document.hidden && !busy && last) spent += Math.min(now - last, 500); last = now; paint(); if (spent >= need + 300 && state === 'run') void send(); };
  const label = e ? '영상 보기' : tr('{0}에서 열기').replace('{0}', tr(snsName(x.url)));
  const see = () => { busy = true; play(x, () => { busy = false; }); }, go = e ? h('button', { type: 'button', class: 'btn btn--block', onclick: see }, label) : h('a', { class: 'btn btn--block', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, label);
  openModal(h('section', { class: 'sheet va-ad' }, h('div', { class: 'va-ad__top' }, ring.el, h('div', {}, h('small', {}, '광고'), h('h2', {}, raw(x.title)))), h('p', { class: 'va-copy' }, raw(x.text ?? '')), say, e ? h('button', { type: 'button', class: 'va-card', 'aria-label': label, onclick: see }, picOf(e)) : null, go, h('p', { class: 'muted' }, '영상은 끝까지 보거나 언제든 닫아도 돼요. 포인트는 광고 글을 본 것에만 드려요.')), { label: x.title, onClose: () => clearInterval(tick) });
  if (x.rewarded) state = 'done'; else if (pay.full) state = 'off';
  word(); paint(); if (state !== 'wait') return;
  void api.raw('POST', '/v1/videos/sns/start', { id: x.id }).then(() => { state = 'run'; last = performance.now(); tick = window.setInterval(run, 100); }, (err) => set(say, err instanceof Error ? err.message : '지금은 확인하지 못했어요. 잠시 뒤 다시 해 주세요.'));
}
const picOf = (e: ReturnType<typeof embedOf>) => h('span', { class: 'va-pic is-wide' }, e && HAVE.includes(e.id) ? h('img', { src: `./promo/sns-${e.id}.webp`, alt: '', loading: 'lazy' }) : icPlay());
function snsCard(x: Sns, pay: { points: number; seconds: number; full: boolean } | null, got: () => void): HTMLElement {
  const e = embedOf(x.url), pic = picOf(e), say = h('span', {}, h('b', {}, raw(x.title)), h('small', {}, snsName(x.url)));
  if (pay && x.text && x.id) {
    const tag = h('i', {}), mark = () => { tag.className = x.rewarded ? 'is-got' : 'num'; set(tag, x.rewarded ? '받았어요' : tr('광고 {0}초 +{1}P').replace('{0}', String(pay.seconds)).replace('{1}', fmtNum(pay.points))); }; mark(); pic.append(tag);
    return h('button', { type: 'button', class: 'va-card', onclick: () => openAd(x, pay, () => { mark(); got(); }) }, pic, say);
  }
  return e ? h('button', { type: 'button', class: 'va-card', onclick: () => play(x) }, pic, say) : h('a', { class: 'va-card', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, pic, say);
}
export function videoAdsPage(): Page {
  const el = h('div', { class: 'va' });
  async function load() {
    el.replaceChildren(loading(3));
    try {
      const [sum, feed, sns, ad] = await Promise.all([api.summary(), api.videoFeed(), api.raw<Links>('GET', '/v1/videos/sns').catch((): Links => ({ list: [] })), import('../talk/ad-pages.ts')]);
      const s = sum.video, list = feed.filter((v) => v.src && v.ad), left = Math.max(0, s.dailyLimit - s.todayVideos), pay = sns.points ? { points: sns.points, seconds: sns.seconds ?? 10, full: left === 0 } : null, earn = !!pay && sns.list.some((x) => x.text);
      const card = (v: VideoItem) => h('li', {}, h('a', { class: 'va-card', href: `#/videos?v=${encodeURIComponent(v.id)}&k=ad` }, h('span', { class: 'va-pic' }, h('video', { src: `${srcOf(v)}#t=0.5`, preload: 'metadata', muted: true, playsinline: true, tabindex: '-1', 'aria-hidden': 'true' }), h('i', { class: v.rewarded ? 'is-got' : 'num' }, v.rewarded ? '받았어요' : `+${fmtNum(s.adPoints)}P`), h('time', { class: 'num' }, fmtClock(v.durationMs))), h('span', {}, h('b', {}, raw(v.title)), h('small', {}, raw(v.store)))));
      const count = h('b', { class: 'num' }), bar = h('progress', { max: s.dailyLimit, 'aria-label': '오늘 본 영상' }), rest = h('small', {});
      const tally = () => { const n = Math.max(0, s.dailyLimit - s.todayVideos); set(count, tr('{0}편').replace('{0}', String(s.todayVideos))); bar.value = s.todayVideos; set(rest, n ? tr('오늘 {0}편 더 받을 수 있어요').replace('{0}', String(n)) : '오늘 받을 수 있는 영상 포인트를 다 받았어요.'); if (pay) pay.full = n === 0; }; tally();
      const mine = [
        TALK || list.length || earn ? h('section', { class: 'va-sum', 'aria-label': '오늘 본 영상' }, h('small', {}, '오늘 포인트를 받은 영상'), count, bar, rest) : null,
        list.length ? h('section', {}, h('h2', {}, '끝까지 보면 포인트가 쌓여요'), h('ul', { class: 'va-grid' }, ...list.map(card))) : null].filter((x) => x !== null);
      el.replaceChildren(...mine,
        ...(sns.list.length ? [h('section', {}, h('h2', {}, '까까바 공식 영상'), h('p', { class: 'muted' }, earn ? tr('광고 글을 {0}초 보면 포인트가 쌓여요. 영상은 원할 때만 보면 돼요.').replace('{0}', String(pay!.seconds)) : '유튜브와 SNS 영상은 포인트 없이 보는 영상이에요.'), h('ul', { class: list.length ? 'va-grid is-sns' : 'va-grid is-sns is-lead' }, ...sns.list.map((x) => h('li', {}, snsCard(x, pay, () => { s.todayVideos++; tally(); })))))] : []),
        h('section', {}, h('h2', {}, '공식 채널에서 더 보기'), h('nav', { class: 'va-ch', 'aria-label': '공식 채널에서 더 보기' }, ...ad.LINKS.filter(([t]) => CHANNELS.includes(t)).map(([t, u]) => h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' }, t)))));
    } catch { el.replaceChildren(retryView(load)); }
  }
  void load();
  return { el, title: '영상 광고' };
}
