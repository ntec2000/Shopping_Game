/**
 * 카지노식 게임 10종 — 재미로만. 놀이용 '재미 칩'만 쓰고 포인트·현금·경품과 연결하지 않는다.
 * 룰렛·슬롯·블랙잭·바카라·비디오 포커·하이로우·주사위 대소·키노·플링코·선물 상자.
 */
import { APP_FONT } from '../ui/font.ts';
import { h, tr } from '../ui/dom.ts';
import { dieEl, setDie } from './cards-art.ts';
import { betBar, btn, canvas, cardEl, deck, loop, note, rand, shuffle, sleep, FUN_NOTE, type Card, type GameCtx, type GameDef } from './kit.ts';

const msg = () => h('p', { class: 'gx-msg', 'aria-live': 'polite' }, '칩을 고르고 시작하세요');
const G = (id: string, name: string, desc: string, art: string, run: (c: GameCtx) => void): GameDef => ({ id, cat: 'casino', name, desc, art, unit: '칩', better: 'high', run });

/* 1. 룰렛 */
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const roulette = G('roulette', '룰렛', '빨강·검정·홀짝·숫자에 걸어요', 'casino', (c) => {
  const bar = betBar(c), m = msg(), { cv, g } = canvas(300, 300, '룰렛 바퀴');
  let ang = 0, spinning = false, pick: string = 'red';
  const draw = (ball?: number) => {
    g.clearRect(0, 0, 300, 300); const cx = 150, cy = 150, R = 140, n = WHEEL.length, a = (Math.PI * 2) / n;
    g.fillStyle = '#5a3a1a'; g.beginPath(); g.arc(cx, cy, R + 8, 0, 7); g.fill();
    WHEEL.forEach((v, i) => {
      g.fillStyle = v === 0 ? '#1f8f4a' : RED.has(v) ? '#c8322b' : '#161616';
      g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R, ang + i * a, ang + (i + 1) * a); g.fill();
      g.save(); g.translate(cx, cy); g.rotate(ang + (i + .5) * a); g.fillStyle = '#fff'; g.font = `700 11px ${APP_FONT}`; g.textAlign = 'center'; g.fillText(String(v), R - 14, 4); g.restore();
    });
    g.fillStyle = '#d8f34e'; g.beginPath(); g.arc(cx, cy, 46, 0, 7); g.fill(); g.fillStyle = '#101010'; g.font = `800 22px ${APP_FONT}`; g.textAlign = 'center'; g.fillText(ball === undefined ? '?' : String(ball), cx, cy + 8);
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx - 9, 2); g.lineTo(cx + 9, 2); g.lineTo(cx, 22); g.fill();
  };
  const opts: [string, string][] = [['red', '빨강 ×2'], ['black', '검정 ×2'], ['odd', '홀 ×2'], ['even', '짝 ×2'], ['low', '1~18 ×2'], ['high', '19~36 ×2'], ['zero', '0 ×36'], ['n7', '7 ×36']];
  const sel = h('div', { class: 'gx-opts' }, ...opts.map(([k, t]) => { const b = btn(t, 'gx-opt', () => { pick = k; sel.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }); b.setAttribute('aria-pressed', String(k === pick)); return b; }));
  const win = (v: number) => pick === 'red' ? RED.has(v) : pick === 'black' ? v > 0 && !RED.has(v) : pick === 'odd' ? v % 2 === 1 : pick === 'even' ? v > 0 && v % 2 === 0 : pick === 'low' ? v >= 1 && v <= 18 : pick === 'high' ? v >= 19 : pick === 'zero' ? v === 0 : v === 7;
  const go = btn('돌리기', 'btn btn--block btn--lg', () => {
    if (spinning) return; const b = bar.bet; if (!bar.take(b)) return;
    spinning = true; go.disabled = true; c.sfx('whoosh');
    const idx = rand(WHEEL.length), a = (Math.PI * 2) / WHEEL.length, target = -Math.PI / 2 - (idx + .5) * a + Math.PI * 2 * 6, from = ang % (Math.PI * 2);
    let t = 0, lastSeg = -1;
    loop(c, (dt) => {
      t += dt / 4; const k = Math.min(1, t), e = 1 - (1 - k) ** 4; ang = from + (target - from) * e;
      const seg = Math.floor(((ang % 6.283) + 6.283) / a); if (seg !== lastSeg) { lastSeg = seg; c.sfx('spin'); }
      draw(k >= 1 ? WHEEL[idx] : undefined);
      if (k >= 1) { const v = WHEEL[idx]!, w = win(v), pay = w ? b * (pick === 'zero' || pick === 'n7' ? 36 : 2) : 0;
        if (pay) bar.give(pay); m.textContent = tr(`${v} ${v === 0 ? '초록' : RED.has(v) ? '빨강' : '검정'} · ${w ? `${pay}칩 받았어요` : '아쉬워요'}`); c.sfx(w ? 'win' : 'lose'); spinning = false; go.disabled = false; return false; }
    });
  });
  draw(); c.stage.replaceChildren(bar.el, cv, sel, go, m, note(FUN_NOTE));
});

/* 2. 슬롯 잭팟 */
const SYM = ['🍒', '🍋', '🔔', '⭐', '💎', '7'];
const PAY = [5, 8, 12, 20, 40, 100];
const slot = G('slot', '잭팟 슬롯', '같은 상품 3개면 잭팟', 'casino', (c) => {
  const bar = betBar(c), m = msg();
  const reels = [0, 1, 2].map(() => h('div', { class: 'gx-reel' }, h('span', {}, '7')));
  // 릴 그림: 동네 매장 상품 사진 6개를 무작위로 (음식·상품). 사진을 못 받으면 기호로
  let syms: { img: string; name: string }[] = [];
  const show = (reel: HTMLElement, k: number) => { const it = syms[k];
    reel.firstElementChild!.replaceWith(it ? h('span', { class: 'gx-reel__p' }, h('img', { src: it.img.startsWith('data:') ? it.img : `./${it.img}`, alt: it.name, draggable: 'false' }), h('small', {}, it.name)) : h('span', {}, SYM[k]!)); };
  void import('../pages/play.ts').then((x) => x.loadStores()).then((cat) => {
    const all = shuffle(cat.stores.flatMap((st) => st.items.filter((i) => i.img).map((i) => ({ img: i.img!, name: i.name }))));
    if (all.length >= 6) { syms = all.slice(0, 6); reels.forEach((r, i) => show(r, i)); } }).catch(() => {});
  const machine = h('div', { class: 'gx-slot' }, h('div', { class: 'gx-slot__top' }, 'JACKPOT'), h('div', { class: 'gx-slot__win' }, ...reels), h('div', { class: 'gx-slot__lights', 'aria-hidden': 'true' }, ...Array.from({ length: 9 }, () => h('i', {}))));
  let busy = false;
  const go = btn('레버 당기기', 'btn btn--block btn--lg', async () => {
    if (busy) return; const b = bar.bet; if (!bar.take(b)) return; busy = true; go.disabled = true; machine.classList.add('is-spin');
    const res = [0, 1, 2].map(() => { const r = Math.random(); return r < .3 ? 0 : r < .52 ? 1 : r < .7 ? 2 : r < .85 ? 3 : r < .95 ? 4 : 5; });
    for (let i = 0; i < 3; i++) {
      const end = performance.now() + 700 + i * 450;
      while (performance.now() < end) { show(reels[i]!, rand(6)); c.sfx('spin'); await sleep(70, c); }
      show(reels[i]!, res[i]!); reels[i]!.classList.add('is-stop'); c.sfx('hit');
    }
    const same = res[0] === res[1] && res[1] === res[2], two = res[0] === res[1] || res[1] === res[2] || res[0] === res[2];
    const pay = same ? b * PAY[res[0]!]! : two ? b * 1.5 : 0;
    if (pay) bar.give(pay); m.textContent = tr(same ? `잭팟! ${syms[res[0]!]?.name ?? ''} ${pay}칩` : two ? `두 개 같아요 · ${pay}칩` : '다시 도전!'); c.sfx(same ? 'combo' : two ? 'coin' : 'lose');
    machine.classList.remove('is-spin'); reels.forEach((r) => r.classList.remove('is-stop')); busy = false; go.disabled = false;
  });
  c.stage.replaceChildren(bar.el, machine, h('p', { class: 'lx-fine' }, `3개: ${SYM.map((s, i) => `${s}×${PAY[i]}`).join(' ')} · 2개 ×1.5`), go, m, note(FUN_NOTE));
});

/* 3. 블랙잭 */
const bjVal = (hand: Card[]) => { let v = 0, a = 0; for (const x of hand) { v += x.r === 0 ? 11 : Math.min(10, x.r + 1); if (x.r === 0) a++; } while (v > 21 && a--) v -= 10; return v; };
const blackjack = G('blackjack', '블랙잭', '21에 가깝게, 넘으면 져요', 'cards', (c) => {
  const bar = betBar(c), m = msg(), dealerEl = h('div', { class: 'gx-hand' }), meEl = h('div', { class: 'gx-hand' });
  let d: Card[] = [], dh: Card[] = [], mh: Card[] = [], bet = 0, live = false;
  const paint = (show = false) => { dealerEl.replaceChildren(h('small', {}, `딜러 ${show ? bjVal(dh) : '?'}`), ...dh.map((x, i) => cardEl(i === 1 && !show ? null : x))); meEl.replaceChildren(h('small', {}, `나 ${bjVal(mh)}`), ...mh.map((x) => cardEl(x))); };
  const finish = (txt: string, mult: number) => { live = false; paint(true); if (mult) bar.give(bet * mult); m.textContent = tr(txt + (mult ? ` · ${Math.round(bet * mult)}칩` : '')); c.sfx(mult > 1 ? 'win' : mult === 1 ? 'tap' : 'lose'); ctl(); };
  const dealerPlay = async () => { if (!live) return; live = false; ctls.replaceChildren(); paint(true); while (bjVal(dh) < 17) { await sleep(450, c); dh.push(d.pop()!); c.sfx('deal'); paint(true); }
    const a = bjVal(mh), b = bjVal(dh); finish(b > 21 || a > b ? '이겼어요' : a === b ? '비겼어요' : '졌어요', b > 21 || a > b ? 2 : a === b ? 1 : 0); };
  const ctls = h('div', { class: 'lx-ctl' });
  const ctl = () => ctls.replaceChildren(...(live ? [btn('한 장 더', 'btn', () => { mh.push(d.pop()!); c.sfx('deal'); paint(); if (bjVal(mh) > 21) finish('21을 넘었어요', 0); }), btn('그만', 'btn btn--line', () => void dealerPlay()),
    btn('두 배', 'btn btn--ghost', () => { if (!bar.take(bet)) return; bet *= 2; mh.push(d.pop()!); c.sfx('deal'); paint(); if (bjVal(mh) > 21) finish('21을 넘었어요', 0); else void dealerPlay(); })]
    : [btn('카드 받기', 'btn btn--block', () => { bet = bar.bet; if (!bar.take(bet)) return; d = deck(); dh = [d.pop()!, d.pop()!]; mh = [d.pop()!, d.pop()!]; live = true; c.sfx('deal'); paint(); m.textContent = tr('한 장 더 받을까요?'); ctl();
      if (bjVal(mh) === 21) finish('블랙잭!', 2.5); }), h('span')]));
  paint(); ctl(); c.stage.replaceChildren(bar.el, h('div', { class: 'gx-felt' }, dealerEl, meEl), ctls, m, note(FUN_NOTE));
});

/* 4. 바카라 */
const bcVal = (hand: Card[]) => hand.reduce((a, x) => a + (x.r >= 9 ? 0 : x.r + 1), 0) % 10;
const baccarat = G('baccarat', '바카라', '플레이어·뱅커 중 9에 가까운 쪽', 'cards', (c) => {
  const bar = betBar(c), m = msg(), pEl = h('div', { class: 'gx-hand' }), bEl = h('div', { class: 'gx-hand' });
  let side: 'P' | 'B' | 'T' = 'P';
  const sel = h('div', { class: 'gx-opts' }, ...([['P', '플레이어 ×2'], ['B', '뱅커 ×1.95'], ['T', '타이 ×9']] as const).map(([k, t]) => { const b = btn(t, 'gx-opt', () => { side = k; sel.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }); b.setAttribute('aria-pressed', String(k === side)); return b; }));
  const go = btn('카드 돌리기', 'btn btn--block btn--lg', async () => {
    const b = bar.bet; if (!bar.take(b)) return; go.disabled = true;
    const d = deck(), p = [d.pop()!, d.pop()!], k = [d.pop()!, d.pop()!];
    const show = () => { pEl.replaceChildren(h('small', {}, `플레이어 ${bcVal(p)}`), ...p.map((x) => cardEl(x))); bEl.replaceChildren(h('small', {}, `뱅커 ${bcVal(k)}`), ...k.map((x) => cardEl(x))); c.sfx('deal'); };
    show(); await sleep(600, c);
    if (bcVal(p) < 8 && bcVal(k) < 8) {
      let p3: Card | null = null;
      if (bcVal(p) <= 5) { p3 = d.pop()!; p.push(p3); show(); await sleep(500, c); }
      const bv = bcVal(k), t = p3 ? (p3.r >= 9 ? 0 : p3.r + 1) : -1;
      const draw = !p3 ? bv <= 5 : bv <= 2 || (bv === 3 && t !== 8) || (bv === 4 && t >= 2 && t <= 7) || (bv === 5 && t >= 4 && t <= 7) || (bv === 6 && (t === 6 || t === 7));
      if (draw) { k.push(d.pop()!); show(); await sleep(500, c); }
    }
    const pv = bcVal(p), kv = bcVal(k), r = pv > kv ? 'P' : kv > pv ? 'B' : 'T';
    const pay = r === side ? b * (r === 'P' ? 2 : r === 'B' ? 1.95 : 9) : r === 'T' ? b : 0;
    if (pay) bar.give(pay); m.textContent = tr(`${{ P: '플레이어', B: '뱅커', T: '타이' }[r]} 승 · ${pay ? `${Math.round(pay)}칩` : '아쉬워요'}`); c.sfx(r === side ? 'win' : 'lose'); go.disabled = false;
  });
  c.stage.replaceChildren(bar.el, h('div', { class: 'gx-felt' }, pEl, bEl), sel, go, m, note(FUN_NOTE));
});

/* 5. 비디오 포커 (잭 이상 원 페어부터) */
export function pokerRank(hand: Card[]): [number, string] {
  const rs = hand.map((x) => (x.r === 0 ? 13 : x.r)).sort((a, b) => a - b), cnt = new Map<number, number>();
  rs.forEach((r) => cnt.set(r, (cnt.get(r) ?? 0) + 1));
  const c = [...cnt.values()].sort((a, b) => b - a), flush = hand.every((x) => x.s === hand[0]!.s);
  const uniq = [...new Set(rs)], straight = uniq.length === 5 && (rs[4]! - rs[0]! === 4 || rs.join() === '1,2,3,4,13');
  if (straight && flush) return rs[0] === 9 ? [800, '로열 플러시'] : [50, '스트레이트 플러시'];
  if (c[0] === 4) return [25, '포카드']; if (c[0] === 3 && c[1] === 2) return [9, '풀하우스'];
  if (flush) return [6, '플러시']; if (straight) return [4, '스트레이트']; if (c[0] === 3) return [3, '트리플'];
  if (c[0] === 2 && c[1] === 2) return [2, '투 페어'];
  if (c[0] === 2) { const pr = [...cnt].find(([, n]) => n === 2)![0]; if (pr >= 10 || pr === 13) return [1, '잭 이상 원 페어']; }
  return [0, '꽝'];
}
const vpoker = G('vpoker', '비디오 포커', '남길 카드를 골라 족보 만들기', 'cards', (c) => {
  const bar = betBar(c), m = msg(), row = h('div', { class: 'gx-hand gx-hand--5' });
  let d: Card[] = [], hand: Card[] = [], hold = [false, false, false, false, false], stage: 'bet' | 'draw' = 'bet', bet = 0;
  const paint = () => row.replaceChildren(...hand.map((x, i) => { const b = h('button', { type: 'button', class: `gx-hold${hold[i] ? ' is-on' : ''}`, 'aria-pressed': String(hold[i]) }, cardEl(x), h('small', {}, hold[i] ? '남김' : ''));
    b.addEventListener('click', () => { if (stage !== 'draw') return; hold[i] = !hold[i]; c.sfx('tap'); paint(); }); return b; }));
  const go = btn('카드 받기', 'btn btn--block btn--lg', () => {
    if (stage === 'bet') { bet = bar.bet; if (!bar.take(bet)) return; d = deck(); hand = Array.from({ length: 5 }, () => d.pop()!); hold = hold.map(() => false); stage = 'draw'; go.textContent = tr('바꾸기'); m.textContent = tr(`${pokerRank(hand)[1]} · 남길 카드를 누르세요`); c.sfx('deal'); paint(); return; }
    hand = hand.map((x, i) => (hold[i] ? x : d.pop()!)); const [mult, name] = pokerRank(hand); if (mult) bar.give(bet * mult);
    m.textContent = tr(`${name}${mult ? ` · ${bet * mult}칩` : ''}`); c.sfx(mult >= 6 ? 'combo' : mult ? 'win' : 'lose'); stage = 'bet'; go.textContent = tr('카드 받기'); hold = hold.map(() => false); paint();
  });
  c.stage.replaceChildren(bar.el, h('div', { class: 'gx-felt' }, row), h('p', { class: 'lx-fine' }, '로열 800 · 스트플 50 · 포카드 25 · 풀하우스 9 · 플러시 6 · 스트레이트 4 · 트리플 3 · 투페어 2 · J↑페어 1'), go, m, note(FUN_NOTE));
});

/* 6. 하이로우 */
const hilo = G('hilo', '하이로우', '다음 카드가 높을까 낮을까', 'cards', (c) => {
  const bar = betBar(c), m = msg(), table = h('div', { class: 'gx-hand' });
  let d = deck(), cur = d.pop()!, pot = 0, streak = 0;
  const paint = () => table.replaceChildren(cardEl(cur), h('div', { class: 'gx-pot' }, h('small', {}, '쌓인 칩'), h('b', { class: 'num' }, String(pot)), h('small', {}, `연속 ${streak}`)));
  const guess = (up: boolean) => {
    if (!pot) { const b = bar.bet; if (!bar.take(b)) return; pot = b; }
    if (d.length < 5) d = deck(); const nx = d.pop()!; c.sfx('deal');
    const ok = nx.r === cur.r ? false : up ? nx.r > cur.r : nx.r < cur.r; cur = nx;
    if (ok) { streak++; pot = Math.round(pot * 1.8); m.textContent = tr('맞았어요! 더 갈까요, 받을까요?'); c.sfx('correct'); }
    else { m.textContent = tr(`틀렸어요 · ${pot}칩을 잃었어요`); pot = 0; streak = 0; c.sfx('wrong'); }
    paint();
  };
  c.stage.replaceChildren(bar.el, h('div', { class: 'gx-felt' }, table),
    h('div', { class: 'lx-ctl' }, btn('▲ 높다', 'btn', () => guess(true)), btn('▼ 낮다', 'btn', () => guess(false))),
    btn('지금 받기', 'btn btn--line btn--block', () => { if (!pot) return; bar.give(pot); m.textContent = tr(`${pot}칩 받았어요`); pot = 0; streak = 0; c.sfx('coin'); paint(); }), m, note(FUN_NOTE));
  paint();
});

/* 7. 주사위 대소 */
const dice = G('dice', '주사위 대소', '세 주사위 합이 클까 작을까', 'casino', (c) => {
  const bar = betBar(c), m = msg(), ds = [6, 6, 6].map((v) => dieEl(v));
  let pick: 'big' | 'small' | 'triple' = 'big';
  const sel = h('div', { class: 'gx-opts' }, ...([['small', '소 4~10 ×2'], ['big', '대 11~17 ×2'], ['triple', '같은 셋 ×30']] as const).map(([k, t]) => { const b = btn(t, 'gx-opt', () => { pick = k; sel.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }); b.setAttribute('aria-pressed', String(k === pick)); return b; }));
  const go = btn('흔들기', 'btn btn--block btn--lg', async () => {
    const b = bar.bet; if (!bar.take(b)) return; go.disabled = true; const v = [rand(6), rand(6), rand(6)];
    ds.forEach((x) => x.classList.add('is-roll')); for (let t = 0; t < 12; t++) { ds.forEach((x) => setDie(x, rand(6) + 1)); if (!(t % 4)) c.sfx('dice'); await sleep(80, c); }
    ds.forEach((x, i) => { setDie(x, v[i]! + 1); x.classList.remove('is-roll'); });
    const sum = v[0]! + v[1]! + v[2]! + 3, tri = v[0] === v[1] && v[1] === v[2];
    const w = pick === 'triple' ? tri : !tri && (pick === 'big' ? sum >= 11 : sum <= 10), pay = w ? b * (pick === 'triple' ? 30 : 2) : 0;
    if (pay) bar.give(pay); m.textContent = tr(`합계 ${sum}${tri ? ' (같은 셋)' : ''} · ${w ? `${pay}칩` : '아쉬워요'}`); c.sfx(w ? 'win' : 'lose'); go.disabled = false;
  });
  c.stage.replaceChildren(bar.el, h('div', { class: 'gx-felt gx-dice' }, ...ds), sel, go, m, note(FUN_NOTE));
});

/* 8. 키노 */
const KENO_PAY: Record<number, number[]> = { 1: [0, 3], 2: [0, 1, 9], 3: [0, 0, 2, 26], 4: [0, 0, 1, 5, 72], 5: [0, 0, 0, 3, 12, 300] };
const keno = G('keno', '키노', '1~40 중 5개를 골라요', 'lotto', (c) => {
  const bar = betBar(c), m = msg(), picks = new Set<number>();
  const cells = Array.from({ length: 40 }, (_, i) => { const n = i + 1, b = h('button', { type: 'button', class: 'gx-kn', 'aria-pressed': 'false' }, n);
    b.addEventListener('click', () => { if (go.disabled) return; if (picks.has(n)) picks.delete(n); else if (picks.size < 5) picks.add(n); else return; b.setAttribute('aria-pressed', String(picks.has(n))); c.sfx('tap'); }); return b; });
  const go = btn('10개 뽑기', 'btn btn--block btn--lg', async () => {
    if (!picks.size) { m.textContent = tr('번호를 1~5개 골라 주세요'); return; } const b = bar.bet; if (!bar.take(b)) return; go.disabled = true; const pk = new Set(picks); cells.forEach((x) => (x.disabled = true));
    cells.forEach((x) => x.classList.remove('is-hit', 'is-drawn'));
    const pool = Array.from({ length: 40 }, (_, i) => i + 1), drawn: number[] = [];
    for (let i = 0; i < 10; i++) { const n = pool.splice(rand(pool.length), 1)[0]!; drawn.push(n); cells[n - 1]!.classList.add(pk.has(n) ? 'is-hit' : 'is-drawn'); c.sfx(pk.has(n) ? 'correct' : 'tick'); await sleep(220, c); }
    const hit = drawn.filter((n) => pk.has(n)).length, pay = b * (KENO_PAY[pk.size]?.[hit] ?? 0);
    if (pay) bar.give(pay); m.textContent = tr(`${hit}개 맞았어요 · ${pay ? `${pay}칩` : '아쉬워요'}`); c.sfx(pay ? 'win' : 'lose'); go.disabled = false; cells.forEach((x) => (x.disabled = false));
  });
  c.stage.replaceChildren(bar.el, h('div', { class: 'gx-keno' }, ...cells), go, m, note(FUN_NOTE));
});

/* 9. 플링코 */
const MULT = [5, 2, 1.2, .5, .2, .5, 1.2, 2, 5];
const plinko = G('plinko', '플링코', '공이 핀을 튕기며 떨어져요', 'casino', (c) => {
  const bar = betBar(c, [10, 20, 50]), m = msg(), W = 320, H = 380, { cv, g } = canvas(W, H, '플링코 판');
  const pins: [number, number][] = []; for (let r = 0; r < 9; r++) for (let i = 0; i <= r + 2; i++) pins.push([W / 2 + (i - (r + 2) / 2) * 30, 50 + r * 30]);
  const balls: { x: number; y: number; vx: number; vy: number; b: number }[] = [];
  const slotW = W / MULT.length;
  loop(c, (dt) => {
    g.clearRect(0, 0, W, H);
    MULT.forEach((v, i) => { g.fillStyle = v >= 2 ? '#d8f34e' : v >= 1 ? '#4fa8f0' : '#3a3a40'; g.fillRect(i * slotW + 2, H - 34, slotW - 4, 30); g.fillStyle = v >= 2 ? '#101010' : '#fff'; g.font = `800 12px ${APP_FONT}`; g.textAlign = 'center'; g.fillText(`×${v}`, i * slotW + slotW / 2, H - 14); });
    g.fillStyle = '#cfcfd6'; for (const [x, y] of pins) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    for (let k = balls.length - 1; k >= 0; k--) { const o = balls[k]!; o.vy += 600 * dt; o.x += o.vx * dt; o.y += o.vy * dt;
      for (const [x, y] of pins) { const dx = o.x - x, dy = o.y - y, d = Math.hypot(dx, dy); if (d < 11 && d > 0) { o.x = x + dx / d * 11; o.y = y + dy / d * 11; const vn = o.vx * dx / d + o.vy * dy / d; if (vn < 0) { o.vx -= 1.5 * vn * dx / d + (Math.random() - .5) * 40; o.vy -= 1.5 * vn * dy / d; c.sfx('tick'); } } }
      o.x = Math.max(8, Math.min(W - 8, o.x));
      g.fillStyle = '#ff5f55'; g.beginPath(); g.arc(o.x, o.y, 7, 0, 7); g.fill();
      if (o.y > H - 30) { const i = Math.max(0, Math.min(MULT.length - 1, Math.floor(o.x / slotW))), pay = Math.round(o.b * MULT[i]!); bar.give(pay); m.textContent = tr(`×${MULT[i]} · ${pay}칩`); c.sfx(MULT[i]! >= 2 ? 'win' : 'coin'); balls.splice(k, 1); }
    }
  });
  const go = btn('공 떨어뜨리기', 'btn btn--block btn--lg', () => { const b = bar.bet; if (!bar.take(b)) return; balls.push({ x: W / 2 + (Math.random() - .5) * 6, y: 14, vx: 0, vy: 0, b }); c.sfx('popup'); });
  c.stage.replaceChildren(bar.el, cv, go, m, note(FUN_NOTE));
});

/* 10. 선물 상자 */
const gift = G('giftbox', '선물 상자', '세 상자 중 하나를 열어요', 'gift', (c) => {
  const bar = betBar(c), m = msg(), row = h('div', { class: 'gx-boxes' });
  const deal = () => {
    const prize = [0, 1, 3].sort(() => Math.random() - .5);
    row.replaceChildren(...prize.map((p, i) => { const b = h('button', { type: 'button', class: 'gx-box', 'aria-label': `${i + 1}번 상자` }, h('span', { class: 'gx-box__lid', 'aria-hidden': 'true' }), h('span', { class: 'gx-box__body', 'aria-hidden': 'true' }), h('b', {}, ''));
      b.addEventListener('click', () => { if (row.classList.contains('is-open')) return; const bet = bar.bet; if (!bar.take(bet)) return; row.classList.add('is-open');
        row.querySelectorAll('.gx-box').forEach((x, j) => { x.querySelector('b')!.textContent = `×${prize[j]}`; if (j === i) x.classList.add('is-pick'); });
        const pay = bet * p; if (pay) bar.give(pay); m.textContent = tr(p ? `×${p} · ${pay}칩!` : '빈 상자예요'); c.sfx(p === 3 ? 'combo' : p ? 'coin' : 'lose');
        setTimeout(() => { row.classList.remove('is-open'); deal(); }, 1800); });
      return b; }));
  };
  deal(); c.stage.replaceChildren(bar.el, row, m, note(FUN_NOTE));
});

export const CASINO: GameDef[] = [roulette, slot, blackjack, baccarat, vpoker, hilo, dice, keno, plinko, gift];
