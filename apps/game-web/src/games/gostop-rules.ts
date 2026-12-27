/** 고스톱 규칙(화면 없음). 둘이면 맞고(10장씩, 7점), 셋이면 고스톱(7장씩, 3점). 점수만 세고 돈·포인트·칩은 걸지 않는다.
 * 서버(apps/api-php/src/Services/HwatuGostop.php)가 같은 규칙으로 한 판을 다시 두어 확인한다. 여기를 고치면 그쪽과 시험 자료(test/hwatu-vectors.test.ts)도 같이 고친다 */
export type Kind = 'g' | 'y' | 't' | 'p'; // 광·열끗·띠·피
export interface Hw { m: number; t: Kind; i: number } // i: 그 달 안 순서(그림 파일)
const KINDS = ['gtpp', 'ytpp', 'gtpp', 'ytpp', 'ytpp', 'ytpp', 'ytpp', 'gypp', 'ytpp', 'ytpp', 'gppp', 'gytp'];
export const HWATU: readonly Hw[] = KINDS.flatMap((r, m) => [...r].map((t, i) => ({ m: m + 1, t: t as Kind, i })));
const has = (l: readonly Hw[], t: Kind, months: readonly number[]) => months.every((m) => l.some((x) => x.t === t && x.m === m));
/** 쌍피: 오동(11월)의 색 바탕 피와 비(12월) 피 */
export const isDouble = (x: Hw) => x.t === 'p' && ((x.m === 11 && x.i === 2) || x.m === 12);
const SAKE = (x: Hw) => x.m === 9 && x.t === 'y'; // 국진: 열끗이나 쌍피로 쓴다

export interface Tally { total: number; lines: [string, number][]; junk: number; gwang: number; gwangPts: number; junkPts: number; /** 열끗 수(멍박) */ animals: number }
function tallyAs(pile: readonly Hw[], sakeJunk: boolean): Tally {
  const g = pile.filter((x) => x.t === 'g'), y = pile.filter((x) => x.t === 'y' && !(sakeJunk && SAKE(x))), t = pile.filter((x) => x.t === 't');
  const junk = pile.reduce((n, x) => n + (x.t === 'p' ? isDouble(x) ? 2 : 1 : sakeJunk && SAKE(x) ? 2 : 0), 0), lines: [string, number][] = [], add = (name: string, n: number) => { if (n > 0) lines.push([name, n]); };
  const gwangPts = g.length === 5 ? 15 : g.length === 4 ? 4 : g.length === 3 ? g.some((x) => x.m === 12) ? 2 : 3 : 0, junkPts = Math.max(0, junk - 9);
  add('광', gwangPts); add('고도리', has(y, 'y', [2, 4, 8]) ? 5 : 0); add('열끗', y.length - 4); add('홍단', has(t, 't', [1, 2, 3]) ? 3 : 0); add('청단', has(t, 't', [6, 9, 10]) ? 3 : 0); add('초단', has(t, 't', [4, 5, 7]) ? 3 : 0); add('띠', t.length - 4); add('피', junkPts);
  return { total: lines.reduce((n, [, v]) => n + v, 0), lines, junk, gwang: g.length, gwangPts, junkPts, animals: y.length };
}
/** 국진은 점수가 높은 쪽으로 센다 */
export const tally = (pile: readonly Hw[]): Tally => { const a = tallyAs(pile, false), b = tallyAs(pile, true); return b.total > a.total ? b : a; };

export interface Seat { hand: Hw[]; pile: Hw[]; /** 폭탄 뒤 손패 없이 뒤집기만 하는 차례 */ skip: number; go: number; /** 마지막 고 때 점수 */ at: number; shake: number; stuck: number }
export interface Game { seats: Seat[]; floor: Hw[]; deck: Hw[]; turn: number; /** 뻑으로 쌓인 달 → 싼 사람 */ ppeok: Record<number, number>; /** 이긴 사람. -1이면 무승부 */ winner: number | null; /** 고·스톱을 기다리는 사람 */ ask: number | null; why?: 'chongtong' | 'ppeok3'; /** 나가리 뒤 이어진 배수 */ mult: number; /** 컴퓨터 실력 */ level: Level }
/** 1 쉬움(맞는 화투를 그냥 내고 고·폭탄을 하지 않음), 2 보통 */
export type Level = 1 | 2;
export interface Move { /** 손패 번호. -1이면 폭탄 뒤 뒤집기만 */ card: number; /** 바닥에 두 장일 때 가져올 순서(그림 번호) */ pick?: number; /** 뒤집은 화투가 바닥 두 장과 맞을 때 가져올 순서 */ flip?: number; bomb?: boolean; shake?: boolean }
export const needOf = (g: Game) => g.seats.length === 2 ? 7 : 3;
const by = (l: readonly Hw[], m: number) => l.filter((x) => x.m === m);

export function deal(cards: readonly Hw[], players: 2 | 3, first = 0, mult = 1, level: Level = 2): Game {
  const d = [...cards], n = players === 2 ? 10 : 7, seats = Array.from({ length: players }, (): Seat => ({ hand: d.splice(0, n).sort((a, b) => a.m - b.m || a.i - b.i), pile: [], skip: 0, go: 0, at: 0, shake: 0, stuck: 0 })), floor = d.splice(0, players === 2 ? 8 : 6);
  const g: Game = { seats, floor, deck: d, turn: first, ppeok: {}, winner: null, ask: null, mult, level };
  const four = seats.findIndex((s) => s.hand.some((x) => by(s.hand, x.m).length === 4)); if (four >= 0) { g.winner = four; g.why = 'chongtong'; }
  return g;
}
/** 바닥에 같은 달이 네 장이면 아무도 못 가져가 다시 나눠야 한다 */
export const badDeal = (g: Game) => g.floor.some((x) => by(g.floor, x.m).length === 4);
export const canBomb = (g: Game, x: Hw) => by(g.seats[g.turn]!.hand, x.m).length === 3 && by(g.floor, x.m).length === 1;
export const canShake = (g: Game, x: Hw) => by(g.seats[g.turn]!.hand, x.m).length === 3 && by(g.floor, x.m).length === 0;
/** 뒤집을 화투가 바닥 두 장과 맞아 골라야 하면 그 두 장. 낸 화투와 같은 달이면 고를 것이 없다 */
export const flipChoices = (g: Game, mv: Move) => { const top = g.deck.at(-1); return top && (mv.card < 0 || g.seats[g.turn]!.hand[mv.card]?.m !== top.m) ? choices(g, top) : []; };
/** 골라야 하는 두 장. 값이 같으면 묻지 않는다 */
export const choices = (g: Game, x: Hw) => { const f = by(g.floor, x.m); return f.length === 2 && (f[0]!.t !== f[1]!.t || isDouble(f[0]!) !== isDouble(f[1]!)) ? f : []; };
const WORTH: Record<Kind, number> = { g: 5, y: 3, t: 2.5, p: 1 };
export const worth = (x: Hw) => isDouble(x) ? 3.2 : SAKE(x) ? 4 : x.m === 12 && x.t !== 'g' ? 2 : WORTH[x.t];
const best = (l: readonly Hw[]) => [...l].sort((a, b) => worth(b) - worth(a))[0]!;

/** 한 차례. 일어난 일의 이름을 돌려준다. g를 바꾼다 */
export function play(g: Game, mv: Move): string[] {
  const me = g.turn, s = g.seats[me]!, said: string[] = [], got: Hw[] = []; if (g.winner !== null || g.ask !== null) throw new Error('not your turn');
  let steal = 0; const take = (cards: readonly Hw[]) => { for (const x of cards) { const k = g.floor.indexOf(x); if (k >= 0) g.floor.splice(k, 1); got.push(x); } };
  // 세 장이 모인 달을 먹으면 피 한 장, 내가 싼 것이면 두 장
  const heap = (m: number) => { const own = g.ppeok[m]; if (own === undefined) steal++; else { steal += own === me ? 2 : 1; said.push(own === me ? '자뻑' : '뻑 먹기'); delete g.ppeok[m]; } };
  let card: Hw | null = null, near: Hw[] = [];
  if (mv.card < 0) { if (s.skip < 1) throw new Error('bad move'); s.skip--; }
  else {
    card = s.hand[mv.card] ?? null; if (!card) throw new Error('bad move'); near = by(g.floor, card.m);
    if (mv.bomb && canBomb(g, card)) { const three = by(s.hand, card.m); s.hand = s.hand.filter((x) => x.m !== card!.m); take(near); got.push(...three); s.skip += 2; s.shake++; steal++; said.push('폭탄'); card = null; }
    else { if (mv.shake && canShake(g, card)) { s.shake++; said.push('흔들기'); } s.hand.splice(mv.card, 1); }
  }
  const last = g.seats.every((x) => !x.hand.length && !x.skip), top = g.deck.pop() ?? null, mine = near.find((x) => x.i === mv.pick) ?? (near.length ? best(near) : null);
  if (card && top && top.m === card.m) {
    if (!near.length) { got.push(card, top); if (!last) steal++; said.push('쪽'); }
    else if (near.length === 1) { g.floor.push(card, top); g.ppeok[card.m] = me; s.stuck++; said.push('뻑'); }
    else { take(near); got.push(card, top); if (!last) steal++; said.push('따닥'); }
  } else {
    if (card) { if (!near.length) g.floor.push(card); else if (near.length === 3) { take(near); got.push(card); heap(card.m); } else { take([mine!]); got.push(card); } }
    if (top) { const f = by(g.floor, top.m); if (!f.length) g.floor.push(top); else if (f.length === 3) { take(f); got.push(top); heap(top.m); } else { take([f.find((x) => x.i === mv.flip) ?? best(f)]); got.push(top); } }
  }
  if (!g.floor.length && got.length && !last) { steal++; said.push('싹쓸이'); }
  s.pile.push(...got);
  if (steal) g.seats.forEach((o, i) => { if (i !== me) for (let k = 0; k < steal; k++) { const junk = o.pile.filter((x) => x.t === 'p').sort((a, b) => Number(isDouble(a)) - Number(isDouble(b)))[0]; if (!junk) break; o.pile.splice(o.pile.indexOf(junk), 1); s.pile.push(junk); } });
  if (s.stuck >= 3) { g.winner = me; g.why = 'ppeok3'; return said; }
  const now = tally(s.pile).total;
  if (now >= needOf(g) && now > s.at) { if (last || (!s.hand.length && !s.skip)) { g.winner = me; return said; } g.ask = me; return said; }
  next(g); return said;
}
function next(g: Game) {
  for (let k = 1; k <= g.seats.length; k++) { const i = (g.turn + k) % g.seats.length, s = g.seats[i]!; if (s.hand.length || s.skip) { g.turn = i; return; } }
  g.winner = -1; // 고를 부르고 더 못 난 채 끝난 것도 무승부(나가리)
}
export function answer(g: Game, go: boolean) {
  const i = g.ask; if (i === null) throw new Error('nothing to answer'); g.ask = null; const s = g.seats[i]!;
  if (!go) { g.winner = i; return; } s.go++; s.at = tally(s.pile).total; next(g);
}
export interface Loss { seat: number; points: number; marks: string[] }
/** 진 사람마다 잃는 점수. 셋이 할 때 고를 불렀던 사람이 지면(고박) 남은 사람 몫까지 낸다 */
export function settle(g: Game): { base: number; marks: string[]; losses: Loss[] } {
  const w = g.winner; if (w === null || w < 0) return { base: 0, marks: [], losses: [] };
  const s = g.seats[w]!, others = g.seats.map((x, i) => ({ x, i })).filter(({ i }) => i !== w);
  if (g.why) { const base = (needOf(g) === 7 ? 10 : 5) * g.mult; return { base, marks: [g.why === 'chongtong' ? '총통' : '뻑 세 번', ...(g.mult > 1 ? ['나가리 다음 판'] : [])], losses: others.map(({ i }) => ({ seat: i, points: base, marks: [] })) }; }
  const t = tally(s.pile), marks: string[] = []; let base = t.total + s.go;
  if (s.go) marks.push(`${s.go}고`); if (s.go >= 3) base *= 2 ** (s.go - 2); if (s.shake) { base *= 2 ** s.shake; marks.push('흔들기'); }
  if (t.animals >= 7) { base *= 2; marks.push('멍박'); } if (g.mult > 1) { base *= g.mult; marks.push('나가리 다음 판'); }
  const losses = others.map(({ x, i }): Loss => {
    const o = tally(x.pile), m: string[] = []; let points = base;
    if (t.junkPts && o.junk > 0 && o.junk < (g.seats.length === 2 ? 8 : 6)) { points *= 2; m.push('피박'); } if (t.gwangPts && !o.gwang) { points *= 2; m.push('광박'); }
    if (x.go && g.seats.length === 2) { points *= 2; m.push('고박'); } return { seat: i, points, marks: m };
  });
  if (g.seats.length === 3) { const called = losses.filter((l) => g.seats[l.seat]!.go).sort((a, b) => g.seats[b.seat]!.go - g.seats[a.seat]!.go)[0]; if (called) for (const l of losses) if (l !== called) { called.points += l.points; l.points = 0; if (!called.marks.includes('고박')) called.marks.push('고박'); } }
  return { base, marks, losses };
}
/** 컴퓨터의 한 수. 바닥, 먹은 패, 자기 패만 본다 */
export function think(g: Game): Move {
  const s = g.seats[g.turn]!; if (!s.hand.length) return { card: -1 };
  if (g.level === 1) return { card: Math.max(0, s.hand.findIndex((x) => by(g.floor, x.m).length)) };
  const rate = (x: Hw) => { const f = by(g.floor, x.m); if (canBomb(g, x)) return 20; if (f.length === 3) return 15 + worth(x); if (f.length) return 6 + worth(x) + Math.max(...f.map(worth)); return -worth(x) - (by(s.hand, x.m).length > 1 ? 0 : .5); };
  let card = 0; const rates = s.hand.map(rate); rates.forEach((r, i) => { if (r > rates[card]!) card = i; });
  return { card, bomb: true, shake: true };
}
/** 고를 부를까: 손패가 넉넉하고 남이 곧 나지 않을 때만. 쉬움은 부르지 않는다 */
export const wantsGo = (g: Game) => { const i = g.ask!, s = g.seats[i]!; return g.level > 1 && s.hand.length >= 3 && s.go < 3 && g.seats.every((o, k) => k === i || tally(o.pile).total < needOf(g) - 2); };

/** 사람이 고른 것 하나: 고(1)·스톱(0), 또는 [화투, 바닥에서 고른 것, 뒤집은 뒤 고른 것, 0 그냥·1 폭탄·2 흔들기]. 화투는 0~47, 없으면 -1 */
export type Step = number | [number, number, number, number];
export const cardId = (x: Hw) => (x.m - 1) * 4 + x.i;
export const toMove = (g: Game, [id, pick, flip, how]: [number, number, number, number]): Move => {
  const card = id < 0 ? -1 : g.seats[g.turn]!.hand.findIndex((x) => cardId(x) === id); if (id >= 0 && card < 0) throw new Error('bad move');
  return { card, ...(pick >= 0 && { pick }), ...(flip >= 0 && { flip }), bomb: how === 1, shake: how === 2 };
};
export const toStep = (g: Game, m: Move): Step => [m.card < 0 ? -1 : cardId(g.seats[g.turn]!.hand[m.card]!), m.pick ?? -1, m.flip ?? -1, m.bomb ? 1 : m.shake ? 2 : 0];
/** 사람(0번 자리)이 고른 것만으로 한 판을 다시 둔다. 이어하기와 서버 확인이 같이 쓴다 */
export function replay(g: Game, steps: readonly Step[]): Game {
  for (let k = 0; g.winner === null;) {
    const who = g.ask ?? g.turn;
    if (who !== 0) { if (g.ask !== null) answer(g, wantsGo(g)); else play(g, think(g)); continue; }
    const s = steps[k++]; if (s === undefined) break;
    if ((typeof s === 'number') !== (g.ask !== null)) throw new Error('bad move');
    if (typeof s === 'number') answer(g, s === 1); else play(g, toMove(g, s));
  }
  return g;
}
