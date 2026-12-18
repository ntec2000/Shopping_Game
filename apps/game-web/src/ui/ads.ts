import { play } from './sfx.ts';
import { modalOpen } from './modal.ts';
import { api, type Ad } from '../api/index.ts';
import { h } from './dom.ts';
import { cardDeck } from './deck.ts';
import { kstClock, liveNow, mmss, nextAuctionMs } from './live-time.ts';

/** 광고 목록은 한 번만 받아 둔다 (공개 목록, 실패하면 광고 자리를 비운다) */
let cache: Promise<Ad[]> | null = null;
export const loadAds = () => (cache ??= api.ads().catch(() => { cache = null; return []; }));

const safeHref = (href?: string) => (href && /^(#\/|https:\/\/)/.test(href) ? href : undefined);

/** 위·아래 광고 띠. 광고가 없으면 아무것도 보이지 않는다 */
export function adSlot(slot: 'top' | 'bottom'): HTMLElement {
  const box = h('aside', { class: `adslot adslot--${slot}`, 'aria-label': slot === 'top' ? '위쪽 광고' : '아래쪽 광고' });
  void loadAds().then((ads) => {
    const ad = ads.find((a) => a.slot === slot);
    if (!ad) { box.remove(); return; }
    const href = safeHref(ad.href);
    const ext = href?.startsWith('https://');
    box.append(h(href ? 'a' : 'div', { class: `adban adban--${ad.tone ?? 'purple'}`, href, target: ext ? '_blank' : undefined, rel: ext ? 'noopener noreferrer' : undefined },
      h('span', { class: 'adban__label' }, ad.label ?? '광고'),
      h('span', { class: 'adban__text' }, h('b', {}, ad.title), ad.body ? h('small', {}, ad.body) : null),
      ad.cta ? h('span', { class: 'adban__cta' }, ad.cta) : null));
    if (href === '#/live') box.append(liveClockLine(box)); // 경매 광고: 지금 시각 + 다음 경매까지
  });
  return box;
}

/** 지금 시각 · 다음 경매 시작까지 남은 시간 (1초마다, 화면에서 빠지면 멈춤) */
export function liveClockLine(host: HTMLElement): HTMLElement {
  const now = h('b', { class: 'num' }), left = h('b', { class: 'num' });
  const el = h('p', { class: 'adclock', 'aria-live': 'off' }, h('span', {}, '지금 '), now, h('i', { 'aria-hidden': 'true' }, ' · '), h('span', {}, ''), left);
  const lab = el.children[3] as HTMLElement;
  const tick = () => { if (!host.isConnected && el.dataset.on) { clearInterval(t); return; } el.dataset.on = '1';
    now.textContent = kstClock(); if (liveNow()) { lab.textContent = '경매 '; left.textContent = '진행 중'; el.classList.add('is-live'); } else { el.classList.remove('is-live'); lab.textContent = '다음 경매 시작까지 '; left.textContent = mmss(nextAuctionMs()); } };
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
