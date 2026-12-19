/** 지난 가격 내림 경매 결과 정리 (DOM 없음): 할인율, 상품별 시세. 금액은 원(상품 정가 기준 표시용), 실제 결제 없음. */
export interface LiveOutcome { id: string; startsAt: string; item: { id: string; name: string; category?: string; emoji?: string; img?: string };
  startPrice: number; winPrice: number; winner: 'AI' | 'USER' | 'ME' }
export interface LiveOutcomes { now: string; rounds: LiveOutcome[] }

/** 할인율 ‰ (0~1000) */
export const offPermille = (r: Pick<LiveOutcome, 'startPrice' | 'winPrice'>) => r.startPrice > 0 ? Math.round((1 - r.winPrice / r.startPrice) * 1000) : 0;

export interface ItemStat { id: string; name: string; emoji?: string; count: number; avgPrice: number; minPrice: number; startPrice: number; avgOff: number }

export function summarize(rounds: readonly LiveOutcome[]) {
  const by = new Map<string, LiveOutcome[]>();
  for (const r of rounds) by.set(r.item.id, [...(by.get(r.item.id) ?? []), r]);
  const items: ItemStat[] = [...by.values()].map((rs) => ({
    id: rs[0]!.item.id, name: rs[0]!.item.name, emoji: rs[0]!.item.emoji, count: rs.length,
    avgPrice: Math.round(rs.reduce((s, r) => s + r.winPrice, 0) / rs.length / 100) * 100,
    minPrice: Math.min(...rs.map((r) => r.winPrice)), startPrice: Math.max(...rs.map((r) => r.startPrice)),
    avgOff: Math.round(rs.reduce((s, r) => s + offPermille(r), 0) / rs.length),
  })).sort((a, b) => b.count - a.count || b.avgOff - a.avgOff);
  const best = rounds.reduce<LiveOutcome | null>((m, r) => (!m || offPermille(r) > offPermille(m) ? r : m), null);
  return {
    count: rounds.length,
    avgOff: rounds.length ? Math.round(rounds.reduce((s, r) => s + offPermille(r), 0) / rounds.length) : 0,
    best, mine: rounds.filter((r) => r.winner === 'ME').length, members: rounds.filter((r) => r.winner !== 'AI').length, items,
  };
}

export const pct = (permille: number) => `${(permille / 10).toFixed(permille % 10 ? 1 : 0)}%`;
