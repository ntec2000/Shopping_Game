/** 코이코이 규칙(화면 없음). 일본 화투 놀이. 둘이 8장씩, 족보(정해진 모음)이 되면 멈추거나 '코이코이'로 이어 간다.
 * 점수만 세고 돈·포인트·칩은 걸지 않는다. 서버(HwatuKoikoi.php)가 같은 규칙으로 다시 두어 확인한다 */
import { cardId, isDouble, type Hw, type Level, type Step } from './gostop-rules.ts';

export interface Koi { hands: [Hw[], Hw[]]; piles: [Hw[], Hw[]]; floor: Hw[]; deck: Hw[]; turn: number; /** 코이코이를 부른 횟수 */ koi: [number, number]; /** 마지막으로 불렀을 때 점수 */ at: [number, number]; ask: number | null; winner: number | null; /** 처음 손패만으로 난 약 */ dealt?: string; level: Level }
export interface KoiMove { card: number; pick?: number; flip?: number }
const by = (l: readonly Hw[], m: number) => l.filter((x) => x.m === m);

/** 약과 점수. 한국 화투의 11월은 오동, 12월은 비라서 비광은 12월이다 */
export function yaku(pile: readonly Hw[]): [string, number][] {
  const is = (t: string, ...months: number[]) => months.every((m) => pile.some((x) => x.t === t && x.m === m)), n = (t: string) => pile.filter((x) => x.t === t).length;
  const out: [string, number][] = [], g = n('g'), rain = is('g', 12), y = n('y'), t = n('t'), p = n('p'), add = (ok: boolean, name: string, pts: number) => { if (ok) out.push([name, pts]); };
  add(g === 5, '오광', 10); add(g === 4 && !rain, '사광', 8); add(g === 4 && rain, '비사광', 7); add(g === 3 && !rain, '삼광', 5);
  add(is('g', 3) && is('y', 9), '벚꽃과 술잔', 5); add(is('g', 8) && is('y', 9), '보름달과 술잔', 5); add(is('y', 6, 7, 10), '멧돼지·사슴·나비', 5);
  add(is('t', 1, 2, 3), '홍단', 5); add(is('t', 6, 9, 10), '청단', 5); add(y >= 5, '열끗', y - 4); add(t >= 5, '띠', t - 4); add(p >= 10, '피', p - 9);
  return out;
}
export const koiPoints = (pile: readonly Hw[]) => yaku(pile).reduce((n, [, v]) => n + v, 0);
const value = (x: Hw) => x.t === 'g' ? x.m === 12 ? 4 : 5 : x.t === 'y' ? x.m === 9 ? 5 : [6, 7, 10].includes(x.m) ? 3 : 2 : x.t === 't' ? [1, 2, 3, 6, 9, 10].includes(x.m) ? 3 : 1.5 : 1;
const best = (l: readonly Hw[]) => [...l].sort((a, b) => value(b) - value(a))[0]!;

export function dealKoi(cards: readonly Hw[], first = 0, level: Level = 2): Koi {
  const d = [...cards], hand = () => d.splice(0, 8).sort((a, b) => cardId(a) - cardId(b));
  const g: Koi = { hands: [hand(), hand()], piles: [[], []], floor: d.splice(0, 8), deck: d, turn: first, koi: [0, 0], at: [0, 0], ask: null, winner: null, level };
  const luck = g.hands.map((l) => { const c = l.map((x) => by(l, x.m).length); return c.includes(4) ? '같은 달 네 장' : c.every((k) => k === 2) ? '짝 네 쌍' : ''; });
  if (luck[0] && luck[1]) g.winner = -1; else if (luck[0] || luck[1]) { g.winner = luck[0] ? 0 : 1; g.dealt = luck[g.winner]!; }
  return g;
}
export const badKoi = (g: Koi) => g.floor.some((x) => by(g.floor, x.m).length === 4);
export const koiChoices = (g: Koi, x: Hw) => { const f = by(g.floor, x.m); return f.length === 2 && (f[0]!.t !== f[1]!.t || isDouble(f[0]!) !== isDouble(f[1]!)) ? f : []; };
export const koiFlip = (g: Koi, mv: KoiMove) => { const top = g.deck.at(-1); return top && g.hands[g.turn as 0 | 1][mv.card]?.m !== top.m ? koiChoices(g, top) : []; };

export function playKoi(g: Koi, mv: KoiMove): string[] {
  if (g.winner !== null || g.ask !== null) throw new Error('not your turn');
  const me = g.turn as 0 | 1, hand = g.hands[me], pile = g.piles[me], card = hand[mv.card]; if (!card) throw new Error('bad move');
  const lay = (x: Hw, pick?: number) => { const f = by(g.floor, x.m), got = f.length === 2 ? [f.find((c) => c.i === pick) ?? best(f)] : f; if (!got.length) { g.floor.push(x); return; } g.floor = g.floor.filter((c) => !got.includes(c)); pile.push(x, ...got); };
  const had = new Set(yaku(pile).map(([n]) => n)); hand.splice(mv.card, 1); lay(card, mv.pick); lay(g.deck.pop()!, mv.flip);
  const now = koiPoints(pile), said = yaku(pile).map(([n]) => n).filter((n) => !had.has(n));
  if (now > g.at[me]) { if (hand.length) g.ask = me; else g.winner = me; return said; }
  pass(g); return said;
}
function pass(g: Koi) { g.turn = 1 - g.turn; if (!g.hands[g.turn as 0 | 1].length) g.winner = -1; }
export function answerKoi(g: Koi, koi: boolean) {
  const i = g.ask as 0 | 1 | null; if (i === null) throw new Error('nothing to answer'); g.ask = null;
  if (!koi) { g.winner = i; return; } g.koi[i]++; g.at[i] = koiPoints(g.piles[i]); pass(g);
}
/** 7점부터 두 배, 상대가 코이코이를 불렀으면 또 두 배 */
export function settleKoi(g: Koi): { points: number; marks: string[] } {
  const w = g.winner; if (w === null || w < 0) return { points: 0, marks: [] }; if (g.dealt) return { points: 6, marks: [g.dealt] };
  let points = koiPoints(g.piles[w as 0 | 1]); const marks: string[] = [];
  if (points >= 7) { points *= 2; marks.push('7점 이상 두 배'); } if (g.koi[(1 - w) as 0 | 1]) { points *= 2; marks.push('상대 코이코이 두 배'); }
  return { points, marks };
}
export function thinkKoi(g: Koi): KoiMove {
  const me = g.turn as 0 | 1, hand = g.hands[me];
  if (g.level === 1) return { card: Math.max(0, hand.findIndex((x) => by(g.floor, x.m).length)) };
  const rate = (x: Hw) => { const f = by(g.floor, x.m); return f.length ? 6 + value(x) + Math.max(...f.map(value)) : -value(x); };
  let card = 0; const rates = hand.map(rate); rates.forEach((r, i) => { if (r > rates[card]!) card = i; }); return { card };
}
/** 점수가 작고 손패가 넉넉하며 상대가 아직 약이 없을 때만 부른다 */
export const wantsKoi = (g: Koi) => { const i = g.ask as 0 | 1; return g.level > 1 && g.hands[i].length >= 4 && g.koi[i] < 2 && koiPoints(g.piles[i]) < 7 && koiPoints(g.piles[(1 - i) as 0 | 1]) === 0; };

export const koiStep = (g: Koi, m: KoiMove): Step => [cardId(g.hands[0][m.card]!), m.pick ?? -1, m.flip ?? -1, 0];
export function replayKoi(g: Koi, steps: readonly Step[]): Koi {
  for (let k = 0; g.winner === null;) {
    const who = g.ask ?? g.turn;
    if (who !== 0) { if (g.ask !== null) answerKoi(g, wantsKoi(g)); else playKoi(g, thinkKoi(g)); continue; }
    const s = steps[k++]; if (s === undefined) break; if ((typeof s === 'number') !== (g.ask !== null)) throw new Error('bad move');
    if (typeof s === 'number') { answerKoi(g, s === 1); continue; }
    const card = g.hands[0].findIndex((x) => cardId(x) === s[0]); playKoi(g, { card, ...(s[1] >= 0 && { pick: s[1] }), ...(s[2] >= 0 && { flip: s[2] }) });
  }
  return g;
}
