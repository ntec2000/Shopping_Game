/**
 * 메시지 아래 광고줄(스위치 lineads). 한 사람이 이어 보낸 글의 마지막 글 아래(보낸 사람·받은 사람 모두)에 작은 한 줄을 각자 기기에서 그린다.
 * 대화 내용은 어디에도 보내지 않는다. 누르면 광고 페이지에서 10초를 보고 서버가 확인하면 포인트를 준다.
 * 설정 › 채팅에서 끌 수 있다(이 기기에만 저장).
 */
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import type { VideoItem } from '../api/types.ts';
import { h, set, toast, tr } from '../ui/dom.ts';
import { promoOf, type LineAd } from './app/promo.ts';
import { openModal } from '../ui/modal.ts';

interface Live { ads: LineAd[]; waitMs?: number; got?: string[]; left?: number; points?: number; clips?: VideoItem[]; clipPoints?: number }

const OFF = 'kkb-lineads-off';
let live: Live | null = null, asked = false;
const rows = new Map<string, HTMLElement>();

export const lineAdsOff = () => { try { return localStorage.getItem(OFF) === '1'; } catch { return false; } };
export function setLineAdsOff(off: boolean) { try { if (off) localStorage.setItem(OFF, '1'); else localStorage.removeItem(OFF); } catch { /* 저장 못 하면 이번만 */ } rows.clear(); }

async function refresh() {
  await loadFeatures(); if (!featureOn('lineads')) { live = { ads: [] }; return; }
  live = await api.raw<Live>('GET', '/v1/lineads').catch(() => ({ ads: [] }));
  // 팝업 자리에 올린 영상이 있으면 사진 대신 영상을 튼다. 못 불러오면 사진 광고 그대로
  if (live.ads.length && featureOn('video')) void Promise.all([api.videoFeed(), api.summary()]).then(([list, s]) => { if (live && s.video.todayVideos < s.video.dailyLimit) { live.clips = list.filter((v) => v.spot && v.src); live.clipPoints = s.video.adPoints; rows.clear(); } }).catch(() => {});
}

/** 한 줄. 아직 못 불러왔으면 부르고 이번에는 비워 둔다(다음에 그릴 때 나온다) */
export function lineAdRow(msgId: string, mine = true): HTMLElement | null {
  if (lineAdsOff()) return null;
  if (!live) { if (!asked) { asked = true; void refresh(); } return null; }
  if (!live.ads.length) return null;
  const had = rows.get(msgId); if (had) return had;
  let n = 0; for (const ch of msgId) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  const ad = live.ads[n % live.ads.length]!, got = live.got?.includes(ad.id), full = live.left === 0, promo = promoOf(ad, n >>> 8), clip = !!promo && !!live.clips?.some((v) => v.spot === promo[0] && !v.rewarded); // 영상이 남아 있으면 아직 받을 수 있다
  const el = h('li', { class: mine ? 'line-ad' : 'line-ad is-you', 'data-ad': ad.id },
    h('button', { type: 'button', class: 'line-ad__b', onclick: () => void openLineAd(ad, promo?.[0]) },
      h('small', { class: 'line-ad__tag' }, '광고'), h('span', { class: 'line-ad__t' }, ...(promo ? [promo[1], ' · ', h('span', {}, promo[2])] : [ad.title, ad.body ? ` · ${ad.body}` : ''])),
      h('b', { class: 'line-ad__go' }, clip ? tr('보고 포인트 받기') : got ? tr('오늘 받았어요') : full ? tr('오늘 횟수를 다 썼어요') : tr('보고 포인트 받기'))));
  rows.set(msgId, el); return el;
}

/** 영상이 든 팝업: 같은 타이머가 영상 길이만큼 돌고, 끝까지 보면 영상 광고 포인트를 받는다 */
async function openClip(adView: typeof import('./ad-pages.ts').adView, page: import('./ad-pages.ts').AdPage, v: VideoItem, points: number) {
  const [{ srcOf, watch }, { playLoud, startMuted }] = await Promise.all([import('../ui/ad-watch.ts'), import('../ui/loud.ts')]);
  const video = h('video', { src: srcOf(v), playsinline: true, preload: 'auto' }), status = h('p', { class: 'adp-now', role: 'status' }, tr('영상을 끝까지 보면 {0}P가 쌓여요.').replace('{0}', String(points))); video.muted = startMuted();
  const sound = h('button', { type: 'button', class: 'adp-sound' }), paint = () => set(sound, video.muted ? '소리 켜기' : '소리 끄기'); paint(); sound.onclick = () => { video.muted = !video.muted; paint(); };
  video.onclick = () => { if (video.paused) void video.play().catch(() => {}); else video.pause(); };
  const w = watch(v, video, points, { end: (say) => { set(status, say); if (v.rewarded) rows.clear(); } });
  openModal(adView(page, w.ring, status, true, [video, sound]), { label: tr('광고'), onClose: () => w.stop() });
  void playLoud(video, video.muted).then(paint, () => set(status, '영상을 누르면 시작해요.'));
}

/** 광고 페이지: 왼쪽 위 작은 10초 타이머(화면을 벗어나면 멈춤) → 서버 확인 → 받았을 때만 '포인트가 적립됐어요' */
export async function openLineAd(ad: LineAd, promo?: 'guest' | 'owner' | 'partner') {
  const { adView, PAGES } = await import('./ad-pages.ts');
  const clip = promo && live?.clips?.find((v) => v.spot === promo && !v.rewarded);
  if (clip) return openClip(adView, PAGES[promo], clip, live?.clipPoints ?? 0);
  const wait = live?.waitMs ?? 10_000, got = live?.got?.includes(ad.id), full = live?.left === 0;
  const R = 18, L = 2 * Math.PI * R, NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 40 40'); svg.setAttribute('aria-hidden', 'true');
  const ring = () => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', '20'); c.setAttribute('cy', '20'); c.setAttribute('r', String(R)); svg.append(c); return c; };
  ring(); const bar = ring(); bar.style.strokeDasharray = String(L); bar.style.strokeDashoffset = String(L);
  const sec = h('span', {}, String(Math.ceil(wait / 1000))), status = h('p', { class: 'adp-now', role: 'status' }, got ? tr('오늘은 이 광고 포인트를 이미 받았어요.') : full ? tr('오늘 받을 수 있는 광고 포인트를 다 받았어요.') : tr('{0}초 동안 보면 포인트가 쌓여요.').replace('{0}', String(Math.ceil(wait / 1000))));
  const timer = h('div', { class: 'adp-timer', role: 'timer', 'aria-label': tr('남은 시간') }, sec); timer.prepend(svg);
  const page = promo ? PAGES[promo] : { img: ad.img, head: [ad.title], lead: ad.body, cta: ['자세히 보기', ad.href] as [string, string], fine: '' };
  let spent = 0, last = performance.now(), raf = 0, done = got || full;
  openModal(adView(page, timer, status, !!promo), { label: tr('광고'), onClose: () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); } });
  const vis = () => { last = performance.now(); }; // 다른 화면에 있던 시간은 세지 않는다
  document.addEventListener('visibilitychange', vis);
  const finish = async () => {
    try {
      const r = await api.raw<{ awarded: number; left: number }>('POST', '/v1/ads/confirm', { id: ad.id });
      if (live) { live.left = r.left; if (r.awarded > 0) live.got = [...(live.got ?? []), ad.id]; rows.clear(); }
      set(status, r.awarded > 0 ? tr('포인트가 적립됐어요. +{0}P').replace('{0}', String(r.awarded)) : r.left === 0 ? tr('오늘 받을 수 있는 광고 포인트를 다 받았어요.') : tr('오늘은 이 광고 포인트를 이미 받았어요.'));
      if (r.awarded > 0) toast(tr('포인트가 적립됐어요.'));
    } catch (e) { set(status, e instanceof Error ? e.message : tr('지금은 확인하지 못했어요. 잠시 뒤 다시 해 주세요.')); }
  };
  const tick = (t: number) => {
    if (!document.hidden) spent += Math.min(t - last, 250); last = t;
    const p = Math.min(1, spent / wait); bar.style.strokeDashoffset = String(L * (1 - p)); sec.textContent = String(Math.max(0, Math.ceil((wait - spent) / 1000)));
    if (p < 1) raf = requestAnimationFrame(tick); else { sec.textContent = '✓'; void finish(); }
  };
  if (done) { bar.style.strokeDashoffset = '0'; sec.textContent = '✓'; return; }
  void api.raw('POST', '/v1/ads/view', { id: ad.id }).then(() => { last = performance.now(); raf = requestAnimationFrame(tick); },
    (e) => set(status, e instanceof Error ? e.message : tr('지금은 광고를 열지 못했어요.')));
}
