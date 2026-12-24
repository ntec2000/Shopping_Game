/**
 * 까까바 홍보 광고 페이지. 줄을 누르면 뜨는 창의 사진·문구·영상·링크를 한 묶음(AdPage)으로 둔다. clip이 있으면 사진 대신 우리 서버에 올린 영상을 맨 위에 튼다.
 * 문구와 조건은 공식 사이트(kkakkaba.com)에 적힌 것만 쓴다. 수익과 매출은 약속하지 않는다.
 * 매장 광고를 받을 때는 같은 묶음에 매장의 사진·문구·링크를 넣으면 된다.
 */
import { h, raw, set, tr } from '../ui/dom.ts';
import './ad-pages.css';
import { appLink, STORE } from '../ui/kkakkaba-app.ts';

export interface AdPage { img: string; head: string[]; lead: string; cta: [label: string, href: string]; part?: () => HTMLElement; video?: [img: string, title: string, href: string]; fine: string }
const SITE = 'https://www.kkakkaba.com';

/** 카드 한 장 골라 보기: 맛보기라 아무것도 쌓이지 않는다 */
function cards(): HTMLElement {
  const said = h('p', { class: 'adp-said', role: 'status' }, '마음에 드는 카드를 눌러 보세요.'), RATES = [10, 20, 30, 50, 70, 100];
  const row = h('div', { class: 'adp-cards' }, ...[1, 2, 3].map((n) => { const b = h('button', { type: 'button', 'aria-label': tr('{0}번 카드 뒤집기').replace('{0}', String(n)) }, h('span', {}, '?')); b.onclick = () => {
    const rate = RATES[Math.floor(Math.random() * RATES.length)]!; for (const x of row.children) { x.classList.remove('is-on'); x.firstElementChild!.textContent = '?'; }
    b.classList.add('is-on'); b.firstElementChild!.textContent = `${rate}%`; set(said, tr('맛보기 카드는 {0}%예요. 진짜 카드는 까까바 앱에서 결제한 뒤에 골라요.').replace('{0}', String(rate)));
  }; return b; }));
  return h('section', {}, h('h3', {}, '카드 한 장, 골라 볼까요?'), row, said);
}
const facts = (title: string, ...rows: [string, string][]) => () => h('section', {}, h('h3', {}, title), h('dl', { class: 'adp-facts' }, ...rows.map(([v, k]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))));
const steps = (title: string, ...rows: string[]) => () => h('section', {}, h('h3', {}, title), h('ol', { class: 'adp-steps' }, ...rows.map((t) => h('li', {}, t))));

export const PAGES: Record<'guest' | 'owner' | 'partner', AdPage> = {
  guest: { img: '/promo/guest.webp', head: ['계산은 끝났는데,', '재미는 이제 시작'], lead: '까까바 제휴점에서 1만 원 이상 결제하면 할인 카드를 한 장 골라요. 고른 할인권은 다음에 쓸 수 있어요.', cta: ['까까바 앱 받기', STORE], part: cards,
    video: ['/promo/v-guest.webp', '32초로 보는 까까바 할인권', 'https://www.youtube.com/watch?v=I7fpN-Fjt7E'],
    fine: '할인권은 10~100% 가운데 무작위로 나오고 90일 동안 쓸 수 있어요. 100%는 할인권의 가장 높은 값이고, 가게와 상품마다 할인 한도가 달라요. 이번에 결제한 돈을 돌려주는 것은 아니에요.' },
  owner: { img: '/promo/owner.webp', head: ['손님도 없는데', '광고비부터 내셨죠?'], lead: '까까바는 가게를 먼저 알리고, 매출이 생긴 뒤에 정산해요. 쓰던 결제 단말기도 그대로 쓰세요.', cta: ['입점 안내 보기', `${SITE}/affiliate-intro`], part: facts('시작할 때 드는 돈', ['0원', '가입비'], ['0원', '월 고정회비'], ['100만 ADP', '가입하면 받는 광고포인트']),
    video: ['/promo/v-owner.webp', '5단계로 하는 제휴점 등록', 'https://www.youtube.com/watch?v=oTEhWTMz_tM'],
    fine: '관리수수료는 가입 첫 달 0%, 다음 달부터 지난달 인정매출이 300만 원 이상이면 7%, 그보다 적으면 5%예요. 수수료 부가세와 매장이 정한 할인은 따로예요. ADP는 광고에만 쓰는 포인트라 현금으로 바꿀 수 없어요. 방문과 매출은 보장되지 않아요.' },
  partner: { img: '/promo/partner.webp', head: ['“사장님, 까까바 아세요?”', '이 한마디로 시작해요'], lead: '자주 가는 식당, 카페, 미용실을 까까바에 소개해 보세요. 소개한 가게에서 까까바 매출이 생기면 조건에 따라 영업수수료를 받아요.', cta: ['프리랜서 안내 보기', `${SITE}/freelancer-intro`],
    part: () => h('div', { class: 'adp-two' }, facts('시작은 가볍게, 활동은 자유롭게', ['0원', '시작할 때 드는 돈'], ['0.5%', '소개한 가게 인정매출의 영업수수료'], ['최대 10년', '가게가 가입한 날부터 셈하는 기간'])(), steps('이렇게 활동해요', '자주 가는 가게를 떠올려요', '가입비 0원과 광고포인트 100만 ADP를 알려 드려요', '사장님이 내 QR이나 링크로 직접 가입해요', '인정매출이 생기면 매월 말일에 마감하고 다음 달 10일에 정산해요')()),
    video: ['/promo/v-partner.webp', '사장님께 보여 드릴 제휴점 혜택', 'https://www.youtube.com/watch?v=MPPiDvcal38'],
    fine: '만 19세 이상만 활동할 수 있어요. 고정 수익이 아니고 수익을 보장하지 않아요. 수수료는 실제 인정매출, 자격, 월 한도, 계약 조건에 따라 달라요. 0원은 무료로 시작하는 어필리에이터 자격 기준이에요. 소개한 가게에는 매출에 따른 수수료와 매장이 정한 할인이 따로 있어요.' },
};
export type Promo = keyof typeof PAGES;

export const LINKS: readonly [string, string][] = [['까까바', `${SITE}/`], ['까까바톡', 'https://kkakkabatalk.com/'], ['패스파인더랩스', 'https://pathfinderlabs.kr/'], ['유튜브', 'https://www.youtube.com/channel/UCiX-WCW-QWO9mstUfVis5Tw'],
  ['인스타그램', 'https://www.instagram.com/kkakkaba_/'], ['인스타그램 제휴점', 'https://www.instagram.com/kkakkaba_store/'], ['인스타그램 프리랜서', 'https://www.instagram.com/kkakkaba.freelancer/'], ['틱톡', 'https://www.tiktok.com/@kkakkaba_'],
  ['스레드', 'https://www.threads.com/@kkakkaba_'], ['네이버 블로그', 'https://blog.naver.com/kkakkaba_'], ['링크드인', 'https://www.linkedin.com/in/kkakkaba-%EA%B9%8C%EA%B9%8C%EB%B0%94-1b9420446/'],
  ['카카오톡 소비자', 'https://pf.kakao.com/_xghPxiX'], ['카카오톡 제휴점', 'https://pf.kakao.com/_xfdGmX'], ['카카오톡 프리랜서', 'https://pf.kakao.com/_aWGmX']];
const out = (href: string, cls: string, ...kids: (Node | string)[]) => h('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer' }, ...kids);

/** 창 안 모습. timer는 왼쪽 위, status는 사진 바로 아래 한 줄 */
export function adView(p: AdPage, timer: Element, status: HTMLElement, own = true, clip?: HTMLElement[]): HTMLElement {
  const title = h('h2', {}, ...p.head.map((x) => h('span', {}, own ? x : raw(x)))), top = h('div', { class: 'adp-top' }, timer as HTMLElement, h('small', {}, '광고'));
  return h('section', { class: 'adp' },
    clip ? h('header', { class: 'adp-clip' }, ...clip, top) : h('header', { class: p.img ? 'adp-hero' : 'adp-hero is-bare' }, p.img ? h('img', { src: p.img, alt: '' }) : null, top, title),
    h('div', { class: 'adp-body' }, status, clip ? title : null, p.lead ? h('p', { class: 'adp-lead' }, own ? p.lead : raw(p.lead)) : null, p.cta[1] ? (p.cta[1] === STORE ? appLink('btn btn--block', p.cta[0]) : p.cta[1].startsWith('https://') ? out(p.cta[1], 'btn btn--block', p.cta[0]) : h('a', { class: 'btn btn--block', href: p.cta[1] }, p.cta[0])) : null,
      p.part?.() ?? null, p.video ? out(p.video[2], 'adp-video', h('img', { src: p.video[0], alt: '', loading: 'lazy' }), h('span', {}, h('b', {}, p.video[1]), h('small', {}, '유튜브에서 보기'))) : null, p.fine ? h('p', { class: 'adp-fine' }, p.fine) : null),
    h('footer', { class: 'adp-foot' }, h('h3', {}, '까까바 공식 사이트와 채널'), h('nav', { 'aria-label': '까까바 공식 사이트와 채널' }, ...LINKS.map(([t, u]) => out(u, '', t))), h('p', {}, '광고주 (주)패스파인더랩스')));
}
