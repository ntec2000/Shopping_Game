/**
 * 전략 보드 화면: 시작 화면(방법·난이도·편) → 판 → 결과. 규칙은 각 게임 파일, 컴퓨터는 think.ts.
 * 두던 판은 씨앗과 기보만 이 기기에 저장해 이어서 둔다. 포인트는 서버가 기보를 다시 두어 보고 준다(proof.ts).
 */
import '../../strat.css';
import { h, svg, tr, prefersReducedMotion, type Child } from '../../ui/dom.ts';
import { updateGameRecord } from '../storage.ts';
import { later, btn, sleep, type GameCtx } from '../kit.ts';
import { play, replay, type Base, type Hex, type Move, type Rules, type Side } from './core.ts';
import { think, type Level } from './think.ts';
import { finishPlay, startPlay } from './proof.ts';
import { HEAD, land, LAND, type Land } from './land.ts';
import { earnOf, market, priceOf, ROUNDS, shopPoint, SHOPS, type Market } from './market.ts';
import { GOAL, hit, KINDS, MAPS, reach, sideOf, TURNS, unitAt, war, WAR, type War } from './war.ts';
import { BUS, NIGHTS, ROAD, shadow, SHOW, SPOTS, WALK, type Shadow } from './shadow.ts';
import { band, COST, GOODS, isle, ISLE, NEED, type Isle } from './isle.ts';

/** 화면이 받는 것. go로 수를 두면 규칙이 확인한다 */
interface Table<S> { s: S; me: Side; mine: boolean; last: Move | null; go(m: Move): void; redraw(): void }
interface Skin<S extends Base> { rules: Rules<S>; how: string[]; sides?: [string, string]; bar(s: S, me: Side): [string, string, string]; draw(t: Table<S>): Child[]; tell(s: S, m: Move, by: Side): string }

/* ── 그리기 도구 ── */
const R = 20;
const px = (g: Hex, i: number): [number, number] => [g.x[i]! * R * .866, g.y[i]! * R * 1.5];
const corner = (k: number, r: number) => [Math.sin(k * Math.PI / 3) * r, -Math.cos(k * Math.PI / 3) * r];
const HEX = Array.from({ length: 6 }, (_, k) => corner(k, R - .8).map((v) => v.toFixed(1)).join()).join(' ');
const EIGHT = Array.from({ length: 8 }, (_, k) => { const a = (k + .5) * Math.PI / 4; return `${(Math.cos(a) * 13).toFixed(1)},${(Math.sin(a) * 13).toFixed(1)}`; }).join(' ');
const text = (t: string | number, x: number, y: number, cls: string) => { const e = svg('text', { x, y, class: cls, 'text-anchor': 'middle' }); e.textContent = tr(String(t)); return e; };
/** 쉼표로 이은 화면 읽기 글은 조각마다 옮긴다 */
const lab = (t: string) => t.split(', ').map((x) => tr(x)).join(', ');
/** 누를 수 있는 자리면 글쇠와 화면 읽기로도 고를 수 있게 한다 */
function spot(x: number, y: number, cls: string, label: string, on: (() => void) | null, ...kids: SVGElement[]) {
  const g = svg('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`, class: `bg-spot ${cls}`, 'aria-label': lab(label), role: on ? 'button' : 'img' }, ...kids);
  if (on) { g.classList.add('is-can'); g.setAttribute('tabindex', '0'); g.addEventListener('click', on); g.addEventListener('keydown', (e) => { const k = (e as KeyboardEvent).key; if (k === 'Enter' || k === ' ') { e.preventDefault(); on(); } }); }
  return g;
}
/** 두꺼운 테두리가 옆 칸에 가리지 않게 고른 칸을 나중에 그린다 */
const raise = (cells: SVGElement[]) => { const up = (e: SVGElement) => (/is-(go|hot|last|hit|pick)/.test(e.getAttribute('class') ?? '') ? 1 : 0); return cells.slice().sort((a, b) => up(a) - up(b)); };
function hexBoard(g: Hex, label: string, cells: SVGElement[], ...top: SVGElement[]) {
  const w = (Math.max(...g.x) + 1) * R * .866 + 2, y = Math.max(...g.y) * R * 1.5;
  return svg('svg', { viewBox: `${-w} ${-R - 2} ${w * 2} ${y + R * 2 + 4}`, class: 'bg-map', role: 'group', 'aria-label': tr(label) }, ...raise(cells), ...top);
}
const tile = (cls = '') => svg('polygon', { points: HEX, class: `bg-hex ${cls}` });
const art = (d: string, cls = 'bg-ink') => svg('path', { d, class: cls });
/** 땅 무늬. 색만으로 가리지 않게 모양도 다르다 */
const TREE = 'M-9 7l5-9 5 9zM1 9l5-9 5 9z', HILL = 'M-12 8l7-12 5 7 3-4 8 9z', WAVE = 'M-10-3q3-4 6 0t6 0 6 0M-10 5q3-4 6 0t6 0 6 0', FLAG = 'M-1 11V-11L9-6-1-2', GRAIN = 'M-6 9V-4M0 9V-7M6 9V-4M-9-2l3-4 3 4M-3-5l3-4 3 4M3-2l3-4 3 4', ORE = 'M-10 7l3-9 5-3 3 5 5-3 4 10z', CLAY = 'M-10-4H0V1H-10zM1-4h9V1H1zM-5 2H5v5H-5z', TENT = 'M-10 8L0-9 10 8zM0 0l-3 8h6z', TOWN = 'M-11 8V-1l5-5 5 5V8zM0 8V-5l5.500-5.500L11-5V8z';
/** 말에 쓰는 첫 글자. 옮긴 말의 첫 글자를 쓴다 */
const head = (t: string) => [...tr(t)][0]!.toUpperCase();
const token = (mine: boolean, ch: string, cls = '') => svg('g', { class: `bg-tok ${mine ? 'is-me' : 'is-foe'} ${cls}` }, svg('polygon', { points: EIGHT }), text(ch, 0, 5, 'bg-tok__t'));
const row = (cls: string, label: string, ...c: Child[]) => h('div', { class: cls, role: 'group', 'aria-label': label }, ...c);

/* ── 영토 넓히기 ── */
let pickLand = 4;
const landSkin: Skin<Land> = {
  rules: land,
  how: ['숫자 깃발을 골라 빈 땅에 세워요. 숫자마다 두 개씩 있어요', '옆에 있는 더 작은 상대 깃발은 내 것이 되고, 옆에 있는 내 깃발은 1씩 세져요', '빈 땅이 없으면 끝나요. 땅은 1점, 성은 3점이에요', `나중에 두는 쪽이 유리해서 먼저 두는 나는 ${HEAD}점을 얹고 시작해요`],
  bar: (s, me) => { const p = land.score(s); return [`${p[me]}`, `${p[1 - me]}`, `남은 땅 ${s.own.filter((o) => o === -1).length}`]; },
  tell: (_s, m) => `${m[1]} 깃발을 세웠어요`,
  draw(t) {
    const { s, me } = t, hand = s.hand[me]; if (!hand[pickLand - 1]) pickLand = hand.reduce((b, n, i) => (n ? i + 1 : b), 0);
    const cells = s.own.map((o, i) => {
      const [x, y] = px(LAND, i), c = s.castle.includes(i), free = o === -1 && t.mine && pickLand > 0, win = free ? LAND.nb[i]!.filter((n) => s.own[n] === 1 - me && s.val[n]! < pickLand).length : 0;
      return spot(x, y, `${t.last?.[0] === i ? 'is-last' : ''}`, o === -2 ? '호수' : o < 0 ? `${c ? '성' : '빈 땅'}${win ? `, ${win}곳 빼앗기` : ''}` : `${o === me ? '내 깃발' : '상대 깃발'} ${s.val[i]}`, free ? () => t.go([i, pickLand]) : null,
        tile(o === -2 ? 't-water' : o === me ? 't-me' : o >= 0 ? 't-foe' : 't-field'), ...(o === -2 ? [art(WAVE, 'bg-line')] : []), ...(c ? [art('M-8-10v-5h4v2h2v-2h4v2h2v-2h4v5z', 'bg-crown')] : []),
        ...(o >= 0 ? [text(s.val[i]!, 0, 8, 'bg-num')] : win ? [text(`+${win}`, 0, 6, 'bg-plus')] : []));
    });
    return [hexBoard(LAND, '영토 판', cells), row('bg-hand', '내 깃발', ...hand.map((n, i) => { const b = h('button', { type: 'button', class: 'bg-chip num', 'aria-pressed': String(pickLand === i + 1), disabled: !n || !t.mine, 'aria-label': lab(`깃발 ${i + 1}, ${n}개 남음`) }, h('b', {}, String(i + 1)), h('small', {}, `${n}개`)); b.addEventListener('click', () => { pickLand = i + 1; t.redraw(); }); return b; }))];
  },
};

/* ── 시장 골목 ── */
const SIGN = ['분식', '과일', '꽃', '책', '차'];
const SHOP_ART = ['M-9-1H9Q8 9 0 9T-9-1zM-4-5q2-2 0-5M1-5q2-2 0-5', 'M0-3Q-10-7-9 2-7 10 0 8 7 10 9 2 10-7 0-3zM0-4q0-5 5-6', 'M0-2q-6-9-8-1 1 5 8 3-8 0-6 6 5 4 6-5 1 9 6 5 2-6-6-6 7 2 8-3-2-8-8 1z', 'M0-6Q-5-9-11-7V7q6-2 11 1 5-3 11-1V-7Q5-9 0-6zM0-6V8', 'M-9-3H6V3q0 6-7 6T-9 3zM6-1q6 0 5 3t-6 2M-5-7q2-2 0-4M1-7q2-2 0-4'];
const shopArt = (k: number) => svg('svg', { viewBox: '-13 -13 26 26', class: 'bg-shop__i', 'aria-hidden': 'true' }, art(SHOP_ART[k]!, 'bg-line'));
let pickShop = -1;
const marketSkin: Skin<Market> = {
  rules: market,
  how: ['차례마다 장사해서 돈을 벌거나, 가게 하나를 사서 내 골목 아홉 칸에 놓아요', '가게마다 점수 나는 자리가 달라요. 살 가게를 누르면 자리마다 몇 점인지 보여요', '진열대 뒤쪽 두 칸은 1냥, 2냥이 더 들어요. 앞 가게가 팔리면 앞으로 옮겨 와요', `한 사람이 아홉 칸을 채우거나 ${ROUNDS}바퀴가 지나면 끝나요. 남은 돈은 3냥에 1점이에요`],
  bar: (s, me) => { const p = market.score(s); return [`${p[me]}`, `${p[1 - me]}`, `${s.round} / ${ROUNDS}바퀴`]; },
  tell: (s, m) => (m[0] ? `산 가게: ${tr(SHOPS[s.offer[m[1]!]!]!.name)}` : '장사해서 돈을 벌었어요'),
  draw(t) {
    const { s, me } = t, foe = (1 - me) as Side, coin = s.coin[me]; if (!t.mine || pickShop >= 0 && (s.offer[pickShop]! < 0 || priceOf(s, pickShop) > coin)) pickShop = -1;
    const alley = (p: Side, small: boolean) => row(`bg-alley${small ? ' is-small' : ''}`, p === me ? '내 골목' : '상대 골목', ...s.alley[p].map((k, c) => {
      if (k >= 0) return h('span', { class: `bg-lot k${k}` }, shopArt(k), h('small', {}, SIGN[k]!), h('b', { class: 'num' }, `${shopPoint(s.alley[p], c)}`));
      if (p !== me || pickShop < 0) return h('span', { class: 'bg-lot is-empty' });
      const a = s.alley[me].slice(), before = a.reduce((n, v, i) => n + (v >= 0 ? shopPoint(a, i) : 0), 0); a[c] = s.offer[pickShop]!;
      const up = a.reduce((n, v, i) => n + (v >= 0 ? shopPoint(a, i) : 0), 0) - before;
      const b = h('button', { type: 'button', class: 'bg-lot is-can', 'aria-label': lab(`${c + 1}번 자리에 놓기, 점수 ${up}`) }, h('b', { class: 'num' }, `${up >= 0 ? '+' : ''}${up}`)); b.addEventListener('click', () => { const m = [1, pickShop, c]; pickShop = -1; t.go(m); }); return b;
    }));
    const stand = row('bg-stand', '진열대', ...s.offer.map((k, i) => {
      if (k < 0) return h('span', { class: 'bg-shop is-none' });
      const b = h('button', { type: 'button', class: 'bg-shop', 'aria-pressed': String(pickShop === i), disabled: !t.mine || priceOf(s, i) > coin, 'aria-label': lab(`${SHOPS[k]!.name}, ${priceOf(s, i)}냥`) }, shopArt(k), h('b', {}, SHOPS[k]!.name), h('small', { class: 'num' }, `${priceOf(s, i)}냥`));
      b.addEventListener('click', () => { pickShop = pickShop === i ? -1 : i; t.redraw(); }); return b;
    }));
    const work = btn(`장사하기 +${earnOf(s, me)}냥`, 'btn btn--ghost', () => { pickShop = -1; t.go([0]); }); work.disabled = !t.mine;
    return [h('div', { class: 'bg-two' }, h('div', {}, h('p', { class: 'bg-cap' }, '내 골목', h('b', { class: 'num' }, `${coin}냥`)), alley(me, false)), h('div', {}, h('p', { class: 'bg-cap' }, '상대', h('b', { class: 'num' }, `${s.coin[foe]}냥`)), alley(foe, true))),
      stand, h('p', { class: 'bg-tip' }, pickShop >= 0 ? SHOPS[s.offer[pickShop]!]!.tip : '살 가게를 누르거나 장사를 하세요'), row('bg-acts', '할 일', work)];
  },
};

/* ── 고지 점령 ── */
let unit = -1, dest = -1;
const LOOK: Record<string, [string, string, string]> = { '.': ['t-field', '', '들판'], f: ['t-wood', TREE, '숲'], h: ['t-hill', HILL, '언덕'], w: ['t-water', WAVE, '물'], '*': ['t-goal', FLAG, '고지'] };
const warSkin: Skin<War> = {
  rules: war,
  how: [`깃발 고지 위에서 차례를 마치면 고지마다 1점, ${GOAL}점을 먼저 모으면 이겨요. 상대 부대를 모두 없애도 이겨요`, '차례마다 부대 둘에 명령해요. 부대를 누르고 갈 곳을 고른 다음, 칠 적을 골라요', '숲과 언덕은 두 걸음이 들지만 피해를 1 덜 받아요. 적 옆에 닿으면 멈춰요', '적 옆에 우리 편이 하나 더 있으면 피해가 1 늘어요. 살아남은 적은 1만큼 되받아쳐요. 주사위는 없어요', ...KINDS.map((k) => `${k.name}: ${k.tip}`)],
  bar: (s, me) => [`${s.vp[me]}`, `${s.vp[1 - me]}`, t2(s)],
  tell: (s, m) => (m[0]! < 0 ? '차례를 마쳤어요' : m[2]! >= 0 ? '상대 부대가 공격했어요' : '상대 부대가 움직였어요'),
  draw(t) {
    const { s, me } = t, map = MAPS[s.map]!, legal = t.mine ? war.moves(s) : [];
    if (!legal.some((m) => m[0] === unit)) { unit = -1; dest = -1; }
    const at = unit >= 0 ? (dest >= 0 ? dest : s.u[unit]!.at) : -1, go = unit >= 0 && dest < 0 ? new Set(reach(s, unit)) : new Set<number>(), foes = new Set(legal.filter((m) => m[0] === unit && m[1] === at && m[2]! >= 0).map((m) => m[2]!));
    const send = (m: Move) => { unit = -1; dest = -1; t.go(m); };
    const cells = [...map].map((ch, i) => {
      const [x, y] = px(WAR, i), [cls, d, name] = LOOK[ch]!, j = unitAt(s, i), here = dest === i ? unit : dest >= 0 && j === unit ? -1 : j, u = here >= 0 ? s.u[here]! : null, own = here >= 0 && sideOf(here) === me;
      const dmg = here >= 0 && foes.has(here) ? hit(s, unit, at, here) : 0, act = legal.some((m) => m[0] === here);
      const on = dmg ? () => send([unit, at, here]) : u && own && act ? () => { if (here === unit && dest >= 0) return send([unit, dest, -1]); unit = unit === here ? -1 : here; dest = -1; t.redraw(); }
        : go.has(i) ? () => { if (legal.some((m) => m[0] === unit && m[1] === i && m[2]! >= 0)) { dest = i; t.redraw(); } else send([unit, i, -1]); } : null;
      return spot(x, y, `${go.has(i) ? 'is-go' : ''} ${dmg ? 'is-hit' : ''} ${here >= 0 && here === unit ? 'is-pick' : ''} ${t.last && t.last[1] === i ? 'is-last' : ''} ${own && !act && t.mine ? 'is-done' : ''}`, `${name}${u ? `, ${own ? '우리' : '상대'} ${KINDS[u.k]!.name} 힘 ${u.hp}` : ''}${dmg ? `, 피해 ${dmg}` : ''}`, on,
        tile(cls), ...(d ? [art(d, ch === 'w' ? 'bg-line' : ch === '*' ? 'bg-flag' : 'bg-ink')] : []),
        ...(u ? [svg('g', { transform: 'translate(0 -3)' }, token(own, head(KINDS[u.k]!.name))), ...Array.from({ length: u.hp }, (_, k) => svg('circle', { cx: (k - (u.hp - 1) / 2) * 5, cy: 13.5, r: 1.9, class: `bg-hp ${own ? 'is-me' : 'is-foe'}` }))] : []), ...(dmg ? [svg('circle', { cx: 11, cy: -11, r: 8, class: 'bg-dmg' }), text(`-${dmg}`, 11, -7.5, 'bg-dmg__t')] : []));
    });
    const stop = btn(dest >= 0 ? '공격하지 않고 멈추기' : '차례 마치기', 'btn btn--ghost', () => (dest >= 0 ? send([unit, dest, -1]) : send([-1]))); stop.disabled = !t.mine;
    return [hexBoard(WAR, '고지 지도', cells), h('p', { class: 'bg-tip' }, !t.mine ? '상대가 움직이는 중이에요' : dest >= 0 ? '칠 적을 누르세요' : unit >= 0 ? KINDS[s.u[unit]!.k]!.tip : `명령할 부대를 누르세요. 이번 차례 ${s.left}번 남았어요`), row('bg-acts', '할 일', ...(dest >= 0 ? [btn('이동 취소', 'btn btn--ghost', () => { dest = -1; t.redraw(); })] : []), stop)];
  },
};
const t2 = (s: War) => `${s.tn} / ${TURNS}차례`;

/* ── 그림자 추적 ── */
let hush = false;
const shadowSkin: Skin<Shadow> = {
  rules: shadow, sides: ['탐정', '그림자'],
  how: ['탐정 둘이 보이지 않는 그림자를 쫓아요. 같은 곳에 닿으면 탐정이 이기고, 여덟 밤을 버티면 그림자가 이겨요', '가는 선은 걷기, 굵은 선은 버스예요. 버스는 멀리 가요', '그림자는 무엇을 탔는지만 남겨요. 셋째 밤과 여섯째 밤에는 모습이 보여요', '그림자는 세 번까지 몰래 가기를 써서 탈것도 숨길 수 있어요', '연두 점은 그림자가 있을 수 있는 곳이에요'],
  bar: (s, me) => [me ? '그림자' : '탐정', me ? '탐정' : '그림자', `${s.night} / ${NIGHTS}밤`],
  tell: (_s, m, by) => (by ? (m[2] ? '그림자가 몰래 움직였어요' : m[1] ? '그림자가 버스를 탔어요' : '그림자가 걸어갔어요') : m[1]! < 0 ? '탐정이 자리를 지켰어요' : '탐정이 움직였어요'),
  draw(t) {
    const { s, me } = t, legal = t.mine ? shadow.moves(s) : [], pos = (i: number): [number, number] => [SPOTS[i]![0] * 3, SPOTS[i]![1] * 3.3], ghost = s.win !== -1 || me ? s.ghost : -1;
    if (!s.hush || !me) hush = false;
    const roads = [...BUS.map((e) => ({ e, c: 'is-bus' })), ...WALK.map((e) => ({ e, c: 'is-walk' }))].map(({ e, c }) => { const [a, b] = [pos(e[0]), pos(e[1])]; return svg('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: `bg-road ${c}` }); });
    const seenAt = s.trail.reduce((v, x) => (x[1] >= 0 ? x[1] : v), -1);
    const cells = SPOTS.map((_, i) => {
      const [x, y] = pos(i), d = s.team.indexOf(i), ways = legal.filter((m) => m[0] === i && m[1]! >= 0), can = ways.length > 0, may = s.seen.includes(i);
      return spot(x, y, `${can ? 'is-go' : ''} ${d >= 0 && !me && t.mine && d === s.who ? 'is-pick' : ''} ${t.last?.[0] === i && d >= 0 ? 'is-last' : ''}`, `${i + 1}번 길목${d >= 0 ? ', 탐정' : ''}${i === ghost ? ', 그림자' : ''}${may ? ', 그림자가 있을 수 있음' : ''}`,
        can ? () => { const by = ways.some((m) => m[1] === 0) ? 0 : 1; t.go(me ? [i, by, hush ? 1 : 0] : [i, by]); } : null,
        svg('circle', { r: 18, class: 'bg-touch' }), svg('circle', { r: ROAD[1]![i]!.length ? 9 : 7, class: `bg-node${may ? ' is-may' : ''}` }), ...(i === seenAt && i !== ghost ? [svg('circle', { r: 13, class: 'bg-ring' })] : []),
        ...(d >= 0 ? [token(!me, head('탐정'))] : i === ghost ? [token(!!me, head('그림자'))] : []));
    });
    const map = svg('svg', { viewBox: '-4 -4 308 338', class: 'bg-map bg-town', role: 'group', 'aria-label': tr('동네 지도') }, ...roads, ...cells);
    const trail = h('ol', { class: 'bg-trail', 'aria-label': '그림자가 남긴 자취' }, ...Array.from({ length: NIGHTS }, (_, k) => { const x = s.trail[k]; return h('li', { class: `${SHOW.includes(k + 1) ? 'is-show' : ''} ${x ? '' : 'is-yet'}` }, x ? (x[0] < 0 ? '몰래' : x[0] ? '버스' : '도보') : SHOW.includes(k + 1) ? '보임' : `${k + 1}`); }));
    const act = me ? btn(`몰래 가기 ${s.hush}번 남음`, 'btn btn--ghost', () => { hush = !hush; t.redraw(); }) : btn('제자리 지키기', 'btn btn--ghost', () => t.go([s.team[s.who]!, -1]));
    act.disabled = !t.mine || (!!me && !s.hush); if (me) act.setAttribute('aria-pressed', String(hush));
    return [map, trail, h('p', { class: 'bg-tip' }, !t.mine ? '상대가 움직이는 중이에요' : me ? (hush ? '탈것을 숨기고 갈 곳을 누르세요' : '갈 곳을 누르세요. 연두 점은 탐정이 의심하는 곳이에요') : `${s.who + 1}번째 탐정이 갈 곳을 누르세요`), row('bg-acts', '할 일', act)];
  },
};

/* ── 섬 개척 ── */
let give = -1;
const GOOD_ART = [TREE, CLAY, GRAIN, ORE];
const goodArt = (k: number) => svg('svg', { viewBox: '-13 -13 26 26', class: 'bg-shop__i', 'aria-hidden': 'true' }, art(GOOD_ART[k]!, k === 2 ? 'bg-line' : 'bg-ink'));
const isleSkin: Skin<Isle> = {
  rules: isle,
  how: ['처음에 천막 자리를 두 곳씩 골라요', '차례가 되면 주사위가 굴러가요. 나온 숫자의 땅에 있는 천막은 자원 1개, 마을은 2개를 얻어요. 상대 차례에도 받아요', '나무, 흙, 밀 하나씩으로 옆 땅에 천막을 세우고, 밀 둘과 철 둘로 천막을 마을로 키워요', '같은 자원 셋은 시장에서 다른 자원 하나로 바꿔요', `천막 1점, 마을 2점, 가장 길게 이어진 땅은 2점이에요. ${NEED}점을 먼저 모으면 이겨요`],
  bar: (s, me) => { const p = isle.score(s); return [`${p[me]}`, `${p[1 - me]}`, s.roll ? `주사위 ${s.roll}` : '자리 고르기']; },
  tell: (_s, m) => (m[0] === 1 ? '천막을 세웠어요' : m[0] === 2 ? '마을로 키웠어요' : m[0] === 3 ? `${tr(GOODS[m[1]!]!)} 3개를 ${tr(GOODS[m[2]!]!)} 1개로 바꿨어요` : '차례를 마쳤어요'),
  draw(t) {
    const { s, me } = t, legal = t.mine ? isle.moves(s) : [], first = s.step < 4, r = s.res[me], f = s.res[1 - me as Side];
    if (!legal.some((m) => m[0] === 3 && m[1] === give)) give = -1;
    const cells = s.land.map((k, i) => {
      const [x, y] = px(ISLE, i), o = s.own[i]!, m = legal.find((v) => (v[0] === 1 || v[0] === 2) && v[1] === i), hot = s.roll > 0 && s.num[i] === s.roll;
      return spot(x, y, `${m ? 'is-go' : ''} ${hot ? 'is-hot' : ''} ${t.last && t.last[0]! < 3 && t.last[0]! > 0 && t.last[1] === i ? 'is-last' : ''}`, `${k < 0 ? '모래땅' : `${tr(GOODS[k]!)} ${s.num[i]}`}${o >= 0 ? `, ${o === me ? '내' : '상대'} ${s.lv[i] === 2 ? '마을' : '천막'}` : ''}${m ? (m[0] === 1 ? ', 천막 세우기' : ', 마을로 키우기') : ''}`, m ? () => t.go(m) : null,
        tile(k < 0 ? 't-sand' : `t-g${k}`), ...(k >= 0 ? [svg('g', { transform: 'translate(0 -8) scale(.62)' }, art(GOOD_ART[k]!, k === 2 ? 'bg-line' : 'bg-ink'))] : []),
        ...(o >= 0 ? [svg('g', { transform: 'translate(-6 5) scale(.62)', class: `bg-home ${o === me ? 'is-me' : 'is-foe'}` }, svg('circle', { r: 14 }), art(s.lv[i] === 2 ? TOWN : TENT, 'bg-home__i'))] : []),
        ...(k >= 0 ? [text(s.num[i]!, o >= 0 ? 9 : 0, 13, 'bg-roll')] : []));
    });
    const goods = row('bg-goods', '내 자원', ...GOODS.map((n, k) => {
      const swap = give >= 0 && give !== k, ok = swap || legal.some((m) => m[0] === 3 && m[1] === k);
      const b = h('button', { type: 'button', class: 'bg-shop', disabled: !ok, 'aria-pressed': String(give === k), 'aria-label': `${tr(n)} ${r[k]}` }, goodArt(k), h('b', {}, swap ? `${n} 받기` : n), h('small', { class: 'num' }, `${r[k]}개`));
      b.addEventListener('click', () => { if (swap) { const m = [3, give, k]; give = -1; t.go(m); } else { give = give === k ? -1 : k; t.redraw(); } }); return b;
    }));
    const end = btn('차례 마치기', 'btn btn--ghost', () => { give = -1; t.go([0]); }); end.disabled = !t.mine || first;
    const build = legal.some((m) => m[0] === 1), grow = legal.some((m) => m[0] === 2);
    return [hexBoard(ISLE, '섬 지도', cells), goods, h('p', { class: 'bg-tip' }, !t.mine ? '상대가 움직이는 중이에요' : first ? '천막을 세울 땅을 누르세요. 나란히 붙여 세울 수는 없어요' : give >= 0 ? `${GOODS[give]} 3개를 무엇으로 바꿀까요?` : build && grow ? '표시된 땅에 천막을 세우거나 내 천막을 키워요' : build ? '표시된 땅에 천막을 세울 수 있어요' : grow ? '내 천막을 눌러 마을로 키워요' : legal.some((m) => m[0] === 3) ? '3개 모인 자원을 누르면 바꿀 수 있어요' : '지을 것이 없으면 차례를 마치세요'),
      h('p', { class: 'bg-foe num' }, `상대 자원 ${f.reduce((a, b) => a + b, 0)}개`, ', ', `이어진 땅 ${band(s, me)} : ${band(s, (1 - me) as Side)}`, h('br'), `천막 값: ${COST[0]!.map((v, i) => (v ? `${tr(GOODS[i]!)} ${v}` : '')).filter(Boolean).join(', ')}`, ' / ', `마을 값: ${COST[1]!.map((v, i) => (v ? `${tr(GOODS[i]!)} ${v}` : '')).filter(Boolean).join(', ')}`), row('bg-acts', '할 일', end)];
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const SKINS: Record<string, Skin<any>> = { bgland: landSkin, bgmarket: marketSkin, bgwar: warSkin, bgshadow: shadowSkin, bgisle: isleSkin };
export const SKIN_IDS = Object.keys(SKINS);

/* ── 판 진행 ── */
interface Save { seed: number; me: Side; level: Level; log: Move[]; sid: string }
const KEY = (id: string) => `kkb-bg-${id}`;
export function readSave(text: string | null): Save | null {
  try {
    const v = JSON.parse(text ?? '') as Save, ok = Number.isInteger(v.seed) && (v.me === 0 || v.me === 1) && [0, 1, 2].includes(v.level) && typeof v.sid === 'string' && Array.isArray(v.log) && v.log.length < 600 && v.log.every((m) => Array.isArray(m) && m.length < 4 && m.every(Number.isInteger));
    return ok ? v : null;
  } catch { return null; }
}
const load = (id: string) => { try { return readSave(localStorage.getItem(KEY(id))); } catch { return null; } };
const store = (id: string, v: Save | null) => { try { if (v) localStorage.setItem(KEY(id), JSON.stringify(v)); else localStorage.removeItem(KEY(id)); } catch { /* 저장하지 못해도 판은 이어진다 */ } };

export function openBoard(id: string, c: GameCtx) {
  const k = SKINS[id]!, r = k.rules as Rules<Base>; let gone = false; c.onDispose(() => { gone = true; });
  let level: Level = 1, me: Side = 0;
  const how = () => h('ul', { class: 'bg-how' }, ...k.how.map((t) => h('li', {}, t)));
  const choose = <T extends number>(label: string, names: string[], now: T, on: (v: T) => void) => {
    const box = row('lx-tabs bg-pick', label, ...names.map((n, i) => { const b = h('button', { type: 'button', 'aria-pressed': String(i === now) }, n); b.addEventListener('click', () => { [...box.children].forEach((x, j) => x.setAttribute('aria-pressed', String(i === j))); c.sfx('tap'); on(i as T); }); return b; })); return h('div', { class: 'bg-set' }, h('h3', {}, label), box);
  };
  const intro = () => {
    const old = load(id), kept = old && replay(r, old.seed, old.log), can = kept && kept.win === -1 && old.log.length > 0;
    const start = btn(can ? '새 판 시작' : '시작', can ? 'btn btn--ghost btn--block' : 'btn btn--block btn--lg', async () => {
      start.disabled = true; const g = await startPlay(id); if (gone) return;
      table({ ...g, me, level, log: [] });
    });
    c.stage.replaceChildren(h('div', { class: 'bg-intro' }, h('h3', {}, '이렇게 해요'), how(),
      ...(k.sides ? [choose<Side>('내 편', k.sides, me, (v) => { me = v; })] : []), choose<Level>('컴퓨터 실력', ['쉬움', '중간', '어려움'], level, (v) => { level = v; }),
      ...(can ? [btn('두던 판 이어 하기', 'btn btn--block btn--lg', () => table(old))] : []), start));
  };
  const table = (g: Save) => {
    pickShop = unit = dest = give = -1; hush = false;
    let s = replay(r, g.seed, g.log)!, last: Move | null = g.log.at(-1) ?? null, busy = false, over = false;
    const bar = h('div', { class: `bg-bar${k.sides ? ' is-role' : ''}` }), board = h('div', { class: 'bg-table' }), say = h('p', { class: 'gx-msg bg-say', 'aria-live': 'polite' });
    const help = h('details', { class: 'bg-help' }, h('summary', {}, '방법 보기'), how());
    const paint = () => {
      const [a, b, mid] = k.bar(s, g.me), mine = s.turn === g.me && !busy && !over, kept = document.activeElement instanceof HTMLElement || document.activeElement instanceof SVGElement ? document.activeElement.getAttribute('aria-label') : null, inside = board.contains(document.activeElement);
      bar.replaceChildren(h('span', { class: `bg-who is-me${s.turn === g.me ? ' is-on' : ''}` }, h('small', {}, '나'), h('b', { class: 'num' }, a)), h('span', { class: 'bg-mid num' }, mid), h('span', { class: `bg-who is-foe${s.turn !== g.me ? ' is-on' : ''}` }, h('small', {}, '컴퓨터'), h('b', { class: 'num' }, b)));
      board.replaceChildren(...(k.draw({ s, me: g.me, mine, last, go, redraw: () => { c.sfx('tap'); paint(); } }).filter(Boolean) as Node[]));
      if (inside && kept) [...board.querySelectorAll<HTMLElement | SVGElement>('button,[role=button]')].find((e) => e.getAttribute('aria-label') === kept)?.focus();
    };
    const put = (m: Move) => {
      const by = s.turn, was = s, t = play(r, s, m); if (!t) { c.sfx('wrong'); return false; }
      s = t; last = m; g.log.push(m); store(id, g);
      if (by !== g.me) say.textContent = tr(k.tell(was, m, by)); else say.textContent = '';
      c.sfx(by === g.me ? 'wood' : 'flip');
      if (s.win !== -1) { over = true; store(id, null); finish(); }
      return true;
    };
    const finish = () => {
      const win = s.win === 2 ? null : s.win === g.me, key = `kkb-gx-w-${id}`, [n] = win === null ? [0] : updateGameRecord(() => localStorage.getItem(key), (v) => localStorage.setItem(key, v), win);
      say.textContent = tr(win === null ? '비겼어요' : win ? '이겼어요!' : '이번에는 졌어요'); c.sfx(win ? 'win' : win === null ? 'tap' : 'lose');
      const p = r.score(s), line = k.sides ? (s.win === 0 ? '탐정이 그림자를 잡았어요' : '그림자가 끝까지 달아났어요') : `${p[g.me]} : ${p[1 - g.me]}`;
      later(c, () => { if (!gone) c.end(n, `${tr(win === null ? '비겼어요' : win ? '이겼어요!' : '이번에는 졌어요')}\n${tr(line)}`, true); }, 1400);
      void finishPlay(id, g.sid, g.log).catch(() => {}); // 포인트를 못 받아도 결과는 보인다
    };
    const go = (m: Move) => { if (busy || over || s.turn !== g.me) return; if (put(m)) { paint(); void foe(); } };
    const foe = async () => {
      if (over || s.turn === g.me) return;
      busy = true; say.textContent = tr('컴퓨터가 생각 중…'); paint();
      while (!over && s.turn !== g.me) { const [m] = await Promise.all([think(r, s, g.level, () => !gone), sleep(prefersReducedMotion() ? 250 : 550, c)]); if (gone || !m) return; put(m); busy = !over && s.turn !== g.me; paint(); }
    };
    c.stage.replaceChildren(bar, say, board, help); paint(); void foe();
  };
  intro();
}
