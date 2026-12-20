/** v10 미리보기(모의) 서버: 서버 없이 화면을 볼 수 있게 기기 안에서만 흉내 낸다. 모든 예시는 "[예시]"로 표시 */
import { ApiFailure } from '../api/types.ts';
import { KEYWORDS, NOT_PARTY, APP_NAME, levelOf } from './rules.ts';
import { CO } from '../company.ts';
import type { Prize } from './types.ts';

interface St { favs: string[]; claims: Record<number, string | null> }
const KEY = 'kkb-market-v2';
const fail = (status: number, code: string, message: string) => new ApiFailure({ code, message, status });
const iso = (ms: number) => new Date(ms).toISOString();
const kstDay = (ms = Date.now()) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const LEVEL_RULE = '출석 1일 = 1점, 오늘의 미션 완료 = 2점, 건강 체크 보상 = 1점. 레벨 혜택은 배지·테두리 꾸미기뿐이에요.';

export class MarketMock {
  private s: St;
  constructor() { try { this.s = JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? { favs: [], claims: {} }; } catch { this.s = { favs: [], claims: {} }; } }
  private save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch { /* 저장 못 해도 화면은 동작 */ } }
  private prizes(storeId: string): Prize[] {
    if (storeId !== 's02') return [];
    const until = kstDay(Date.now() + 7 * 86_400_000), c = this.s.claims;
    return [{ id: 11, title: '[예시] 아메리카노 무료 시식권', terms: '1인 1매, 다른 쿠폰과 함께 못 써요', valueWon: 4500, qty: 20, left: 20 - (11 in c ? 1 : 0), entries: null, mode: 'FIRST_COME', status: 'OPEN', validUntil: until, mine: 11 in c, code: c[11] ?? null },
      { id: 12, title: '[예시] 홀케이크 무료 응모', terms: '추첨 1명', valueWon: 25000, qty: 1, left: null, entries: 12 in c ? 1 : 0, mode: 'RAFFLE', status: 'OPEN', validUntil: until, mine: 12 in c, code: null }];
  }
  private sales() {
    const h0 = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    return [{ id: 1, storeId: 's01', storeName: '한상차림 식당', title: '[예시] 점심 백반', normalPrice: 9000, salePrice: 7000, pct: 22, startsAt: iso(h0), endsAt: iso(h0 + 2 * 3_600_000) }];
  }
  async route<T>(method: 'GET' | 'POST', path: string, body: any = {}): Promise<T> {
    const r = this.handle(method, path.split('?')[0]!, body ?? {});
    this.save();
    return r as T;
  }
  private handle(m: string, p: string, b: any): unknown {
    let x: RegExpExecArray | null;
    if (p === '/v1/popup') return { ad: { id: 1, storeId: 's02', storeName: '모퉁이 커피', title: '[예시] 이번 주 원두 10% 할인', body: '매장이 1주 단위로 신청하는 광고 자리예요 (미리보기)', label: '광고' } };
    if (/^\/v1\/popup\/\d+\/(view|click)$/.test(p)) return { ok: true };
    if ((x = /^\/v1\/stores\/([\w-]+)\/extras$/.exec(p))) {
      const sid = x[1]!;
      return { seller: null, notParty: NOT_PARTY, favorite: this.s.favs.includes(sid), prizes: this.prizes(sid), timesales: this.sales().filter((t) => t.storeId === sid),
        reviews: { keywords: sid === 's02' ? { [KEYWORDS[0]]: 1 } : {}, canWrite: false, badge: false, list: [] } };
    }
    if (p === '/v1/timesales') return { sales: this.sales() };
    if ((x = /^\/v1\/prizes\/(\d+)\/claim$/.exec(p))) {
      const id = +x[1]!;
      if (id in this.s.claims) throw fail(409, 'ALREADY_CLAIMED', '이미 받았거나 응모했어요');
      const pr = this.prizes('s02').find((z) => z.id === id); if (!pr) throw fail(409, 'PRIZE_CLOSED', '지금은 받을 수 없는 경품이에요');
      const code = pr.mode === 'FIRST_COME' ? Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n % 32]).join('') : null;
      this.s.claims[id] = code;
      return { ok: true, mode: pr.mode, code };
    }
    if (p === '/v1/me/prizes') return { prizes: this.prizes('s02').filter((z) => z.mine).map((z) => ({ prizeId: z.id, title: z.title, storeId: 's02', storeName: '모퉁이 커피', code: z.code, status: z.code ? 'READY' : 'WAITING', validUntil: z.validUntil, terms: z.terms })) };
    if (p === '/v1/favorites' && m === 'POST') {
      if (b.kind !== 'store') throw fail(422, 'BAD_FAV', '찜할 대상을 확인해 주세요');
      this.s.favs = this.s.favs.filter((f) => f !== b.ref); if (b.on !== false) this.s.favs.unshift(String(b.ref));
      return { ok: true, on: b.on !== false };
    }
    if (p === '/v1/favorites') return { stores: this.s.favs, alerts: this.s.favs.includes('s02') ? [{ kind: 'store', ref: 's02', text: '단골 모퉁이 커피: 경품 「[예시] 아메리카노 무료 시식권」' }] : [] };
    if (/^\/v1\/reviews\/[\w-]+$/.test(p)) throw fail(409, 'NO_REVIEW', '이 매장 경품을 매장에서 사용한 사람만 1번 쓸 수 있어요');
    if (p === '/v1/reports') return { ok: true, hidden: false };
    if (p === '/v1/season') return { season: null };
    if (p === '/v1/level') return { ...levelOf(0), rule: LEVEL_RULE };
    if (p === '/v1/company') return { appName: APP_NAME, company: { name: CO.name }, notParty: NOT_PARTY };
    throw fail(404, 'NOT_FOUND', '미리보기에서는 쓸 수 없는 기능이에요');
  }
}
