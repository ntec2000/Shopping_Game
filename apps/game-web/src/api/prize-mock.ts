/**
 * 매장 경품 돌림판 + 내 지갑 (mock). 서버 규칙(docs/tasks-v14-codex.md)과 같은 모양.
 * - 무료 응모: 매장마다 하루 1번. 돈·포인트를 쓰지 않는다. 결과는 서버(여기선 이 함수)가 가중치로 뽑고, 돌리기·활쏘기는 연출.
 * - 칸 크기 = 가중치. 꽝이 가장 크고, 시식권·상품교환권·할인권·상품 칸은 매장이 월정액 광고에 넣은 경품에서 무작위로 만든다.
 * - 당첨 쿠폰은 지갑에 들어가고, 매장 사장님이 코드(QR)로 사용 처리하면 지갑에서 빠진다.
 */
import type { Store } from './types.ts';

export type PrizeKind = 'miss' | 'taste' | 'item' | 'voucher' | 'discount';
export interface PrizeSlice { id: string; kind: PrizeKind; label: string; img?: string | null; weight: number; itemId?: string }
export interface PrizeWheel { storeId: string; storeName: string; slices: PrizeSlice[]; entered: boolean; resultId: string | null; plan: string }
export interface WalletCoupon { code: string; storeId: string; storeName: string; title: string; kind: PrizeKind; img?: string | null; validUntil: string; status: 'ready' | 'used' | 'expired' }
export interface PrizeDraw { sliceId: string; win: boolean; coupon: WalletCoupon | null }

const KEY = 'kkb-prize-v1';
interface St { day: string; entered: Record<string, string>; wallet: WalletCoupon[] }
const kst = (d = Date.now()) => new Date(d + 9 * 3600e3).toISOString().slice(0, 10);
const load = (): St => { try { const s = JSON.parse(localStorage.getItem(KEY) ?? '') as St; if (s.day === kst()) return s; return { ...s, day: kst(), entered: {} }; } catch { return { day: kst(), entered: {}, wallet: [] }; } };
const save = (s: St) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장 못 해도 진행 */ } };
const hash = (t: string) => { let x = 2166136261; for (const ch of t) { x ^= ch.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
const code10 = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('');

/** 매장 칸 만들기: 그날·매장마다 같은 판 (상품은 무작위로 골라 섞음) */
export function wheelFor(store: Store): PrizeSlice[] {
  const seed = hash(store.id + kst()), items = store.items.filter((i) => i.name);
  const pick = (k: number) => items[(seed >>> (k * 3)) % Math.max(1, items.length)];
  const a = pick(0), b = pick(1), c = pick(2);
  const s: PrizeSlice[] = [
    { id: 'miss1', kind: 'miss', label: '꽝', weight: 30 },
    { id: 'taste', kind: 'taste', label: `${a?.name ?? '대표 메뉴'} 무료 시식권`, img: a?.img ?? null, weight: 10, itemId: a?.id },
    { id: 'disc', kind: 'discount', label: '1,000원 할인권', weight: 16 },
    { id: 'miss2', kind: 'miss', label: '꽝', weight: 22 },
    { id: 'item', kind: 'item', label: `${b?.name ?? '인기 상품'} 교환권`, img: b?.img ?? null, weight: 5, itemId: b?.id },
    { id: 'voucher', kind: 'voucher', label: '상품교환권 5,000원', weight: 7 },
    { id: 'taste2', kind: 'taste', label: `${c?.name ?? '오늘 메뉴'} 맛보기`, img: c?.img ?? null, weight: 10, itemId: c?.id },
  ];
  return s;
}

/** 선물로 내보내거나 받은 쿠폰 (개발용) */
export function takeCoupon(code: string) { const st = load(), c = st.wallet.find((x) => x.code === code && x.status === 'ready'); if (c) { st.wallet = st.wallet.filter((x) => x !== c); save(st); } return c; }
export function putCoupon(c: WalletCoupon) { const st = load(); st.wallet.unshift(c); save(st); }

export function prizeMock(method: string, path: string, body: Record<string, unknown>, stores: Store[]): unknown {
  const st = load();
  st.wallet.forEach((c) => { if (c.status === 'ready' && c.validUntil < kst()) c.status = 'expired'; });
  if (method === 'GET' && path === '/v1/wallet') return { coupons: st.wallet.filter((c) => c.status === 'ready') };
  const store = stores.find((x) => x.id === String(body.storeId ?? new URLSearchParams(path.split('?')[1] ?? '').get('store') ?? ''));
  if (path.startsWith('/v1/prize/wheel')) {
    if (!store) throw { code: 'NOT_FOUND', status: 404, message: '매장을 찾을 수 없어요' };
    return { storeId: store.id, storeName: store.name, slices: wheelFor(store), entered: !!st.entered[store.id], resultId: st.entered[store.id] ?? null, plan: '월정액 광고 매장' } satisfies PrizeWheel;
  }
  if (method === 'POST' && path === '/v1/prize/draw') {
    if (!store) throw { code: 'NOT_FOUND', status: 404, message: '매장을 찾을 수 없어요' };
    if (st.entered[store.id]) throw { code: 'PRIZE_DONE', status: 409, message: '이 매장은 오늘 응모했어요. 내일 또 응모해요' };
    const sl = wheelFor(store), total = sl.reduce((a, x) => a + x.weight, 0);
    let r = (crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32) * total, hit = sl[0]!;
    for (const x of sl) { if ((r -= x.weight) < 0) { hit = x; break; } }
    st.entered[store.id] = hit.id;
    let coupon: WalletCoupon | null = null;
    if (hit.kind !== 'miss') {
      coupon = { code: code10(), storeId: store.id, storeName: store.name, title: hit.label, kind: hit.kind, img: hit.img ?? null, validUntil: kst(Date.now() + 14 * 864e5), status: 'ready' };
      st.wallet.unshift(coupon);
    }
    save(st);
    return { sliceId: hit.id, win: !!coupon, coupon } satisfies PrizeDraw;
  }
  // 시험용: 매장에서 사용 처리 (서버에서는 사장님 화면 /v1/owner/prizes/redeem)
  if (method === 'POST' && path === '/v1/wallet/test-redeem') {
    const c = st.wallet.find((x) => x.code === String(body.code)); if (!c) throw { code: 'NOT_FOUND', status: 404, message: '쿠폰이 없어요' };
    c.status = 'used'; save(st); return { ok: true };
  }
  throw { code: 'NOT_FOUND', status: 404, message: '없는 주소예요' };
}
