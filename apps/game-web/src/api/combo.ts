/** 상품 격파 콤보 (서버 MiniGames::shootFinish와 같은 규칙): gapMs 안에 이어진 2~5개 연속 격파마다 보너스, 5개면 새 콤보 */
export interface ComboRule { comboGapMs: number; comboPoints: Record<number, number>; comboMax: number }
export function comboOf(ats: number[], c: ComboRule): { combos: number[]; bonus: number } {
  const combos: number[] = []; let bonus = 0, chain = 0, last = -Infinity;
  const close = () => { if (chain >= 2) { combos.push(chain); bonus += c.comboPoints[Math.min(chain, 5)] ?? 0; } chain = 0; };
  for (const at of ats) { if (chain > 0 && (at - last > c.comboGapMs || chain >= 5)) close(); chain++; last = at; }
  close();
  return { combos, bonus: Math.min(bonus, c.comboMax) };
}
