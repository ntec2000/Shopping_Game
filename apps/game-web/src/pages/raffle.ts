import { api, type RaffleView } from '../api/index.ts';
import { fmtNum, h, toast, withBusy, tr } from '../ui/dom.ts';
import { play } from '../ui/sfx.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';

/** 주간 경품 응모: 매일 응모권 1장, 일요일 밤 9시 추첨. 응모권은 포인트로 살 수 없음 */
export function rafflePage(): Page {
  const el = h('div', {});
  const clock = h('b', { class: 'num' });
  let v: RaffleView | null = null;
  const tick = () => {
    if (!v) return;
    const t = Math.max(0, Math.floor((Date.parse(v.drawAt) - Date.now()) / 1000)), d = Math.floor(t / 86400), p = (n: number) => String(n).padStart(2, '0');
    clock.textContent = tr(t ? `${d ? `${d}일 ` : ''}${p(Math.floor(t / 3600) % 24)}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}` : '추첨 중');
  };
  const timer = window.setInterval(tick, 1000);
  async function load() {
    el.replaceChildren(loading(2));
    try { v = await api.raffle(); render(); } catch { el.replaceChildren(retryView(load)); }
  }
  function render() {
    const r = v!;
    const claim = h('button', { type: 'button', class: 'btn btn--block btn--lg', disabled: r.claimedToday || r.tickets >= r.cap }, r.claimedToday ? '오늘 응모권 받음' : r.tickets >= r.cap ? '이번 주 응모권을 다 모았어요' : '🎟️ 오늘 응모권 받기');
    claim.addEventListener('click', () => void withBusy(claim, async () => {
      try { v = await api.raffleClaim(); play('coin'); toast('응모권 1장을 받았어요'); render(); } catch (e) { showError(e); }
    }));
    const L = r.last;
    el.replaceChildren(h('div', {},
      h('section', { class: 'sheet', 'aria-labelledby': 'rf-h' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'rf-h' }, '주간 경품 응모'), h('span', { class: 'muted num' }, r.week)),
        h('p', { class: 'rf-clock' }, '추첨까지 ', clock, h('small', { class: 'muted' }, ' · 매주 일요일 밤 9시')),
        h('div', { class: 'rf-tickets', 'aria-label': `이번 주 응모권 ${r.tickets}장` }, ...Array.from({ length: r.cap }, (_, i) => h('span', { class: `rf-t${i < r.tickets ? ' is-on' : ''}`, 'aria-hidden': 'true' }, '🎟️'))),
        h('p', { class: 'muted num' }, `이번 주 ${r.tickets}/${r.cap}장 · 많을수록 당첨 확률이 올라가요 (한 사람 한 번만 당첨)`), claim),
      L ? h('section', { class: 'sheet', 'aria-labelledby': 'rf-l' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'rf-l' }, `지난주 결과 (${L.week})`), h('span', { class: 'muted num' }, `${fmtNum(L.entrants)}명 참여`)),
        L.myRank ? h('p', { class: 'rf-me' }, `🎉 ${L.myRank}등 당첨! ${fmtNum(L.myPoints)}P를 넣어 드렸어요`) : h('p', { class: 'muted' }, '지난주엔 당첨되지 않았어요. 이번 주에 다시 도전해요'),
        h('ol', { class: 'rf-wins' }, ...L.winners.map((w) => h('li', {}, h('b', {}, `${w.rank}등`), ` ${w.name} · ${fmtNum(w.points)}P`))),
        h('p', { class: 'muted rf-seed' }, `추첨 시드 ${L.seed} (같은 시드와 명단이면 누구나 같은 결과)`)) : null,
      h('section', { class: 'sheet', 'aria-labelledby': 'rf-p' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'rf-p' }, '이번 주 경품')),
        h('ul', { class: 'farm-missions' }, ...r.prizes.map((p) => h('li', {}, h('span', {}, `${p.rank}등 ${fmtNum(p.points)}P`), h('b', { class: 'num' }, `${p.count}명`))))),
      h('p', { class: 'notice' }, '응모는 무료예요. 응모권은 매일 들르면 받고, 포인트나 돈으로 살 수 없어요. 당첨 포인트는 추첨 뒤 처음 들어올 때 자동으로 들어가요.')));
    tick();
    if (L?.myRank) void refreshPoints();
  }
  void load();
  return { title: '주간 경품 응모', el, dispose: () => clearInterval(timer) };
}
