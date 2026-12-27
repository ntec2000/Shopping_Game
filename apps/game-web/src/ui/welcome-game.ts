/** 웰컴 게임: 가입한 회원에게 간단한 게임 셋 가운데 하나를 보여 주고, 끝내면 가입 환영 포인트를 한 번 준다. 자격과 포인트 수는 쇼핑 서버가 정한다 */
import './welcome-game.css';
import { api } from '../api/index.ts';
import { dotsOf, draw, hintLine, makePath, shuffle } from '../talk/app/welcome-game.ts';
import { fmtNum, h, raw, set, toast, tr } from './dom.ts';
import { openModal } from './modal.ts';
import { refreshPoints } from './shell.ts';

type Game = { name: string; how: string; grid: HTMLElement; hint: () => void };
type Say = (t: string) => void;
const board = (n: number, cells: HTMLElement[]) => h('div', { class: 'wg__g', style: `--n:${n}` }, ...cells);
const cell = (on: () => void) => h('button', { type: 'button', onclick: on });
const flash = (b: HTMLElement) => { b.classList.add('is-hint'); setTimeout(() => b.classList.remove('is-hint'), 1200); };

function line(say: Say, win: () => void): Game {
  const path = makePath(), dots = dotsOf(path); let now = [path[0]!], over = false;
  const go = (l: number[] | null) => { if (over) return; if (!l) { say('바로 옆 칸으로, 숫자 차례대로 이어 주세요.'); return; } now = l; say(''); paint(); if (now.length === path.length) { over = true; win(); } };
  const cells = path.map((_, i) => cell(() => go(draw(now, i, dots))));
  const paint = () => cells.forEach((b, i) => { const n = dots.get(i), on = now.includes(i); set(b, n ? raw(String(n)) : ''); b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', tr('{0}줄 {1}칸').replace('{0}', String(Math.floor(i / 4) + 1)).replace('{1}', String(i % 4 + 1)) + (n ? ` ${n}` : '')); });
  const grid = board(4, cells); paint();
  // 손가락을 떼지 않고 그어도 이어진다. 되돌아가는 것은 누를 때만
  grid.addEventListener('pointermove', (e) => { if (!e.buttons) return; const i = cells.indexOf(document.elementFromPoint(e.clientX, e.clientY) as HTMLButtonElement); if (i >= 0 && !now.includes(i)) { const l = draw(now, i, dots); if (l) go(l); } });
  return { name: '한 줄로 잇기', how: '1에서 시작해 숫자 차례대로, 모든 칸을 한 줄로 이어 주세요.', grid, hint: () => go(hintLine(now, path)) };
}
function pairs(say: Say, win: () => void): Game {
  const deck = shuffle([...'🍎🐶⚽🌷', ...'🍎🐶⚽🌷']), found = new Set<number>(); let open: number[] = [], wait = false;
  const paint = (all = false) => cells.forEach((b, i) => { const on = all || found.has(i) || open.includes(i); set(b, raw(on ? deck[i]! : '')); b.classList.toggle('is-on', found.has(i)); b.setAttribute('aria-label', on ? deck[i]! : tr('{0}번째 카드').replace('{0}', String(i + 1))); });
  const cells = deck.map((_, i) => cell(() => {
    if (wait || found.has(i) || open.includes(i)) return; open.push(i); paint(); if (open.length < 2) return;
    const [a, b] = open as [number, number];
    if (deck[a] === deck[b]) { found.add(a).add(b); open = []; paint(); say('같은 그림이에요.'); if (found.size === deck.length) win(); }
    else { wait = true; say('다른 그림이에요. 자리를 기억해 두세요.'); setTimeout(() => { open = []; wait = false; paint(); }, 900); }
  })); paint();
  return { name: '같은 그림 찾기', how: '카드를 두 장씩 뒤집어 같은 그림을 모두 찾아 주세요.', grid: board(4, cells), hint: () => { if (wait) return; wait = true; paint(true); setTimeout(() => { wait = false; paint(); }, 1500); } };
}
function order(say: Say, win: () => void): Game {
  const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]); let at = 1; const tell = () => say(tr('다음은 {0}이에요.').replace('{0}', String(at)));
  const cells = nums.map((n, i) => { const b = cell(() => { if (n !== at) { if (n > at) tell(); return; } at++; say(''); cells[i]!.classList.add('is-on'); cells[i]!.setAttribute('aria-pressed', 'true'); if (at > 9) win(); }); set(b, raw(String(n))); return b; });
  return { name: '숫자 차례로 누르기', how: '1부터 9까지 차례대로 눌러 주세요.', grid: board(3, cells), hint: () => { if (at <= 9) { tell(); flash(cells[nums.indexOf(at)]!); } } };
}
export function openWelcomeGame(points: number, onDone: () => void = () => {}) {
  const box = h('section', { class: 'sheet talk-ask wg' }), msg = h('p', { class: 'wg__msg', role: 'status' }), say: Say = (t) => { msg.textContent = tr(t); };
  const take = async () => {
    const again = h('button', { class: 'btn btn--block', type: 'button', onclick: () => void take() }, '포인트 다시 받기');
    set(box, h('h2', {}, '게임을 끝냈어요'), h('p', { role: 'status' }, '포인트를 드리는 중이에요.'));
    try {
      const r = await api.raw<{ credited: number; balance?: number }>('POST', '/v1/welcome', {});
      set(box, h('h2', {}, '게임을 끝냈어요'), h('p', { class: 'wg__done', role: 'status' }, ...(r.credited > 0 ? [h('b', { class: 'num' }, raw(`+${fmtNum(r.credited)}P`)), h('br'), '가입을 환영해요. 웰컴 포인트를 드렸어요.'] : ['웰컴 포인트는 이미 받았어요.'])), h('button', { class: 'btn btn--block', type: 'button', onclick: () => m.close() }, '까까바톡 둘러보기'));
      void refreshPoints(r.balance); onDone();
    } catch { set(box, h('h2', {}, '게임을 끝냈어요'), h('p', { role: 'alert' }, '포인트를 아직 드리지 못했어요. 게임은 다시 하지 않아도 돼요.'), again); }
  };
  const g = [line, pairs, order][Math.floor(Math.random() * 3)]!(say, () => { say('다 했어요!'); setTimeout(() => void take(), 600); });
  set(box, h('h2', {}, '웰컴 게임'), h('p', { class: 'wg__p' }, tr('게임 하나를 끝내면 {0}P를 드려요.').replace('{0}', fmtNum(points))), h('h3', {}, g.name), h('p', {}, g.how), g.grid, msg,
    h('div', { class: 'wg__b' }, h('button', { class: 'btn btn--ghost', type: 'button', onclick: g.hint }, '힌트 보기'), h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => { m.close(); toast('리워드에서 언제든 다시 할 수 있어요.'); } }, '나중에 할게요')));
  const m = openModal(box, { label: tr('웰컴 게임') });
}
