import { h, toast } from '../ui/dom.ts';
import { play } from '../ui/sfx.ts';
import type { Page } from '../ui/shell.ts';
import { kstDay } from '../farm/farm.ts';
import { PRIZES, WEEK_CAP, drawAt, drawWinners, weekKey, type Entry } from '../raffle/raffle.ts';

const KEY = 'kkb-raffle-preview';
interface Mine { week: string; days: string[] }
const load = (week: string): Mine => { try { const m = JSON.parse(localStorage.getItem(KEY) || 'null') as Mine | null; return m?.week === week ? m : { week, days: [] }; } catch { return { week, days: [] }; } };

/** 주간 경품 응모 (미리보기): 매일 응모권 1장, 일요일 21시 공개 추첨. 응모권은 포인트로 살 수 없음 */
export function rafflePage(): Page {
  const week = weekKey();
  let me = load(week);
  const el = h('div', {});
  const clock = h('b', { class: 'num' });
  const tick = () => { const t = Math.max(0, Math.floor((drawAt() - Date.now()) / 1000)), d = Math.floor(t / 86400), p = (n: number) => String(n).padStart(2, '0');
    clock.textContent = `${d ? `${d}일 ` : ''}${p(Math.floor(t / 3600) % 24)}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}`; };
  const timer = window.setInterval(tick, 1000);
  const result = h('div', { class: 'rf-result', 'aria-live': 'polite' });

  const simulate = () => {
    // 가상 참여자 199명 + 나. 실제 추첨은 서버가 같은 방식(공개 시드)으로 한다
    const entries: Entry[] = Array.from({ length: 199 }, (_, i) => ({ id: `입찰자 ${String(1000 + i * 37 % 9000)}`, tickets: 1 + ((i * 7) % WEEK_CAP) }));
    entries.push({ id: '나', tickets: me.days.length });
    const seed = `${week}-${Date.now()}`;
    const wins = drawWinners(seed, entries);
    const mine = wins.find((w) => w.id === '나');
    play(mine ? 'win' : 'tap');
    result.replaceChildren(h('p', { class: 'muted' }, `가상 추첨 (시드 ${seed.slice(-6)})`), mine ? h('p', { class: 'rf-me' }, `🎉 ${mine.rank}등 ${mine.prize} 당첨!`) : h('p', {}, '이번엔 아쉽게 꽝이에요'),
      h('ol', { class: 'rf-wins' }, ...wins.slice(0, 6).map((w) => h('li', {}, h('b', {}, `${w.rank}등`), ` ${w.id} · ${w.prize}`))));
  };

  function render() {
    const today = kstDay(), got = me.days.includes(today);
    const claim = h('button', { type: 'button', class: 'btn btn--block btn--lg', disabled: got || me.days.length >= WEEK_CAP, onclick: () => {
      me = { week, days: [...me.days, today] }; try { localStorage.setItem(KEY, JSON.stringify(me)); } catch { /* 무시 */ }
      play('coin'); toast('응모권 1장을 받았어요'); render(); } }, got ? '오늘 응모권 받음' : '오늘 응모권 받기');
    el.replaceChildren(
      h('section', { class: 'sheet', 'aria-labelledby': 'rf-h' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'rf-h' }, '주간 경품 응모'), h('span', { class: 'pill' }, '미리보기')),
        h('p', { class: 'rf-clock' }, '추첨까지 ', clock, h('small', { class: 'muted' }, ' · 매주 일요일 밤 9시')),
        h('div', { class: 'rf-tickets', 'aria-label': `이번 주 응모권 ${me.days.length}장` }, ...Array.from({ length: WEEK_CAP }, (_, i) => h('span', { class: `rf-t${i < me.days.length ? ' is-on' : ''}`, 'aria-hidden': 'true' }, '🎟️'))),
        h('p', { class: 'muted num' }, `이번 주 ${me.days.length}/${WEEK_CAP}장 · 많을수록 당첨 확률이 올라가요 (한 사람 한 번만 당첨)`),
        claim,
        h('button', { type: 'button', class: 'btn btn--line btn--block', disabled: me.days.length === 0, onclick: simulate }, '가상 추첨 해 보기'), result),
      h('section', { class: 'sheet', 'aria-labelledby': 'rf-p' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'rf-p' }, '이번 주 경품 (예시)')),
        h('ul', { class: 'farm-missions' }, ...PRIZES.map((p) => h('li', {}, h('span', {}, `${p.rank}등 ${p.name}`), h('b', { class: 'num' }, `${p.count}명`))))),
      h('p', { class: 'notice' }, '응모는 무료예요. 응모권은 매일 들르면 받고, 포인트나 돈으로 살 수 없어요. 미리보기라 실제 경품은 주지 않아요.'));
    tick();
  }
  render();
  return { title: '주간 경품 응모', el, dispose: () => clearInterval(timer) };
}
