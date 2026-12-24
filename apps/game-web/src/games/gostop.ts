/** 고스톱·맞고 화면(컴퓨터와 연습). 점수만 세고 포인트·칩을 걸지 않는다. 규칙은 gostop-rules.ts */
import './gostop.css';
import { h, set, tr } from '../ui/dom.ts';
import { updateGameRecord } from './storage.ts';
import { btn, note, shuffle, sleep, type GameCtx, type GameDef } from './kit.ts';
import { answer, badDeal, canBomb, canShake, choices, deal, HWATU, needOf, play, settle, tally, think, wantsGo, type Game, type Hw, type Kind, type Move } from './gostop-rules.ts';

const KIND: Record<Kind, string> = { g: '광', y: '열끗', t: '띠', p: '피' }, REC = 'kkb-gx-w-matgo';
/** 그림: 위키미디어 공용 Hwatu SVG (CC BY-SA 4.0), public/hwatu/<월>-<순서>.svg */
const art = (x: Hw) => h('img', { src: `hwatu/${x.m}-${x.i}.svg`, alt: '', width: 103, height: 168, decoding: 'async', draggable: 'false' });
const label = (x: Hw) => tr('{0}월').replace('{0}', String(x.m)) + ` ${tr(KIND[x.t])}`;
const flat = (x: Hw, cls = '') => h('span', { class: `gs-c ${cls}`, role: 'img', 'aria-label': label(x) }, art(x));

function run(c: GameCtx) {
  let players: 2 | 3 = 2, g: Game, busy = false, dead = false, last: Hw[] = [], sum = 0; c.onDispose(() => { dead = true; });
  const names = () => players === 2 ? ['나', '컴퓨터'] : ['나', '컴퓨터 1', '컴퓨터 2'];
  const table = h('div', { class: 'gs' }), say = h('p', { class: 'gs-say', role: 'status' }), ask = h('div', { class: 'gs-ask' });
  const start = () => { do g = deal(shuffle([...HWATU]), players); while (badDeal(g)); busy = false; last = []; say.textContent = tr('같은 달 화투를 내면 가져와요.'); set(ask); draw(); if (g.winner !== null) finish(); };
  const group = (pile: readonly Hw[]) => h('div', { class: 'gs-pile' }, ...(['g', 'y', 't', 'p'] as const).map((k) => { const l = pile.filter((x) => x.t === k); return l.length ? h('span', { class: 'gs-set', role: 'img', 'aria-label': `${tr(KIND[k])} ${l.length}` }, ...l.map((x) => h('i', {}, art(x))), h('b', { class: 'num' }, String(l.length))) : null; }));
  const mark = (i: number) => { const s = g.seats[i]!, t = tally(s.pile); return h('p', { class: 'gs-who' }, h('b', {}, names()[i]!), h('span', { class: 'num' }, tr('{0}점').replace('{0}', String(t.total))), s.go ? h('em', {}, `${s.go}고`) : null, s.shake ? h('em', {}, '흔들기') : null, i ? h('small', {}, tr('손에 {0}장').replace('{0}', String(s.hand.length))) : h('small', {}, t.lines.map(([k, n]) => `${tr(k)} ${n}`).join(', '))); };
  function draw() {
    const months = [...new Set(g.floor.map((x) => x.m))], me = g.seats[0]!, mine = g.turn === 0 && g.winner === null && g.ask === null && !busy;
    set(table, h('div', { class: 'gs-foes' }, ...g.seats.slice(1).map((s, i) => h('section', { class: g.turn === i + 1 && g.winner === null ? 'is-on' : '' }, mark(i + 1), group(s.pile)))),
      h('div', { class: 'gs-floor' }, ...months.map((m) => h('span', { class: 'gs-heap' }, ...g.floor.filter((x) => x.m === m).map((x) => flat(x, last.includes(x) ? 'is-new' : '')))), h('span', { class: 'gs-deck num', role: 'img', 'aria-label': tr('더미 {0}장').replace('{0}', String(g.deck.length)) }, String(g.deck.length))),
      say, ask, h('section', { class: 'gs-me' }, mark(0), group(me.pile), h('div', { class: 'gs-hand' }, ...me.hand.map((x, i) => h('button', { type: 'button', class: `gs-c ${mine && g.floor.some((f) => f.m === x.m) ? 'is-match' : ''}`, disabled: !mine, 'aria-label': label(x), onclick: () => tap(i) }, art(x))),
        me.skip && mine ? btn('손패 없이 뒤집기', 'btn btn--ghost btn--sm', () => void turn({ card: -1 })) : null)));
  }
  /** 바닥에 두 장이면 고르고, 세 장을 들고 있으면 폭탄·흔들기를 묻는다 */
  function tap(i: number) {
    const x = g.seats[0]!.hand[i]!, two = choices(g, x), close = (m: Move) => { set(ask); void turn(m); };
    if (canBomb(g, x)) set(ask, h('b', {}, '같은 달이 세 장이에요'), btn('폭탄으로 모두 내기', 'btn btn--sm', () => close({ card: i, bomb: true })), btn('한 장만 내기', 'btn btn--ghost btn--sm', () => close({ card: i })));
    else if (canShake(g, x)) set(ask, h('b', {}, '흔들면 이겼을 때 점수가 두 배예요'), btn('흔들고 내기', 'btn btn--sm', () => close({ card: i, shake: true })), btn('그냥 내기', 'btn btn--ghost btn--sm', () => close({ card: i })));
    else if (two.length) set(ask, h('b', {}, '가져올 화투를 골라 주세요'), ...two.map((f) => h('button', { type: 'button', class: 'gs-c is-big', 'aria-label': label(f), onclick: () => close({ card: i, pick: f.i }) }, art(f))));
    else close({ card: i });
  }
  async function turn(m: Move) {
    if (busy || g.winner !== null) return; busy = true;
    for (let move: Move | null = m; move && !dead;) {
      const who = g.turn, was = new Set(g.floor), did = play(g, move); last = g.floor.filter((x) => !was.has(x)); c.sfx(did.length ? 'hit' : 'flip');
      say.textContent = did.length ? `${tr(names()[who]!)}: ${did.map((x) => tr(x)).join(', ')}` : tr(g.winner === null && g.turn === 0 ? '내 차례예요.' : '컴퓨터가 두는 중이에요.'); draw();
      if (g.ask !== null && g.ask !== 0) { const i = g.ask, go = wantsGo(g); answer(g, go); await sleep(700); if (dead) return; say.textContent = `${tr(names()[i]!)}: ${tr(go ? '고!' : '스톱!')}`; draw(); }
      if (g.winner !== null || g.ask === 0 || g.turn === 0) break;
      await sleep(850); move = think(g);
    }
    if (dead) return; busy = false; draw(); if (g.winner !== null) finish(); else if (g.ask === 0) goStop();
  }
  function goStop() {
    const t = tally(g.seats[0]!.pile).total + g.seats[0]!.go; say.textContent = tr('{0}점이 났어요.').replace('{0}', String(t));
    set(ask, h('b', {}, '고를 부르면 점수가 커지지만 질 수도 있어요'), btn('고', 'btn', () => { set(ask); answer(g, true); c.sfx('hit'); draw(); if (g.winner !== null) finish(); else void robots(); }), btn('스톱', 'btn btn--ghost', () => { set(ask); answer(g, false); finish(); }));
  }
  /** 고를 부른 뒤: 컴퓨터 차례부터 이어 간다 */
  async function robots() { if (g.turn === 0) { draw(); return; } busy = true; draw(); await sleep(700); if (dead) return; busy = false; void turn(think(g)); }
  function finish() {
    const w = g.winner!, r = settle(g), won = w === 0, delta = won ? r.losses.reduce((n, l) => n + l.points, 0) : -(r.losses.find((l) => l.seat === 0)?.points ?? 0); sum += delta;
    if (w >= 0) updateGameRecord(() => localStorage.getItem(REC), (v) => localStorage.setItem(REC, v), won); c.sfx(won ? 'win' : w < 0 ? 'tap' : 'lose'); draw(); say.textContent = '';
    set(ask, h('div', { class: 'gs-end' }, h('h3', {}, w < 0 ? '무승부예요' : won ? '이겼어요!' : tr('{0} 승리').replace('{0}', tr(names()[w]!))),
      w < 0 ? h('p', {}, tr('아무도 {0}점을 내지 못했어요.').replace('{0}', String(needOf(g)))) : h('p', {}, [...(g.why ? [] : tally(g.seats[w]!.pile).lines.map(([k, n]) => `${tr(k)} ${n}`)), ...r.marks.map((x) => tr(x))].join(', ')),
      ...r.losses.map((l) => h('p', { class: 'num' }, `${tr(names()[l.seat]!)} -${l.points}`, l.marks.length ? ` (${l.marks.map((x) => tr(x)).join(', ')})` : '')),
      h('p', {}, tr('지금까지 내 점수 {0}').replace('{0}', String(sum))), btn('한 판 더', 'btn btn--block', start)));
  }
  const mode = h('div', { class: 'gx-seg gs-mode', role: 'group', 'aria-label': '몇 명이 할까요' }), modes = () => set(mode, ...([[2, '둘이 맞고 (7점)'], [3, '셋이 고스톱 (3점)']] as const).map(([n, l]) => h('button', { type: 'button', 'aria-pressed': String(n === players), onclick: () => { if (n === players) return; players = n; sum = 0; modes(); start(); } }, l)));
  modes(); start(); c.stage.replaceChildren(mode, table, note('컴퓨터와 하는 연습이에요. 점수는 이 화면에서만 세고, 포인트나 돈으로 바꿀 수 없어요.'));
}
export const matgo: GameDef = { id: 'matgo', cat: 'board', name: '고스톱·맞고', desc: '고와 스톱, 피박, 광박, 폭탄까지 있는 화투 연습', art: 'cards', unit: '승', better: 'high', run, credit: '화투 그림: Louie Mantia Jr.·Spenĉjo, 위키미디어 공용 CC BY-SA 4.0' };
