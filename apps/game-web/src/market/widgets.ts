/** v10 작은 조각: 홈 팝업 광고·타임세일·시즌 배너, 매장 추가 정보, 레벨 배지, 운영사 정보 */
import { api } from '../api/index.ts';
import { fmtWon, h, prefersReducedMotion, raw, toast, withBusy, tr, locale } from '../ui/dom.ts';
import { featureOn, routeOn } from '../ui/features.ts';
import { icBack } from '../ui/icons.ts';
import { TALK } from '../talk/flag.ts';
import { openModal, modalOpen } from '../ui/modal.ts';
import { showError } from '../pages/common.ts';
import { BIZ_PAGE, CO } from '../company.ts';
import { KEYWORDS, NOT_PARTY, REPORT_REASONS } from './rules.ts';
import type { Company, Level, PopupAd, Sale, Season, Seller, StoreExtras } from './types.ts';

const kst = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const hm = () => new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' });
export const fmtTime = (iso: string) => hm().format(new Date(iso));

/** 팝업 광고: 하루 1번, "광고" 표시, 닫기·오늘 하루 안 보기 */
const POP_KEY = 'kkb-adpop-day';
export async function maybeShowPopup() {
  if (!featureOn('popupAds')) return;
  try { if (localStorage.getItem(POP_KEY) === kst()) return; } catch { return; }
  let ad: PopupAd | null;
  try { ad = (await api.raw<{ ad: PopupAd | null }>('GET', '/v1/popup')).ad; } catch { return; }
  if (!ad || modalOpen() || location.hash.replace(/^#\/?$/, '') !== '') return;
  const hide = () => { try { localStorage.setItem(POP_KEY, kst()); } catch { /* 무시 */ } };
  const go = h('a', { class: 'btn btn--block btn--lg', href: `#/store/${encodeURIComponent(ad.storeId)}` }, '매장 보러 가기');
  const today = h('button', { type: 'button', class: 'btn btn--ghost btn--block' }, '오늘 하루 안 보기');
  const m = openModal(h('div', { class: 'pop-ad' },
    h('span', { class: 'pop-ad__label' }, ad.label),
    h('p', { class: 'pop-ad__store' }, ad.storeName),
    h('h2', { class: 'pop-ad__title' }, ad.title),
    ad.body ? h('p', { class: 'pop-ad__body' }, ad.body) : null,
    go, today,
    h('p', { class: 'pop-ad__note' }, '매장이 직접 신청한 광고예요. 하루에 한 번만 보여요.')), { label: `광고: ${ad.storeName}`, onClose: hide });
  void api.raw('POST', `/v1/popup/${ad.id}/view`).catch(() => {});
  go.addEventListener('click', () => { void api.raw('POST', `/v1/popup/${ad!.id}/click`).catch(() => {}); });
  today.addEventListener('click', () => m.close());
}

/** 홈 배너: 시즌 행사 + 진행 중 타임세일 */
export function homeBanners(): HTMLElement {
  const el = h('div', { class: 'v10-banners' });
  if (featureOn('season')) void api.raw<{ season: Season | null }>('GET', '/v1/season').then(({ season: s }) => {
    if (!s) return;
    const href = s.href && /^#\//.test(s.href) ? s.href : '#/';
    el.prepend(h('a', { class: `season season--${/^[a-z]{1,10}$/.test(s.tone ?? '') ? s.tone : 'purple'}`, href },
      h('span', { class: 'season__emoji', 'aria-hidden': 'true' }, s.emoji ?? '🎉'), h('span', {}, h('b', {}, s.title), s.body ? h('small', {}, s.body) : null)));
  }, () => {});
  if (featureOn('timesale')) void api.raw<{ sales: Sale[] }>('GET', '/v1/timesales').then(({ sales }) => {
    if (!sales.length) return;
    el.append(h('section', { class: 'ts', 'aria-labelledby': 'ts-h' },
      h('h2', { id: 'ts-h', class: 'ts__h' }, '지금 타임세일'),
      h('ul', { class: 'ts__list' }, ...sales.slice(0, 6).map((t) => h('li', {}, h('a', { href: `#/store/${encodeURIComponent(t.storeId ?? '')}` },
        h('span', { class: 'ts__pct num' }, `${t.pct}%`), h('span', { class: 'ts__t' }, h('b', {}, t.title), h('small', {}, `${t.storeName ?? ''} · ${fmtTime(t.endsAt)}까지`)),
        h('span', { class: 'ts__p num' }, h('s', {}, fmtWon(t.normalPrice)), ' ', fmtWon(t.salePrice))))))));
  }, () => {});
  return el;
}

/** 사업자 정보 목록 (전자상거래법상 판매자 정보 표시) */
export function sellerInfo(s: Seller | null | undefined): HTMLElement | null {
  if (!s) return null;
  const rows: [string, string | null][] = [['상호', s.name], ['대표자', s.ceo], ['사업자등록번호', s.bizNo], ['주소', s.address], ['연락처', s.contact], ['휴무일', s.closedDays], ['주차', s.parking]];
  const items = rows.filter(([, v]) => v);
  if (items.length < 2) return null;
  return h('dl', { class: 'seller' }, ...items.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v!)]),
    s.mapUrl && featureOn('map') ? h('dd', { class: 'seller__map' }, h('a', { href: s.mapUrl, target: '_blank', rel: 'noopener noreferrer' }, '지도에서 보기 ↗')) : null);
}

/** 찜 하트 */
export function favButton(kind: 'store', ref: string, on: boolean): HTMLButtonElement {
  const b = h('button', { type: 'button', class: 'fav', 'aria-pressed': String(on), 'aria-label': on ? '찜 풀기' : '찜하기' }, on ? '♥' : '♡');
  if (!featureOn('favorites')) b.hidden = true;
  b.addEventListener('click', () => void withBusy(b, async () => {
    const next = b.getAttribute('aria-pressed') !== 'true';
    try {
      await api.raw('POST', '/v1/favorites', { kind, ref, on: next });
      b.setAttribute('aria-pressed', String(next)); b.textContent = next ? '♥' : '♡'; b.setAttribute('aria-label', tr(next ? '찜 풀기' : '찜하기'));
      toast(next ? '찜했어요. 소식이 생기면 알림함에 보여요' : '찜을 풀었어요');
    } catch (e) { showError(e); }
  }));
  return b;
}

/** 신고 버튼 (사유 고르기) */
export function reportButton(kind: 'review', ref: number): HTMLButtonElement {
  const b = h('button', { type: 'button', class: 'linkbtn' }, '신고');
  b.addEventListener('click', () => {
    const list = h('div', { class: 'rp' }, h('h2', {}, '신고 사유'), ...Object.entries(REPORT_REASONS).map(([k, label]) => {
      const x = h('button', { type: 'button', class: 'btn btn--ghost btn--block' }, label);
      x.addEventListener('click', () => void withBusy(x, async () => {
        try { const r = await api.raw<{ hidden: boolean }>('POST', '/v1/reports', { kind, ref, reason: k }); toast(r.hidden ? '신고가 모여 후기를 가렸어요' : '신고했어요. 관리자가 확인해요'); m.close(); } catch (e) { showError(e); }
      }));
      return x;
    }), h('p', { class: 'muted' }, '3명이 신고하면 먼저 가리고, 관리자가 30일 안에 확인해요.'));
    const m = openModal(list, { label: '신고하기' });
  });
  return b;
}


/** 매장 화면 추가 정보: 판매자 정보·경품·타임세일·후기 */
export function storeExtras(storeId: string): HTMLElement {
  const el = h('div', { class: 'sx' });
  const load = () => void api.raw<StoreExtras>('GET', `/v1/stores/${encodeURIComponent(storeId)}/extras`).then((x) => el.replaceChildren(...render(x).filter((n): n is Node => n !== null)), () => el.replaceChildren());
  const render = (x: StoreExtras): (Node | null)[] => [
    h('div', { class: 'sx__fav' }, favButton('store', storeId, x.favorite), featureOn('favorites') ? h('span', { class: 'muted' }, '단골 매장 찜하기') : null),
    x.timesales.length && featureOn('timesale') ? h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '⏱ 타임세일')),
      h('ul', { class: 'ts__list' }, ...x.timesales.map((t) => h('li', { class: 'ts__item' }, h('span', { class: 'ts__pct num' }, `${t.pct}%`), h('span', { class: 'ts__t' }, h('b', {}, t.title), h('small', {}, `${fmtTime(t.startsAt)}~${fmtTime(t.endsAt)}`)),
        h('span', { class: 'ts__p num' }, h('s', {}, fmtWon(t.normalPrice)), ' ', fmtWon(t.salePrice)))))) : null,
    x.prizes.length && featureOn('prizes') ? h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '🎁 매장 경품')),
      h('ul', { class: 'pz-list' }, ...x.prizes.map((p) => {
        const b = h('button', { type: 'button', class: 'btn btn--sm', disabled: p.mine || p.left === 0 }, p.mine ? (p.mode === 'RAFFLE' ? '응모함' : '받음') : p.mode === 'RAFFLE' ? '무료 응모' : p.left === 0 ? '마감' : '받기');
        b.addEventListener('click', () => void withBusy(b, async () => {
          try { const r = await api.raw<{ code: string | null }>('POST', `/v1/prizes/${p.id}/claim`); toast(r.code ? `쿠폰 코드 ${r.code} · 쿠폰 지갑에 담겼어요` : '응모했어요. 추첨 결과는 쿠폰 지갑에서 볼 수 있어요'); load(); } catch (e) { showError(e); }
        }));
        return h('li', { class: 'pz' }, h('div', {}, h('b', {}, p.title), h('small', { class: 'muted' }, `${p.mode === 'RAFFLE' ? `무료 응모 · 응모 ${p.entries ?? 0}명 · 추첨 ${p.qty}명` : `선착순 ${p.qty}개 · 남은 ${p.left}개`} · ${p.validUntil}까지`),
          p.terms ? h('small', { class: 'muted' }, p.terms) : null, p.code ? h('p', { class: 'pz__code num' }, p.code) : null), b);
      })), h('p', { class: 'muted small' }, '경품은 게임 결과와 상관없이 선착순 또는 무료 응모로만 받아요. 돈·포인트로 살 수 없어요.')) : null,
    featureOn('reviews') ? reviewBlock(storeId, x, load) : null,
    h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '판매자 정보')), sellerInfo(x.seller) ?? h('p', { class: 'muted' }, '매장이 사업자 정보를 등록하면 여기에 보여요.'),
      h('p', { class: 'notice' }, x.notParty || NOT_PARTY)),
  ];
  load();
  return el;
}

function reviewBlock(storeId: string, x: StoreExtras, reload: () => void) {
  const r = x.reviews;
  const kw = Object.entries(r.keywords);
  const form = r.canWrite ? (() => {
    const picks = new Set<string>();
    const body = h('textarea', { class: 'inp', maxlength: '100', rows: '2', placeholder: '한 줄 후기 (선택, 100자)', 'aria-label': '한 줄 후기' });
    const send = h('button', { type: 'button', class: 'btn btn--block' }, '후기 남기기');
    send.addEventListener('click', () => void withBusy(send, async () => {
      try { await api.raw('POST', `/v1/reviews/${encodeURIComponent(storeId)}`, { keywords: [...picks], body: body.value }); toast('고마워요! 후기를 남겼어요'); reload(); } catch (e) { showError(e); }
    }));
    return h('div', { class: 'rv-form' }, h('p', {}, '이 매장의 좋았던 점 1~3개'),
      h('div', { class: 'chips' }, ...KEYWORDS.map((k) => {
        const c = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, k);
        c.addEventListener('click', () => { if (picks.has(k)) picks.delete(k); else if (picks.size < 3) picks.add(k); c.setAttribute('aria-pressed', String(picks.has(k))); });
        return c;
      })), body, send);
  })() : null;
  return h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '칭찬 후기'), r.badge ? h('span', { class: 'tag' }, '칭찬 많은 매장') : null),
    kw.length ? h('ul', { class: 'rv-kw' }, ...kw.map(([k, n]) => h('li', {}, k, ' ', h('b', { class: 'num' }, String(n))))) : h('p', { class: 'muted' }, '아직 후기가 없어요.'),
    form,
    r.list.length ? h('ul', { class: 'rv-list' }, ...r.list.slice(0, 10).map((v) => h('li', {}, h('p', {}, h('b', {}, v.name), ' ', v.keywords.join(' · ')), v.body ? h('p', {}, v.body) : null,
      v.reply ? h('p', { class: 'rv-reply' }, '사장님: ', v.reply) : null, v.mine ? null : reportButton('review', v.id)))) : null,
    h('p', { class: 'muted small' }, '후기는 이 매장 경품을 매장에서 쓴 사람만 1번 쓸 수 있어요. 나쁜 말 대신 칭찬 키워드로만 남겨요.'));
}

/** 내 정보 화면 레벨 배지 (꾸미기만, 혜택 없음) */
export function levelBadge(): HTMLElement {
  const el = h('div', { class: 'lv', hidden: true });
  if (featureOn('levels')) void api.raw<Level>('GET', '/v1/level').then((l) => {
    const pct = l.next ? Math.min(100, Math.round((l.score / l.next) * 100)) : 100;
    const bar = h('span', { class: 'lv__bar' }, h('span', { class: 'lv__fill' }));
    (bar.firstChild as HTMLElement).style.width = `${pct}%`;
    el.replaceChildren(h('span', { class: `lv__badge lv--${Math.min(l.level, 10)}`, 'aria-hidden': 'true' }, `Lv.${l.level}`),
      h('span', { class: 'lv__t' }, h('b', {}, l.name), h('small', {}, l.next ? `다음 레벨까지 ${l.next - l.score}점` : '최고 레벨'), bar),
      h('details', { class: 'lv__rule' }, h('summary', {}, '점수 규칙'), h('p', {}, l.rule ?? '')));
    el.hidden = false;
  }, () => {});
  return el;
}

/** 하단 운영사 정보 (전자상거래법 사이버몰 운영자 표시) */
let companyCache: Promise<Company | null> | null = null;
/** 푸터 (v13): 로고·바로가기 묶음·운영사 정보·약관·오픈 소스 표기·맨 위로 */
const FOOT_LINKS: [string, [string, string][]][] = TALK ? [
  ['톡', [['#/talk', '채팅'], ['#/friends', '친구'], ['#/club', '커뮤니티'], ['#/shops?do=ask', '견적 요청']]],
  ['동네 가게', [['#/shops', '가게 찾기'], ['#/mall', '쇼핑몰'], ['#/live', '실시간 경매'], ['#/shop-center', '판매자센터']]],
  ['리워드', [['#/perks', '포인트 모으기'], ['#/play', '게임'], ['#/exchange', '포인트 보내기'], ['#/history', '적립 내역']]],
  ['고객 지원', [['#/notices', '공지사항'], ['#/help', '도움 요청'], ['#/settings', '설정'], ['#/ad-info', '매장 광고 안내']]],
] : [
  ['즐길거리', [['#/lotto', '로또 행운 번호'], ['#/fortune', '오늘의 운세'], ['#/events', '공연·행사'], ['#/trivia', '상식 퀴즈']]],
  ['게임', [['#/play?tab=adv', '고급 게임'], ['#/play?tab=casino', '카지노 (재미)'], ['#/play?tab=board', '보드·카드'], ['#/play?tab=point', '포인트 게임']]],
  ['쇼핑', [['#/live', '실시간 경매'], ['#/bid', '실시간 입찰'], ['#/nearby', '동네 매장'], ['#/ranking', '랭킹']]],
  ['내 정보', [['#/me', '닉네임·포인트'], ['#/history', '적립 내역'], ['#/exchange', '할인권 교환'], ['#/ad-info', '매장 광고 안내']]],
];
const DOC = { terms: '이용약관', privacy: '개인정보처리방침' } as const;
/** 약관 링크. 서버에 따로 정한 주소가 없으면 앱에 든 약관을 연다 */
const legal = (k: Company['company'] = {}) => [...(['terms', 'privacy'] as const).map((d) => { const name = d === 'privacy' ? h('b', {}, DOC[d]) : DOC[d];
  return k[d] ? h('a', { href: k[d], target: '_blank', rel: 'noopener noreferrer' }, name) : h('button', { type: 'button', onclick: () => void import('../talk/legal-view.ts').then((x) => x.openDoc(d)).catch(showError) }, name); }),
  h('a', { href: BIZ_PAGE, target: '_blank', rel: 'noopener noreferrer' }, '사업자정보 확인')];
const company = () => companyCache ??= api.raw<Company>('GET', '/v1/company').catch(() => null);
const companyLine = () => h('p', {}, ...[['상호', CO.name], ['대표', CO.ceo], ['사업자등록번호', CO.bizNo], ['통신판매업', CO.mailOrderNo], ['', CO.address], ['고객센터', CO.phone], ['', CO.email]].filter(([, v]) => v).flatMap(([t, v], i) => [raw(i ? ' · ' : ''), t ? h('span', {}, t) : null, raw(`${t ? ' ' : ''}${v}`)]));
/** 로그인 화면 아래: 약관과 회사 정보 (가입 전에도 볼 수 있어야 한다) */
export function legalLinks(): HTMLElement {
  const links = h('div', { class: 'talk-legal' }, ...legal());
  void company().then((c) => { if (c) links.replaceChildren(...legal(c.company)); });
  return h('section', { class: 'talk-corp', 'aria-label': '회사 정보' }, links, companyLine());
}
const corp = () => h('dl', { class: 'xf__corp' }, ...[['상호', CO.name], ['대표', CO.ceo], ['사업자등록번호', CO.bizNo], ['통신판매업', CO.mailOrderNo], ['주소', CO.address], ['고객센터', CO.phone], ['이메일', CO.email]].filter(([, v]) => v).flatMap(([t, v]) => [h('dt', {}, t!), h('dd', {}, raw(v!))]));
export function companyFooter(): HTMLElement {
  const info = h('div', { class: 'xf__info' });
  const top = h('button', { class: 'xf__top', type: 'button', 'aria-label': '맨 위로' }, icBack());
  top.addEventListener('click', () => {
    const main = document.querySelector<HTMLElement>('.main'), to = { top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' } as const;
    if (main && main.scrollHeight > main.clientHeight) main.scrollTo(to); else window.scrollTo(to);
  });
  const el = h('footer', { class: 'xf', 'aria-label': '사이트 정보' },
    h('div', { class: 'xf__brand' }, h('img', { src: './kkakkaba-talk.svg', alt: '까까바톡 게임쇼핑', loading: 'lazy' }), h('p', {}, '친구와 톡하고, 놀면서 모은 포인트로 동네 가게에서 아껴요.'), top),
    h('nav', { class: 'xf__cols', 'aria-label': '바로가기' }, ...FOOT_LINKS.map(([t, ls]) => h('div', {}, h('b', {}, t), ...ls.filter(([href]) => routeOn(href.split('?')[0]!)).map(([href, name]) => h('a', { href }, name))))),
    info,
    h('details', {}, h('summary', {}, '이용 안내와 오픈 소스'),
      h('p', { class: 'xf__fine' }, '포인트는 까까바 할인권으로만 바꿀 수 있고 현금으로 바꿀 수 없어요. 카지노·보드 게임은 재미로만 하며 포인트·상품을 걸지 않아요. 로또 행운 번호는 지난 당첨 통계를 이용한 재미 기능으로 당첨을 보장하지 않아요.'),
      h('p', { class: 'xf__fine' }, '오픈 소스: chess.js (BSD-2-Clause) · Pretendard (OFL) · 뉴스는 제목과 원문 링크만 보여 줘요.')),
    h('p', { class: 'xf__copy' }, raw(`© ${new Date().getFullYear()} ${CO.name}`)));
  const fill = (c: Company | null) => info.replaceChildren(h('p', { class: 'xf__legal' }, ...legal(c?.company)), corp(), h('p', { class: 'xf__fine' }, c?.notParty ?? NOT_PARTY));
  fill(null); void company().then((c) => { if (c) fill(c); });
  return el;
}
