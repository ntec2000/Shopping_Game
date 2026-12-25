/** 방파제 낚시 대회 화면: 물속을 옆에서 본다. 잡기 전에는 그림자만 보이고, 낚으면 제 빛깔이 나온다 */
import './genre.css';
import { h, prefersReducedMotion, tr } from '../../ui/dom.ts';
import { APP_FONT } from '../../ui/font.ts';
import { canvas, loop, type GameCtx } from '../kit.ts';
import { drawFish } from './fish-art.ts';
import { Fishing, floorAt, H, SEA, SPECIES, TIP, W, type Species } from './fish-rules.ts';
import { big, hold } from './hold.ts';
import { DEEP_INK, INK, LIME, LIME_INK, PAPER, RED, SEA1, SEA2, SEA3, SEA4, SKY, STONE, STONE2, UNSEEN } from './palette.ts';
import { board, caller, intro } from './ui.ts';

const clock = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
const BOOK = 'kkb-fishbook';
function readBook(): Record<string, number> { try { const x = JSON.parse(localStorage.getItem(BOOK) ?? '{}') as unknown; return x && typeof x === 'object' ? x as Record<string, number> : {}; } catch { return {}; } }
function pic(sp: Species, w: number, hgt: number, known: boolean) { const { cv, g } = canvas(w, hgt, known ? sp.name : '아직 못 잡은 물고기'); cv.className = 'gr-fish'; g.translate(w / 2, hgt / 2); drawFish(g, sp, Math.min(w * .9, hgt / (sp.shape === 'octopus' ? .72 : Math.max(.2, sp.tall * 1.35))), known ? '' : UNSEEN); return cv; }

export function fishing(c: GameCtx) {
  const book = readBook(), met = SPECIES.filter((s) => (book[s.id] ?? 0) > 0).length;
  const art = h('div', { class: 'gr-book' }, h('p', { class: 'gr-book__n' }, `만난 물고기 ${met}/${SPECIES.length}`), h('ul', {}, ...SPECIES.map((s) => { const cm = Number(book[s.id]) || 0; return h('li', {}, pic(s, 96, 50, cm > 0), cm ? h('small', { class: 'num' }, `${tr(s.name)} ${cm}cm`) : null); })));
  intro(c, art, ['누르고 있다가 놓으면 그만큼 멀리 던져요', '가라앉을 때 누르면 그 깊이에서 멈춰요', '찌가 쑥 들어가면 바로 눌러 채요', '누르면 감기고, 줄이 팽팽해지면 놓아요'], () => cast(c));
}
function cast(c: GameCtx) {
  const s = new Fishing(), { cv, g } = canvas(W, H, '바다와 낚싯줄'), hud = board(['남은 시간', '큰 다섯 마리', '순위']), { el: word, say } = caller(c), calm = prefersReducedMotion(), act = big('누르고 있기', 'btn btn--lg btn--block');
  cv.classList.add('ark-cv', 'gr-sea'); const book = readBook(), fresh = new Set<string>(); let now = 0, done = false, label = '', rank = 5;
  hold(c, [cv, act], () => s.press(), () => s.release());
  const text = (t: string, x: number, y: number, size: number, color = INK, weight = 700) => { g.font = `${weight} ${size}px ${APP_FONT}`; g.textAlign = 'center'; g.fillStyle = color; g.fillText(tr(t), x, y); };
  const wave = (y: number, amp: number, sp: number, color: string) => { g.beginPath(); g.moveTo(0, H); g.lineTo(0, y); for (let x = 0; x <= W; x += 10) g.lineTo(x, y + Math.sin(x * .035 + now * sp) * amp); g.lineTo(W, H); g.closePath(); g.fillStyle = color; g.fill(); };

  function scene() {
    g.fillStyle = SKY; g.fillRect(0, 0, W, H); g.fillStyle = LIME; g.beginPath(); g.arc(262, SEA - 6, 34, 0, 7); g.fill();
    g.fillStyle = INK; g.fillRect(300, SEA - 40, 7, 40); g.fillRect(297, SEA - 48, 13, 9); // 먼 등대
    const k = calm ? 0 : 1; wave(SEA, 2.2 * k, 1.3, SEA1); wave(SEA + 62, 3 * k, .8, SEA2); wave(SEA + 128, 3 * k, .6, SEA3); wave(SEA + 192, 2 * k, .5, SEA4);
    g.fillStyle = INK; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W; x += 20) g.lineTo(x, floorAt(x) + Math.sin(x) * 3); g.lineTo(W, H); g.fill();
    for (const f of s.fish) if (f !== s.hooked) { g.save(); g.translate(f.x, f.y); if (f.vx < 0) g.scale(-1, 1); g.globalAlpha = Math.min(1, f.t * 2 + (f.mood === 'swim' ? 0 : 1)) * (f.mood === 'swim' ? .5 : .9); drawFish(g, f.sp, size(f.cm), f.y > SEA + 128 ? DEEP_INK : INK, calm ? 0 : Math.sin(now * 7 + f.id)); g.restore(); }
    // 방파제와 낚시꾼
    g.fillStyle = STONE; g.beginPath(); g.moveTo(0, SEA - 22); g.lineTo(74, SEA - 22); g.lineTo(96, H); g.lineTo(0, H); g.fill(); g.strokeStyle = STONE2; g.lineWidth = 2; g.beginPath(); for (let y = SEA + 22; y < H; y += 44) { g.moveTo(0, y); g.lineTo(74 + (y - SEA + 22) * .076, y); } g.stroke(); g.fillStyle = INK; g.fillRect(0, SEA - 26, 78, 5);
    const pull = s.phase === 'fight' ? s.tension * 13 : s.phase === 'power' ? -s.power * 16 : 0; g.fillStyle = INK; g.beginPath(); g.arc(34, SEA - 66, 8, 0, 7); g.fill(); g.fillStyle = LIME; g.fillRect(24, SEA - 76, 22, 6); g.fillStyle = INK; g.beginPath(); g.roundRect(26, SEA - 57, 16, 21, 6); g.fill(); g.fillRect(28, SEA - 40, 5, 15); g.fillRect(35, SEA - 40, 5, 15);
    g.strokeStyle = INK; g.lineWidth = 3; g.lineCap = 'round'; const tip = { x: TIP.x + pull * .3, y: TIP.y + pull }; g.beginPath(); g.moveTo(38, SEA - 46); g.quadraticCurveTo(66, SEA - 74, tip.x, tip.y); g.stroke();
    if (s.phase === 'power') { g.fillStyle = PAPER; g.beginPath(); g.roundRect(110, 16, 204, 18, 9); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); g.fillStyle = LIME; g.beginPath(); g.roundRect(113, 19, Math.max(12, 198 * s.power), 12, 6); g.fill(); text('가까이', 130, 52, 13); text('멀리', 298, 52, 13); }
    if (s.phase !== 'idle' && s.phase !== 'power' && s.phase !== 'show') hook(tip);
    if (s.phase === 'fight') tense();
    if (s.phase === 'show' && s.last) trophy();
  }
  const size = (cm: number) => 16 + cm * .42;
  function hook(tip: { x: number; y: number }) {
    const { x, y } = s.lure, f = s.fish.find((q) => q.mood === 'bite' || q.mood === 'nibble'), wet = s.phase !== 'fly'; g.strokeStyle = INK; g.lineWidth = 1.2;
    const by = SEA + (f?.mood === 'bite' ? 13 : f ? Math.abs(Math.sin(now * 14)) * 5 : calm ? 0 : Math.sin(now * 2) * 1.5) - 3;
    if (s.phase === 'fight') { g.beginPath(); g.moveTo(tip.x, tip.y); g.lineTo(x, y); g.stroke(); const q = s.hooked!; g.save(); g.translate(x, y); g.rotate(s.running && !calm ? Math.sin(now * 22) * .18 : -.15); g.scale(s.running ? 1 : -1, 1); drawFish(g, q.sp, size(q.cm), INK, calm ? 0 : Math.sin(now * 16) * 1.5); g.restore(); return; }
    g.beginPath(); g.moveTo(tip.x, tip.y); g.quadraticCurveTo((tip.x + x) / 2, wet ? Math.min(SEA - 14, by) : y - 6, x, wet ? by - 8 : y); g.stroke();
    if (!wet) { g.fillStyle = RED; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); return; }
    g.beginPath(); g.moveTo(x, by); g.lineTo(x, y); g.stroke(); g.fillStyle = PAPER; g.beginPath(); g.ellipse(x, by, 5, 9, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = RED; g.beginPath(); g.ellipse(x, by, 5, 9, 0, Math.PI, 0); g.fill();
    g.fillStyle = LIME; g.strokeStyle = INK; g.beginPath(); g.arc(x, y, 4.5, 0, 7); g.fill(); g.stroke();
    if (f?.mood === 'bite') { g.fillStyle = INK; g.beginPath(); g.roundRect(x - 26, by - 52, 52, 30, 15); g.fill(); text('지금!', x, by - 32, 15, PAPER); }
  }
  /** 줄 세기: 오른쪽 끝에 닿으면 끊어진다 */
  function tense() {
    const x = 20, w = W - 40, t = Math.min(1, s.tension), hot = t > .75; g.fillStyle = PAPER; g.beginPath(); g.roundRect(x, 12, w, 24, 12); g.fill(); g.fillStyle = hot ? RED : LIME; g.beginPath(); g.roundRect(x + 3, 15, Math.max(18, (w - 6) * t), 18, 9); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.roundRect(x, 12, w, 24, 12); g.moveTo(x + w * .75, 12); g.lineTo(x + w * .75, 36); g.stroke();
    text(hot ? '놓아요' : s.running ? '달아나요' : '줄 세기', W / 2, 29, 13);
  }
  function trophy() {
    const l = s.last!; g.fillStyle = PAPER; g.beginPath(); g.roundRect(30, 116, W - 60, 176, 20); g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
    g.save(); g.translate(W / 2, 184); drawFish(g, l.sp, l.sp.shape === 'octopus' ? 150 : l.sp.tall > .4 ? 190 : 230, '', 0); g.restore(); text(`${tr(l.sp.name)} ${l.cm}cm`, W / 2, 262, 20); if (fresh.has(l.sp.id)) text('처음 만났어요', W / 2, 281, 13, LIME_INK);
  }
  loop(c, (dt) => {
    now += dt; s.step(dt);
    for (const e of s.events) {
      if (e === 'cast') c.sfx('whoosh'); else if (e === 'splash') c.sfx('flip'); else if (e === 'nibble') c.sfx('tick'); else if (e === 'bite') { c.sfx('popup'); try { navigator.vibrate?.(60); } catch { /* 없어도 된다 */ } } else if (e === 'hook') c.sfx('hit');
      else if (e === 'early') { c.sfx('wrong'); say('너무 일찍 챘어요'); } else if (e === 'late') { c.sfx('wrong'); say('미끼만 먹고 갔어요'); } else if (e === 'snap') { c.sfx('lose'); say('줄이 끊어졌어요'); } else if (e === 'slip') { c.sfx('lose'); say('줄이 느슨해서 빠졌어요'); }
      else if (e === 'caught') { const l = s.last!, was = Number(book[l.sp.id]) || 0; c.sfx(was ? 'coin' : 'win'); if (was) fresh.delete(l.sp.id); else fresh.add(l.sp.id); if (l.cm > was) { book[l.sp.id] = l.cm; try { localStorage.setItem(BOOK, JSON.stringify(book)); } catch { /* 저장하지 못해도 이어 간다 */ } } }
    }
    s.events.length = 0; const r = s.rank; if (r !== rank && !s.over && s.bag.length) { if (r < rank) say(`${r}등으로 올라섰어요`); rank = r; }
    scene(); hud.set(clock(Math.ceil(s.time)), `${s.total}cm`, s.bag.length ? `${r}/5` : '-');
    const next = s.phase === 'idle' ? '누르고 있다가 놓아 던지기' : s.phase === 'power' ? '놓으면 던져요' : s.phase === 'sink' ? '여기서 멈추기' : s.phase === 'wait' ? '채기' : s.phase === 'fight' ? '누르면 감기' : s.phase === 'show' ? '다시 던지기' : '던지는 중'; if (next !== label) { label = next; act.textContent = tr(next); }
    if (s.over && !done) { done = true; c.sfx(r === 1 ? 'win' : 'lose'); say(`대회가 끝났어요. ${r}등이에요`); const t = setTimeout(() => c.end(s.total, `${r}등이에요. ${s.bag.length}마리를 낚았어요`, !s.bag.length), 1500); c.onDispose(() => clearTimeout(t)); return false; }
    return undefined;
  });
  c.stage.replaceChildren(hud.el, word, cv, act, h('p', { class: 'ark-tip' }, '같이 겨루는 네 사람은 컴퓨터예요'));
}
