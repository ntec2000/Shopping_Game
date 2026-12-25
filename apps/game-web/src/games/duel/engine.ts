/**
 * 카드 대전 규칙. 카드와 능력은 cards.json에 글로 적고 여기서 읽어 처리한다(새 카드는 JSON에 한 줄).
 * 서버(apps/api-php/src/Services/CardDuelRules.php)가 같은 규칙으로 한 판을 다시 돌려 확인하므로
 * 여기를 고치면 서버도 똑같이 고치고 test/duel-cases.json을 다시 만든다. 셈은 모두 정수.
 */
import data from './cards.json' with { type: 'json' };

export type Fx = [op: string, who: string, n?: number, m?: number | string];
export interface CardDef { id: string; n: string; k: number; t: 'u' | 's'; c: number; art: string; a: number; h: number; w?: string[]; in?: Fx[]; out?: Fx[]; tg?: string; fx?: Fx[] }
export interface Unit { i: number; o: number; c: string; x: number; y: number; a: number; h: number; m: number; w: string[]; mv: boolean; at: boolean; st: boolean }
export interface Rule { hp: number; mana: number; cap: number; hand: number }
export interface State { r: number; t: number; p: number; mana: number; rule: Rule; u: Unit[]; hand: string[][]; deck: string[][]; tired: number[]; swap: boolean; n: number; win: number } // win: -1 하는 중, 0·1 이긴 쪽, 2 비김
/** p 카드 내기 · m 움직이기 · a 공격 · r 카드 바꾸기 · e 차례 끝 */
export type Move = ['p', number, number, number] | ['m', number, number, number] | ['a', number, number] | ['r', number] | ['e'];

export const DATA = data as unknown as { size: number; deck: number; copies: number; handMax: number; turnMax: number; rules: Record<string, Rule>; decks: Record<string, string[]>; cards: CardDef[] };
export const CARD = new Map(DATA.cards.map((c) => [c.id, c]));
const N = DATA.size;

const roll = (s: State, n: number) => { s.r = (s.r * 48271) % 2147483647; return s.r % n; };
const has = (u: Unit, w: string) => u.w.includes(w);
const near = (a: { x: number; y: number }, x: number, y: number) => Math.max(Math.abs(a.x - x), Math.abs(a.y - y)) === 1;
export const isGen = (u: Unit) => u.c[0] === 'g';
export const at = (s: State, x: number, y: number) => s.u.find((u) => u.x === x && u.y === y);
export const general = (s: State, o: number) => s.u.find((u) => u.o === o && isGen(u));
export const unit = (s: State, i: number) => s.u.find((u) => u.i === i);
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N;

/** 내 덱인지: 20장, 같은 카드 두 장까지, 고른 나라와 떠돌이 카드만 */
export function deckOk(k: number, deck: string[]): boolean {
  if (![1, 2, 3].includes(k) || deck.length !== DATA.deck) return false;
  const seen = new Map<string, number>();
  for (const id of deck) { const c = CARD.get(id), n = (seen.get(id) ?? 0) + 1; seen.set(id, n); if (!c || 'gt'.includes(id[0]!) || (c.k !== 0 && c.k !== k) || n > DATA.copies) return false; }
  return true;
}

function add(s: State, o: number, id: string, x: number, y: number): Unit {
  const c = CARD.get(id)!, w = c.w ?? [], rush = w.includes('rush');
  const u: Unit = { i: s.n++, o, c: id, x, y, a: c.a, h: c.h, m: c.h, w: [...w], mv: !rush, at: !rush, st: false };
  s.u.push(u); return u;
}
function draw(s: State, o: number) {
  if (s.hand[o]!.length >= DATA.handMax) return;
  const id = s.deck[o]!.shift();
  if (id) { s.hand[o]!.push(id); return; }
  const g = general(s, o); if (g) g.h -= ++s.tired[o]!; // 덱이 비면 뽑을 때마다 1, 2, 3… 피해
}

/** kinds·decks: [나, 컴퓨터]. 먼저 하는 쪽은 씨앗이 정하고, 나중에 하는 쪽은 한 장 더 받는다 */
export function start(seed: number, kinds: [number, number], decks: [string[], string[]], rule: string): State {
  const s: State = { r: seed, t: 1, p: 0, mana: 0, rule: DATA.rules[rule]!, u: [], hand: [[], []], deck: [[], []], tired: [0, 0], swap: false, n: 1, win: -1 };
  roll(s, 2);
  for (const o of [0, 1]) {
    const g = add(s, o, `g${kinds[o]}`, 2, o ? 0 : N - 1); g.h = g.m = s.rule.hp; g.mv = g.at = false;
    const d = [...decks[o]!]; for (let i = d.length - 1; i > 0; i--) { const j = roll(s, i + 1); [d[i], d[j]] = [d[j]!, d[i]!]; } s.deck[o] = d;
  }
  s.p = roll(s, 2); s.mana = s.rule.mana;
  for (const o of [0, 1]) for (let i = 0; i < s.rule.hand + (o === s.p ? 0 : 1); i++) draw(s, o);
  return s;
}

function hurt(u: Unit, n: number): number {
  if (n <= 0) return 0;
  if (has(u, 'shield')) { u.w = u.w.filter((w) => w !== 'shield'); return 0; }
  u.h -= n; return n;
}
/** 능력 하나. from: 능력이 나온 자리, t: 고른 대상 */
function run(s: State, o: number, fx: Fx, from: { x: number; y: number; i: number }, t?: Unit) {
  const [op, who, n = 0, m = 0] = fx;
  if (op === 'draw') { for (let i = 0; i < n; i++) draw(s, o); return; }
  if (op === 'token') {
    let left = n;
    for (let y = from.y - 1; y <= from.y + 1; y++) for (let x = from.x - 1; x <= from.x + 1; x++) if (left && inside(x, y) && !at(s, x, y)) { add(s, o, String(m), x, y); left--; }
    return;
  }
  const to = who === 't' ? (t ? [t] : []) : who === 'myG' ? s.u.filter((u) => u.o === o && isGen(u)) : who === 'allies' ? s.u.filter((u) => u.o === o && !isGen(u) && u.i !== from.i)
    : who === 'foes' ? s.u.filter((u) => u.o !== o && !isGen(u)) : s.u.filter((u) => u.o !== o && near(from, u.x, u.y)); // near
  for (const u of to) {
    if (op === 'dmg') hurt(u, n);
    else if (op === 'heal') u.h = Math.min(u.m, u.h + n);
    else if (op === 'buff') { u.a += n; u.h += Number(m); u.m += Number(m); }
    else if (op === 'stun') u.st = true;
    else if (op === 'key') { if (!has(u, String(n))) u.w.push(String(n)); }
    else if (op === 'back') { s.u = s.u.filter((v) => v !== u); if (u.c[0] !== 't' && s.hand[u.o]!.length < DATA.handMax) s.hand[u.o]!.push(u.c); }
  }
}
/** 쓰러진 카드를 치우고 쓰러질 때 능력을 쓴다. 더 쓰러지는 것이 없을 때까지 */
function sweep(s: State) {
  for (;;) {
    const dead = s.u.filter((u) => u.h <= 0); if (!dead.length) break;
    s.u = s.u.filter((u) => u.h > 0);
    for (const u of dead) for (const fx of CARD.get(u.c)!.out ?? []) run(s, u.o, fx, u);
  }
  const a = general(s, 0), b = general(s, 1);
  if (!a || !b) s.win = a ? 0 : b ? 1 : 2;
}

/** 옆에 있는 상대 '지킴이'. 있으면 움직일 수 없고 지킴이만 공격한다 */
const guards = (s: State, u: Unit) => s.u.filter((v) => v.o !== u.o && has(v, 'guard') && near(u, v.x, v.y));
export function moves(s: State, u: Unit): [number, number][] {
  if (u.o !== s.p || u.mv || u.at || u.st || guards(s, u).length) return [];
  const out: [number, number][] = [], fly = has(u, 'fly');
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.abs(u.x - x) + Math.abs(u.y - y); if (!d || at(s, x, y)) continue;
    if (fly || d === 1) { out.push([x, y]); continue; }
    if (d !== 2) continue;
    // 두 칸: 가운데 칸에 상대가 없는 길이 하나라도 있어야 한다
    const mid: [number, number][] = u.x === x ? [[x, (u.y + y) / 2]] : u.y === y ? [[(u.x + x) / 2, y]] : [[u.x, y], [x, u.y]];
    if (mid.some(([a, b]) => { const v = at(s, a, b); return !v || v.o === u.o; })) out.push([x, y]);
  }
  return out;
}
export function targets(s: State, u: Unit): Unit[] {
  if (u.o !== s.p || u.at || u.st || u.a <= 0) return [];
  const g = guards(s, u); if (g.length) return g;
  return s.u.filter((v) => v.o !== u.o && (has(u, 'range') || near(u, v.x, v.y)));
}
/** 손에 든 i번 카드를 낼 수 있는 칸. 대상이 없는 마법은 내 대장 칸 하나 */
export function spots(s: State, i: number): [number, number][] {
  const c = CARD.get(s.hand[s.p]![i] ?? ''); if (!c || c.c > s.mana) return [];
  if (c.t === 's') {
    if (!c.tg) { const g = general(s, s.p)!; return [[g.x, g.y]]; }
    const foe = c.tg.startsWith('foe'), noGen = c.tg.endsWith('u');
    return s.u.filter((u) => (u.o !== s.p) === foe && !(noGen && isGen(u))).map((u) => [u.x, u.y]);
  }
  const out: [number, number][] = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!at(s, x, y) && s.u.some((u) => u.o === s.p && near(u, x, y))) out.push([x, y]);
  return out;
}

/** 한 수를 둔다. 규칙에 맞지 않으면 false이고 판은 그대로다 */
export function play(s: State, mv: Move): boolean {
  if (s.win !== -1) return false;
  const me = s.p;
  if (mv[0] === 'p') {
    const [, i, x, y] = mv; if (!spots(s, i).some(([a, b]) => a === x && b === y)) return false;
    const c = CARD.get(s.hand[me]![i]!)!; s.hand[me]!.splice(i, 1); s.mana -= c.c;
    if (c.t === 'u') { const u = add(s, me, c.id, x, y); for (const fx of c.in ?? []) run(s, me, fx, u); }
    else { const t = at(s, x, y); for (const fx of c.fx!) run(s, me, fx, { x, y, i: 0 }, t); }
  } else if (mv[0] === 'm') {
    const u = unit(s, mv[1]); if (!u || !moves(s, u).some(([a, b]) => a === mv[2] && b === mv[3])) return false;
    u.x = mv[2]; u.y = mv[3]; u.mv = true;
  } else if (mv[0] === 'a') {
    const u = unit(s, mv[1]), v = unit(s, mv[2]); if (!u || !v || !targets(s, u).includes(v)) return false;
    u.at = true;
    const back = v.a > 0 && !v.st && (has(v, 'range') || near(u, v.x, v.y)), hit = hurt(v, u.a);
    if (back && !(has(u, 'first') && v.h <= 0)) hurt(u, v.a);
    if (hit && has(u, 'drain')) { const g = general(s, me)!; g.h = Math.min(g.m, g.h + hit); }
  } else if (mv[0] === 'r') {
    const id = s.hand[me]![mv[1]]; if (s.swap || !id || !s.deck[me]!.length) return false;
    s.swap = true; s.hand[me]!.splice(mv[1], 1); draw(s, me); s.deck[me]!.splice(roll(s, s.deck[me]!.length + 1), 0, id);
  } else {
    for (const u of s.u) if (u.o === me) u.st = false;
    s.p = 1 - me; s.t++; s.swap = false; s.mana = Math.min(s.rule.cap, s.rule.mana + Math.floor((s.t - 1) / 2));
    for (const u of s.u) if (u.o === s.p) u.mv = u.at = false;
    draw(s, s.p);
  }
  sweep(s);
  if (s.win === -1 && s.t > DATA.turnMax) { const a = general(s, 0)!.h, b = general(s, 1)!.h; s.win = a > b ? 0 : b > a ? 1 : 2; }
  return true;
}

/* ── 컴퓨터 상대: 할 수 있는 수를 하나씩 둬 보고 판이 가장 좋아지는 수를 고른다 ── */
export const copy = (s: State): State => ({ ...s, u: s.u.map((u) => ({ ...u, w: [...u.w] })), hand: s.hand.map((x) => [...x]), deck: s.deck.map((x) => [...x]), tired: [...s.tired] });
function value(s: State, me: number, hard: boolean): number {
  if (s.win !== -1) return s.win === me ? 100000 : s.win === 2 ? -50000 : -100000;
  const mine = general(s, me)!, foe = general(s, 1 - me)!;
  let v = 7 * s.hand[me]!.length - 7 * s.hand[1 - me]!.length, danger = 0;
  for (const u of s.u) {
    const sign = u.o === me ? 1 : -1;
    if (isGen(u)) { v += sign * (6 * u.h + 3 * u.a - (u.h < 9 ? 5 * (9 - u.h) : 0)); continue; }
    v += sign * (6 + 10 * u.a + 7 * u.h + 6 * u.w.length - (u.st ? 5 * u.a : 0));
    if (sign === 1) v -= 2 * (Math.abs(u.x - foe.x) + Math.abs(u.y - foe.y));
    else if (has(u, 'range') || Math.abs(u.x - mine.x) + Math.abs(u.y - mine.y) <= 4) danger += u.a;
  }
  if (hard) { if (danger >= mine.h) v -= 300; if (mine.h > 12) v -= Math.abs(mine.x - foe.x) + Math.abs(mine.y - foe.y); }
  return v;
}
export function options(s: State): Move[] {
  const out: Move[] = [];
  s.hand[s.p]!.forEach((id, i) => { if (s.hand[s.p]!.indexOf(id) === i) for (const [x, y] of spots(s, i)) out.push(['p', i, x, y]); });
  for (const u of s.u) { for (const v of targets(s, u)) out.push(['a', u.i, v.i]); for (const [x, y] of moves(s, u)) out.push(['m', u.i, x, y]); }
  return out;
}
/** 바로 다음 한 수만 보고 고른다. [고른 수, 좋아지는 수들(좋은 차례)] */
function greedy(s: State, hard: boolean): { best: Move; good: { mv: Move; v: number }[] } {
  const me = s.p, now = value(s, me, hard), good: { mv: Move; v: number }[] = [];
  for (const mv of options(s)) { const c = copy(s); play(c, mv); const v = value(c, me, hard); if (v > now) good.push({ mv, v }); }
  let best: Move = ['e'], top = now; for (const g of good) if (g.v > top) { top = g.v; best = g.mv; }
  return { best, good };
}
/** 차례가 바뀔 때까지 한 수씩 좋은 수를 둔다 */
function finishTurn(s: State) { const me = s.p; for (let i = 0; i < 30 && s.win === -1 && s.p === me; i++) play(s, i === 29 ? ['e'] : greedy(s, false).best); }
/**
 * level: 0 쉬움(좋은 수 가운데 아무거나, 가끔 일찍 끝냄) · 1 보통(한 수 앞) · 2 어려움(좋은 수 넷을 상대 차례 끝까지 둬 보고 고름).
 * 상대 손에 든 카드는 보지 않는다(어려움도 상대 손을 비우고 셈한다).
 */
export function think(s: State, level: number): Move {
  if (level === 0 && roll(s, 5) === 0) return ['e'];
  const me = s.p, { best, good } = greedy(s, level === 2);
  if (level === 0) return good.length ? good[roll(s, good.length)]!.mv : best;
  if (level === 1 || !good.length) return best;
  const list: Move[] = [];
  while (list.length < 4 && good.length) { let k = 0; good.forEach((g, i) => { if (g.v > good[k]!.v) k = i; }); list.push(good.splice(k, 1)[0]!.mv); }
  let top = -1000000, pick = best;
  for (const mv of [...list, ['e'] as Move]) {
    const c = copy(s); play(c, mv); if (c.win === -1 && c.p === me) finishTurn(c);
    if (c.win === -1) { c.hand[1 - me] = []; finishTurn(c); }
    const v = value(c, me, true); if (v > top) { top = v; pick = mv; }
  }
  return pick;
}
