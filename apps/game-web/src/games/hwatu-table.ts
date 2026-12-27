/** 화투 두 놀이를 화면에 잇는다. 규칙 파일은 화면을 모르고, 화면은 이 모양만 안다 */
import { answer, badDeal, canBomb, canShake, choices, deal, flipChoices, HWATU, needOf, play, replay, settle, tally, think, toStep, wantsGo, type Game, type Hw, type Move, type Step } from './gostop-rules.ts';
import { answerKoi, badKoi, dealKoi, koiChoices, koiFlip, koiPoints, koiStep, playKoi, replayKoi, settleKoi, thinkKoi, wantsKoi, yaku, type Koi } from './koikoi-rules.ts';
import { gostopResult, koiResult, type HwatuId, type Result } from './hwatu-stat.ts';
import type { Match } from './hwatu-match.ts';
import { tr } from '../ui/dom.ts';

const fill = (s: string, ...v: (string | number)[]) => v.reduce<string>((t, x, i) => t.replace(`{${i}}`, String(x)), tr(s));
export { fill };
export interface SeatView { pile: Hw[]; left: number; /** 고(코이코이)를 몇 번 불렀나 */ go: number; points: number; tags: string[]; lines: [string, number][] }
export interface Table {
  names: string[]; seats: SeatView[]; floor: Hw[]; deck: Hw[]; hand: Hw[]; turn: number; ask: number | null; winner: number | null;
  /** 손패 없이 뒤집기만 할 수 있는가 */ canPass: boolean; dir: { ask: string; more: string; stop: string; said: [string, string] };
  special(x: Hw): 'bomb' | 'shake' | null; picks(x: Hw): Hw[]; flips(m: Move): Hw[]; code(m: Move): Step;
  play(m: Move): string[]; answer(more: boolean): void; auto(): string[]; autoAnswer(): boolean; result(): Result; ending(): string[];
}
const cards = (m: Match) => m.deck.map((i) => HWATU[i]!);
const base = (m: Match, g: HwatuId): Game => deal(cards(m), g === 'matgo' ? 2 : 3, m.first, m.mult, m.level);
export const isBad = (g: HwatuId) => (m: Match) => g === 'koikoi' ? badKoi(dealKoi(cards(m))) : badDeal(base(m, g));

function gostop(id: HwatuId, m: Match): Table {
  const g = replay(base(m, id), m.steps), names = id === 'matgo' ? ['나', '컴퓨터'] : ['나', '컴퓨터 1', '컴퓨터 2'];
  return {
    names, get floor() { return g.floor; }, get deck() { return g.deck; }, get hand() { return g.seats[0]!.hand; }, get turn() { return g.turn; }, get ask() { return g.ask; }, get winner() { return g.winner; }, get canPass() { return g.seats[0]!.skip > 0; },
    get seats() { return g.seats.map((s) => { const t = tally(s.pile); return { pile: s.pile, left: s.hand.length, go: s.go, points: t.total + s.go, lines: t.lines, tags: [...(s.go ? [fill('{0}고', s.go)] : []), ...(s.shake ? [tr('흔들기')] : [])] }; }); },
    dir: { ask: '고를 부르면 점수가 커지지만 질 수도 있어요', more: '고', stop: '스톱', said: ['고!', '스톱!'] },
    special: (x) => canBomb(g, x) ? 'bomb' : canShake(g, x) ? 'shake' : null, picks: (x) => choices(g, x), flips: (v) => flipChoices(g, v), code: (v) => toStep(g, v),
    play: (v) => play(g, v), answer: (more) => answer(g, more), auto: () => play(g, think(g)), autoAnswer: () => { const go = wantsGo(g); answer(g, go); return go; }, result: () => gostopResult(g),
    ending() {
      const w = g.winner!, r = settle(g); if (w < 0) return [fill('아무도 {0}점을 내지 못했어요.', needOf(g)), tr('다음 판은 점수가 두 배예요.')];
      return [[...(g.why ? [] : tally(g.seats[w]!.pile).lines.map(([k, n]) => `${tr(k)} ${n}`)), ...r.marks.map((x) => /^\d고$/.test(x) ? fill('{0}고', x[0]!) : tr(x))].join(', '), ...r.losses.map((l) => `${tr(names[l.seat]!)} -${l.points}${l.marks.length ? ` (${l.marks.map((x) => tr(x)).join(', ')})` : ''}`)];
    },
  };
}
function koikoi(m: Match): Table {
  const g: Koi = replayKoi(dealKoi(cards(m), m.first, m.level), m.steps), names = ['나', '컴퓨터'];
  return {
    names, get floor() { return g.floor; }, get deck() { return g.deck; }, get hand() { return g.hands[0]; }, get turn() { return g.turn; }, get ask() { return g.ask; }, get winner() { return g.winner; }, canPass: false,
    get seats() { return g.hands.map((hand, i) => ({ pile: g.piles[i as 0 | 1], left: hand.length, go: g.koi[i as 0 | 1] ? 1 : 0, points: koiPoints(g.piles[i as 0 | 1]), lines: yaku(g.piles[i as 0 | 1]), tags: g.koi[i as 0 | 1] ? [tr('코이코이')] : [] })); },
    dir: { ask: '코이코이를 부르면 더 모을 수 있지만, 상대가 먼저 나면 두 배로 져요', more: '코이코이', stop: '여기서 끝내기', said: ['코이코이!', '여기서 끝!'] },
    special: () => null, picks: (x) => koiChoices(g, x), flips: (v) => koiFlip(g, v), code: (v) => koiStep(g, v),
    play: (v) => playKoi(g, v), answer: (more) => answerKoi(g, more), auto: () => playKoi(g, thinkKoi(g)), autoAnswer: () => { const more = wantsKoi(g); answerKoi(g, more); return more; }, result: () => koiResult(g),
    ending() {
      const w = g.winner!, r = settleKoi(g); if (w < 0) return [tr('아무도 족보를 만들지 못했어요.')];
      return [[...(g.dealt ? [] : yaku(g.piles[w as 0 | 1]).map(([k, n]) => `${tr(k)} ${n}`)), ...r.marks.map((x) => tr(x))].join(', '), `${tr(names[1 - w]!)} -${r.points}`];
    },
  };
}
/** 저장된 판이 규칙에 맞지 않으면(옛 버전) null */
export function openTable(id: HwatuId, m: Match): Table | null { try { return id === 'koikoi' ? koikoi(m) : gostop(id, m); } catch { return null; } }
