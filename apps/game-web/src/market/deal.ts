/** 즉시 구매, 가격 제안, 견적 받기(역경매). 앱은 돈을 받지 않는다: 정해진 가격의 매장 할인권만 주고 결제는 매장에서 한다 (docs/API-DEAL.md) */
export interface Deal { id: string; name: string; emoji: string; store: string; list: number; now: number; left: number; until: number; tries: number; offers: { amount: number; ok: boolean }[]; got: number | null }
export interface Quote { id: string; store: string; price: number; note: string }
export interface Ask { id: string; what: string; budget: number; until: number; quotes: Quote[]; picked: string | null }
export interface Deals { deals: Deal[]; asks: Ask[] }
export const ASK = { open: 3, max: 10_000_000, hours: 48 } as const;
export function askWrong(what: string, budget: number, open: number): string | null {
  if (open >= ASK.open) return `견적은 한 번에 ${ASK.open}개까지 받을 수 있어요.`;
  if (what.trim().length < 2 || what.length > 100) return '무엇이 필요한지 2~100자로 적어 주세요.';
  if (!Number.isSafeInteger(budget) || budget < 1000 || budget > ASK.max) return '예산은 1,000원부터 1,000만 원까지예요.';
  return null;
}
/** 싼 견적부터. 예산을 넘는 견적은 뒤로 */
export const sortQuotes = (a: Pick<Ask, 'budget' | 'quotes'>) => [...a.quotes].sort((x, y) => Number(x.price > a.budget) - Number(y.price > a.budget) || x.price - y.price);
