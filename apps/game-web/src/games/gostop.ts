/** 화투 화면: 고스톱·맞고와 코이코이(컴퓨터와). 재미로만 하고 포인트·칩을 걸지 않는다. 규칙은 gostop-rules.ts·koikoi-rules.ts, 시작·이어하기·전적은 hwatu-match.ts */
import './gostop.css';
import { h, set, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { btn, note, sleep, type GameCtx, type GameDef } from './kit.ts';
import type { GameSfx } from '../ui/sfx-game.ts';
import { HWATU, type Hw, type Kind, type Level, type Move } from './gostop-rules.ts';
import { fill, isBad, openTable, type Table } from './hwatu-table.ts';
import { endMatch, kept, loadStat, newMatch, saveMatch, type Match } from './hwatu-match.ts';
import type { HwatuId, Stat } from './hwatu-stat.ts';

const KIND: Record<Kind, string> = { g: '광', y: '열끗', t: '띠', p: '피' };
/** 그림: 위키미디어 공용 Hwatu SVG (CC BY-SA 4.0), public/hwatu/<월>-<순서>.svg */
const art = (x: Hw) => h('img', { src: `hwatu/${x.m}-${x.i}.svg`, alt: '', width: 103, height: 168, decoding: 'async', draggable: 'false' });
const label = (x: Hw) => fill('{0}월', x.m) + ` ${tr(KIND[x.t])}`;
const flat = (x: Hw, cls = '') => h('span', { class: `gs-c ${cls}`, role: 'img', 'aria-label': label(x) }, art(x));
const lines = (l: readonly [string, number][]) => l.map(([k, n]) => `${tr(k)} ${n}`).join(', ');

/** 족보: 이름, 점수, 보기 그림(0~47) */
const GO_GUIDE: [string, string, number[]][] = [
  ['다섯 광', '15점', [0, 8, 28, 40, 44]], ['네 광', '4점', [0, 8, 28, 40]], ['세 광', '3점, 비광이 끼면 2점', [0, 8, 28]], ['고도리', '5점', [4, 12, 29]],
  ['홍단', '3점', [1, 5, 9]], ['청단', '3점', [21, 33, 37]], ['초단', '3점', [13, 17, 25]], ['열끗 다섯 장', '1점, 한 장마다 1점 더', []], ['띠 다섯 장', '1점, 한 장마다 1점 더', []], ['피 열 장', '1점, 한 장마다 1점 더', [2, 42, 47]]];
const KOI_GUIDE: [string, string, number[]][] = [
  ['오광', '10점', [0, 8, 28, 40, 44]], ['사광', '8점', [0, 8, 28, 40]], ['비사광', '7점', [0, 8, 28, 44]], ['삼광', '5점', [0, 8, 28]], ['벚꽃과 술잔', '5점', [8, 32]], ['보름달과 술잔', '5점', [28, 32]], ['멧돼지·사슴·나비', '5점', [24, 36, 20]],
  ['홍단', '5점', [1, 5, 9]], ['청단', '5점', [21, 33, 37]], ['열끗 다섯 장', '1점, 한 장마다 1점 더', []], ['띠 다섯 장', '1점, 한 장마다 1점 더', []], ['피 열 장', '1점, 한 장마다 1점 더', []]];
const GO_MORE = ['고를 부를 때마다 1점씩 더하고, 세 번째부터는 두 배씩 커져요.', '흔들기, 폭탄, 멍박(열끗 일곱 장), 피박, 광박, 고박은 각각 두 배예요.', '아무도 못 나면 다음 판 점수가 두 배예요(여덟 배까지).', '9월 국진은 열끗과 쌍피 가운데 점수가 높은 쪽으로 저절로 세요.', '쌍피는 피 두 장으로 세요.'];
const KOI_MORE = ['둘이 8장씩 들고 시작해요. 족보를 만들면 멈추거나 코이코이를 부르고 이어 가요.', '7점부터 두 배, 상대가 코이코이를 불렀으면 또 두 배예요.', '처음 손패에 같은 달 네 장이나 짝 네 쌍이 있으면 바로 6점으로 이겨요.', '일본에서는 11월이 비, 12월이 오동이지만 여기서는 한국 화투 순서로 적었어요.'];
function guide(koi: boolean) {
  openModal(h('div', { class: 'sheet hw-sheet' }, h('h2', {}, koi ? '코이코이 족보' : '고스톱 족보'),
    h('ul', { class: 'hw-guide' }, ...(koi ? KOI_GUIDE : GO_GUIDE).map(([n, p, ex]) => h('li', {}, h('span', {}, h('b', {}, n), h('small', {}, p)), ex.length ? h('span', { class: 'hw-ex', 'aria-hidden': 'true' }, ...ex.map((i) => art(HWATU[i]!))) : null))),
    ...(koi ? KOI_MORE : GO_MORE).map((t) => h('p', {}, t))), { label: koi ? '코이코이 족보' : '고스톱 족보' });
}
function statBox(s: Stat) {
  const top = Object.entries(s.marks).sort((a, b) => b[1] - a[1]).slice(0, 8), cell = (n: string, v: string | number) => h('div', {}, h('dt', {}, n), h('dd', { class: 'num' }, String(v)));
  if (!s.plays) return h('p', { class: 'empty' }, '아직 끝낸 판이 없어요. 한 판을 마치면 여기에 쌓여요.');
  return h('div', { class: 'hw-stat' }, h('dl', {}, cell('이긴 판', s.wins), cell('진 판', s.plays - s.wins - s.draws), cell('무승부', s.draws), cell('승률', `${Math.round(s.wins / s.plays * 100)}%`), cell('가장 긴 연승', s.bestStreak), cell('한 판 최고 점수', s.best)),
    h('h3', {}, '최근 판'), h('p', { class: 'hw-recent num' }, ...s.recent.map((n) => h('span', { class: n > 0 ? 'is-win' : '' }, n > 0 ? `+${n}` : n ? String(n) : '무승부'))),
    ...(top.length ? [h('h3', {}, '이길 때 자주 난 모양'), h('p', { class: 'hw-marks' }, ...top.map(([k, n]) => h('span', {}, tr(k), h('b', { class: 'num' }, String(n)))))] : []));
}
function showStat(id: HwatuId, name: string) {
  const box = h('div', {}, h('p', { class: 'muted' }, '불러오는 중…')); openModal(h('div', { class: 'sheet hw-sheet' }, h('h2', {}, fill('{0} 전적', tr(name))), box), { label: '전적' }); void loadStat(id).then((s) => set(box, statBox(s)));
}

function run(c: GameCtx, modes: [HwatuId, string, string][]) {
  let id = modes[0]![0], level: Level = kept(id).level, t: Table | null = null, m: Match, busy = false, dead = false, round = 0, last: Hw[] = []; c.onDispose(() => { dead = true; });
  const table = h('div', { class: 'gs' }), say = h('p', { class: 'gs-say', role: 'status' }), ask = h('div', { class: 'gs-ask' }), koi = id === 'koikoi', gone = (r: number) => dead || r !== round;
  const seg = (name: string, items: [string, boolean, () => void][]) => h('div', { class: 'gs-mode', role: 'group', 'aria-label': name }, ...items.map(([l, on, go]) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => { if (!on) go(); } }, l)));
  const top = h('div', { class: 'hw-top' }), tops = () => set(top,
    modes.length > 1 ? seg('몇 명이 할까요', modes.map(([k, , l]) => [l, k === id, () => { id = k; level = kept(id).level; void open(); }])) : null,
    h('div', { class: 'hw-row' }, seg('난이도', ([[1, '쉬움'], [2, '보통']] as [Level, string][]).map(([v, l]) => [l, v === level, () => { level = v; tops(); if (t && t.winner === null && !m.steps.length && !busy) void start(); else say.textContent = tr('난이도는 다음 판부터 바뀌어요.'); }])),
      btn('족보', 'btn btn--ghost btn--sm', () => guide(koi)), btn('전적', 'btn btn--ghost btn--sm', () => showStat(id, modes.find(([k]) => k === id)![1]))));

  /** 작은 화면에서도 상대 패부터 내 손패까지 한눈에 보이게 판을 위로 올린다 */
  let placed = false; const place = () => { if (!placed) { placed = true; requestAnimationFrame(() => { if (!dead && table.getBoundingClientRect().bottom > innerHeight - 80) table.scrollIntoView({ block: 'start' }); }); } };
  /** 끝내지 않은 판이 있으면 그 자리부터 이어 한다 */
  async function open() {
    tops(); const old = kept(id).match, was = old && openTable(id, old); if (!old || !was) return start();
    round++; busy = false; m = old; t = was; last = []; say.textContent = tr(m.steps.length ? '하던 판을 이어서 해요.' : '같은 달 화투를 내면 가져와요.'); set(ask); draw(); place(); next();
  }
  async function start() {
    const r = ++round, g = id; busy = true; set(ask); c.sfx('shake'); say.textContent = tr('화투를 섞고 있어요.'); if (t) draw(); else set(table, say);
    const fresh = await newMatch(g, level, isBad(g)); if (gone(r)) return;
    m = fresh; // 앞 순서가 컴퓨터면 openTable이 거기까지 둔 모양을 준다
    t = openTable(g, m)!; busy = false; last = []; const doubled = m.mult > 1 ? ` ${fill('이번 판은 점수가 {0}배예요.', m.mult)}` : '';
    say.textContent = tr(m.first ? '상대가 먼저 두었어요. 내 차례예요.' : '같은 달 화투를 내면 가져와요.') + doubled; draw(); place(); next();
  }
  /** 사람이 정할 것이 남았는지 본다 */
  const next = () => { if (t!.winner !== null) void finish(); else if (t!.ask === 0) more(); };

  const group = (pile: readonly Hw[]) => h('div', { class: 'gs-pile' }, ...(['g', 'y', 't', 'p'] as const).map((k) => { const l = pile.filter((x) => x.t === k); return l.length ? h('span', { class: 'gs-set', role: 'img', 'aria-label': `${tr(KIND[k])} ${l.length}` }, ...l.map((x) => h('i', {}, art(x))), h('b', { class: 'num' }, String(l.length))) : null; }));
  const mark = (i: number) => { const s = t!.seats[i]!; return h('p', { class: 'gs-who' }, h('b', {}, t!.names[i]!), h('span', { class: 'num' }, fill('{0}점', s.points)), ...s.tags.map((x) => h('em', {}, x)), h('small', {}, i ? fill('손에 {0}장', s.left) : lines(s.lines))); };
  function draw() {
    if (!t) return; const months = [...new Set(t.floor.map((x) => x.m))], mine = t.turn === 0 && t.winner === null && t.ask === null && !busy;
    set(table, h('div', { class: 'gs-foes' }, ...t.seats.slice(1).map((s, i) => h('section', { class: t!.turn === i + 1 && t!.winner === null ? 'is-on' : '' }, mark(i + 1), group(s.pile)))),
      h('div', { class: 'gs-floor' }, ...months.map((k) => h('span', { class: 'gs-heap' }, ...t!.floor.filter((x) => x.m === k).map((x) => flat(x, last.includes(x) ? 'is-new' : '')))), h('span', { class: 'gs-deck num', role: 'img', 'aria-label': fill('더미 {0}장', t.deck.length) }, String(t.deck.length))),
      say, ask, h('section', { class: 'gs-me' }, mark(0), group(t.seats[0]!.pile), h('div', { class: 'gs-hand' }, ...t.hand.map((x, i) => h('button', { type: 'button', class: `gs-c ${mine && t!.floor.some((f) => f.m === x.m) ? 'is-match' : ''}`, disabled: !mine, 'aria-label': label(x), onclick: () => tap(i) }, art(x))),
        t.canPass && mine ? btn('손패 없이 뒤집기', 'btn btn--ghost btn--sm', () => reveal({ card: -1 })) : null)));
  }
  const pickOne = (title: string, two: readonly Hw[], on: (x: Hw) => void, ...before: HTMLElement[]) => set(ask, h('b', {}, title), ...before, ...two.map((f) => h('button', { type: 'button', class: 'gs-c is-big', 'aria-label': label(f), onclick: () => on(f) }, art(f))));
  /** 바닥에 두 장이면 고르고, 세 장을 들고 있으면 폭탄·흔들기를 묻는다 */
  function tap(i: number) {
    const x = t!.hand[i]!, two = t!.picks(x), how = t!.special(x);
    if (how === 'bomb') set(ask, h('b', {}, '같은 달이 세 장이에요'), btn('폭탄으로 모두 내기', 'btn btn--sm', () => reveal({ card: i, bomb: true })), btn('한 장만 내기', 'btn btn--ghost btn--sm', () => reveal({ card: i })));
    else if (how === 'shake') set(ask, h('b', {}, '흔들면 이겼을 때 점수가 두 배예요'), btn('흔들고 내기', 'btn btn--sm', () => reveal({ card: i, shake: true })), btn('그냥 내기', 'btn btn--ghost btn--sm', () => reveal({ card: i })));
    else if (two.length) pickOne('가져올 화투를 골라 주세요', two, (f) => reveal({ card: i, pick: f.i }));
    else reveal({ card: i });
  }
  /** 뒤집은 화투가 바닥 두 장과 맞으면 그것도 고른다. 이때부터는 낸 화투를 바꿀 수 없다 */
  function reveal(v: Move) {
    if (busy || !t) return; const two = t.flips(v); if (!two.length) { set(ask); void turn(v); return; }
    busy = true; draw(); c.sfx('flip'); pickOne('뒤집은 화투예요. 가져올 짝을 골라 주세요', two, (f) => { busy = false; set(ask); void turn({ ...v, flip: f.i }); }, h('span', { class: 'hw-top-card' }, flat(t.deck.at(-1)!, 'is-big')));
  }
  const told = (who: number, did: readonly string[], now: Table) => did.length ? `${tr(now.names[who]!)}: ${did.map((x) => tr(x)).join(', ')}` : '';
  async function turn(v: Move) {
    const now = t; if (busy || !now || now.winner !== null) return; busy = true; const r = round; m.steps.push(now.code(v)); const did = show(now, () => now.play(v)); saveMatch(id, m);
    say.textContent = told(0, did, now) || tr(now.winner === null && now.turn ? '컴퓨터가 두는 중이에요.' : '내 차례예요.'); draw(); await robots(r, now);
  }
  const LOUD: Record<string, GameSfx> = { 폭탄: 'bomb', 싹쓸이: 'sweep', 흔들기: 'shake', 뻑: 'stuck' };
  function show(now: Table, act: () => string[]) {
    const was = new Set(now.floor), held = () => now.seats.reduce((n, s) => n + s.pile.length, 0), before = held(), did = act(); last = now.floor.filter((x) => !was.has(x));
    c.sfx(Object.keys(LOUD).filter((k) => did.includes(k)).map((k) => LOUD[k]!)[0] ?? (held() > before ? 'take' : 'slap')); if (did.length && !did.some((x) => x in LOUD)) c.sfx('combo'); return did;
  }
  /** 사람 차례가 올 때까지 컴퓨터가 둔다 */
  async function robots(r: number, now: Table) {
    while (now.winner === null && (now.ask ?? now.turn) !== 0) {
      await sleep(now.ask === null ? 850 : 700, c); if (gone(r)) return; const who = now.ask ?? now.turn;
      if (now.ask !== null) { const go = now.autoAnswer(); c.sfx(go ? 'go' : 'gong', now.seats[who]!.go); say.textContent = `${tr(now.names[who]!)}: ${tr(now.dir.said[go ? 0 : 1])}`; } else { const did = show(now, () => now.auto()); say.textContent = told(who, did, now) || tr(now.turn === 0 ? '내 차례예요.' : '컴퓨터가 두는 중이에요.'); }
      draw();
    }
    busy = false; draw(); next();
  }
  function more() {
    const now = t!, r = round, reply = (go: boolean) => { if (busy) return; busy = true; set(ask); m.steps.push(go ? 1 : 0); now.answer(go); saveMatch(id, m); c.sfx(go ? 'go' : 'gong', now.seats[0]!.go); say.textContent = go ? tr(now.dir.said[0]) : ''; draw(); void robots(r, now); };
    say.textContent = fill('{0}점이 났어요.', now.seats[0]!.points); set(ask, h('b', {}, now.dir.ask), btn(now.dir.more, 'btn', () => reply(true)), btn(now.dir.stop, 'btn btn--ghost', () => reply(false)));
  }
  async function finish() {
    const now = t!, r = round, w = now.winner!, game = id, res = now.result(), sum = h('p', { class: 'num' }, '전적을 적고 있어요.'); c.sfx(w === 0 ? 'win' : w < 0 ? 'tap' : 'lose'); say.textContent = '';
    set(ask, h('div', { class: 'gs-end' }, h('h3', {}, w < 0 ? '무승부예요' : w === 0 ? '이겼어요!' : fill('{0} 승리', tr(now.names[w]!))), ...now.ending().filter(Boolean).map((x) => h('p', { class: 'num' }, x)), sum, btn('한 판 더', 'btn btn--block', () => void start()))); ask.scrollIntoView({ block: 'nearest' });
    const s = await endMatch(game, m, res); if (gone(r)) return;
    sum.textContent = s ? [fill('{0}승 {1}패', s.wins, s.plays - s.wins - s.draws), s.streak > 1 ? fill('{0}연승 중', s.streak) : ''].filter(Boolean).join(', ') : tr('전적은 저장하지 못했어요.');
  }
  c.stage.replaceChildren(top, table, note('재미로만 하는 놀이예요. 점수는 전적에만 남고 포인트나 돈으로 바꿀 수 없어요.')); void open();
}
const CREDIT = '화투 그림: Louie Mantia Jr.·Spenĉjo, 위키미디어 공용 CC BY-SA 4.0';
export const matgo: GameDef = { id: 'matgo', cat: 'board', fun: true, name: '고스톱·맞고', desc: '고와 스톱, 피박, 광박, 폭탄까지 있는 화투 놀이', art: 'cards', unit: '승', better: 'high', run: (c) => run(c, [['matgo', '맞고', '둘이 맞고 (7점)'], ['gostop', '고스톱', '셋이 고스톱 (3점)']]), credit: CREDIT };
export const koikoi: GameDef = { id: 'koikoi', cat: 'board', fun: true, name: '코이코이', desc: '족보를 만들고 멈출지 이어 갈지 정하는 일본 화투', art: 'cards', unit: '승', better: 'high', run: (c) => run(c, [['koikoi', '코이코이', '코이코이']]), credit: CREDIT };
