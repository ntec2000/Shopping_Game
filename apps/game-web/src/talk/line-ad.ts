/**
 * 메시지 아래 광고줄(스위치 lineads). 한 사람이 이어 보낸 글의 마지막 글 아래(보낸 사람·받은 사람 모두)에 작은 한 줄을 각자 기기에서 그린다.
 * 대화 내용은 어디에도 보내지 않는다. 누르면 광고 페이지에서 10초를 보고 서버가 확인하면 포인트를 준다.
 * 설정 › 채팅에서 끌 수 있다(이 기기에만 저장).
 */
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { h, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';

interface LineAd { id: string; title: string; body: string; img: string; href: string }
interface Live { ads: LineAd[]; waitMs?: number; got?: string[]; left?: number; points?: number }

const OFF = 'kkb-lineads-off';
let live: Live | null = null, asked = false;
const rows = new Map<string, HTMLElement>();

export const lineAdsOff = () => { try { return localStorage.getItem(OFF) === '1'; } catch { return false; } };
export function setLineAdsOff(off: boolean) { try { if (off) localStorage.setItem(OFF, '1'); else localStorage.removeItem(OFF); } catch { /* 저장 못 하면 이번만 */ } rows.clear(); }

async function refresh() {
  await loadFeatures(); if (!featureOn('lineads')) { live = { ads: [] }; return; }
  live = await api.raw<Live>('GET', '/v1/lineads').catch(() => ({ ads: [] }));
}

/** 한 줄. 아직 못 불러왔으면 부르고 이번에는 비워 둔다(다음에 그릴 때 나온다) */
export function lineAdRow(msgId: string, mine = true): HTMLElement | null {
  if (lineAdsOff()) return null;
  if (!live) { if (!asked) { asked = true; void refresh(); } return null; }
  if (!live.ads.length) return null;
  const had = rows.get(msgId); if (had) return had;
  let n = 0; for (const ch of msgId) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  const ad = live.ads[n % live.ads.length]!, got = live.got?.includes(ad.id), full = live.left === 0;
  const el = h('li', { class: mine ? 'line-ad' : 'line-ad is-you', 'data-ad': ad.id },
    h('button', { type: 'button', class: 'line-ad__b', onclick: () => openLineAd(ad) },
      h('small', { class: 'line-ad__tag' }, '광고'), h('span', { class: 'line-ad__t' }, ad.title, ad.body ? ` · ${ad.body}` : ''),
      h('b', { class: 'line-ad__go' }, got ? tr('오늘 받았어요') : full ? tr('오늘 횟수를 다 썼어요') : tr('보고 포인트 받기'))));
  rows.set(msgId, el); return el;
}

/** 광고 페이지: 10초 원형 타이머(화면을 벗어나면 멈춤) → 서버 확인 → 받았을 때만 '포인트가 적립됐어요' */
export function openLineAd(ad: LineAd) {
  const wait = live?.waitMs ?? 10_000, got = live?.got?.includes(ad.id), full = live?.left === 0;
  const R = 26, L = 2 * Math.PI * R, NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 64 64'); svg.setAttribute('class', 'line-ad__ring'); svg.setAttribute('aria-hidden', 'true');
  const ring = (cls: string) => { const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', '32'); c.setAttribute('cy', '32'); c.setAttribute('r', String(R)); c.setAttribute('class', cls); svg.append(c); return c; };
  ring('line-ad__bg'); const bar = ring('line-ad__fg'); bar.style.strokeDasharray = String(L); bar.style.strokeDashoffset = String(L);
  const sec = h('b', { class: 'line-ad__sec' }, String(Math.ceil(wait / 1000))), status = h('p', { class: 'line-ad__st', role: 'status' }, got ? tr('오늘은 이 광고 포인트를 이미 받았어요.') : full ? tr('오늘 받을 수 있는 광고 포인트를 다 받았어요.') : tr('{0}초 동안 보면 포인트가 쌓여요.').replace('{0}', String(Math.ceil(wait / 1000))));
  const link = ad.href ? (ad.href.startsWith('https://')
    ? h('a', { class: 'btn btn--line btn--block', href: ad.href, target: '_blank', rel: 'noopener noreferrer' }, tr('자세히 보기'))
    : h('a', { class: 'btn btn--line btn--block', href: ad.href, onclick: () => m.close() }, tr('자세히 보기'))) : null;
  const close = h('button', { type: 'button', class: 'btn btn--block', onclick: () => m.close() }, '닫기');
  const body = h('section', { class: 'sheet line-ad__page' }, h('small', { class: 'line-ad__tag' }, '광고'), h('h2', {}, ad.title),
    ad.img ? h('img', { class: 'line-ad__img', src: ad.img, alt: '' }) : null, ad.body ? h('p', {}, ad.body) : null,
    h('div', { class: 'line-ad__timer' }, svg, sec), status, link, close);
  let spent = 0, last = performance.now(), raf = 0, done = got || full;
  const m = openModal(body, { label: tr('광고'), onClose: () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); } });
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
    if (p < 1) raf = requestAnimationFrame(tick); else void finish();
  };
  if (done) { bar.style.strokeDashoffset = '0'; sec.textContent = '0'; return; }
  void api.raw('POST', '/v1/ads/view', { id: ad.id }).then(() => { last = performance.now(); raf = requestAnimationFrame(tick); },
    (e) => set(status, e instanceof Error ? e.message : tr('지금은 광고를 열지 못했어요.')));
}
