/** 영상 광고 보기: 오늘 받은 영상 포인트, 끝까지 보면 포인트를 주는 영상, 까까바 공식 채널 영상(포인트 없음) */
import { api, type VideoItem } from '../api/index.ts';
import { fmtClock, fmtNum, h, raw, tr } from '../ui/dom.ts';
import { icPlay } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { srcOf } from '../ui/ad-watch.ts';
import { embedOf, snsName } from '../talk/app/clip-link.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import './videos.css';

interface Sns { url: string; title: string }
const CHANNELS = ['유튜브', '인스타그램', '틱톡', '스레드', '네이버 블로그'];
const HAVE = ['HF2DYjcrrGY', 'oTEhWTMz_tM', 'I7fpN-Fjt7E', 'KV8H3iMV8QU', 'MPPiDvcal38', 'FMKX3ish2jA', 'XppwKyP3_Ok']; // 표지를 앱에 넣어 둔 공식 영상(public/promo/sns-*)

/** 유튜브·틱톡은 공식 플레이어로 앱 안에서. 누르기 전에는 그쪽에 아무것도 부르지 않는다 */
function play(x: Sns) {
  const e = embedOf(x.url)!;
  openModal(h('section', { class: 'sheet va-play' }, h('h2', {}, raw(x.title)), h('iframe', { class: e.tall ? 'is-tall' : '', src: e.src, title: x.title, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }),
    h('a', { class: 'btn btn--ghost btn--block', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, tr('{0}에서 열기').replace('{0}', tr(e.from)))), { label: x.title });
}
function snsCard(x: Sns): HTMLElement {
  const e = embedOf(x.url), pic = h('span', { class: 'va-pic is-wide' }, e && HAVE.includes(e.id) ? h('img', { src: `./promo/sns-${e.id}.webp`, alt: '', loading: 'lazy' }) : icPlay()), say = h('span', {}, h('b', {}, raw(x.title)), h('small', {}, snsName(x.url)));
  return e ? h('button', { type: 'button', class: 'va-card', onclick: () => play(x) }, pic, say) : h('a', { class: 'va-card', href: x.url, target: '_blank', rel: 'noopener noreferrer' }, pic, say);
}
export function videoAdsPage(): Page {
  const el = h('div', { class: 'va' });
  async function load() {
    el.replaceChildren(loading(3));
    try {
      const [sum, feed, sns, ad] = await Promise.all([api.summary(), api.videoFeed(), api.raw<{ list: Sns[] }>('GET', '/v1/videos/sns').catch(() => ({ list: [] as Sns[] })), import('../talk/ad-pages.ts')]);
      const s = sum.video, list = feed.filter((v) => v.src && v.ad), left = Math.max(0, s.dailyLimit - s.todayVideos);
      const card = (v: VideoItem) => h('li', {}, h('a', { class: 'va-card', href: `#/videos?v=${encodeURIComponent(v.id)}&k=ad` }, h('span', { class: 'va-pic' }, h('video', { src: `${srcOf(v)}#t=0.5`, preload: 'metadata', muted: true, playsinline: true, tabindex: '-1', 'aria-hidden': 'true' }), h('i', { class: v.rewarded ? 'is-got' : 'num' }, v.rewarded ? '받았어요' : `+${fmtNum(s.adPoints)}P`), h('time', { class: 'num' }, fmtClock(v.durationMs))), h('span', {}, h('b', {}, raw(v.title)), h('small', {}, raw(v.store)))));
      // 까까바 영상은 공식 SNS 링크가 바탕이다. 포인트 자리는 우리 서버에 올린 광고 영상이 있을 때만 보인다
      const mine = list.length ? [
        h('section', { class: 'va-sum', 'aria-label': '오늘 본 영상' }, h('small', {}, '오늘 포인트를 받은 영상'), h('b', { class: 'num' }, tr('{0}편').replace('{0}', String(s.todayVideos))), h('progress', { max: s.dailyLimit, value: s.todayVideos, 'aria-label': '오늘 본 영상' }), h('small', {}, left ? tr('오늘 {0}편 더 받을 수 있어요').replace('{0}', String(left)) : '오늘 받을 수 있는 영상 포인트를 다 받았어요.')),
        h('section', {}, h('h2', {}, '끝까지 보면 포인트가 쌓여요'), h('ul', { class: 'va-grid' }, ...list.map(card)))] : [];
      el.replaceChildren(...mine,
        ...(sns.list.length ? [h('section', {}, h('h2', {}, '까까바 공식 영상'), h('p', { class: 'muted' }, '유튜브와 SNS 영상은 포인트 없이 보는 영상이에요.'), h('ul', { class: list.length ? 'va-grid is-sns' : 'va-grid is-sns is-lead' }, ...sns.list.map((x) => h('li', {}, snsCard(x)))))] : []),
        h('section', {}, h('h2', {}, '공식 채널에서 더 보기'), h('nav', { class: 'va-ch', 'aria-label': '공식 채널에서 더 보기' }, ...ad.LINKS.filter(([t]) => CHANNELS.includes(t)).map(([t, u]) => h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' }, t)))));
    } catch { el.replaceChildren(retryView(load)); }
  }
  void load();
  return { el, title: '영상 광고' };
}
