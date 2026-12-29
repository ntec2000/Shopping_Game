import { play } from './sfx.ts';
import { modalOpen } from './modal.ts';
import { api, type Ad } from '../api/index.ts';
import { h, prefersReducedMotion, tr } from './dom.ts';
import { emoji3d } from './emoji3d.ts';

/** 큰 배너 오른쪽 3D 그림: 광고가 가리키는 화면에 맞춰 고른다 */
export const AD_ART: Record<string, string> = { '#/lotto': '🍀', '#/ad-info': '📣', '#/exchange': '🎟️', '#/live': '🔨', '#/videos': '📺', '#/me': '💰', '#/': '📅', '#/play': '🎮', '#/prize': '🎁' };
import { cardDeck } from './deck.ts';
import { featureOn, loadFeatures, routeOn } from './features.ts';
import { adLeft, watchCap } from './ad-cap.ts';
import { kstClock, liveNow, mmss, nextAuctionMs } from './live-time.ts';

/** 광고 목록은 한 번만 받아 둔다 (공개 목록, 실패하면 광고 자리를 비운다) */
let cache: Promise<Ad[]> | null = null;
// 꺼 둔 기능(예: 경매)으로 가는 광고는 보이지 않는다
let mine: Promise<Ad[]> | null = null;
if (typeof window !== 'undefined') window.addEventListener('kkb-talk', () => { mine = null; }); // 로그인·로그아웃하면 다시 받는다
/** 내 정보에 맞춘 광고(스위치 adtarget): 로그인한 회원만, 서버가 골라 준다. 동의를 거두면 다음에 받을 때 빠진다 */
const loadMine = () => featureOn('adtarget') ? (mine ??= api.raw<{ ads: Ad[] }>('GET', '/v1/ads/mine').then((r) => r.ads, () => { mine = null; return []; })) : Promise.resolve([] as Ad[]);
export const loadAds = () => (cache ??= api.ads().catch(() => { cache = null; return []; })).then(async (ads) => { await Promise.resolve().then(loadFeatures).catch(() => {}); return [...await loadMine(), ...ads].filter((x) => (!x.href?.startsWith('#/') || routeOn(x.href)) && adLeft(x)); }); // 오늘 볼 만큼 본 광고는 쉰다
/** 맞춤 광고를 다시 받게 한다(동의를 바꾼 뒤) */
export const forgetMine = () => { mine = null; };

/** 노출·누름 세기: 가게가 예약한 광고는 늘, 관리자 배너는 서버가 센다고 할 때만. 하루 횟수 제한은 이 기기에서 센다 */
export function watchAd(el: HTMLElement, ad: Ad) {
  watchCap(el, ad);
  const id = ad.id.startsWith('slot-') ? ad.id : ad.track ? `b-${ad.id}` : null;
  if (id) void import('../stats/seen.ts').then((x) => x.watchAd(el, id, !!ad.why)).catch(() => {});
}

export const safeHref = (href?: string) => (href && /^(#\/|https:\/\/)/.test(href) ? href : undefined);

/** 위·아래 광고 띠. 광고가 없으면 아무것도 보이지 않는다 */
export function adSlot(slot: 'top' | 'bottom'): HTMLElement {
  const box = h('aside', { class: `adslot adslot--${slot}`, 'aria-label': slot === 'top' ? '위쪽 광고' : '아래쪽 광고' });
  void loadAds().then((ads) => {
    const ad = ads.find((a) => a.slot === slot);
    if (!ad) { box.remove(); return; }
    const href = safeHref(ad.href);
    const ext = href?.startsWith('https://');
    const card = h(href ? 'a' : 'div', { class: `adban adban--${ad.tone ?? 'purple'}`, href, target: ext ? '_blank' : undefined, rel: ext ? 'noopener noreferrer' : undefined },
      h('span', { class: 'adban__label' }, ad.label ?? '광고'),
      h('span', { class: 'adban__text' }, h('b', {}, ad.title), ad.body ? h('small', {}, ad.body) : null),
      ad.cta ? h('span', { class: 'adban__cta' }, ad.cta) : null);
    box.append(card); watchAd(card, ad);
    const w = whyLink(ad); if (w) box.append(w);
    if (href === '#/live') box.append(liveClockLine(box)); // 경매 광고: 지금 시각 + 다음 경매까지
  });
  return box;
}

/** 맞춤 광고 아래 '왜 보이나요 · 끄기' 길. 광고 카드가 링크라 그 안에 넣지 않고 옆에 둔다 */
const whyLink = (ad: Ad) => ad.why ? h('a', { class: 'adban__why', href: '#/my-info' }, tr(ad.why), ' · ', tr('맞춤 광고 끄기')) : null;

/** 광고 한 장 (띠·슬라이드·목록 사이 광고가 함께 쓴다) */
function adCard(ad: Ad, cls: string): HTMLElement {
  const href = safeHref(ad.href), ext = href?.startsWith('https://');
  const el = h(href ? 'a' : 'div', { class: `${cls} ${cls}--${ad.tone ?? 'purple'}`, href, target: ext ? '_blank' : undefined, rel: ext ? 'noopener noreferrer' : undefined },
    h('span', { class: `${cls}__label` }, ad.why ? tr('맞춤 광고') : ad.label ?? '광고'),
    h('b', { class: `${cls}__t` }, ad.title), ad.body ? h('small', { class: `${cls}__s` }, ad.body) : null,
    ad.cta ? h('span', { class: `${cls}__cta` }, `${ad.cta} ›`) : null);
  watchAd(el, ad);
  return el;
}

/**
 * 넘겨 보는 광고 배너 (쿠팡·네이버 첫 화면 큰 배너 방식, Vant Swipe 구성 참고).
 * CSS scroll-snap으로 손가락으로 넘기고, 4.5초마다 저절로 넘어간다.
 * 손을 대거나 포커스가 있거나 "움직임 줄이기"면 멈춘다. 화면에서 빠지면 타이머를 끈다.
 */
export function adCarousel(slot: 'top' | 'bottom' = 'top'): HTMLElement {
  const box = h('section', { class: 'adswipe', 'aria-roledescription': 'carousel', 'aria-label': '광고 배너' });
  void loadAds().then((ads) => {
    const list = ads.filter((a) => a.slot === slot);
    if (!list.length) { box.remove(); return; }
    const track = h('div', { class: 'adswipe__track' }, ...list.map((a, i) => {
      const c = adCard(a, 'adsl'); c.append(emoji3d(AD_ART[a.href?.split('?')[0] ?? ''] ?? '🎁', 84, 'adsl__art')); c.setAttribute('aria-roledescription', 'slide'); c.setAttribute('aria-label', `${i + 1} / ${list.length}: ${tr(a.title)}`); return c; }));
    const count = h('span', { class: 'adswipe__count num', 'aria-hidden': 'true' }, `1 / ${list.length}`);
    const dots = h('div', { class: 'adswipe__dots', 'aria-hidden': 'true' }, ...list.map((_, i) => h('i', { class: i ? '' : 'on' })));
    box.append(track); const w = list.find((a) => a.why), wl = w && whyLink(w); if (wl) { if (box.parentNode) box.after(wl); else box.append(wl); } // 넘겨 보는 띠 밖 아래에 한 줄
    if (list.length < 2) return;
    box.append(count, dots);
    let idx = 0, hold = false;
    const paint = () => { count.textContent = `${idx + 1} / ${list.length}`; [...dots.children].forEach((d, i) => d.classList.toggle('on', i === idx)); };
    track.addEventListener('scroll', () => { const w = track.clientWidth || 1; const n = Math.round(track.scrollLeft / w); if (n !== idx) { idx = n; paint(); } }, { passive: true });
    // 손가락으로 넘기면 pointerup 대신 pointercancel이 온다. 터치 뒤에 남는 포커스나 가짜 마우스로는 멈춰 있지 않는다
    for (const [ev, v] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['focusout', false], ['pointerleave', false]] as const) box.addEventListener(ev, () => { hold = v; });
    box.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hold = true; }); box.addEventListener('focusin', (e) => { if ((e.target as Element).matches(':focus-visible')) hold = true; });
    if (prefersReducedMotion()) return;
    const t = setInterval(() => {
      if (!box.isConnected) { clearInterval(t); return; }
      if (hold || document.hidden) return;
      idx = (idx + 1) % list.length; track.scrollTo({ left: idx * track.clientWidth, behavior: 'smooth' }); paint();
    }, 4500);
  });
  return box;
}

/** 목록 사이 광고 (네이버 피드 중간 광고처럼 "광고" 꼬리표를 붙인다). n번째 광고를 돌려 가며 보인다 */
export function adFeed(n = 0): HTMLElement {
  const box = h('aside', { class: 'adfeed', 'aria-label': '광고' });
  void loadAds().then((ads) => {
    const list = ads.filter((a) => a.slot === 'bottom').concat(ads.filter((a) => a.slot === 'top'));
    const ad = list[n % (list.length || 1)];
    if (!ad) { box.remove(); return; }
    box.append(adCard(ad, 'adf')); const w = whyLink(ad); if (w) box.append(w);
  });
  return box;
}

/** 톡 앱 목록 맨 위 광고 한 장: 글 왼쪽, 그림 오른쪽. 등록된 광고만 보이고 대화 내용은 보지 않는다 */
export function adTop(n = 0): HTMLElement {
  const box = h('aside', { class: 'k-ad', 'aria-label': '광고' });
  void loadAds().then((ads) => {
    const list = ads.filter((a) => a.slot !== 'popup'), ad = list[n % (list.length || 1)];
    if (!ad) return;
    const c = adCard(ad, 'k-adc'); c.append(emoji3d(AD_ART[ad.href?.split('?')[0] ?? ''] ?? '🎁', 64, 'k-adc__art')); box.append(c); const w = whyLink(ad); if (w) box.append(w);
  });
  return box;
}

/** 지금 시각 · 다음 경매 시작까지 남은 시간 (1초마다, 화면에서 빠지면 멈춤) */
export function liveClockLine(host: HTMLElement): HTMLElement {
  const now = h('b', { class: 'num' }), left = h('b', { class: 'num' });
  const el = h('p', { class: 'adclock', 'aria-live': 'off' }, h('span', {}, '지금 '), now, h('i', { 'aria-hidden': 'true' }, ' · '), h('span', {}, ''), left);
  const lab = el.children[3] as HTMLElement;
  const tick = () => { if (!host.isConnected && el.dataset.on) { clearInterval(t); return; } el.dataset.on = '1';
    now.textContent = kstClock(); if (liveNow()) { lab.textContent = tr('경매 '); left.textContent = tr('진행 중'); el.classList.add('is-live'); } else { el.classList.remove('is-live'); lab.textContent = tr('다음 경매 시작까지 '); left.textContent = mmss(nextAuctionMs()); } };
  const t = setInterval(tick, 1000); tick(); return el;
}

/** 공지·광고 카드 더미: 하루 한 번, 홈에서 연다 */
const KEY = 'kkb-popup-day';
export async function maybeShowNotices(day: string) {
  try { if (localStorage.getItem(KEY) === day) return; } catch { /* 저장소 없음: 매번 보여도 괜찮다 */ }
  const ads = (await loadAds()).filter((a) => a.slot === 'popup');
  if (!ads.length) return;
  // 출석 팝업 같은 다른 팝업이 먼저 떠 있으면 닫힌 뒤에 보여 준다
  await new Promise((r) => setTimeout(r, 700));
  while (modalOpen()) await new Promise((r) => document.addEventListener('kkb-modal', r, { once: true }));
  if (!location.hash || location.hash === '#/' || location.hash === '#') { /* 홈에 있을 때만 */ } else return;
  play('popup');
  cardDeck(ads.map((a) => ({ label: a.label ?? '공지', title: a.title, body: a.body ?? '', href: safeHref(a.href), cta: a.cta })), {
    onClose: (hideToday) => { if (hideToday) try { localStorage.setItem(KEY, day); } catch { /* 무시 */ } },
  });
}
