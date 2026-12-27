/** 개발용 가격 제안과 견적. 예시 매장이고, 받을 수 있는 최저가(min)는 서버만 안다 */
import { nameYourPrice } from '../talk/app/auction2.ts';
import { ASK, askWrong, type Ask, type Deal, type Deals } from '../market/deal.ts';
const KEY = 'kkb-deal-mock', H = 3_600_000, err = (status: number, code: string, message: string) => ({ status, code, message });
const MIN: Record<string, number> = { cake: 24_000, hair: 21_000, bike: 52_000 };
const seed = (now: number): Deals => ({ asks: [], deals: ([['cake', '딸기 생크림 케이크', '🍰', '예시 빵집', 35_000, 29_000, 4], ['hair', '커트와 두피 관리', '💇', '예시 미용실', 30_000, 25_000, 6], ['bike', '자전거 종합 점검', '🚲', '예시 자전거점', 70_000, 59_000, 3]] as const)
  .map(([id, name, emoji, store, list, price, left]) => ({ id, name, emoji, store, list, now: price, left, until: now + 48 * H, tries: 3, offers: [], got: null })) });
export function dealMock(method: string, p: string, body: Record<string, unknown>, now: number): Deals {
  let st: Deals; try { st = JSON.parse(localStorage.getItem(KEY) ?? '') as Deals; } catch { st = seed(now); }
  const [, , , kind, id, way] = p.split('/'), save = () => { localStorage.setItem(KEY, JSON.stringify(st)); return st; };
  if (method === 'GET') { // 견적을 올리면 예시 매장 셋이 답한다
    for (const a of st.asks) if (!a.quotes.length) a.quotes = [0.95, 0.82, 1.1].map((x, i) => ({ id: `q${i}`, store: `예시 매장 ${i + 1}`, price: Math.round(a.budget * x / 100) * 100, note: ['오늘 바로 돼요.', '내일부터 돼요.', '좋은 재료로 해 드려요.'][i]! }));
    return save();
  }
  if (kind === 'ask' && !id) {
    const what = String(body.what ?? ''), budget = Number(body.budget), bad = askWrong(what, budget, st.asks.filter((a) => !a.picked && a.until > now).length); if (bad) throw err(422, 'BAD_ASK', bad);
    st.asks.unshift({ id: crypto.randomUUID(), what: what.trim(), budget, until: now + ASK.hours * H, quotes: [], picked: null } satisfies Ask); return save();
  }
  if (kind === 'ask') {
    const a = st.asks.find((x) => x.id === id); if (!a) throw err(404, 'NOT_FOUND', '없는 견적이에요');
    if (way === 'close') { st.asks = st.asks.filter((x) => x !== a); return save(); }
    if (a.picked || a.until <= now || !a.quotes.some((q) => q.id === body.quote)) throw err(409, 'CLOSED', '고를 수 없는 견적이에요'); a.picked = String(body.quote); return save();
  }
  const d = st.deals.find((x) => x.id === id) as Deal | undefined; if (!d) throw err(404, 'NOT_FOUND', '없는 상품이에요');
  if (d.got !== null || d.left < 1 || d.until <= now) throw err(409, 'CLOSED', '이미 끝난 상품이에요');
  if (way === 'buy') { d.got = d.now; d.left--; return save(); }
  const amount = Number(body.amount); try { nameYourPrice(d.now, amount, d.offers.length); } catch (e) { throw err(422, 'BAD_OFFER', (e as Error).message); }
  const ok = amount >= MIN[d.id]!; d.offers.push({ amount, ok }); d.tries = 3 - d.offers.length; if (ok) { d.got = amount; d.left--; } return save();
}
