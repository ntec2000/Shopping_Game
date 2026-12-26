/**
 * 카드 대전 화면: 준비(나라·난이도·규칙·덱) → 5×5 판에서 한 판. 규칙은 engine.ts, 카드는 cards.json.
 * 서버 스위치 cardduel이 켜져 있으면 씨앗을 서버에서 받고, 끝나면 내가 둔 수만 보내 서버가 판을 다시 돌려 확인한다.
 * 그림: OpenDuelyst(CC0 1.0). 카드는 처음부터 모두 쓸 수 있고, 사거나 무작위로 뽑는 것은 없다.
 */
import './duel.css';
import { fmtNum, h, toast, tr } from '../../ui/dom.ts';
import { lucide } from '../../ui/lucide.ts';
import { later, btn, note, sleep, type GameCtx } from '../kit.ts';
import ART from './art.json' with { type: 'json' };
import { CARD, DATA, at, deckOk, general, isGen, moves, play, spots, start, targets, think, unit, type CardDef, type Move, type State, type Unit } from './engine.ts';
import { KIND, cardText } from './text.ts';

type Kind = 1 | 2 | 3;
interface Setup { kind: Kind; foe: 0 | Kind; level: 0 | 1 | 2; rule: string; decks: Record<string, string[]> }
const SAVE = 'kkb-duel', KINDS: Kind[] = [1, 2, 3], LEVEL = ['쉬움', '중간', '어려움'];
const RULE: Record<string, [string, string]> = { basic: ['기본', '대장 체력 25, 마나 2부터'], fast: ['빠른 판', '대장 체력 15, 마나 4부터'], long: ['긴 판', '대장 체력 35, 마나 10까지'] };
const KIND_NOTE = ['', '지키고 회복해요', '빠르게 파고들어요', '얼리고 버텨요'];

/** 저장한 준비 값. 없거나 규칙에 맞지 않는 것은 처음 값으로 */
export function readSetup(text: string | null): Setup {
  const s: Setup = { kind: 1, foe: 0, level: 0, rule: 'basic', decks: {} };
  try {
    const v = JSON.parse(text ?? '{}') as Partial<Setup>;
    if (KINDS.includes(v.kind!)) s.kind = v.kind!;
    if (v.foe === 0 || KINDS.includes(v.foe as Kind)) s.foe = v.foe!;
    if ([0, 1, 2].includes(v.level!)) s.level = v.level!;
    if (typeof v.rule === 'string' && Object.hasOwn(RULE, v.rule)) s.rule = v.rule;
    for (const k of KINDS) { const d = v.decks?.[k]; if (Array.isArray(d) && deckOk(k, d)) s.decks[k] = d; }
  } catch { /* 처음 값 */ }
  return s;
}
const save = (s: Setup) => { try { localStorage.setItem(SAVE, JSON.stringify(s)); } catch { /* 저장하지 못해도 판은 한다 */ } };

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const pct = (n: number) => `${n * 100}%`;
/** 움직이는 카드 그림. 한 칸을 도트 72개로 보고 크기를 맞추고, 발 자리를 칸 아래 가운데에 둔다 */
function sprite(art: string, flip = false) {
  const [w, hgt, idle, hit, fx, fy] = (ART as unknown as Record<string, number[]>)[art] as [number, number, number, number, number, number];
  const cols = Math.max(idle, hit), el = h('span', { class: `cd-sp${flip ? ' is-flip' : ''}`, 'aria-hidden': 'true' }), S = 72, st = el.style;
  st.width = pct(w / S); st.aspectRatio = `${w} / ${hgt}`; st.left = pct(.5 - (flip ? w - fx : fx) / S); st.bottom = pct(.14 - (hgt - fy) / S);
  st.backgroundImage = `url(./duel/${art}.webp)`; st.backgroundSize = `${cols * 100}% 200%`;
  const run = (row: number, n: number, ms: number, loop: boolean) => {
    const y = row ? '100%' : '0%'; return el.animate([{ backgroundPosition: `0% ${y}` }, { backgroundPosition: `${(n / (cols - 1)) * 100}% ${y}` }], { duration: ms, iterations: loop ? Infinity : 1, easing: `steps(${n})` });
  };
  if (!calm()) run(0, idle, 900, true);
  return { el, attack: () => { if (!calm()) run(1, hit, 520, false); } };
}
/** 카드 그림: 부하는 멈춘 첫 장면, 마법은 아이콘 */
function face(c: CardDef) {
  if (c.t === 's') return h('span', { class: 'cd-face is-spell', 'aria-hidden': 'true' }, h('img', { src: `./duel/${c.art}.webp`, alt: '', draggable: 'false' }));
  const [w, hgt, idle, hit] = (ART as unknown as Record<string, number[]>)[c.art] as [number, number, number, number];
  const p = h('span', { class: 'cd-pic' }), k = Math.max(w, hgt); p.style.width = pct(w / k * 1.4); p.style.aspectRatio = `${w} / ${hgt}`;
  p.style.backgroundImage = `url(./duel/${c.art}.webp)`; p.style.backgroundSize = `${Math.max(idle, hit) * 100}% 200%`;
  return h('span', { class: 'cd-face', 'aria-hidden': 'true' }, p);
}
const stats = (c: CardDef) => (c.t === 'u' ? tr(`공격 ${c.a} · 체력 ${c.h}`) : tr('마법'));

export function run(c: GameCtx, wins: (win: boolean | null) => number) {
  let me = readSetup((() => { try { return localStorage.getItem(SAVE); } catch { return null; } })()), gone = false;
  c.onDispose(() => { gone = true; });
  c.stage.classList.add('cd-stage');

  /* ── 준비 ── */
  function pick<T>(label: string, list: [T, string][], now: T, on: (v: T) => void) {
    return h('div', { class: 'cd-opt' }, h('b', {}, label), h('div', { class: 'cd-chips', role: 'group', 'aria-label': label }, ...list.map(([v, name]) => {
      const b = btn(name, 'cd-chip', () => { c.sfx('tap'); on(v); }); b.setAttribute('aria-pressed', String(v === now)); return b;
    })));
  }
  const set = (v: Partial<Setup>) => { me = { ...me, ...v }; save(me); ready(); };
  function ready() {
    const go = btn('대전 시작', 'btn btn--block btn--lg', () => { go.disabled = true; void battle(); });
    c.stage.replaceChildren(
      h('div', { class: 'cd-kinds', role: 'group', 'aria-label': '내 나라' }, ...KINDS.map((k) => {
        const b = h('button', { type: 'button', class: 'cd-kind', 'aria-pressed': String(k === me.kind) }, h('span', { class: 'cd-kind__art' }, sprite(CARD.get(`g${k}`)!.art).el), h('b', {}, KIND[k]), h('small', {}, KIND_NOTE[k]));
        b.addEventListener('click', () => { c.sfx('tap'); set({ kind: k }); }); return b;
      })),
      pick('상대', [[0, '아무나'], ...KINDS.map((k): [number, string] => [k, KIND[k]])], me.foe, (foe) => set({ foe: foe as 0 | Kind })),
      pick('난이도', LEVEL.map((n, i) => [i, n] as [0 | 1 | 2, string]), me.level, (level) => set({ level })),
      pick('규칙', Object.entries(RULE).map(([k, [n]]) => [k, n]), me.rule, (rule) => set({ rule })),
      note(RULE[me.rule]![1]), go,
      btn(me.decks[me.kind] ? '내 덱 고치기 (내가 짠 덱)' : '내 덱 고치기 (기본 덱)', 'btn btn--line btn--block', () => { c.sfx('tap'); deckEdit(); }),
      h('details', { class: 'cd-how' }, h('summary', {}, '어떻게 하나요?'), h('ol', {},
        h('li', {}, '상대 대장의 체력을 0으로 만들면 이겨요.'), h('li', {}, '손에 든 카드를 누르고 밝아진 칸을 누르면 카드를 내요. 카드 왼쪽 위 숫자만큼 마나를 써요.'),
        h('li', {}, '판 위의 내 카드를 누르고 밝은 점을 누르면 움직이고, 테두리가 생긴 상대를 누르면 공격해요.'), h('li', {}, '낸 카드는 다음 차례부터 움직여요. 한 차례에 한 번 손의 카드를 바꿀 수 있어요.'), h('li', {}, '할 일을 마쳤으면 차례 끝내기를 눌러요.'))));
  }

  /* ── 덱 짜기 ── */
  function deckEdit() {
    const base = DATA.decks[me.kind]!, n = new Map<string, number>(); for (const id of me.decks[me.kind] ?? base) n.set(id, (n.get(id) ?? 0) + 1);
    const total = () => [...n.values()].reduce((a, b) => a + b, 0), num = h('b', { class: 'num', 'aria-live': 'polite' });
    const keep = btn('이 덱으로 하기', 'btn', () => {
      const d = [...n].flatMap(([id, k]) => Array<string>(k).fill(id)); if (!deckOk(me.kind, d)) return;
      const same = [...d].sort().join() === [...base].sort().join(), decks = { ...me.decks }; if (same) delete decks[me.kind]; else decks[me.kind] = d; c.sfx('correct'); set({ decks });
    });
    const list = h('ul', { class: 'cd-list' }), cards = DATA.cards.filter((x) => !'gt'.includes(x.id[0]!) && (x.k === me.kind || x.k === 0)).sort((a, b) => b.k - a.k || a.c - b.c);
    const rows = cards.map((x) => {
      const k = h('b', { class: 'num' }), less = h('button', { type: 'button', 'aria-label': `${tr(x.n)} ${tr('빼기')}` }, lucide('minus')), more = h('button', { type: 'button', 'aria-label': `${tr(x.n)} ${tr('더하기')}` }, lucide('plus'));
      const by = (d: number) => { n.set(x.id, (n.get(x.id) ?? 0) + d); c.sfx('tap'); paint(); }; less.addEventListener('click', () => by(-1)); more.addEventListener('click', () => by(1));
      list.append(h('li', {}, h('span', { class: 'cd-list__art' }, face(x), h('i', { class: 'cd-cost num' }, x.c)), h('div', {}, h('b', {}, x.n), h('small', {}, stats(x)), h('small', {}, cardText(x))), h('span', { class: 'cd-step' }, less, k, more)));
      return () => { const v = n.get(x.id) ?? 0; k.textContent = String(v); less.disabled = !v; more.disabled = v >= DATA.copies || total() >= DATA.deck; };
    });
    const paint = () => { rows.forEach((f) => f()); num.textContent = `${total()} / ${DATA.deck}`; keep.disabled = total() !== DATA.deck; };
    c.stage.replaceChildren(h('div', { class: 'cd-deckbar' }, h('span', {}, h('small', {}, KIND[me.kind]), num), btn('기본 덱', 'btn btn--line', () => { n.clear(); for (const id of base) n.set(id, (n.get(id) ?? 0) + 1); c.sfx('tap'); paint(); }), keep),
      note('같은 카드는 두 장까지, 모두 20장이에요.'), list, btn('고치지 않고 돌아가기', 'btn btn--line btn--block', ready));
    paint(); c.stage.scrollIntoView({ block: 'start' });
  }

  /* ── 한 판 ── */
  async function battle() {
    const others = KINDS.filter((k) => k !== me.kind), foe = me.foe || others[Math.floor(Math.random() * 2)]!, // 아무나: 헷갈리지 않게 다른 나라만
       deck = me.decks[me.kind] ?? DATA.decks[me.kind]!, { kind, level, rule } = me;
    let seed = 1 + Math.floor(Math.random() * 2147483645), judged = false;
    const [{ api }, { featureOn, loadFeatures }] = await Promise.all([import('../../api/index.ts'), import('../../ui/features.ts')]); await loadFeatures();
    if (featureOn('activity') && featureOn('cardduel')) { judged = true; try { seed = (await api.raw<{ seed: number }>('POST', '/v1/activity/duel-start', {})).seed; } catch { judged = false; toast('연결이 되지 않아 이번 판은 포인트 없이 해요'); } }
    const serverOn = featureOn('activity') && featureOn('cardduel');
    if (gone) return;
    const s: State = start(seed, [kind, foe], [deck, DATA.decks[foe]!], rule), log: Move[] = [];
    let sel: { hand: number } | { unit: number } | null = null, info: { c: CardDef; u?: Unit } | null = null, busy = true;

    const cells = Array.from({ length: 25 }, (_, i) => { const b = h('button', { type: 'button', class: 'cd-cell' }); b.addEventListener('click', () => tap(i % 5, Math.floor(i / 5))); return b; });
    const layer = h('div', { class: 'cd-units', 'aria-hidden': 'true' }), board = h('div', { class: 'cd-board' }, h('div', { class: 'cd-cells' }, ...cells), layer);
    const bar = (o: number) => { const hp = h('b', { class: 'num' }), fill = h('i'), sub = h('small', { class: 'num' }); return { el: h('div', { class: `cd-bar${o ? ' is-foe' : ''}` }, h('span', { class: 'cd-bar__n' }, o ? `${tr('상대')} · ${tr(KIND[foe]!)}` : `${tr('나')} · ${tr(KIND[kind]!)}`), sub, h('span', { class: 'cd-hp' }, fill, hp)), hp, fill, sub }; };
    const top = bar(1), low = bar(0), say = h('small', { class: 'cd-say', 'aria-live': 'polite' }), hand = h('div', { class: 'cd-hand', role: 'group', 'aria-label': '내 손의 카드' }), panel = h('div', { class: 'cd-info', 'aria-live': 'polite' });
    const num = h('b', { class: 'num' }), mana = h('span', { class: 'cd-mana' }, say, num), endBtn = btn('차례 끝내기', 'btn', () => { if (!busy) void act(['e']); });
    c.stage.replaceChildren(h('div', { class: 'cd-table' }, top.el, board, low.el, hand), h('div', { class: 'cd-foot' }, mana, endBtn), panel);

    /* 판 위 그림은 카드마다 하나씩 두고 자리와 숫자만 바꾼다 */
    const on = new Map<number, { el: HTMLElement; body: HTMLElement; sp: ReturnType<typeof sprite>; a: HTMLElement; hp: HTMLElement; last: number }>();
    const pop = (el: HTMLElement, text: string, good: boolean) => { const f = h('i', { class: `cd-pop num${good ? ' is-good' : ''}` }, text); el.append(f); later(c, () => f.remove(), 900); };
    function sync() {
      for (const [i, v] of on) if (!unit(s, i)) { on.delete(i); if (v.last > 0) pop(v.el, `-${v.last}`, false); v.el.classList.add('is-dead'); later(c, () => v.el.remove(), 450); }
      for (const u of s.u) {
        let v = on.get(u.i);
        if (!v) {
          const sp = sprite(CARD.get(u.c)!.art, u.o === 1), a = h('i', { class: 'cd-a num' }), hp = h('i', { class: 'cd-h num' }), body = h('span', { class: 'cd-body' }, sp.el);
          v = { el: h('div', { class: `cd-unit${u.o ? ' is-foe' : ''}` }, h('span', { class: 'cd-ring' }), body, a, hp), body, sp, a, hp, last: u.h }; on.set(u.i, v); layer.append(v.el);
        }
        v.el.style.transform = `translate(${u.x * 100}%, ${u.y * 100}%)`; v.el.style.zIndex = String(u.y + 1);
        if (u.h !== v.last) { pop(v.el, u.h > v.last ? `+${u.h - v.last}` : `-${v.last - u.h}`, u.h > v.last); v.last = u.h; }
        v.a.textContent = String(u.a); v.hp.textContent = String(u.h);
        v.el.classList.toggle('is-stun', u.st); v.el.classList.toggle('is-shield', u.w.includes('shield')); v.el.classList.toggle('is-guard', u.w.includes('guard'));
        v.el.classList.toggle('is-ready', !busy && u.o === 0 && s.p === 0 && (moves(s, u).length > 0 || targets(s, u).length > 0));
      }
    }
    function paint() {
      sync();
      for (const [o, b] of [[1, top], [0, low]] as const) {
        const g = general(s, o), v = Math.max(0, g?.h ?? 0); b.hp.textContent = String(v); b.fill.style.transform = `scaleX(${Math.min(1, v / s.rule.hp)})`;
        b.sub.textContent = tr(`손 ${s.hand[o]!.length} · 덱 ${s.deck[o]!.length}`);
      }
      const mine = s.p === 0 && s.win === -1, full = mine ? Math.min(s.rule.cap, s.rule.mana + Math.floor((s.t - 1) / 2)) : 0;
      num.textContent = mine ? tr(`마나 ${s.mana} / ${full}`) : ''; endBtn.disabled = !mine || busy;
      const sp = sel && 'hand' in sel ? spots(s, sel.hand) : [], su = sel && 'unit' in sel ? unit(s, sel.unit) : undefined, mv = su ? moves(s, su) : [], tg = su ? targets(s, su) : [];
      const spell = sel && 'hand' in sel && CARD.get(s.hand[0]![sel.hand]!)?.t === 's';
      cells.forEach((b, i) => {
        const x = i % 5, y = Math.floor(i / 5), u = at(s, x, y), put = sp.some(([a, d]) => a === x && d === y), go = mv.some(([a, d]) => a === x && d === y), hit = !!u && tg.includes(u);
        b.className = `cd-cell${put ? (spell ? ' is-aim' : ' is-put') : ''}${go ? ' is-go' : ''}${hit ? ' is-hit' : ''}${su && u === su ? ' is-sel' : ''}`;
        const what = u ? `${tr(u.o ? '상대' : '나')} ${tr(CARD.get(u.c)!.n)}, ${tr(`공격 ${u.a} · 체력 ${u.h}`)}` : tr('빈칸');
        b.setAttribute('aria-label', `${tr(`${y + 1}줄 ${x + 1}칸`)}, ${what}${put ? `, ${tr('여기에 쓰기')}` : go ? `, ${tr('움직이기')}` : hit ? `, ${tr('공격하기')}` : ''}`);
      });
      hand.replaceChildren(...s.hand[0]!.map((id, i) => {
        const k = CARD.get(id)!, can = mine && !busy && spots(s, i).length > 0, b = h('button', { type: 'button', class: `cd-card${can ? '' : ' is-off'}`, 'aria-pressed': String(!!sel && 'hand' in sel && sel.hand === i), 'aria-label': `${tr(k.n)}, ${tr(`마나 ${k.c}`)}, ${stats(k)}` },
          face(k), h('i', { class: 'cd-cost num' }, k.c), k.t === 'u' ? h('span', { class: 'cd-card__s num' }, h('i', {}, k.a), h('i', {}, k.h)) : h('span', { class: 'cd-card__s' }, h('i', {}, '마법')));
        b.addEventListener('click', () => { if (gone) return; c.sfx('tap'); info = { c: k }; sel = busy || (sel && 'hand' in sel && sel.hand === i) ? null : { hand: i }; paint(); }); return b;
      }));
      paintInfo();
    }
    function paintInfo() {
      if (!info) { panel.replaceChildren(h('p', { class: 'muted' }, '카드나 판 위의 말을 누르면 설명이 나와요.')); return; }
      const { c: k, u } = info, i = sel && 'hand' in sel ? sel.hand : -1, quick = i >= 0 && k.t === 's' && !k.tg && spots(s, i)[0];
      const state = u ? [...(u.st ? [tr('다음 차례 쉬는 중')] : []), ...u.w.filter((w) => !k.w?.includes(w)).map((w) => cardText({ ...k, w: [w], in: undefined, out: undefined, fx: undefined }))] : [];
      panel.replaceChildren(h('div', { class: 'cd-info__t' }, h('b', {}, k.n), h('small', { class: 'num' }, u ? tr(`공격 ${u.a} · 체력 ${u.h}/${u.m}`) : `${tr(`마나 ${k.c}`)} · ${stats(k)}`)), h('p', {}, [isGen(u ?? { c: k.id } as Unit) ? tr('이 말이 쓰러지면 져요') : cardText(k), ...state].join('. ')),
        ...(i >= 0 && !busy ? [h('div', { class: 'cd-info__b' }, quick ? btn('지금 쓰기', 'btn', () => void act(['p', i, quick[0], quick[1]])) : null, s.swap || !s.deck[0]!.length ? null : btn('다른 카드로 바꾸기', 'btn btn--line', () => void act(['r', i])))] : []));
    }
    function tap(x: number, y: number) {
      if (gone) return;
      const u = at(s, x, y);
      if (!busy && sel) {
        if ('hand' in sel && spots(s, sel.hand).some(([a, b]) => a === x && b === y)) return void act(['p', sel.hand, x, y]);
        const su = 'unit' in sel ? unit(s, sel.unit) : undefined;
        if (su && u && targets(s, su).includes(u)) return void act(['a', su.i, u.i]);
        if (su && moves(s, su).some(([a, b]) => a === x && b === y)) return void act(['m', su.i, x, y], su.i);
      }
      sel = u && !busy && u.o === 0 && !(sel && 'unit' in sel && sel.unit === u.i) ? { unit: u.i } : null; info = u ? { c: CARD.get(u.c)!, u } : null; if (u) c.sfx('tap'); paint();
    }
    /** 때리는 쪽이 맞는 쪽으로 몸을 던진다 */
    async function strike(mv: Move) {
      const a = mv[0] === 'a' && unit(s, mv[1]), b = mv[0] === 'a' && unit(s, mv[2]); if (!a || !b) return;
      const v = on.get(a.i)!; v.sp.attack(); c.sfx('hit'); if (calm()) return;
      const far = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) > 1, k = far ? 12 : 45;
      v.body.animate([{ transform: 'none' }, { transform: `translate(${Math.sign(b.x - a.x) * k}%, ${Math.sign(b.y - a.y) * k}%)`, offset: .5 }, { transform: 'none' }], { duration: 420, easing: 'ease-in-out' }); await sleep(230, c);
    }
    async function doMove(mv: Move) { await strike(mv); if (gone) return; play(s, mv); if (mv[0] === 'p' || mv[0] === 'r') c.sfx('flip'); else if (mv[0] === 'm') c.sfx('tap'); }
    /** 내 수를 두고, 차례가 넘어가면 컴퓨터가 이어서 둔다 */
    async function act(mv: Move, keep?: number) {
      if (busy || gone) return;
      busy = true; log.push(mv); sel = null; info = null; await doMove(mv); if (gone) return;
      const u = keep === undefined ? undefined : unit(s, keep); if (u && targets(s, u).length) { sel = { unit: u.i }; info = { c: CARD.get(u.c)!, u }; } // 움직인 뒤 바로 공격할 수 있게
      await foeTurn();
    }
    async function foeTurn() {
      if (s.p === 1 && s.win === -1) { say.textContent = tr('상대가 두는 중…'); paint(); await sleep(500, c); }
      while (s.p === 1 && s.win === -1 && !gone) {
        const mv = think(s, level), k = mv[0] === 'p' ? CARD.get(s.hand[1]![mv[1]]!)! : null; if (k) { say.textContent = `${tr('상대가 낸 카드')}: ${tr(k.n)}`; info = { c: k }; }
        await doMove(mv); if (gone) return; paint(); if (mv[0] !== 'e') await sleep(calm() ? 500 : 750, c);
      }
      if (gone) return;
      if (s.win !== -1) return void over();
      busy = false; say.textContent = tr(`내 차례 · ${Math.ceil(s.t / 2)}번째`); paint();
    }
    async function over() {
      busy = true; sel = null; paint(); const win = s.win === 2 ? null : s.win === 0; c.sfx(win ? 'win' : win === null ? 'tap' : 'lose');
      say.textContent = tr(win ? '이겼어요!' : win === null ? '비겼어요' : '졌어요');
      if (judged) void api.raw<{ credited: number; balance: number }>('POST', '/v1/activity/duel-finish', { kind, foe, level, rule, deck, moves: log })
        .then(async (r) => { if (r.credited > 0) { toast(`활동 포인트 ${fmtNum(r.credited)}P`); void (await import('../../ui/shell.ts')).refreshPoints(r.balance); } }).catch(() => {}); // 포인트를 못 받아도 결과는 보인다
      await sleep(1100, c); if (!gone) c.end(wins(win), say.textContent, serverOn);
    }
    paint(); await sleep(300, c); if (gone) return;
    toast(s.p === 0 ? '내가 먼저 해요' : '상대가 먼저 해요'); c.stage.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); await foeTurn();
  }
  ready();
}
