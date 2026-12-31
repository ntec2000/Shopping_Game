/** 너구리 도둑 잡기 화면: 가게 골목의 창문 아홉 개. 불이 꺼지면 그림자만 보인다 */
import { h, tr } from '../../ui/dom.ts';
import { loop, type GameCtx } from '../kit.ts';
import { board, caller, intro, pic } from './ui.ts';
import { GOODS, HOLES, PEOPLE, Thief } from './thief-rules.ts';

const WHO: Record<string, string> = { raccoon: '너구리 도둑', granny: '할머니', police: '경찰관', girl: '아이', dog: '강아지', student: '학생', grandpa: '할아버지', woman: '이웃', worker: '일하는 분' };

export function thief(c: GameCtx) {
  intro(c, pic('raccoon', 120), ['너구리가 숨기 전에 눌러 잡아요', '놓치거나 이웃을 누르면 가게 물건을 잃어요', '큰 너구리는 세 번 눌러요', '불이 꺼지면 뾰족한 귀 그림자를 찾아요'], () => patrol(c));
}
function patrol(c: GameCtx) {
  const s = new Thief(), hud = board(['점수', '잡은 도둑', '남은 물건']), { el: word, say } = caller(c); let done = false;
  for (const p of PEOPLE) new Image().src = `./arcade/${p}.webp`; // 처음 나올 때 비어 보이지 않게 미리 받는다
  const wins = Array.from({ length: HOLES }, (_, i) => {
    const face = h('span', { class: 'ark-pop' }), el = h('button', { type: 'button', class: 'ark-win', 'aria-label': tr('빈 창문') }, face); let was = -1;
    const hit = () => { if (s.tap(i)) paint(); };
    el.addEventListener('pointerdown', (e) => { if (e.isPrimary || e.pointerType === 'touch') { e.preventDefault(); hit(); } });
    el.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); hit(); } });
    return { el, face, get was() { return was; }, set was(v: number) { was = v; } };
  });
  const alley = h('div', { class: 'ark-alley' }, ...wins.map((w) => w.el));
  function paint() {
    s.holes.forEach((p, i) => {
      const w = wins[i]!;
      if (p && p.id !== w.was) { w.was = p.id; w.face.replaceChildren(pic(p.who, 72)); }
      const cls = `ark-win${p ? p.gone ? ` is-${p.gone}` : ' is-up' : ''}${p?.boss ? ' is-boss' : ''}`;
      if (w.el.className !== cls) { w.el.className = cls; w.el.setAttribute('aria-label', tr(p && !p.gone ? WHO[p.who]! : '빈 창문')); }
      if (p?.boss) w.el.dataset.hp = String(p.hp);
    });
    alley.classList.toggle('is-dark', s.dark);
    hud.set(s.score.toLocaleString('ko-KR'), s.caught, `${s.goods}/${GOODS}`);
  }
  loop(c, (dt) => {
    s.step(dt);
    for (const e of s.events) {
      if (e.type === 'caught') { c.sfx('hit', s.combo); if (s.combo > 4) c.sfx('combo'); const p = h('span', { class: 'ark-gain num', 'aria-hidden': 'true' }, `+${e.gain}`); wins[e.at]!.el.append(p); setTimeout(() => p.remove(), 700); }
      else if (e.type === 'knock') c.sfx('tick'); else if (e.type === 'fled') c.sfx('wrong'); else if (e.type === 'sorry') { c.sfx('wrong'); say('이웃이 놀랐어요'); }
      else if (e.type === 'dark') { c.sfx('whoosh'); say('불이 꺼졌어요. 뾰족한 귀를 찾아요'); } else c.sfx('popup');
    }
    s.events.length = 0; paint();
    if (s.over && !done) { done = true; c.sfx('lose'); const t = setTimeout(() => c.end(s.score, `도둑 ${s.caught}마리를 잡았어요`, s.caught < 5), 700); c.onDispose(() => clearTimeout(t)); return false; }
    return undefined;
  });
  c.stage.replaceChildren(hud.el, word, alley); paint();
}
