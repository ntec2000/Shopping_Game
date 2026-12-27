/** 상세 페이지 블록. 글과 정해진 값만 담고 HTML은 받지 않는다 */
import { readRich, type Para } from '../ui/rich.ts';
export type Block =
  | { t: 'head'; text: string; align: Align } | { t: 'text'; text: string; align: Align; size: 's' | 'm' | 'l'; bold: boolean }
  | { t: 'photo'; src: string; alt: string; cap: string } | { t: 'gallery'; src: string[] }
  | { t: 'compare'; src: string[]; cap: string } | { t: 'spots'; src: string; alt: string; spots: Spot[] }
  | { t: 'side'; src: string; title: string; text: string; flip: boolean }
  | { t: 'list'; items: string[] } | { t: 'table'; rows: [string, string][] } | { t: 'box'; text: string; tone: Tone }
  | { t: 'steps'; items: string[] } | { t: 'faq'; items: [string, string][] } | { t: 'quote'; text: string; by: string }
  | { t: 'video'; url: string; title: string } | { t: 'button'; label: string; act: 'cart' | 'ask' | 'shop' | 'coupon' } | { t: 'go'; to: GoTo; id: string; title: string; text: string } | { t: 'line' } | { t: 'gap'; h: 's' | 'm' | 'l' } | { t: 'rich'; paragraphs: Para[] } | { t: 'discount'; text: string };
/** 바로 가기 카드: 정해진 화면으로만 보낸다. id가 필요한 곳은 무엇을 붙여 넣는지 함께 적는다 */
export const GO = {
  live: ['실시간 경매', '🔨', '#/live', ''], deals: ['가격 제안·견적', '🤝', '#/deals', ''], event: ['공연·행사', '🎪', '#/events', ''], game: ['게임', '🎮', '#/play', ''], coupon: ['할인권', '🎟️', '#/exchange', ''], gift: ['선물하기', '🎁', '#/gifts', ''],
  item: ['다른 상품', '🛍️', '#/mall/i/', '상품 주소'], shop: ['가게', '🏪', '#/mall?shop=', '가게 주소'], club: ['모임', '👥', '#/club/', '모임 초대 링크'],
} as const;
export type GoTo = keyof typeof GO;
/** 붙여 넣은 주소에서 번호만 꺼낸다. 모르는 모양이면 빈칸 */
export function goId(to: GoTo, v: unknown): string {
  const base = GO[to][2]; if (!GO[to][3] || typeof v !== 'string') return '';
  let s = v.trim().slice(0, 600); const at = s.indexOf(base); if (at >= 0) s = s.slice(at + base.length);
  try { s = decodeURIComponent(s.split(/[&/?]/)[0]!); } catch { return ''; }
  return (to === 'club' ? /^![\w~.-]{1,255}(:[\w.-]{1,200}(:\d{1,5})?)?$/ : /^[\w-]{1,64}$/).test(s) ? s : '';
}
export const goHref = (b: { to: GoTo; id: string }) => GO[b.to][2] + encodeURIComponent(b.id);
/** 사진 위 점: 가로·세로 자리(백분율), 이름, 설명 */
export type Spot = [x: number, y: number, title: string, text: string];
export const SPOT_MAX = 6;
/** 서버가 알아야 저장되는 블록. 스위치 photoblocks가 켜진 서버에서만 고를 수 있다 */
export const PHOTO_KINDS: readonly Kind[] = ['compare', 'spots'];
export type Align = 'left' | 'center';
export type Tone = 'plain' | 'lime' | 'warn';
export type Kind = Block['t'];
export const KINDS: Record<Kind, [string, string]> = { rich: ['꾸민 글', '굵게·크기·색·목록'], discount: ['할인 알림', '눈에 띄는 할인 문구'], head: ['제목', '큰 글씨 한 줄'], text: ['글', '설명 문단'], photo: ['사진', '한 장 크게'], gallery: ['사진 모음', '2장부터 6장'], compare: ['전후 비교', '두 장을 밀어서 견주기'], spots: ['사진 속 설명', '점을 누르면 설명'], side: ['사진과 글', '나란히 놓기'], list: ['목록', '장점이나 구성품'], steps: ['순서', '사용법, 만드는 법'], table: ['표', '크기, 재료, 성분'], box: ['강조 상자', '꼭 알릴 내용'], quote: ['한마디', '만든 사람의 말'], faq: ['묻고 답하기', '눌러서 펼치기'], go: ['바로 가기', '경매, 행사, 게임, 모임, 다른 상품'], video: ['영상', '주소로 연결'], button: ['버튼', '담기, 문의, 할인권'], line: ['나눔선', ''], gap: ['빈칸', ''] };
export const PAGE_MAX = 60;
const str = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f]/g, '').slice(0, n) : '';
const src = (v: unknown) => typeof v === 'string' && /^(uploads\/[\w.-]{1,100}|data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+)$/.test(v) ? v : '';
const pick = <T extends string>(v: unknown, all: readonly T[]): T => all.includes(v as T) ? v as T : all[0]!;
const list = (v: unknown, n: number) => (Array.isArray(v) ? v : []).slice(0, n);
const pct = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v))) : 50;
const pairs = (v: unknown, n: number, a: number, b: number) => list(v, n).flatMap((x): [string, string][] => Array.isArray(x) ? [[str(x[0], a), str(x[1], b)]] : []);
export function videoUrl(v: unknown) { try { const u = new URL(String(v)); return u.protocol === 'https:' && !u.username && !u.password && u.href.length <= 500 ? u.href : ''; } catch { return ''; } }
export function cleanBlock(v: unknown): Block | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, align = pick(o.align, ['left', 'center'] as const);
  switch (o.t) {
    case 'head': return { t: 'head', text: str(o.text, 80), align };
    case 'text': return { t: 'text', text: str(o.text, 2000), align, size: pick(o.size, ['m', 's', 'l'] as const), bold: o.bold === true };
    case 'photo': return { t: 'photo', src: src(o.src), alt: str(o.alt, 100), cap: str(o.cap, 100) };
    case 'gallery': return { t: 'gallery', src: list(o.src, 6).map(src).filter(Boolean) };
    case 'compare': return { t: 'compare', src: list(o.src, 2).map(src).filter(Boolean), cap: str(o.cap, 100) };
    case 'spots': return { t: 'spots', src: src(o.src), alt: str(o.alt, 100), spots: list(o.spots, SPOT_MAX).flatMap((x): Spot[] => Array.isArray(x) ? [[pct(x[0]), pct(x[1]), str(x[2], 40), str(x[3], 200)]] : []) };
    case 'side': return { t: 'side', src: src(o.src), title: str(o.title, 60), text: str(o.text, 400), flip: o.flip === true };
    case 'list': case 'steps': return { t: o.t, items: list(o.items, 20).map((x) => str(x, 200)) };
    case 'table': return { t: 'table', rows: pairs(o.rows, 30, 40, 200) };
    case 'box': return { t: 'box', text: str(o.text, 500), tone: pick(o.tone, ['plain', 'lime', 'warn'] as const) };
    case 'faq': return { t: 'faq', items: pairs(o.items, 20, 100, 600) };
    case 'quote': return { t: 'quote', text: str(o.text, 300), by: str(o.by, 40) };
    case 'video': return { t: 'video', url: videoUrl(o.url), title: str(o.title, 60) };
    case 'button': return { t: 'button', label: str(o.label, 20), act: pick(o.act, ['cart', 'ask', 'shop', 'coupon'] as const) };
    case 'go': { const to = pick(o.to, Object.keys(GO) as GoTo[]); return { t: 'go', to, id: goId(to, o.id), title: str(o.title, 40), text: str(o.text, 80) }; }
    case 'line': return { t: 'line' };
    case 'rich': return { t: 'rich', paragraphs: readRich(o.paragraphs) };
    case 'discount': return { t: 'discount', text: str(o.text, 200) };
    case 'gap': return { t: 'gap', h: pick(o.h, ['m', 's', 'l'] as const) };
    default: return null;
  }
}
export const cleanPage = (v: unknown): Block[] => list(v, PAGE_MAX).flatMap((b) => cleanBlock(b) ?? []);
export const newBlock = (t: Kind): Block => cleanBlock({ t, items: t === 'faq' ? [['', '']] : ['', ''], rows: [['', ''], ['', '']], ...(t === 'button' ? { label: '장바구니에 담기' } : {}) })!;
/** 아무 내용도 없는 블록은 손님에게 보이지 않는다 */
export function blank(b: Block): boolean {
  switch (b.t) { case 'go': return !!GO[b.to][3] && !b.id; case 'head': case 'text': case 'box': case 'quote': case 'discount': return !b.text.trim(); case 'rich': return !b.paragraphs.length; case 'photo': case 'spots': return !b.src; case 'compare': return b.src.length < 2; case 'gallery': return !b.src.length; case 'side': return !b.src && !b.title && !b.text; case 'list': case 'steps': return !b.items.some((x) => x.trim()); case 'table': return !b.rows.some(([a, c]) => a || c); case 'faq': return !b.items.some(([q]) => q.trim()); case 'video': return !b.url; case 'button': return !b.label.trim(); default: return false; }
}
export function moveBlock(page: readonly Block[], from: number, to: number): Block[] { const out = [...page], [b] = out.splice(from, 1); if (b) out.splice(Math.max(0, Math.min(out.length, to)), 0, b); return out; }

export interface Draft { name: string; category: string; photos: readonly string[]; options: readonly { name: string; values: string[] }[]; points: readonly string[] }
export const TEMPLATES = { basic: '기본', food: '음식·식품', fashion: '옷·잡화', device: '전자 제품', craft: '수공예·선물', service: '이용권·예약' } as const;
export type Template = keyof typeof TEMPLATES;
/** 이름, 사진, 장점을 넣어 첫 상세 페이지를 만든다. 사실은 사장님이 확인하고 고친다 */
export function draftPage(kind: Template, d: Draft): Block[] {
  const [first = '', ...rest] = d.photos, points = d.points.map((x) => x.trim()).filter(Boolean), b = (x: Record<string, unknown>) => cleanBlock(x)!;
  const top = [b({ t: 'head', text: d.name, align: 'center' }), b({ t: 'photo', src: first, alt: d.name }), b({ t: 'text', text: points[0] ?? '', align: 'center', size: 'l' })];
  const good = [b({ t: 'head', text: '이런 점이 좋아요' }), b({ t: 'list', items: points.length ? points : ['', '', ''] })], more = rest.length > 1 ? [b({ t: 'gallery', src: rest.slice(0, 6) })] : rest.length ? [b({ t: 'photo', src: rest[0], alt: d.name })] : [];
  const opts = d.options.map((o): [string, string] => [o.name, o.values.join(', ')]), table = (title: string, names: string[]) => [b({ t: 'head', text: title }), b({ t: 'table', rows: [...opts, ...names.map((n) => [n, ''])] })];
  const faq = (...q: string[]) => [b({ t: 'head', text: '자주 묻는 말' }), b({ t: 'faq', items: q.map((x) => [x, '']) })], end = [b({ t: 'button', label: '장바구니에 담기', act: 'cart' })];
  switch (kind) {
    case 'food': return [...top, ...good, ...more, ...table('재료와 보관', ['원산지', '용량', '알레르기 재료', '보관 방법', '소비기한']), b({ t: 'head', text: '맛있게 먹는 법' }), b({ t: 'steps', items: ['', '', ''] }), b({ t: 'box', text: '알레르기가 있으면 재료를 꼭 확인해 주세요.', tone: 'warn' }), ...faq('얼마나 두고 먹을 수 있나요?', '포장해 갈 수 있나요?'), ...end];
    case 'fashion': return [...top, ...good, ...more, ...table('크기와 소재', ['어깨', '가슴', '길이', '소재', '세탁 방법']), b({ t: 'box', text: '재는 방법에 따라 1~3cm 차이가 날 수 있어요.', tone: 'plain' }), ...faq('평소 크기대로 고르면 되나요?', '매장에서 입어 볼 수 있나요?'), ...end];
    case 'device': return [...top, ...good, ...more, ...table('제품 사양', ['모델', '크기', '무게', '전원', '인증 번호', '보증 기간']), b({ t: 'head', text: '처음 쓰는 법' }), b({ t: 'steps', items: ['', '', ''] }), ...faq('고장 나면 어디로 가나요?'), ...end];
    case 'craft': return [...top, b({ t: 'quote', text: '', by: '만든 사람' }), ...good, ...more, b({ t: 'head', text: '이렇게 만들어요' }), b({ t: 'steps', items: ['', '', ''] }), ...table('작품 정보', ['크기', '재료', '만드는 기간']), ...faq('글자를 새길 수 있나요?', '선물 포장이 되나요?'), ...end];
    case 'service': return [...top, ...good, ...more, b({ t: 'head', text: '이용 순서' }), b({ t: 'steps', items: ['주문하고 찾아올 시각을 정해요', '매장에서 번호를 보여 줘요', ''] }), ...table('이용 안내', ['이용 시간', '유효 기간', '준비물']), b({ t: 'box', text: '예약을 바꾸려면 미리 매장에 알려 주세요.', tone: 'warn' }), ...faq('다른 사람이 대신 쓸 수 있나요?'), ...end];
    default: return [...top, ...good, ...more, ...table('상품 정보', ['크기', '재질', '만든 곳']), ...end];
  }
}
