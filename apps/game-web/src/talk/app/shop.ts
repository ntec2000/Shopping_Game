/**
 * 가게 톡의 규칙: 가게 소개, 오늘의 특가와 공동구매, 예약과 견적. 화면과 서버는 모른다.
 * 앱은 돈을 받지 않는다. 결제는 가게에서 한다.
 */
import { bizNoOk } from './biz-no.ts';
import { kitError } from '../kit/errors.ts';
import { isCourier, isNo, cleanNo, REASONS, type Courier, type Reason } from './parcel.ts';
import { readFacts, type Fact } from './facts.ts';
import { bannedWord, maskPii } from './safety.ts';
import { spanOf } from './trip.ts';

export const SHOP = 'com.kkakkabatalk.shop', SHOP_IN = 'com.kkakkabatalk.shop_in', SHOP_DEAL = 'com.kkakkabatalk.shop_deal', SHOP_REVIEW = 'com.kkakkabatalk.shop_review', SHOP_DONE = 'com.kkakkabatalk.shop_done', SHOP_GIFT = 'com.kkakkabatalk.shop_gift', ORDER = 'com.kkakkabatalk.order';
export const CATS = { food: '음식', truck: '푸드트럭', market: '전통시장', move: '이사·인테리어', repair: '수리·청소', sport: '운동·수업', home: '부동산', beauty: '미용', car: '렌터카', stay: '숙소', etc: '그 밖' } as const;
export type Cat = keyof typeof CATS;
/** 재능 서비스(여러 개 고름). 사람을 뽑는 구인은 넣지 않는다 */
export const SVC = ['심부름', '청소', '티켓 대행', '짐 옮기기', '설치·조립', '장보기 대행', '반려동물 돌봄', '과외·레슨', '줄 서기 대행', '집 수리', '사진 촬영', '통역·번역'] as const;
const MIN = 60_000, DAY = 86_400_000, MAX_WON = 1_000_000_000;
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => v && typeof v === 'object' && !Array.isArray(v) ? v as Raw : {};
const txt = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, n) : '';
const int = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const okId = (v: unknown): v is string => typeof v === 'string' && /^[\w.-]{1,100}$/.test(v) && !/^(__proto__|constructor|prototype)$/.test(v);

/** 판매 유형. 렌터카·숙소·맛집은 날짜와 인원으로 예약하고, 재능·견적은 견적부터 받는다 */
export const KINDS = { delivery: '배달·픽업', parcel: '실물 (택배)', booking: '예약·티켓·수강권', service: '재능·견적', car: '렌터카', stay: '숙소', food: '맛집 예약' } as const;
export type Kind = keyof typeof KINDS;
export const isTrip = (k: string): k is 'car' | 'stay' | 'food' => k === 'car' || k === 'stay' || k === 'food';
export const SALE = { on: '판매중', soldout: '품절', hidden: '숨김' } as const;
/** 예약금을 받을 수 있는 유형 */
export const canDep = (k: string) => isTrip(k) || k === 'booking';
export const GIFTS = { parcel: '받는 사람이 주소를 적는 택배 선물', voucher: '가게에서 QR로 쓰는 교환권' } as const;
/** price는 손님이 내는 값. was는 할인하기 전 값(0이면 할인 없음), left는 재고(-1이면 무제한) */
export interface Goods { name: string; price: number; was: number; left: number; st: keyof typeof SALE; kind: Kind; biz: string; desc: string; gift: '' | keyof typeof GIFTS; say: string; /** 렌터카에서 고르는 보험과 하루 값 */ ins?: Rate[]; /** 예약할 때 먼저 내는 예약금. 전체 값에 들어 있다 */ dep?: number; /** 부동산 매물. 값(price)은 보증금이나 매매가 */ house?: House; /** 업종마다 다른 안내(객실 인원, 원산지 등) */ facts?: Fact[] }
export const DEALS = { rent: '월세', lease: '전세', sale: '매매' } as const;
export interface House { deal: keyof typeof DEALS; rent: number; fee: number; size: number; rooms: number; floor: string; place: string; move: string; reg: string }
function readHouse(v: unknown): House | null { const x = obj(v), y = { floor: txt(x.floor, 20), place: txt(x.place, 60), move: txt(x.move, 20), reg: txt(x.reg, 30) }; return typeof x.deal === 'string' && Object.hasOwn(DEALS, x.deal) && int(x.rent, 0, MAX_WON) && int(x.fee, 0, 100_000_000) && int(x.size, 1, 100_000) && int(x.rooms, 0, 50) && y.place && y.reg ? { deal: x.deal as House['deal'], rent: x.rent, fee: x.fee, size: x.size, rooms: x.rooms, ...y } : null; }
const readIns = (v: unknown): Rate[] => (Array.isArray(v) ? v : []).slice(0, 3).map(obj).map((r) => ({ name: txt(r.name, 40), price: r.price as number })).filter((r) => r.name && int(r.price, 0, 1_000_000));
/** 예약할 때 가게에서 낼 값. 매물은 집을 보러 가는 약속이라 0원 */
export const dueOf = (g: Goods) => g.house ? 0 : g.price;export const sellable = (g: Goods) => g.st === 'on' && g.left !== 0;
/** 주류, 담배·복권, 약국·의료기기, 동물약국, 상품권은 배송이나 선물로 팔 수 없다 */
export const shopOnly = (biz: string) => /^(K03\.4|K14\.2|K14\.5|K23\.7)(\.|$)|^K03\.6\.10$/.test(biz);
const isBiz = (v: unknown, n: 2 | 3): v is string => typeof v === 'string' && (n === 2 ? /^K\d\d\.\d{1,2}$/ : /^K\d\d\.\d{1,2}\.\d{1,2}$/).test(v);
const pick = <T extends object>(list: T, v: unknown, or: keyof T) => typeof v === 'string' && Object.hasOwn(list, v) ? v as keyof T : or;
/** 영업 시작·끝과 매주 쉬는 요일(0이 일요일) */
export interface Hours { open: string; shut: string; off: number[] }
const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const readHours = (v: unknown): Hours | null => { const t = obj(v); return isTime(t.open) && isTime(t.shut) ? { open: t.open, shut: t.shut, off: (Array.isArray(t.off) ? t.off : []).filter((d): d is number => int(d, 0, 6)).slice(0, 7) } : null; };
/** 지금 문을 열었는지. 한국 시각으로 세고, 밤 12시를 넘기는 가게는 연 날의 요일로 본다 */
export function openNow(t: Hours | null, now: number): 'open' | 'shut' | 'off' | null {
  if (!t) return null; const d = new Date(now + 9 * 3_600_000), m = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3)), at = d.getUTCHours() * 60 + d.getUTCMinutes(), a = m(t.open), b = m(t.shut), day = d.getUTCDay(), late = a >= b && at < b;
  if (t.off.includes(late ? (day + 6) % 7 : day)) return 'off'; return (a < b ? at >= a && at < b : late || at >= a) ? 'open' : 'shut';
}
/** 손님이 거래 상대를 알 수 있게 보여 주는 판매자 정보. 가게가 스스로 적어 공개한다 */
export interface Seller { ceo: string; no: string; mail: string; addr: string; tel: string }
export function readSeller(v: unknown): Seller | null { const s = obj(v), x = { ceo: txt(s.ceo, 30), no: txt(s.no, 12), mail: txt(s.mail, 40), addr: txt(s.addr, 100), tel: txt(s.tel, 20) }; return x.ceo && bizNoOk(x.no) && x.addr && /^\d[\d-]{6,18}\d$/.test(x.tel) ? x : null; }
/** 하나라도 적었으면 통신판매업 번호를 뺀 나머지를 모두 적어야 한다 */
export function putSeller(x: Seller): Seller | null {
  if (!Object.values(x).some((t) => t.trim())) return null; const s = readSeller(x); if (s) return s;
  throw kitError('invalid', !x.ceo.trim() || !x.addr.trim() ? '대표자 이름과 사업장 주소를 적어 주세요.' : !bizNoOk(x.no) ? '사업자등록번호를 다시 확인해 주세요.' : '연락처를 숫자와 줄표로 적어 주세요.');
}
export interface Faq { q: string; a: string }
/** goal이 있으면 공동구매: 그 인원이 모여야 예약할 수 있다 */
export interface Deal { id: string; title: string; was: number; now: number; until: number; left: number; goal: number; way: Way; /** 더 모이면 더 싸진다 */ steps?: Step[] }
export interface Step { goal: number; now: number }
/** 푸드트럭이 오늘 서는 곳 */
export interface Stop { place: string; from: number; until: number }
/** 한가한 시간 할인: 정한 요일·시간에 방문·포장 손님에게 off% (계산은 매장에서) */
export interface Quiet { from: string; to: string; off: number; days: number[] }
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
export function readQuiet(v: unknown): Quiet | null {
  const q = obj(v), days = (Array.isArray(q.days) ? q.days : []).filter((d): d is number => int(d, 0, 6));
  return typeof q.from === 'string' && typeof q.to === 'string' && HM.test(q.from) && HM.test(q.to) && q.from < q.to && int(q.off, 5, 50) && days.length ? { from: q.from, to: q.to, off: q.off, days: [...new Set(days)].sort() } : null;
}
/** 지금(KST) 할인 시간인지 */
export function quietNow(q: Quiet | null | undefined, now: number) { if (!q) return false; const d = new Date(now + 9 * 3_600_000), hm = d.toISOString().slice(11, 16); return q.days.includes(d.getUTCDay()) && hm >= q.from && hm < q.to; }
/** 전문가 소개. 사진은 가게가 올린 것이고 확인된 것이 아니다 */
export interface Pro { years: number; works: string[]; certs: string[] }
export type Rate = Pick<Goods, 'name' | 'price'>;
export type Way = 'pickup' | 'visit' | 'delivery';
/** 배달·택배: 최소 주문 금액과 배달팁. 배달은 가게가 직접 한다 */
export interface Dlv { min: number; tip: number }
const readDlv = (v: unknown): Dlv | null => { const d = obj(v); return int(d.min, 0, MAX_WON) && int(d.tip, 0, 1_000_000) ? { min: d.min, tip: d.tip } : null; };
export interface Shop { /** 업종마다 다른 안내(들어가는 시간, 진료 과목 등) */ facts?: Fact[]; /** 재능 서비스 */ svc?: string[]; /** 짧은 소개 영상 */ intro?: { url: string; thumb: string }; cat: Cat; area: string; hours: string; about: string; quote: boolean; goods: Goods[]; faq: Faq[]; deals: Deal[]; closed: boolean; dlv: Dlv | null; biz: string; time: Hours | null; seller: Seller | null; quiet?: Quiet; /** 손님이 물으면 자주 묻는 질문에서 바로 답하기 */ auto?: true; stop?: Stop; pro?: Pro; rates?: Rate[]; /** 단가표에 맞는 요청에 견적을 저절로 보내기 */ autoq?: true; /** 주문 서버의 가게 번호 */ sid?: string }

const pics = (v: unknown, n: number) => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && /^mxc:\/\/[\w.:-]+\/[\w-]+$/.test(x)).slice(0, n);
function readMore(s: Raw): Pick<Shop, 'auto' | 'stop' | 'pro' | 'rates' | 'autoq' | 'quiet'> {
  const t = obj(s.stop), p = obj(s.pro), rates = (Array.isArray(s.rates) ? s.rates : []).slice(0, 30).map(obj).map((r) => ({ name: txt(r.name, 40), price: r.price as number })).filter((r) => r.name && int(r.price, 0, MAX_WON));
  return { ...(s.auto === true && { auto: true as const }), ...(txt(t.place, 60) && int(t.from, 1, 8e15) && int(t.until, t.from, t.from + DAY) && { stop: { place: txt(t.place, 60), from: t.from, until: t.until } }), ...(int(p.years, 0, 70) && { pro: { years: p.years, works: pics(p.works, 8), certs: pics(p.certs, 3) } }), ...(rates.length && { rates }), ...(s.autoq === true && rates.length && { autoq: true as const }), ...(/^[a-f0-9-]{36}$/.test(txt(s.sid, 40)) && { sid: s.sid as string }), ...(readQuiet(s.quiet) && { quiet: readQuiet(s.quiet)! }) };
}
const readSteps = (d: Raw): Step[] => { const out: Step[] = []; let goal = Number(d.goal), now = Number(d.now); for (const s of (Array.isArray(d.steps) ? d.steps : []).slice(0, 2).map(obj)) { if (!goal || !int(s.goal, goal + 1, 500) || !int(s.now, 0, now - 1)) break; out.push({ goal: s.goal, now: s.now }); goal = s.goal; now = s.now; } return out; };
const MXC = /^mxc:\/\/[\w.:-]+\/[\w-]+$/;
function readEasy(s: Raw): Pick<Shop, 'svc' | 'intro'> {
  const svc = (Array.isArray(s.svc) ? s.svc : []).filter((x): x is string => (SVC as readonly unknown[]).includes(x)).slice(0, SVC.length), v = obj(s.intro);
  return { ...(svc.length && { svc: [...new Set(svc)] }), ...(typeof v.url === 'string' && MXC.test(v.url) && typeof v.thumb === 'string' && MXC.test(v.thumb) && { intro: { url: v.url, thumb: v.thumb } }) };
}
/** 받은 가게 정보를 믿지 않고 다시 고른다 */
export function readShop(v: unknown): Shop | null {
  const s = obj(v); if (typeof s.cat !== 'string' || !Object.hasOwn(CATS, s.cat)) return null;
  const list = (x: unknown, n: number) => (Array.isArray(x) ? x : []).slice(0, n).map(obj);
  return { cat: s.cat as Cat, area: txt(s.area, 40), hours: txt(s.hours, 80), about: txt(s.about, 300), quote: s.quote === true, closed: s.closed === true, dlv: readDlv(s.dlv), biz: isBiz(s.biz, 3) || isBiz(s.biz, 2) ? s.biz : '', ...readEasy(s), ...(readFacts(s.facts).length && { facts: readFacts(s.facts) }), time: readHours(s.time), seller: readSeller(s.seller), ...readMore(s),
    goods: list(s.goods, MAX_GOODS).map((g): Goods => { const biz = isBiz(g.biz, 3) ? g.biz : '', only = shopOnly(biz); return { name: txt(g.name, 40), price: g.price as number, was: int(g.was, 1, MAX_WON) && g.was > Number(g.price) ? g.was : 0, left: int(g.left, 0, 99_999) ? g.left : -1, st: pick(SALE, g.st, 'on'), kind: only && g.kind === 'parcel' ? 'booking' : pick(KINDS, g.kind, 'delivery'), biz, desc: txt(g.desc, 70), gift: only || (g.gift !== 'parcel' && g.gift !== 'voucher') ? '' : g.gift, say: txt(g.say, 60), ...(canDep(String(g.kind)) && !g.house && int(g.dep, 100, Number(g.price)) && { dep: g.dep }), ...(g.kind === 'car' && readIns(g.ins).length && { ins: readIns(g.ins) }), ...(readFacts(g.facts).length && { facts: readFacts(g.facts) }), ...(g.kind === 'booking' && s.cat === 'home' && readHouse(g.house) && { house: readHouse(g.house)! }) }; }).filter((g) => g.name && int(g.price, 0, MAX_WON)),
    faq: list(s.faq, 10).map((f) => ({ q: txt(f.q, 40), a: txt(f.a, 300) })).filter((f) => f.q && f.a),
    deals: list(s.deals, 10).filter((d) => okId(d.id) && txt(d.title, 40) && int(d.was, 1, MAX_WON) && int(d.now, 0, d.was as number) && int(d.until, 0, 8e15) && int(d.left, 0, 9999) && int(d.goal, 0, 500))
      .map((d) => ({ id: d.id as string, title: txt(d.title, 40), was: d.was as number, now: d.now as number, until: d.until as number, left: d.left as number, goal: d.goal as number, way: d.way === 'visit' ? 'visit' : 'pickup', ...(readSteps(d).length && { steps: readSteps(d) }) })) };
}
export const MAX_GOODS = 50;
/** 개인정보를 가리고, 쓸 수 없는 말과 팔 수 없는 물건을 막는다 */
export function clean(text: string, n: number, need = ''): string {
  const t = txt(text, n); if (!t && need) throw kitError('required', need);
  if (bannedWord(t) || bannedWord(t, true)) throw kitError('invalid', '쓸 수 없는 말이나 팔 수 없는 물건이 있어요.');
  return maskPii(t).text.slice(0, n);
}
/** 업종별 안내를 저장하기 전에 다른 글과 똑같이 거른다 */
export const putFacts = (l: readonly Fact[]): Fact[] => readFacts(l.map(([n, t]) => [n, clean(t, 60)]));
/** "이름 가격" 한 줄씩 */
export function parseGoods(text: string): Pick<Goods, 'name' | 'price'>[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 30).map((l) => {
    const m = /^(.{1,40}?)\s+([\d,]{1,13})\s*원?$/.exec(l); if (!m) throw kitError('invalid', '메뉴는 한 줄에 하나씩 "이름 가격"으로 적어 주세요. 예: 비빔밥 8000');
    const price = Number(m[2]!.replaceAll(',', '')); if (!int(price, 0, MAX_WON)) throw kitError('invalid', '가격을 다시 확인해 주세요.');
    return { name: clean(m[1]!, 40, '메뉴 이름을 적어 주세요.'), price };
  });
}
/** "질문 = 답" 한 줄씩 */
export function parseFaq(text: string): Faq[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 10).map((l) => {
    const i = l.indexOf('='); if (i < 1 || !l.slice(i + 1).trim()) throw kitError('invalid', '자주 묻는 질문은 한 줄에 하나씩 "질문 = 답"으로 적어 주세요.');
    return { q: clean(l.slice(0, i), 40), a: maskPhoneOnly(l.slice(i + 1)) };
  });
}
/** 상품 올리기와 고치기. 주문이 상품 이름으로 값을 찾으므로 이름은 겹칠 수 없다. old는 고치기 전 이름 */
export function putGoods(list: readonly Goods[], x: Omit<Goods, 'price' | 'was'> & { full: number; off: number }, old = ''): Goods[] {
  const name = clean(x.name, 40, '상품이나 서비스 이름을 적어 주세요.'), { full, off, ...rest } = x;
  if (list.some((g) => g.name === name && g.name !== old)) throw kitError('invalid', '같은 이름의 상품이 이미 있어요.');
  if (!isBiz(x.biz, 3)) throw kitError('required', '분류를 끝까지 골라 주세요.');
  if (!int(full, 1, MAX_WON)) throw kitError('invalid', '정가는 1원 이상으로 적어 주세요.');
  if (off !== 0 && !int(off, 1, full - 1)) throw kitError('invalid', '할인가는 정가보다 낮아야 해요.');
  if (x.left !== -1 && !int(x.left, 0, 99_999)) throw kitError('invalid', '재고는 0부터 99,999까지예요. 세지 않으려면 무제한을 켜 주세요.');
  if (shopOnly(x.biz) && (x.kind === 'parcel' || x.kind === 'delivery' || x.gift)) throw kitError('invalid', '이 분류는 배송하거나 선물로 팔 수 없어요. 판매 유형을 예약으로 바꾸고 선물하기를 꺼 주세요.');
  if (x.gift && (isTrip(x.kind) || x.kind === 'service')) throw kitError('invalid', '날짜나 견적이 필요한 상품은 선물하기를 켤 수 없어요.');
  if (x.house && !readHouse(x.house)) throw kitError('required', '매물은 소재지, 면적, 중개사무소 등록번호를 모두 적어 주세요.');
  if (x.ins && (x.ins.length > 3 || readIns(x.ins).length !== x.ins.length)) throw kitError('invalid', '보험은 3가지까지, 한 줄에 하나씩 "이름 하루값"으로 적어 주세요.');
  if (x.dep !== undefined && (!canDep(x.kind) || x.house || !int(x.dep, 100, off || full))) throw kitError('invalid', '예약금은 예약 상품에만, 100원부터 파는 값까지 적을 수 있어요.');
  const facts = putFacts(x.facts ?? []); delete rest.facts;
  const g: Goods = { ...rest, ...(facts.length && { facts }), name, price: off || full, was: off ? full : 0, desc: clean(x.desc, 70), say: clean(x.say, 60) }, at = list.findIndex((y) => y.name === old);
  if (at >= 0) return list.map((y, i) => i === at ? g : y);
  if (list.length >= MAX_GOODS) throw kitError('limit', `상품은 ${MAX_GOODS}개까지 올릴 수 있어요.`);
  return [g, ...list];
}
/** 주문을 받으면 재고를 줄이고(-1), 받은 주문을 취소하거나 반품하면 되돌린다(1). 모자라면 멈춘다 */
export function moveStock(list: readonly Goods[], b: Book, by: 1 | -1): Goods[] {
  if (b.deal || b.svc || b.stay || b.gift) return [...list]; // 특가는 수량을 따로 세고, 선물 받는 주소는 보낸 사람 주문에서 이미 셌다
  const want = b.dlv ? b.dlv.items : [{ name: b.title, qty: b.qty }];
  return list.map((g) => { const n = want.filter((i) => i.name === g.name).reduce((a, i) => a + i.qty, 0); if (!n || g.left < 0) return g; if (by < 0 && g.left < n) throw kitError('limit', `재고가 모자라요: ${g.name}`); return { ...g, left: Math.min(99_999, g.left + by * n) }; });
}
/** 가게 답에는 가게 전화번호를 적을 수 있다. 쓸 수 없는 말만 막는다 */
const maskPhoneOnly = (t: string) => { const a = txt(t, 300); if (bannedWord(a)) throw kitError('invalid', '쓸 수 없는 말이나 팔 수 없는 물건이 있어요.'); return a; };

export function newDeal(x: { id: string; title: string; was: number; off: number; until: number; left: number; goal: number; way: Way }, now: number): Deal {
  const title = clean(x.title, 40, '무엇을 파는지 적어 주세요.');
  if (!int(x.was, 100, MAX_WON)) throw kitError('invalid', '원래 가격은 100원 이상으로 적어 주세요.');
  if (!int(x.off, 1, 90)) throw kitError('invalid', '할인은 1%부터 90%까지예요.');
  if (!int(x.left, 0, 9999)) throw kitError('invalid', '수량은 0부터 9999까지예요.');
  if (x.goal !== 0 && !int(x.goal, 2, 500)) throw kitError('invalid', '공동구매 인원은 2명부터 500명까지예요.');
  if (!(x.until >= now + 10 * MIN && x.until <= now + 14 * DAY)) throw kitError('invalid', '마감은 10분 뒤부터 14일 안으로 정해 주세요.');
  return { id: x.id, title, was: x.was, now: Math.round(x.was * (100 - x.off) / 1000) * 10, until: x.until, left: x.left, goal: x.goal, way: x.way };
}
export const offOf = (d: Deal) => Math.round((1 - d.now / d.was) * 100);
export const liveDeals = (s: Shop, now: number) => s.closed ? [] : s.deals.filter((d) => d.until > now).sort((a, b) => a.until - b.until);
/** 광고 알림을 보내도 되는 때인지: 한국 시각 아침 8시부터 밤 9시까지 (정보통신망법 제50조) */
export const dayTime = (now: number) => { const h = new Date(now + 9 * 3_600_000).getUTCHours(); return h >= 8 && h < 21; };

/* ── 예약과 견적 ──
 * 손님과 가게의 1:1 방에서 각자 자기 칸에만 적는다. 손님은 요청이나 예약을, 가게는 같은 번호로 답을 적는다.
 * 가격과 시각이 양쪽에서 같을 때만 확정이므로 한쪽이 몰래 바꿀 수 없다. */
export interface Ask { order: 'ask'; shop: string; shopName: string; group: string; title: string; body: string; area: string; photo: string; start: number; /** 견적이 아니라 문의 */ q?: boolean; /** 여행 계획에서 왔다 */ trip?: boolean; /** 이때까지 견적을 받는다 */ until?: number }
/** until은 견적이 유효한 때까지. offer가 있으면 손님이 묻지 않았는데 가게가 먼저 보낸 견적서 */
export interface Quote { order: 'quote'; price: number; start: number; lines: string; as: string; fee: string; until?: number; offer?: { shop: string; shopName: string; title: string } }
/** 문의에 단 답 */
export interface Told { order: 'told'; price: 0; start: 0; text: string }
export interface Line { name: string; price: number; qty: number }
export interface Drop { items: Line[]; addr: string; note: string; tip: number; /** 모두 택배 상품 */ post?: boolean }
export interface Stay { kind: 'car' | 'stay' | 'food'; end: number; people: number; ins?: string }
export interface Back { swap: boolean; why: Reason; more: string }
/** svc: 견적을 고른 것, gift: 이 번호의 선물을 받는 주소, say: 선물에 붙일 말 */
export interface Book { order: 'book'; dlv?: Drop; stay?: Stay; back?: Back; svc?: boolean; gift?: string; say?: string; /** 특가로 아낀 돈 */ save?: number; /** 값에 들어 있는 예약금 */ dep?: number; /** 주문 서버의 번호 */ oid?: string; shop: string; shopName: string; title: string; price: number; qty: number; start: number; way: Way | 'gift'; deal: string; group: string; kind: 'meetup'; remind: number[] }
/** out: 배달이 떠났거나 택배를 보냈다. 택배면 송장이 있다 */
export interface Answer { order: 'yes' | 'no' | 'cook' | 'out' | 'done'; price: number; start: number; courier?: Courier; no?: string; /** 일정이 바뀌면 적는 말 */ memo?: string; /** 반품·교환 답 */ back?: 'ok' | 'no' }
export type State = 'asked' | 'told' | 'quoted' | 'cook' | 'wait' | 'yes' | 'no' | 'out' | 'done' | 'gone' | 'past';

/** 견적 요청은 48시간 동안 받고 저절로 마감한다 */
export const ASK_OPEN = 2 * DAY, ASK_MAX = 10;
export const BUDGET = ['예산', ['5만원 이하', '5~10만원', '10~30만원', '30만원 넘음', '상담하고 정할게요']] as const, HOUR = ['원하는 시간', ['오전', '오후', '저녁', '아무 때나']] as const;
/** 업종마다 눌러서 고르는 질문. 고른 것은 설명 앞에 붙여 보낸다 */
export const ASK_MORE: Partial<Record<Cat, readonly (readonly [string, readonly string[]])[]>> = {
  move: [['집 크기', ['10평 이하', '10~20평', '20~30평', '30평 넘음']], ['엘리베이터', ['있어요', '없어요']], HOUR, BUDGET],
  repair: [['무엇을', ['에어컨', '집 청소', '가전 수리', '배관·전기', '그 밖']], ['대수나 크기', ['1대·10평 이하', '2대·10~20평', '3대 이상·20평 넘음']], HOUR, BUDGET],
  sport: [['배우는 사람', ['나 혼자', '둘이서', '여럿이', '아이']], ['해 본 적', ['처음이에요', '조금 해 봤어요', '오래 했어요']], HOUR, BUDGET],
  home: [['찾는 집', ['원룸', '투룸', '아파트', '상가·사무실']], ['계약', ['월세', '전세', '매매']]],
  beauty: [['무엇을', ['머리', '손톱', '피부', '화장']], HOUR, BUDGET],
  food: [['사람 수', ['1~4명', '5~10명', '11~30명', '30명 넘음']], HOUR, BUDGET], truck: [['사람 수', ['30명 이하', '30~100명', '100명 넘음']], HOUR, BUDGET], market: [['얼마나 자주', ['한 번만', '매주', '매달']], BUDGET],
  car: [['차 크기', ['경차', '중형', '승합', '화물']], BUDGET], stay: [['사람 수', ['1~2명', '3~4명', '5명 이상']], BUDGET], etc: [HOUR, BUDGET],
};
/** 요청에 맞는 가게부터: 동네 이름이 겹치는 곳, 그다음 단골 */
export function matchShops<T extends { shop: Pick<Shop, 'cat' | 'area'>; room?: unknown }>(list: readonly T[], cat: string, area: string): { v: T; near: boolean }[] {
  const words = area.split(/[\s,·/]+/).filter((w) => w.length > 1);
  return list.filter((v) => !cat || v.shop.cat === cat).map((v) => ({ v, near: words.some((w) => v.shop.area.includes(w)) })).sort((a, b) => Number(b.near) - Number(a.near) || Number(!!b.v.room) - Number(!!a.v.room));
}
export function newAsk(x: Omit<Ask, 'order'>, now: number): Ask {
  if (x.start && !(x.start > now && x.start <= now + 90 * DAY)) throw kitError('invalid', '날짜는 지금부터 90일 안으로 골라 주세요.');
  return { order: 'ask', shop: x.shop, shopName: txt(x.shopName, 50), group: x.group, title: clean(x.title, 60, '무엇이 필요한지 적어 주세요.'), body: clean(x.body, 500), area: clean(x.area, 40), photo: x.photo, start: x.start, ...(x.trip && { trip: true }), until: now + ASK_OPEN };
}
export const newInquiry = (x: { shop: string; shopName: string; title: string; body: string }): Ask => ({ order: 'ask', q: true, shop: x.shop, shopName: txt(x.shopName, 50), group: '', title: txt(x.title, 60), body: clean(x.body, 500, '궁금한 것을 적어 주세요.'), area: '', photo: '', start: 0 });
export const newTold = (text: string): Told => { const t = maskPhoneOnly(text); if (!t) throw kitError('required', '답을 적어 주세요.'); return { order: 'told', price: 0, start: 0, text: t }; };
export function newQuote(x: Omit<Quote, 'order'>, now: number): Quote {
  if (!int(x.price, 0, MAX_WON)) throw kitError('invalid', '금액을 숫자로 적어 주세요.');
  if (!(x.start > now && x.start <= now + 90 * DAY)) throw kitError('invalid', '날짜는 지금부터 90일 안으로 골라 주세요.');
  return { order: 'quote', price: x.price, start: x.start, lines: clean(x.lines, 300, '무엇을 해 드리는지 적어 주세요.'), as: clean(x.as, 30), fee: clean(x.fee, 30), ...(x.until && { until: x.until }), ...(x.offer && { offer: { shop: x.offer.shop, shopName: txt(x.offer.shopName, 50), title: clean(x.offer.title, 60, '견적 항목을 적어 주세요.') } }) };
}
export function newBook(x: Omit<Book, 'order' | 'kind' | 'remind' | 'price'> & { unit: number }, now: number, until = 0): Book {
  if (!int(x.qty, 1, 20)) throw kitError('invalid', '수량은 1개부터 20개까지예요.');
  if (!int(x.unit * x.qty, 0, MAX_WON)) throw kitError('invalid', '가격을 다시 확인해 주세요.');
  if (until && now >= until) throw kitError('expired', '마감한 특가예요.');
  if (!(x.start > now - 5 * MIN && x.start <= now + 90 * DAY)) throw kitError('invalid', '날짜는 지금부터 90일 안으로 골라 주세요.');
  if (until && x.way === 'pickup' && x.start > until) throw kitError('invalid', '특가가 끝나기 전 시각으로 골라 주세요.');
  const { unit, ...v } = x;
  return { ...v, order: 'book', title: txt(x.title, 60), shopName: txt(x.shopName, 50), price: unit * x.qty, kind: 'meetup', remind: [60, 10] };
}
/** 렌터카·숙소·맛집 예약. 렌터카는 날, 숙소는 밤, 맛집은 사람 수를 세어 값을 정한다 */
export function newStay(x: { shop: string; shopName: string; start: number; end: number; people: number; ins?: string }, g: Goods, now: number): Book {
  if (!isTrip(g.kind) || !sellable(g)) throw kitError('invalid', '지금은 예약할 수 없는 상품이에요.');
  const ins = x.ins ? g.ins?.find((r) => r.name === x.ins) : undefined; if (x.ins && !ins) throw kitError('expired', '보험이 바뀌었어요. 가게를 다시 열어 주세요.');
  const stay: Stay = { kind: g.kind, end: g.kind === 'food' ? x.start : x.end, people: x.people, ...(ins && { ins: ins.name }) }, price = g.price + (ins?.price ?? 0);
  if (!(x.start > now && x.start <= now + 90 * DAY)) throw kitError('invalid', '날짜는 지금부터 90일 안으로 골라 주세요.');
  if (!int(x.people, 1, 50)) throw kitError('invalid', '인원은 1명부터 50명까지예요.');
  if (!Number.isFinite(stay.end) || stay.end < x.start || !int(unitsOf(stay, x.start), 1, 50)) throw kitError('invalid', g.kind === 'stay' ? '나가는 날은 들어가는 날 다음 날부터 30일 안으로 골라 주세요.' : '돌려주는 때는 빌리는 때 뒤로 30일 안에 골라 주세요.');
  const qty = unitsOf(stay, x.start); if (g.kind !== 'food' && qty > 30) throw kitError('invalid', '한 번에 30일까지 예약할 수 있어요.');
  if (!int(price * qty, 0, MAX_WON)) throw kitError('invalid', '가격을 다시 확인해 주세요.');
  return { order: 'book', shop: x.shop, shopName: txt(x.shopName, 50), title: g.name, price: price * qty, qty, start: x.start, way: 'visit', deal: '', group: '', kind: 'meetup', remind: [1440, 60], stay, ...(g.dep && { dep: g.dep }) };
}
/** 예약이 걸친 날들의 첫 시각. 숙소·렌터카는 나가는(돌려주는) 날까지, 나머지는 하루 */
export function bookDays(b: { start: number; stay?: Stay }): Date[] {
  const d = new Date(b.start), end = b.stay && b.stay.kind !== 'food' ? b.stay.end : b.start, out: Date[] = []; d.setHours(0, 0, 0, 0);
  do { out.push(new Date(d)); d.setDate(d.getDate() + 1); } while (d.getTime() <= end && out.length < 32); return out;
}
/** 오늘부터 예약 날까지 남은 날. 지난 날은 음수 */
export const daysTo = (start: number, now: number) => Math.round((new Date(start).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
export const unitsOf = (s: Stay, start: number) => s.kind === 'food' ? s.people : spanOf({ kind: s.kind, start, end: s.end });
/** 택배 선물: 보내는 사람이 사고, 받는 주소는 친구가 따로 적는다 */
export function newGift(x: { shop: string; shopName: string; qty: number; say: string }, g: Goods, s: Shop, now: number): Book {
  if (g.gift !== 'parcel' || !sellable(g) || s.closed) throw kitError('invalid', '지금은 선물할 수 없는 상품이에요.');
  if (!int(x.qty, 1, 20)) throw kitError('invalid', '수량은 1개부터 20개까지예요.');
  const price = g.price * x.qty + (s.dlv?.tip ?? 0); if (!int(price, 0, MAX_WON)) throw kitError('invalid', '가격을 다시 확인해 주세요.');
  return { order: 'book', shop: x.shop, shopName: txt(x.shopName, 50), title: g.name, price, qty: x.qty, start: now, way: 'gift', deal: '', group: '', kind: 'meetup', remind: [], say: clean(x.say, 60) };
}
/** 친구가 택배 선물을 받는 주소. 값은 보낸 사람이 냈으므로 0원 */
export function newTake(g: ShopGift, addr: string, note: string, now: number): Book {
  const to = txt(addr, 120); if (to.length < 5) throw kitError('required', '받을 주소를 적어 주세요.');
  return { order: 'book', shop: g.shop, shopName: g.shopName, title: g.title, price: 0, qty: g.qty, start: now, way: 'delivery', deal: '', group: '', kind: 'meetup', remind: [], gift: g.code, dlv: { items: [{ name: g.title, price: 0, qty: g.qty }], addr: to, note: clean(note, 100), tip: 0, post: true } };
}
/** 배달 주문: 담은 메뉴, 주소, 요청. 값은 메뉴 값의 합과 배달팁 */
export function newDelivery(x: { shop: string; shopName: string; items: Line[]; addr: string; note: string }, s: Shop, now: number): Book {
  if (!s.dlv || s.closed) throw kitError('invalid', '지금은 배달을 하지 않는 가게예요.');
  const items = x.items.filter((i) => i.qty !== 0); if (!items.length) throw kitError('required', '메뉴를 하나 이상 담아 주세요.');
  if (items.length > 30 || items.some((i) => !int(i.qty, 1, 20))) throw kitError('invalid', '수량은 1개부터 20개까지예요.');
  const sum = items.reduce((a, i) => a + i.price * i.qty, 0), addr = txt(x.addr, 120);
  for (const i of items) { const g = s.goods.find((y) => y.name === i.name); if (!g || !sellable(g)) throw kitError('expired', '지금은 살 수 없는 상품이 있어요. 가게를 다시 열어 주세요.'); if (g.left > 0 && i.qty > g.left) throw kitError('limit', `${g.left}개만 남았어요: ${g.name}`); }
  if (sum < s.dlv.min) throw kitError('invalid', '가게가 정한 최소 주문 금액보다 적어요.');
  if (addr.length < 5) throw kitError('required', '받을 주소를 적어 주세요.');
  if (!int(sum + s.dlv.tip, 0, MAX_WON)) throw kitError('invalid', '가격을 다시 확인해 주세요.');
  return { order: 'book', shop: x.shop, shopName: txt(x.shopName, 50), title: items[0]!.name + (items.length > 1 ? ` +${items.length - 1}` : ''), price: sum + s.dlv.tip, qty: items.reduce((a, i) => a + i.qty, 0), start: now, way: 'delivery', deal: '', group: '', kind: 'meetup', remind: [], dlv: { items, addr, note: clean(x.note, 100), tip: s.dlv.tip, ...(items.every((i) => s.goods.find((g) => g.name === i.name)?.kind === 'parcel') && { post: true }) } };
}
function readDrop(v: unknown): Drop | null {
  const d = obj(v), items = (Array.isArray(d.items) ? d.items : []).slice(0, 30).map(obj).map((i) => ({ name: txt(i.name, 40), price: i.price as number, qty: i.qty as number }));
  return items.length && items.every((i) => i.name && int(i.price, 0, MAX_WON) && int(i.qty, 1, 20)) && txt(d.addr, 120) && int(d.tip, 0, 1_000_000) ? { items, addr: txt(d.addr, 120), note: txt(d.note, 100), tip: d.tip, ...(d.post === true && { post: true }) } : null;
}
/** 가게가 배달을 보낼 때. 택배사를 고르면 송장번호도 있어야 한다 */
export function shipped(courier: string, no: string): { courier?: Courier; no?: string } {
  if (!courier) return {}; const n = cleanNo(no); if (!isCourier(courier) || !isNo(n)) throw kitError('invalid', '송장번호는 숫자 8자리부터 14자리까지예요.'); return { courier, no: n };
}
const common = (v: Raw) => typeof v.shop === 'string' && v.shop.length <= 401 && typeof v.group === 'string' && v.group.length <= 100 && txt(v.title, 60);
export function readMine(v: unknown): Ask | Book | null {
  const s = obj(v); if (!common(s)) return null;
  const base = { shop: s.shop as string, shopName: txt(s.shopName, 50), group: s.group as string, title: txt(s.title, 60) };
  if (s.order === 'ask') return { order: 'ask', ...base, body: txt(s.body, 500), area: txt(s.area, 40), photo: /^mxc:\/\/[\w.:-]+\/[\w-]+$/.test(String(s.photo)) ? s.photo as string : '', start: int(s.start, 0, 8e15) ? s.start : 0, ...(s.q === true && { q: true }), ...(s.trip === true && { trip: true }), ...(int(s.until, 1, 8e15) && { until: s.until }) };
  if (s.order !== 'book' || !int(s.price, 0, MAX_WON) || !int(s.qty, 1, 600) || !int(s.start, 1, 8e15)) return null;
  const dlv = s.way === 'delivery' ? readDrop(s.dlv) : null; const stay = s.way === 'visit' && s.stay ? readStay(s.stay) : null, b = obj(s.back);
  if (s.way === 'delivery' ? !dlv : s.stay ? !stay || s.qty !== unitsOf(stay, s.start) : s.qty > 20) return null;
  return { order: 'book', ...base, price: s.price, qty: s.qty, start: s.start, way: dlv ? 'delivery' : s.way === 'visit' || s.way === 'gift' ? s.way : 'pickup', deal: okId(s.deal) ? s.deal : '', kind: 'meetup', remind: dlv || s.way === 'gift' ? [] : stay ? [1440, 60] : [60, 10], ...(dlv && { dlv }), ...(stay && { stay }), ...(s.svc === true && { svc: true }), ...(int(s.save, 1, MAX_WON) && { save: s.save }), ...(int(s.dep, 100, s.price) && { dep: s.dep }), ...(/^[1-9]\d{0,18}$/.test(txt(s.oid, 20)) && { oid: s.oid as string }),
    ...(dlv && isCode(s.gift) && { gift: s.gift }), ...(typeof s.say === 'string' && { say: txt(s.say, 60) }), ...(typeof b.why === 'string' && Object.hasOwn(REASONS, b.why) && { back: { swap: b.swap === true, why: b.why as Reason, more: txt(b.more, 200) } }) };
}
const isCode = (v: unknown): v is string => typeof v === 'string' && /^[2-9A-HJ-NP-Z]{8}$/.test(v);
const readStay = (v: unknown): Stay | null => { const t = obj(v); return typeof t.kind === 'string' && isTrip(t.kind) && int(t.end, 1, 8e15) && int(t.people, 1, 50) ? { kind: t.kind, end: t.end, people: t.people, ...(txt(t.ins, 40) && { ins: txt(t.ins, 40) }) } : null; };
export function readTheirs(v: unknown): Quote | Answer | Told | null {
  const s = obj(v); if (!int(s.price, 0, MAX_WON) || !int(s.start, 0, 8e15)) return null;
  if (s.order === 'told') return { order: 'told', price: 0, start: 0, text: txt(s.text, 300) };
  if (s.order === 'quote') { const o = obj(s.offer); return { order: 'quote', price: s.price, start: s.start, lines: txt(s.lines, 300), as: txt(s.as, 30), fee: txt(s.fee, 30), ...(int(s.until, 1, 8e15) && { until: s.until }), ...(typeof o.shop === 'string' && o.shop.length <= 401 && txt(o.title, 60) && { offer: { shop: o.shop, shopName: txt(o.shopName, 50), title: txt(o.title, 60) } }) }; }
  return s.order === 'yes' || s.order === 'no' || s.order === 'cook' || s.order === 'out' || s.order === 'done' ? { order: s.order, price: s.price, start: s.start, ...(isCourier(s.courier) && isNo(s.no) && { courier: s.courier, no: s.no }), ...(txt(s.memo, 120) && { memo: txt(s.memo, 120) }), ...((s.back === 'ok' || s.back === 'no') && { back: s.back }) } : null;
}
export function stateOfOrder(mine: Ask | Book | null, theirs: Quote | Answer | Told | null, now: number): State {
  if (!mine) return 'gone';
  if (theirs?.order === 'no') return 'no';
  if (mine.order === 'ask' && mine.q) return theirs?.order === 'told' ? 'told' : 'asked';
  if (mine.order === 'ask') return theirs?.order === 'quote' ? 'quoted' : mine.until && now > mine.until ? 'past' : 'asked';
  const same = !!theirs && theirs.price === mine.price && theirs.start === mine.start;
  if (same && (theirs.order === 'done' || theirs.order === 'out' || theirs.order === 'cook')) return theirs.order;
  if (same && theirs.order !== 'told') return 'yes'; // 가게가 낸 견적 그대로 고르면 바로 확정
  return mine.start < now - DAY ? 'past' : 'wait';
}
const TAG: Partial<Record<State, readonly [mine: string, shop: string]>> = { asked: ['견적 기다림', '견적 요청 옴'], told: ['답변 도착', '답변 보냄'], quoted: ['견적 도착', '견적 보냄'], wait: ['가게 확인 중', '새 예약'], yes: ['예약 확정', '예약 확정'], cook: ['준비 중', '준비 중'], out: ['배달 중', '배달 중'] };
/** 아직 끝나지 않은 예약과 견적의 짧은 상태. 끝났으면 빈 글 */
export function orderTag(o: { mine: Ask | Book; state: State; who: string }, me: string): string {
  const side = o.who === me ? 0 : 1;
  if (o.state === 'asked' && o.mine.order === 'ask' && o.mine.q) return ['답변 기다림', '문의 옴'][side]!;
  if (o.state === 'yes' && o.mine.order === 'book' && o.mine.dlv) return '주문 받음';
  return TAG[o.state]?.[side] ?? '';
}
/** 기다리는 예약이 내 가게에 올린 값이나 조건과 다른지. 손님이 고친 앱으로 보낼 수 있어, 맞는지 알 수 없으면 다르다고 본다. joined는 공동구매에 든 사람 수 */
export function oddBook(s: Shop | null, b: Book, joined: number): boolean {
  if (b.gift) return true; // 선물 받는 주소는 oddTake로 본다
  if (b.dlv) return !s?.dlv || b.group !== '' || b.dlv.tip !== s.dlv.tip || b.dlv.items.some((i) => s.goods.find((g) => g.name === i.name)?.price !== i.price) || b.price - b.dlv.tip < s.dlv.min || b.dlv.items.reduce((a, i) => a + i.price * i.qty, b.dlv!.tip) !== b.price;
  const d = b.deal ? s?.deals.find((x) => x.id === b.deal) : undefined, base = s?.goods.find((g) => g.name === b.title), unit = b.deal ? (d?.steps?.find((x) => x.goal <= joined && x.now * b.qty === b.price) ?? d)?.now : base && b.stay?.ins ? base.price + (base.ins?.find((r) => r.name === b.stay!.ins)?.price ?? NaN) : base && dueOf(base);
  const good = b.deal ? undefined : s?.goods.find((g) => g.name === b.title);
  if ((b.dep ?? 0) !== (b.deal ? 0 : good?.dep ?? 0)) return true;
  if (good && (good.st === 'hidden' || (b.stay ? b.stay.kind !== good.kind : isTrip(good.kind) || good.kind === 'service') || (b.way === 'gift' && good.gift !== 'parcel'))) return true;
  return b.group !== '' || unit === undefined || unit * b.qty + (b.way === 'gift' ? s?.dlv?.tip ?? 0 : 0) !== b.price || (!!b.deal && b.way === 'gift') || (!!d && (d.title !== b.title || joined < d.goal));
}
/** 선물 받는 주소가 내가 확정한 선물 주문과 맞는지. 같은 선물에 주소가 둘이면 누군가 번호를 돌려쓴 것이다 */
export const oddTake = (b: Book, from: Book | null, takes: number) => !from || from.way !== 'gift' || from.title !== b.title || from.shop !== b.shop || from.qty !== b.qty || b.price !== 0 || b.dlv?.items.length !== 1 || b.dlv.items[0]!.name !== b.title || b.dlv.items[0]!.qty !== b.qty || takes !== 1;
/** 예약 번호. 손님이 보여 주면 가게가 자기 예약 목록에서 찾는다 */
export function codeOf(id: string, customer: string): string {
  const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; let a = 2166136261, b = 5381, out = '';
  for (const ch of `${customer}|${id}`) { const n = ch.codePointAt(0)!; a = Math.imul(a ^ n, 16777619) >>> 0; b = (Math.imul(b, 33) + n) >>> 0; }
  for (let i = 0; i < 4; i++) out += A[(a >>> (i * 5)) & 31]; for (let i = 0; i < 4; i++) out += A[(b >>> (i * 5)) & 31];
  return out;
}
export const typedCode = (t: string) => { const c = t.toUpperCase().replace(/[^0-9A-Z]/g, ''); return c.length === 11 && c.startsWith('KKB') ? c.slice(3) : c; };
/** 값이 싼 견적부터. 같으면 빨리 올 수 있는 곳부터 */
export const compareQuotes = <T extends { q: Quote; stars?: number }>(list: readonly T[], by: 'price' | 'date' | 'stars' = 'price') => [...list].sort((a, b) => (by === 'stars' ? (b.stars ?? 0) - (a.stars ?? 0) : by === 'date' ? a.q.start - b.q.start : 0) || a.q.price - b.q.price || a.q.start - b.q.start);

/* ── 이용 후기 ──
 * 가게가 이용 완료로 바꾼 주문에만 쓸 수 있다. 가게는 끝난 주문의 확인 값만 공개하고, 보는 사람은 후기의 주문 번호와 쓴 사람으로 같은 값이 나오는지 확인한다. */
export interface Review { stars: number; text: string; photos?: string[] }
export const doneKey = async (id: string, customer: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${customer}|${id}`)))].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
export const readKeys = (v: unknown) => { const k = obj(v).keys; return (Array.isArray(k) ? k : []).filter((x): x is string => typeof x === 'string' && /^[0-9a-f]{24}$/.test(x)).slice(0, 1000); };
export function newReview(stars: number, text: string, photos: readonly string[] = []): Review { if (!int(stars, 1, 5)) throw kitError('required', '별점을 골라 주세요.'); return { stars, text: clean(text, 200), ...(photos.length ? { photos: pics(photos, 3) } : {}) }; }
export const readReview = (v: unknown): Review | null => { const r = obj(v); return int(r.stars, 1, 5) ? { stars: r.stars, text: txt(r.text, 200), ...(pics(r.photos, 3).length ? { photos: pics(r.photos, 3) } : {}) } : null; };

/** 친구에게 준 예약. 가게는 원래 예약 번호로 확인한다 */
/** send: 친구가 주소를 적으면 가게가 보낸다 */
export interface ShopGift { code: string; title: string; shop: string; shopName: string; start: number; memo: string; qty: number; send: boolean }
export function readShopGift(v: unknown): ShopGift | null {
  const g = obj(v); if (!isCode(g.code) || !txt(g.title, 60) || typeof g.shop !== 'string' || !/^![^\s/#?:]{1,200}(:[^\s/#?]{1,200})?$/.test(g.shop) || !int(g.start, 1, 8e15)) return null;
  return { code: g.code, title: txt(g.title, 60), shop: g.shop, shopName: txt(g.shopName, 50), start: g.start, memo: txt(g.memo, 100), qty: int(g.qty, 1, 20) ? g.qty : 1, send: g.send === true };
}
