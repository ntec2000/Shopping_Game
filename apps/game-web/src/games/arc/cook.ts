/** 골목 식당 화면. 모두 단추라 키보드와 화면 읽기로도 할 수 있다 */
import { h, tr } from '../../ui/dom.ts';
import { later, loop, type GameCtx } from '../kit.ts';
import { board, caller, intro, pic } from './ui.ts';
import { Cook, DISHES, FIRES, HOLD, MISSES, NAME, SEATS, TIME, TOPS } from './cook-rules.ts';

/** 바뀐 것만 다시 그리는 단추 */
function cell(cls: string, on: () => void) {
  const el = h('button', { type: 'button', class: cls }); el.addEventListener('click', on); let was: string | null = null;
  return { el, set(key: string, label: string, kids: () => (HTMLElement | null)[]) { if (key === was) return; was = key; el.setAttribute('aria-label', tr(label)); el.replaceChildren(...kids().filter((x): x is HTMLElement => !!x)); } };
}
const list = (dish: string, tops: string[]) => [dish, ...tops].map((x) => tr(NAME[x as keyof typeof NAME])).join(', ');

export function cook(c: GameCtx) {
  intro(c, h('div', { class: 'ark-menu' }, ...(['ramen', 'stew', 'curry'] as const).map((d) => pic(d, 84))), ['메뉴를 눌러 불에 올리고, 다 되면 접시에 담아요', '고명을 얹고 손님을 눌러 내요', '오래 두면 타요. 세 분을 놓치면 끝나요'], () => open(c));
}
function open(c: GameCtx) {
  const s = new Cook(), hud = board(['점수', '낸 그릇', '놓친 손님']), { el: word, say } = caller(c); let done = false;
  const no = (el: HTMLElement) => { c.sfx('wrong'); el.classList.remove('is-no'); void el.offsetWidth; el.classList.add('is-no'); };
  const act = (el: HTMLElement, ok: boolean, sound: 'tap' | 'flip' | 'whoosh' = 'tap') => { if (ok) c.sfx(sound); else no(el); paint(); };
  const seats = Array.from({ length: SEATS }, (_, i) => { const x = cell('ark-guest', () => { if (!s.guests[i]) return; if (!s.serve(i)) no(x.el); else { const p = h('span', { class: 'ark-gain num', 'aria-hidden': 'true' }, `+${s.gain}`); slots[i]!.append(p); later(c, () => p.remove(), 900); } paint(); }); return x; });
  const slots = seats.map((x) => h('div', { class: 'ark-seat' }, x.el));
  const fires = Array.from({ length: FIRES }, (_, i) => { const x = cell('ark-fire', () => { if (s.state(i) === 'empty') return; if (s.state(i) === 'done' && s.plate) say('접시를 먼저 비워 주세요'); act(x.el, s.take(i), 'flip'); }); return x; });
  const plate = h('div', { class: 'ark-plate', role: 'status' }), bin = h('button', { type: 'button', class: 'btn btn--ghost ark-bin' }, '비우기'); bin.addEventListener('click', () => act(bin, s.clear(), 'whoosh'));
  const tops = TOPS.map((t) => { const x = h('button', { type: 'button', class: 'ark-item', hidden: true }, pic(t, 40), h('small', {}, NAME[t])); x.addEventListener('click', () => { if (!s.plate) say('접시에 음식을 먼저 담아 주세요'); act(x, s.top(t)); x.classList.remove('is-new'); }); return x; });
  const dishes = DISHES.map((d) => { const x = h('button', { type: 'button', class: 'ark-item', hidden: true }, pic(d, 40), h('small', {}, NAME[d])); x.addEventListener('click', () => { act(x, s.put(d), 'whoosh'); x.classList.remove('is-new'); }); return x; });

  /** 새로 열린 재료는 처음 누를 때까지 연두색으로 */
  const show = (x: HTMLElement, on: boolean) => { if (on && x.hidden && s.served) x.classList.add('is-new'); x.hidden = !on; };
  let onPlate = '';
  function paint() {
    s.guests.forEach((g, i) => {
      const x = seats[i]!, fit = s.fits(g);
      x.set(g ? String(g.id) : '', g ? `${tr('주문')}: ${list(g.dish, g.tops)}` : '빈자리', () => (g ? [pic(g.face, 48, 'ark-face'), h('span', { class: 'ark-order' }, pic(g.dish, 34), ...g.tops.map((t) => pic(t, 20))), h('span', { class: 'ark-wait' }, h('i', {}))] : []));
      x.el.classList.toggle('is-fit', fit); x.el.classList.toggle('is-late', !!g && g.left < g.max * .3); x.el.disabled = !g;
      if (g) (x.el.querySelector('.ark-wait i') as HTMLElement).style.transform = `scaleX(${Math.max(0, g.left / g.max).toFixed(3)})`;
    });
    s.fires.forEach((f, i) => {
      const x = fires[i]!, st = s.state(i);
      x.set(f ? f.dish + st : '', f ? `${tr(NAME[f.dish])} ${tr(st === 'cook' ? '익는 중' : st === 'done' ? '다 됐어요' : '탔어요')}` : '빈 불', () => (f ? [pic(f.dish, 44), h('small', {}, st === 'cook' ? '익는 중' : st === 'done' ? '담기' : '버리기')] : [h('small', {}, '빈 불')]));
      x.el.dataset.st = st; x.el.disabled = st === 'empty';
      if (f) x.el.style.setProperty('--p', String(Math.min(1, st === 'cook' ? f.t / TIME[f.dish] : 1 - (f.t - TIME[f.dish]) / HOLD)));
    });
    const key = s.plate ? [s.plate.dish, ...s.plate.tops].join() : '-';
    if (key !== onPlate) { onPlate = key; plate.replaceChildren(...(s.plate ? [pic(s.plate.dish, 48), ...s.plate.tops.map((t) => pic(t, 30)), h('span', { class: 'sr-only' }, list(s.plate.dish, s.plate.tops))] : [h('small', {}, '다 된 음식을 여기에 담아요')])); bin.disabled = !s.plate; }
    const can = s.tops(), menu = s.dishes(); tops.forEach((x, i) => show(x, can.includes(TOPS[i]!))); dishes.forEach((x, i) => show(x, menu.includes(DISHES[i]!)));
    hud.set(s.score.toLocaleString('ko-KR'), s.served, `${s.missed}/${MISSES}`);
  }
  loop(c, (dt) => {
    s.step(dt);
    for (const e of s.events) {
      if (e === 'served') c.sfx(s.combo > 2 ? 'combo' : 'coin'); else if (e === 'ready') c.sfx('correct'); else if (e === 'burn') c.sfx('hit'); else if (e === 'leave') { c.sfx('lose'); say('손님이 기다리다 가셨어요'); } else if (e === 'open') { c.sfx('popup'); say('새 재료가 들어왔어요'); }
    }
    s.events.length = 0; paint();
    if (s.over && !done) { done = true; const t = setTimeout(() => c.end(s.score, `${s.served}그릇을 냈어요`, s.served < 3), 700); c.onDispose(() => clearTimeout(t)); return false; }
    return undefined;
  });
  c.stage.replaceChildren(hud.el, word, h('div', { class: 'ark-row' }, ...slots), h('div', { class: 'ark-row ark-row--fire' }, ...fires.map((x) => x.el)),
    h('div', { class: 'ark-pass' }, plate, bin), h('div', { class: 'ark-shelf', role: 'group', 'aria-label': '고명' }, ...tops), h('div', { class: 'ark-shelf', role: 'group', 'aria-label': '메뉴' }, ...dishes));
  paint();
}
