// 무료 게임 11종: 포인트 없이 즐기는 짧은 게임. 모두 이 저장소에서 직접 만든 것(외부 코드·그림 없음).
// 판정은 화면에서만 하므로 보상을 주지 않는다. 최고 기록은 이 기기(localStorage)에만 남긴다.
import { h, set } from '../ui/dom.ts';
import { play } from '../ui/sfx.ts';
import type { Page } from '../ui/shell.ts';

type Rec = { better: 'low' | 'high'; unit: string };
interface Game { id: string; icon: string; name: string; desc: string; rec: Rec; run: (stage: HTMLElement, done: (score: number) => void) => () => void }

const rand = (n: number) => Math.floor(Math.random() * n);
const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
const btn = (text: string, cls = 'btn') => h('button', { class: cls, type: 'button' }, text);
const best = (id: string) => Number(localStorage.getItem(`kkb-arc-${id}`) || 0);
function saveBest(g: Game, v: number): boolean {
  const b = best(g.id);
  const better = !b || (g.rec.better === 'low' ? v < b : v > b);
  if (better) { try { localStorage.setItem(`kkb-arc-${g.id}`, String(v)); } catch { /* 무시 */ } }
  return better;
}

// 1. 반응 속도: 초록으로 바뀌면 바로 누르기 (3번 평균)
const reaction: Game = { id: 'reaction', icon: '⚡', name: '반응 속도', desc: '색이 바뀌는 순간 눌러요', rec: { better: 'low', unit: 'ms' },
  run(stage, done) {
    const pad = h('button', { class: 'arc-pad', type: 'button' }, '누르면 시작');
    let state: 'idle' | 'wait' | 'go' = 'idle', t0 = 0, timer = 0; const times: number[] = [];
    pad.addEventListener('pointerdown', () => {
      if (state === 'idle') { state = 'wait'; pad.className = 'arc-pad is-wait'; pad.textContent = '초록색이 되면 누르세요'; timer = window.setTimeout(() => { state = 'go'; t0 = performance.now(); pad.className = 'arc-pad is-go'; pad.textContent = '지금!'; play('tick'); }, 900 + rand(2200)); }
      else if (state === 'wait') { clearTimeout(timer); state = 'idle'; pad.className = 'arc-pad is-bad'; pad.textContent = '너무 빨라요! 다시 누르기'; play('wrong'); }
      else { const ms = Math.round(performance.now() - t0); times.push(ms); play('correct'); state = 'idle';
        if (times.length >= 3) return done(Math.round(times.reduce((a, b) => a + b) / 3));
        pad.className = 'arc-pad'; pad.textContent = `${ms}ms · ${times.length}/3 · 누르면 다음`; }
    });
    set(stage, pad); return () => clearTimeout(timer);
  } };

// 2. 숫자 순서: 1부터 25까지 차례로 누르기
const order: Game = { id: 'order', icon: '🔢', name: '숫자 순서', desc: '1부터 25까지 빠르게', rec: { better: 'low', unit: '초' },
  run(stage, done) {
    let next = 1; const t0 = performance.now();
    const grid = h('div', { class: 'arc-grid arc-grid--5' }, ...shuffle(Array.from({ length: 25 }, (_, i) => i + 1)).map((n) => {
      const b = btn(String(n), 'arc-cell num');
      b.addEventListener('click', () => { if (n !== next) { play('wrong'); return; } b.disabled = true; play('tap'); if (++next > 25) done(Math.round((performance.now() - t0) / 100) / 10); });
      return b;
    }));
    set(stage, grid); return () => {};
  } };

// 3. 색 이름: 글자의 "색"을 고르기 (글자 뜻에 속지 않기)
const COLORS: [string, string][] = [['빨강', '#e5484d'], ['파랑', '#3e63dd'], ['초록', '#30a46c'], ['노랑', '#e2a336'], ['보라', '#7950ea']];
const stroop: Game = { id: 'stroop', icon: '🎨', name: '색 이름', desc: '글자 뜻 말고 글자 색을 골라요', rec: { better: 'high', unit: '점' },
  run(stage, done) {
    let score = 0; const end = performance.now() + 30_000;
    const word = h('p', { class: 'arc-word' }), left = h('p', { class: 'arc-sub num' });
    const opts = h('div', { class: 'arc-opts' });
    let ink = 0;
    const next = () => {
      const w = rand(5); ink = rand(5); if (ink === w && rand(2)) ink = (ink + 1) % 5;
      word.textContent = COLORS[w]![0]; word.style.color = COLORS[ink]![1];
      opts.replaceChildren(...COLORS.map(([n], i) => { const b = btn(n, 'chip'); b.addEventListener('click', () => { if (i === ink) { score++; play('correct'); } else { score = Math.max(0, score - 1); play('wrong'); } next(); }); return b; }));
    };
    const t = window.setInterval(() => { const s = Math.ceil((end - performance.now()) / 1000); left.textContent = `${s}초 · ${score}점`; if (s <= 0) { clearInterval(t); done(score); } }, 200);
    next(); set(stage, word, opts, left); return () => clearInterval(t);
  } };

// 4. 기억 패턴: 불이 켜진 순서를 따라 누르기
const simon: Game = { id: 'simon', icon: '🧩', name: '기억 패턴', desc: '켜진 순서를 그대로 따라 해요', rec: { better: 'high', unit: '단계' },
  run(stage, done) {
    const tones = [330, 392, 494, 587];
    const pads = tones.map((_, i) => btn('', `arc-simon arc-simon--${i}`));
    const info = h('p', { class: 'arc-sub' }, '잘 보세요');
    const seq: number[] = []; let pos = 0, busy = true, alive = true;
    const flash = (i: number) => { pads[i]!.classList.add('is-on'); play('flip'); setTimeout(() => pads[i]!.classList.remove('is-on'), 320); };
    const round = async () => {
      busy = true; seq.push(rand(4)); pos = 0; info.textContent = `${seq.length}단계 · 잘 보세요`;
      for (const i of seq) { await new Promise((r) => setTimeout(r, 520)); if (!alive) return; flash(i); }
      busy = false; info.textContent = '따라 누르세요';
    };
    pads.forEach((p, i) => p.addEventListener('click', () => {
      if (busy) return; flash(i);
      if (i !== seq[pos]) { busy = true; play('wrong'); return done(seq.length - 1); }
      if (++pos === seq.length) { play('correct'); void round(); }
    }));
    set(stage, h('div', { class: 'arc-simons' }, ...pads), info); void round(); return () => { alive = false; };
  } };

// 5. 두더지 잡기: 30초 동안 튀어나온 상자 누르기
const mole: Game = { id: 'mole', icon: '🔨', name: '두더지 잡기', desc: '튀어나오면 재빨리 눌러요', rec: { better: 'high', unit: '마리' },
  run(stage, done) {
    let score = 0; const end = performance.now() + 30_000;
    const holes = Array.from({ length: 9 }, () => btn('', 'arc-hole'));
    const info = h('p', { class: 'arc-sub num' });
    holes.forEach((b) => b.addEventListener('pointerdown', () => { if (!b.classList.contains('is-up')) return; b.classList.remove('is-up'); b.classList.add('is-hit'); setTimeout(() => b.classList.remove('is-hit'), 200); score++; play('hit'); }));
    const t = window.setInterval(() => {
      const left = Math.ceil((end - performance.now()) / 1000); info.textContent = `${left}초 · ${score}마리`;
      if (left <= 0) { clearInterval(t); return done(score); }
      const b = holes[rand(9)]!; if (!b.classList.contains('is-up')) { b.classList.add('is-up'); setTimeout(() => b.classList.remove('is-up'), 650 + rand(400)); }
    }, 420);
    set(stage, h('div', { class: 'arc-grid arc-grid--3' }, ...holes), info); return () => clearInterval(t);
  } };

// 6. 빠른 계산: 30초 동안 맞힌 개수
const calc: Game = { id: 'calc', icon: '➗', name: '빠른 계산', desc: '30초 동안 계산 문제 풀기', rec: { better: 'high', unit: '개' },
  run(stage, done) {
    let score = 0, ans = 0; const end = performance.now() + 30_000;
    const q = h('p', { class: 'arc-word num' }), opts = h('div', { class: 'arc-opts' }), info = h('p', { class: 'arc-sub num' });
    const next = () => {
      const op = rand(3), a = 2 + rand(op === 2 ? 11 : 60), b = 2 + rand(op === 2 ? 11 : 40);
      ans = op === 0 ? a + b : op === 1 ? a - b : a * b;
      q.textContent = op === 0 ? `${a} + ${b}` : op === 1 ? `${a} − ${b}` : `${a} × ${b}`;
      const set4 = new Set([ans]); while (set4.size < 4) set4.add(ans + (rand(2) ? 1 : -1) * (1 + rand(9)));
      opts.replaceChildren(...shuffle([...set4]).map((v) => { const b2 = btn(String(v), 'chip num'); b2.addEventListener('click', () => { if (v === ans) { score++; play('correct'); } else play('wrong'); next(); }); return b2; }));
    };
    const t = window.setInterval(() => { const s = Math.ceil((end - performance.now()) / 1000); info.textContent = `${s}초 · ${score}개`; if (s <= 0) { clearInterval(t); done(score); } }, 200);
    next(); set(stage, q, opts, info); return () => clearInterval(t);
  } };

// 7. 슬라이드 퍼즐 3×3: 빈칸 옆 조각을 밀어 1~8 순서 맞추기
const slide: Game = { id: 'slide', icon: '🧱', name: '슬라이드 퍼즐', desc: '조각을 밀어 1~8 순서로', rec: { better: 'low', unit: '번' },
  run(stage, done) {
    let s = [1, 2, 3, 4, 5, 6, 7, 8, 0], moves = 0;
    const nb = (i: number) => [i - 3, i + 3, i % 3 ? i - 1 : -1, i % 3 < 2 ? i + 1 : -1].filter((j) => j >= 0 && j < 9);
    for (let k = 0; k < 160; k++) { const z = s.indexOf(0), m = nb(z); const j = m[rand(m.length)]!; [s[z], s[j]] = [s[j]!, s[z]!]; }
    const grid = h('div', { class: 'arc-grid arc-grid--3' }), info = h('p', { class: 'arc-sub num' });
    const paint = () => {
      info.textContent = `${moves}번 움직임`;
      grid.replaceChildren(...s.map((v, i) => { const b = btn(v ? String(v) : '', `arc-tile num${v ? '' : ' is-empty'}`);
        b.addEventListener('click', () => { const z = s.indexOf(0); if (!nb(z).includes(i)) return; [s[z], s[i]] = [s[i]!, 0]; moves++; play('tap'); paint();
          if (s.join() === '1,2,3,4,5,6,7,8,0') done(moves); });
        return b; }));
    };
    paint(); set(stage, grid, info); return () => {};
  } };

// 8. 틱택토: 컴퓨터와 한 판 (이기면 3, 비기면 1점)
const ttt: Game = { id: 'ttt', icon: '⭕', name: '틱택토', desc: '컴퓨터와 세 줄 먼저 만들기', rec: { better: 'high', unit: '점' },
  run(stage, done) {
    const b: string[] = Array(9).fill(''); let over = false;
    const L = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    const win = (p: string) => L.some((l) => l.every((i) => b[i] === p));
    const free = () => b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
    const ai = () => { // 이길 자리 → 막을 자리 → 가운데 → 무작위
      for (const p of ['O', 'X']) for (const i of free()) { b[i] = p; const w = win(p); b[i] = ''; if (w) return i; }
      return b[4] ? free()[rand(free().length)]! : 4;
    };
    const grid = h('div', { class: 'arc-grid arc-grid--3' }), info = h('p', { class: 'arc-sub' }, '나는 X, 먼저 두세요');
    const end = (s: number, m: string) => { over = true; info.textContent = m; play(s === 3 ? 'win' : s ? 'coin' : 'lose'); setTimeout(() => done(s), 700); };
    const paint = () => grid.replaceChildren(...b.map((v, i) => { const c = btn(v, `arc-tile arc-ttt${v ? ` is-${v}` : ''}`);
      c.addEventListener('click', () => { if (over || b[i]) return; b[i] = 'X'; play('tap');
        if (win('X')) { paint(); return end(3, '이겼어요!'); } if (!free().length) { paint(); return end(1, '비겼어요'); }
        b[ai()] = 'O'; paint(); if (win('O')) end(0, '컴퓨터가 이겼어요'); else if (!free().length) end(1, '비겼어요'); });
      return c; }));
    paint(); set(stage, grid, info); return () => {};
  } };

// 9. 정확히 5초: 속으로 세다가 5.00초에 멈추기 (차이가 작을수록 좋음)
const stopwatch: Game = { id: 'stop5', icon: '⏱️', name: '정확히 5초', desc: '보지 않고 5초에 멈춰요', rec: { better: 'low', unit: 'ms 차이' },
  run(stage, done) {
    const disp = h('p', { class: 'arc-word num' }, '0.00'), b = btn('시작', 'btn btn--block btn--lg');
    let t0 = 0, raf = 0;
    const tick = () => { const s = (performance.now() - t0) / 1000; disp.textContent = s < 1.5 ? s.toFixed(2) : '?.??'; raf = requestAnimationFrame(tick); };
    b.addEventListener('click', () => {
      if (!t0) { t0 = performance.now(); b.textContent = '멈추기'; play('tick'); raf = requestAnimationFrame(tick); return; }
      cancelAnimationFrame(raf); const ms = performance.now() - t0; disp.textContent = (ms / 1000).toFixed(2);
      const diff = Math.round(Math.abs(ms - 5000)); play(diff < 100 ? 'win' : diff < 400 ? 'coin' : 'lose'); b.disabled = true; setTimeout(() => done(diff), 600);
    });
    set(stage, disp, h('p', { class: 'arc-sub' }, '1.5초가 지나면 시계가 가려져요'), b); return () => cancelAnimationFrame(raf);
  } };

// 10. 가위바위보: 컴퓨터와 5판, 이긴 판 수
const rps: Game = { id: 'rps', icon: '✌️', name: '가위바위보', desc: '컴퓨터와 다섯 판', rec: { better: 'high', unit: '승' },
  run(stage, done) {
    const H = ['✌️ 가위', '✊ 바위', '🖐️ 보']; let n = 0, w = 0;
    const show = h('p', { class: 'arc-word' }, '?'), info = h('p', { class: 'arc-sub num' }, '0판 · 0승');
    const opts = h('div', { class: 'arc-opts' }, ...H.map((t, i) => { const b = btn(t, 'chip'); b.addEventListener('click', () => {
      if (n >= 5) return; const c = rand(3), r = (i - c + 3) % 3; n++; if (r === 1) w++;
      show.textContent = `${H[i]!.split(' ')[0]} vs ${H[c]!.split(' ')[0]}`; play(r === 1 ? 'correct' : r === 2 ? 'wrong' : 'tap');
      info.textContent = `${n}판 · ${w}승 · ${r === 1 ? '이김' : r === 2 ? '짐' : '비김'}`; if (n >= 5) setTimeout(() => done(w), 700); }); return b; }));
    set(stage, show, opts, info); return () => {};
  } };

// 11. 꼬마 계산원: 손님이 낸 돈에서 물건값을 빼고 거스름돈을 맞게 건네기 (5명, 걸린 시간·틀리면 +5초)
const ITEMS: [string, string, number][] = [['🥛', '우유', 1800], ['🍞', '식빵', 2700], ['🍎', '사과', 1200], ['🍜', '라면', 900], ['🧃', '주스', 1500], ['🍫', '초콜릿', 1300], ['🥚', '달걀', 4900], ['🍌', '바나나', 3200], ['🧀', '치즈', 3800], ['🍦', '아이스크림', 700]];
const MONEY = [10000, 5000, 1000, 500, 100];
const cashier: Game = { id: 'cashier', icon: '🧾', name: '꼬마 계산원', desc: '거스름돈을 맞게 건네요', rec: { better: 'low', unit: '초' },
  run(stage, done) {
    let n = 0, penalty = 0, give = 0, change = 0; const t0 = performance.now();
    const cart = h('p', { class: 'arc-sub' }), bill = h('p', { class: 'arc-bill num' }), gv = h('p', { class: 'arc-sub num' });
    const next = () => {
      const k = 1 + rand(3), picks = shuffle([...ITEMS]).slice(0, k), total = picks.reduce((a, x) => a + x[2], 0);
      const paid = MONEY.find((m) => m >= total && (m > total || rand(2))) ?? Math.ceil(total / 10000) * 10000;
      change = paid - total; give = 0;
      cart.textContent = `${n + 1}/5번째 손님 · ${picks.map((x) => `${x[0]} ${x[1]} ${x[2].toLocaleString()}원`).join(', ')}`;
      bill.textContent = `합계 ${total.toLocaleString()}원 · 받은 돈 ${paid.toLocaleString()}원`; show();
    };
    const show = () => { gv.textContent = `건넬 거스름돈 ${give.toLocaleString()}원`; };
    const opts = h('div', { class: 'arc-opts' }, ...MONEY.slice(1).map((m) => { const b = btn(`+${m.toLocaleString()}`, 'chip num'); b.addEventListener('click', () => { give += m; play('tap'); show(); }); return b; }));
    const undo = btn('다시 세기', 'btn btn--line'); undo.addEventListener('click', () => { give = 0; show(); });
    const ok = btn('건네기', 'btn btn--mint');
    ok.addEventListener('click', () => {
      if (give !== change) { penalty += 5; play('wrong'); gv.textContent = `거스름돈은 ${change.toLocaleString()}원이에요 (+5초)`; give = 0; return; }
      play('correct'); if (++n >= 5) return done(Math.round((performance.now() - t0) / 100) / 10 + penalty); next();
    });
    set(stage, cart, bill, gv, opts, h('div', { class: 'lrow' }, undo, ok)); next(); return () => {};
  } };

export const ARCADE: Game[] = [reaction, order, stroop, simon, mole, calc, slide, ttt, stopwatch, rps, cashier];

/** 무료 게임 목록 */
export function arcadeListPage(): Page {
  const el = h('div', {},
    h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, `무료 게임 ${ARCADE.length}종`), h('span', { class: 'muted' }, '포인트 없이 무제한')),
      h('p', { class: 'muted' }, '짧게 즐기는 무료 게임이에요. 최고 기록은 이 기기에 남아요.')),
    h('div', { class: 'arc-list' }, ...ARCADE.map((g) => h('a', { class: 'arc-item', href: `#/arcade/${g.id}` },
      h('span', { class: 'arc-item__icon', 'aria-hidden': 'true' }, g.icon), h('b', {}, g.name), h('small', {}, g.desc),
      best(g.id) ? h('small', { class: 'arc-item__best num' }, `최고 ${best(g.id)}${g.rec.unit}`) : null))));
  return { el, title: '무료 게임' };
}

/** 게임 한 판 */
export function arcadePlayPage(id: string): Page {
  const g = ARCADE.find((x) => x.id === id) ?? ARCADE[0]!;
  const el = h('div', {});
  let stop = () => {};
  const start = () => {
    stop();
    const stage = h('div', { class: 'arc-stage' });
    set(el, h('section', { class: 'sheet arc-sheet' },
      h('div', { class: 'sheet__head' }, h('h2', {}, `${g.icon} ${g.name}`), h('span', { class: 'muted num' }, best(g.id) ? `최고 ${best(g.id)}${g.rec.unit}` : g.desc)), stage));
    stop = g.run(stage, (score) => {
      stop(); const nb = saveBest(g, score);
      if (nb) play('win');
      const again = btn('다시 하기', 'btn btn--mint btn--block'); again.addEventListener('click', start);
      stage.replaceChildren(h('div', { class: 'arc-done' }, h('p', { class: 'arc-word num' }, `${score}${g.rec.unit}`), h('p', { class: 'arc-sub' }, nb ? '새 최고 기록이에요!' : `최고 기록 ${best(g.id)}${g.rec.unit}`),
        again, h('a', { class: 'btn btn--line btn--block', href: '#/arcade', role: 'button' }, '다른 게임')));
    });
  };
  start();
  return { el, title: g.name, dispose: () => stop() };
}
