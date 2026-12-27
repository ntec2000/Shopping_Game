// 경매 상품 상세: 리셀·리퍼브·가격비교 몰의 "항목 구성"만 참고 (상태 등급, 정가 대비, 가격 추이, 검수, 구성품, 알림).
// 값은 모두 게임용 예시이고, 가격 추이도 실제 거래 기록이 아니라 상품 id로 만든 예시 곡선이다.
import type { Auction } from '../api/index.ts';
import { fmtWon, h, svg, toast, tr } from './dom.ts';

const COND_TONE: Record<string, string> = { 새상품: 'new', 미개봉: 'new', '이월 새상품': 'new', 전시: 'disp', 리퍼브: 'refurb' };
const COND_HELP: Record<string, string> = {
  새상품: '포장을 뜯지 않은 정상 판매 상품', 미개봉: '포장을 뜯지 않은 상품', '이월 새상품': '지난 시즌 모델, 사용하지 않은 상품',
  전시: '매장에 전시했던 상품, 작은 흠집이 있을 수 있음', 리퍼브: '반품 후 점검·수리를 마친 상품',
};

/** 상품 id로 만든 30일 예시 가격 곡선 (같은 상품은 늘 같은 모양). 마지막 값 = 시작가 */
export function sampleTrend(id: string, last: number, list: number, days = 30): number[] {
  let s = 0; for (const c of id) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const hi = Math.max(list, last * 1.05), pts: number[] = [];
  let v = hi;
  for (let i = 0; i < days; i++) { v = Math.min(hi, Math.max(last * 0.97, v + (r() - 0.58) * last * 0.04)); pts.push(v); }
  pts[days - 1] = last;
  return pts.map((x) => Math.round(x / 1000) * 1000);
}

function trendChart(pts: number[]) {
  const W = 300, H = 72, min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const xy = pts.map((v, i) => [(i / (pts.length - 1)) * W, H - 6 - ((v - min) / span) * (H - 12)] as const);
  const d = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const lo = pts.indexOf(min);
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'adt-chart', role: 'img', 'aria-label': `30일 예시 가격 추이, 최저 ${min}원 최고 ${max}원` },
    svg('path', { d: `${d}L${W},${H}L0,${H}Z`, class: 'adt-chart__area' }), svg('path', { d, class: 'adt-chart__line' }),
    svg('circle', { cx: xy[lo]![0], cy: xy[lo]![1], r: 4, class: 'adt-chart__lo' }));
}

const WATCH = 'kkb-auction-watch';
const watched = (): string[] => { try { return JSON.parse(localStorage.getItem(WATCH) || '[]') as string[]; } catch { return []; } };

export function auctionDetail(a: Auction) {
  const sp = a.spec!, start = Number(a.startPrice), off = sp.listPrice > start ? Math.round((1 - start / sp.listPrice) * 100) : 0;
  const pts = sampleTrend(a.id, start, sp.listPrice), min = Math.min(...pts), max = Math.max(...pts);
  let on = watched().includes(a.id);
  const bell = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(on) }, on ? '알림 받는 중' : '경매 열리면 알림');
  bell.addEventListener('click', () => {
    on = !on; const list = watched().filter((x) => x !== a.id); if (on) list.push(a.id);
    try { localStorage.setItem(WATCH, JSON.stringify(list.slice(-30))); } catch { /* 무시 */ }
    bell.setAttribute('aria-pressed', String(on)); bell.textContent = tr(on ? '알림 받는 중' : '경매 열리면 알림');
    toast(on ? '이 상품 경매가 열리면 알려 드릴게요 (미리보기)' : '알림을 껐어요');
  });
  const photos = (a.photos ?? (a.img ? [a.img] : [])).filter(Boolean);
  const gallery: HTMLElement | null = photos.length > 1 ? h('div', { class: 'adt-gallery', role: 'list', 'aria-label': `${a.name} 사진 ${photos.length}장` },
    ...photos.map((p, i) => h('div', { role: 'listitem' }, h('button', { type: 'button', 'aria-label': tr('{0}번째 사진 크게 보기').replace('{0}', String(i + 1)), onclick: () => void import('./photo-show.ts').then((m) => m.openPics(photos.map((src) => ({ src, alt: a.name })), i, '사진', gallery!.children)) }, h('img', { src: p, alt: '', loading: 'lazy', decoding: 'async' }))))) : null;
  return h('details', { class: 'detail adt', open: true },
    h('summary', {}, '상품 상세'), gallery,
    h('div', { class: 'adt-top' },
      h('span', { class: `adt-cond adt-cond--${COND_TONE[sp.condition] ?? 'new'}` }, sp.condition),
      h('small', { class: 'muted' }, COND_HELP[sp.condition] ?? '')),
    h('dl', { class: 'adt-price num' },
      h('div', {}, h('dt', {}, '정가(예시)'), h('dd', { class: 'adt-strike' }, fmtWon(sp.listPrice))),
      h('div', {}, h('dt', {}, '경매 시작가'), h('dd', {}, fmtWon(start), off ? h('b', { class: 'adt-off' }, ` ${off}%↓`) : null))),
    a.detail ? h('p', {}, a.detail) : null,
    h('div', { class: 'adt-sec' }, h('h3', {}, '30일 가격 추이 ', h('small', { class: 'muted' }, '예시')), trendChart(pts),
      h('p', { class: 'muted num adt-range' }, `최저 ${fmtWon(min)} · 최고 ${fmtWon(max)}`)),
    h('div', { class: 'adt-sec' }, h('h3', {}, '검수 항목'), h('ul', { class: 'adt-checks' }, ...sp.checks.map((c) => h('li', {}, c)))),
    h('div', { class: 'adt-sec' }, h('h3', {}, '구성품'), h('div', { class: 'adt-box' }, ...sp.box.map((b) => h('span', { class: 'chip' }, b)))),
    sp.warranty ? h('p', { class: 'muted' }, `보증: ${sp.warranty}`) : null,
    h('div', { class: 'adt-sec' }, bell),
    a.credit ? h('p', { class: 'muted adt-credit' }, `사진: ${a.credit}`, a.sourceUrl ? h('a', { href: a.sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, ' 원문 보기') : null) : null,
    h('p', { class: 'muted' }, '게임용 예시 상품이에요. 정가·가격 추이·검수 항목은 예시 값이에요.'));
}
