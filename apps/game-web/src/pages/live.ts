import { auctionHub } from './tops-talk.ts';
import { TALK } from '../talk/flag.ts';
import { play } from '../ui/sfx.ts';
import { api, ApiFailure, type LiveOverview, type LiveRound } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { fmtNum, fmtWon, h, prefersReducedMotion, toast, withBusy, tr, locale, raw } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { rememberLive } from '../ui/live-remind.ts';
import { inviteButton } from '../ui/invite-share.ts';
import { exTag, loading, retryView, showError } from './common.ts';
import { auctionTabs } from './bid.ts';
import { priceChart } from '../ui/pricechart.ts';

const POLL_MS = 2000;
const hm = new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false });
const hms = new Intl.DateTimeFormat(locale(), { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const mmss = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
const hueOf = (id: string) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

function art(r: LiveRound, cls: string) {
  const el = h('div', { class: `aart ${cls}`, role: 'img', 'aria-label': `${r.item.name} 예시 그림` },
    h('i', { 'aria-hidden': 'true' }, r.item.emoji ?? '🎁'), h('span', { class: 'aart__tag' }, '예시'));
  el.style.setProperty('--hue', String(hueOf(r.item.id)));
  return el;
}

/** 실시간 경매: 15분마다 한 회차, 모두 같은 가격을 본다. 2초마다 서버 상태를 다시 받고, 시계는 서버 시각 기준으로 센다. */
export function livePage(): Page {
  const el = h('div', { class: 'live' });
  let data: LiveOverview | null = null, skew = 0, poll = 0, tick = 0, lastPrice = 0, disposed = false;
  const serverNow = () => Date.now() + skew;

  // 화면 조각 (상태가 바뀔 때만 다시 그린다)
  const priceEl = h('p', { class: 'lv__price num', 'aria-live': 'off' });
  const nextEl = h('p', { class: 'lv__next num' });
  const barFill = h('i', {});
  const chartBox = h('div', { class: 'pchart-wrap lv__chart' });
  const clockEl = h('span', { class: 'lv__clock num' });
  const nextClock = h('b', { class: 'num' });
  let shownKey = '';
  // 2초마다 바뀌는 부분(참가자 수·기록)은 자리만 두고 내용을 바꾼다 (버튼 포커스 유지)
  const curCounts = h('p', { class: 'lv__counts num' }), nextCounts = h('p', { class: 'lv__counts num' });
  const logBox = h('div', {});

  async function load(first = false) {
    if (first) el.replaceChildren(loading(3));
    try {
      const t0 = Date.now();
      const d = await api.live();
      if (disposed) return;
      skew = Date.parse(d.now) - Math.round((t0 + Date.now()) / 2);
      data = d; render();
    } catch (e) { if (first) el.replaceChildren(retryView(() => load(true))); else if (!(e instanceof ApiFailure)) { /* 잠깐 끊김: 다음 폴링에서 다시 */ } }
  }

  function render() {
    if (!data) return;
    const c = data.current, n = data.next;
    const key = `${c.id}:${c.status}:${c.winner?.kind ?? ''}:${c.registered}:${n.id}:${n.status}:${n.registered}`;
    if (key !== shownKey) {
      shownKey = key;
      el.replaceChildren(
        ...(TALK ? [auctionHub('live'), h('p', { class: 'notice' }, '실시간 경매는 15분마다 열려요. 가격이 내려가다 먼저 누른 사람이 가져가요.'), ...(c.status === 'live' ? [liveCard(c), upcomingCard(n)] : [upcomingCard(n), h('a', { class: 'btn btn--line btn--block', href: '#/game' }, '경매 게임 보기'), resultCard(c)]), auctionTabs('live')]
          : [auctionTabs('live'), c.status === 'live' ? liveCard(c) : resultCard(c), upcomingCard(n)]),
        logCard(),
        h('section', { class: 'sheet lv__rules', 'aria-labelledby': 'lv-rules' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'lv-rules' }, '이렇게 진행돼요')),
          h('ul', { class: 'how' },
            h('li', {}, `${data.policy.periodMin}분마다(매시 00·15·30·45분) 시작하고, 시작 ${data.policy.preMin}분 전부터 미리 신청할 수 있어요.`),
            h('li', {}, '10분 동안 5초마다 가격이 내려가요. 가장 먼저 "지금 낙찰"을 누른 한 명이 낙찰돼요.'),
            h('li', {}, `참가하면 ${fmtNum(data.policy.joinPoints)}P, 낙찰하면 ${fmtNum(data.policy.winPoints)}P를 받아요. 실제 상품 구매는 아니에요.`),
            h('li', {}, '입찰자 수와 경매 기록에는 AI 참여자가 포함돼요. AI가 사람보다 먼저 낙찰할 수 있어요.')),
          h('a', { class: 'link', href: '#/game' }, '혼자 하는 경매 할인 게임도 있어요')));
    }
    fillCounts(curCounts, c); fillCounts(nextCounts, n);
    const lr = c.status === 'live' || n.status !== 'open' ? c : n;
    logBox.replaceChildren(lr.log.length ? h('ol', { class: 'lv-log' }, ...lr.log.map((e) => h('li', { class: `is-${e.kind}` },
      h('time', { class: 'num', datetime: e.at }, hms.format(new Date(e.at))), h('span', {}, e.kind === 'ai' ? h('b', {}, raw('AI ')) : null, e.text))))
      : h('p', { class: 'muted' }, '신청이 열리면 기록이 보여요.'));
    paintLive();
  }

  function fillCounts(el2: HTMLElement, r: LiveRound) {
    const total = r.real + r.ai, prev = Number(el2.dataset.n || total);
    el2.dataset.n = String(total);
    const diff = total - prev;
    el2.replaceChildren(...[
      h('span', { class: 'lv__real' }, '입찰자 ', h('b', {}, fmtNum(total)), '명'), r.ai ? h('span', {}, `이 가운데 AI ${fmtNum(r.ai)}명`) : null, // 동시 접속 수는 서버가 실제로 세지 않고 지어낸 수라 보이지 않는다
      diff ? h('span', { class: `lv__diff ${diff > 0 ? 'is-up' : 'is-down'}` }, `${diff > 0 ? '▲' : '▼'}${fmtNum(Math.abs(diff))}`) : null].filter((x): x is HTMLSpanElement => !!x));
  }

  function liveCard(r: LiveRound) {
    const btn = h('button', { class: 'btn btn--mint btn--block btn--lg', type: 'button' }, '지금 낙찰');
    btn.addEventListener('click', () => withBusy(btn, async () => {
      try {
        const res = await api.liveBuy(r.id); haptic('success', false); play('win');
        toast(`낙찰! ${fmtWon(res.round.winner?.price ?? r.price)} · +${fmtNum(res.credited)}P`);
        void refreshPoints(res.points); data && (data.current = res.round); render();
      } catch (e) { showError(e); void load(); }
    }));
    const bar = h('div', { class: 'lv__bar', 'aria-hidden': 'true' }, barFill);
    return h('section', { class: 'lv lv--live', 'aria-labelledby': 'lv-now' },
      h('div', { class: 'lv__top' }, h('span', { class: 'lv__dot' }, '진행 중'), clockEl),
      h('div', { class: 'lv__body' }, art(r, 'lv__art'),
        h('div', {}, h('h2', { id: 'lv-now', class: 'lv__name' }, r.item.name),
          h('p', { class: 'lv__from num' }, h('s', {}, fmtWon(r.startPrice)), ` → 최저 ${fmtWon(r.floorPrice)}`),
          priceEl, nextEl, exTag('예시 상품·가격'))),
      bar, chartBox, curCounts, btn);
  }

  function resultCard(r: LiveRound) {
    const w = r.winner;
    const msg = !w ? '낙찰자 없이 끝났어요' : w.kind === 'ME' ? '내가 낙찰했어요!' : w.kind === 'AI' ? 'AI 참여자가 낙찰했어요' : `${w.label}님이 낙찰했어요`;
    return h('section', { class: `lv lv--done${w?.kind === 'ME' ? ' is-me' : ''}`, 'aria-labelledby': 'lv-res' },
      h('div', { class: 'lv__top' }, h('span', { class: 'lv__tag' }, `${hm.format(new Date(r.startsAt))} 회차 결과`)),
      h('div', { class: 'lv__body' }, art(r, 'lv__art'),
        h('div', {}, h('h2', { id: 'lv-res', class: 'lv__name' }, r.item.name),
          h('p', { class: 'lv__win' }, msg),
          w ? h('p', { class: 'lv__price lv__price--sm num' }, fmtWon(w.price)) : null, exTag('예시 상품·가격'))),
      curCounts);
  }

  function upcomingCard(r: LiveRound) {
    const btn = h('button', { class: 'btn btn--block', type: 'button', disabled: r.status === 'soon' || r.registered },
      r.registered ? '신청 완료 · 시작하면 알려 드려요' : r.status === 'soon' ? `${hm.format(new Date(r.opensAt))}부터 신청할 수 있어요` : `미리 신청하고 ${fmtNum(data!.policy.joinPoints)}P 받기`);
    btn.addEventListener('click', () => withBusy(btn, async () => {
      try {
        const res = await api.liveRegister(r.id); haptic('success');
        rememberLive(r.id, r.startsAt);
        toast(res.credited ? `신청했어요 · +${fmtNum(res.credited)}P` : '신청했어요');
        void refreshPoints(res.points); data && (data.next = res.round); render();
      } catch (e) { showError(e); void load(); }
    }));
    return h('section', { class: 'sheet lv-next', 'aria-labelledby': 'lv-next' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'lv-next' }, `다음 경매 ${hm.format(new Date(r.startsAt))}`), h('span', { class: 'lv-next__in' }, nextClock, ' 후 시작')),
      h('div', { class: 'lv-next__row' }, art(r, 'aart--sm'),
        h('div', {}, h('p', { class: 'lot__name' }, r.item.name), h('p', { class: 'lot__price num' }, `시작가 ${fmtWon(r.startPrice)}`), nextCounts)),
      btn, r.status === 'open' ? inviteButton('#/live', r.item.name, `${hm.format(new Date(r.startsAt))}에 시작해요`, r.startsAt) : null);
  }

  function logCard() {
    return h('section', { class: 'sheet', 'aria-labelledby': 'lv-log' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'lv-log' }, '경매 기록'), null), logBox);
  }

  /** 250ms마다: 시계·다음 가격까지 남은 시간. 가격 자체는 서버 단계(step)로 계산 */
  function paintLive() {
    if (!data) return;
    const now = serverNow(), c = data.current, n = data.next;
    nextClock.textContent = mmss(Date.parse(n.startsAt) - now);
    if (c.status !== 'live') return;
    const start = Date.parse(c.startsAt), step = Math.min(c.steps, Math.max(c.step, Math.floor((now - start) / c.tickMs)));
    const k = (c.startPrice - c.floorPrice) || 1;
    const price = Math.floor((c.startPrice - Math.floor(((c.startPrice - c.floorPrice) * step) / c.steps)) / 100) * 100;
    if (price !== lastPrice) {
      priceEl.textContent = fmtWon(price);
      if (lastPrice) play('tick');
      if (lastPrice && !prefersReducedMotion()) priceEl.animate([{ transform: 'translateY(-6px)', color: 'var(--mint-ink)' }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.23,1,.32,1)' });
      lastPrice = price;
      // 가격 그래프: 시작가 → 지금 단계까지 계단 선 + 최저가 점선
      const pts: [number, number][] = [];
      for (let i = 0; i <= step; i++) { const t = start + i * c.tickMs, v = Math.floor((c.startPrice - Math.floor(((c.startPrice - c.floorPrice) * i) / c.steps)) / 100) * 100; if (i) pts.push([t, pts.at(-1)![1]]); pts.push([t, v]); }
      pts.push([now, price]);
      chartBox.replaceChildren(priceChart(pts, { floor: c.floorPrice, label: `가격 그래프: ${fmtWon(c.startPrice)}에서 지금 ${fmtWon(price)}`, color: 'var(--ink)' }),
        h('p', {}, h('span', {}, '실선: 지금 가격'), h('span', {}, '점선: 최저가')));
    }
    barFill.style.width = `${((c.startPrice - price) / k) * 100}%`;
    const toNext = start + (step + 1) * c.tickMs - now;
    nextEl.textContent = tr(step >= c.steps ? '최저가예요' : `${Math.ceil(toNext / 1000)}초 후 ${fmtWon(Math.floor((c.startPrice - Math.floor(((c.startPrice - c.floorPrice) * (step + 1)) / c.steps)) / 100) * 100)}`);
    clockEl.textContent = tr(`남은 시간 ${mmss(Date.parse(c.endsAt) - now)}`);
  }

  const onVis = () => { if (!document.hidden) void load(); };
  document.addEventListener('visibilitychange', onVis);
  void load(true);
  poll = window.setInterval(() => { if (!document.hidden) void load(); }, POLL_MS);
  tick = window.setInterval(paintLive, 250);
  return {
    el, title: '실시간 경매',
    dispose: () => { disposed = true; clearInterval(poll); clearInterval(tick); document.removeEventListener('visibilitychange', onVis); },
  };
}
