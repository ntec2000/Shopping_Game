import { api, type RewardSummary } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { fmtClock, fmtNum, fmtPoint, fmtWon, h, svg, toast, withBusy, set } from '../ui/dom.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { everySecond, loading, retryView, showError, thumb } from './common.ts';
import { GAMES } from './play.ts';

export function homePage(): Page {
  const el = h('div', {});
  let stopTick = () => {};
  let s: RewardSummary | null = null;

  const coin = () => h('span', { class: 'coin', 'aria-hidden': 'true' }, 'P');
  const reward = (p: number, prefix = '') => h('div', { class: 'row__reward num' }, coin(), `${prefix}${fmtNum(p)}`);

  async function act(btn: HTMLButtonElement, fn: () => Promise<RewardSummary>, ok: string) {
    await withBusy(btn, async () => {
      try { s = await fn(); haptic('success'); toast(ok); render(); void refreshPoints(s.points); }
      catch (e) { showError(e); }
    });
  }

  function wallet(sum: RewardSummary) {
    const mark = svg('svg', { class: 'wallet__mark', viewBox: '0 0 100 100', 'aria-hidden': 'true' },
      svg('path', { d: 'M10 14 H52 a12 12 0 0 1 12 12 V72', fill: 'none', stroke: '#30D1B4', 'stroke-width': 16, 'stroke-linecap': 'round' }),
      svg('path', { d: 'M36 34 H78 a12 12 0 0 1 12 12 V90', fill: 'none', stroke: '#A58BF2', 'stroke-width': 16, 'stroke-linecap': 'round' }));
    return h('section', { class: 'wallet', 'aria-label': '내 포인트' }, mark,
      h('p', { class: 'wallet__label' }, '내 포인트'),
      h('p', { class: 'wallet__amount num' }, fmtPoint(sum.points)),
      h('p', { class: 'wallet__sub num' }, `게임 아이템 할인권 ${sum.coupons}장`),
      h('div', { class: 'wallet__actions' },
        h('a', { class: 'btn', href: '#/exchange', role: 'button', style: undefined }, '할인권으로 교환'),
        h('a', { class: 'btn btn--line', href: '#/history', role: 'button' }, '적립 내역')));
  }

  function auctionRow() {
    const wrap = h('div', { class: 'feature' });
    void api.auctions().then((list) => {
      const a = list[0];
      if (!a) return;
      wrap.replaceChildren(
        h('div', {},
          h('p', { class: 'feature__kicker' }, '오늘의 경매 게임'),
          h('p', { class: 'feature__name' }, a.name),
          h('div', { class: 'feature__price num' }, h('s', {}, fmtWon(a.startPrice)), h('strong', {}, '원하는 가격까지 깎아 보세요'))),
        thumb(a.thumb, a.hue));
      wrap.append(h('a', { class: 'btn btn--block row__wide', href: `#/game/${a.id}`, role: 'button', style: undefined }, '가격 깎으러 가기'), h('a', { class: 'link row__wide', href: '#/play' }, '카드 뒤집기·상품 격파 게임도 있어요'));
    }).catch(() => wrap.replaceChildren());
    wrap.style.gridTemplateColumns = '1fr auto';
    return wrap;
  }

  function attendanceRow(sum: RewardSummary) {
    const a = sum.attendance;
    const todayIdx = a.todayClaimed ? a.streak - 1 : a.streak % 7;
    const total = a.rewards.reduce((x, y) => x + y, 0);
    const btn = h('button', { class: 'btn', type: 'button', disabled: a.todayClaimed }, a.todayClaimed ? '받았어요' : '출석하기');
    btn.addEventListener('click', () => act(btn, () => api.claimAttendance(), '출석 포인트를 받았어요'));
    const days = h('ol', { class: 'days', 'aria-label': '7일 출석 현황' }, ...a.rewards.map((p, i) => {
      const done = i < (a.todayClaimed ? a.streak : a.streak % 7);
      const today = i === todayIdx;
      return h('li', { class: `day${done ? ' day--done' : ''}${today ? ' day--today' : ''}${i === 6 ? ' day--big' : ''}`, 'aria-label': `${i + 1}일차 ${fmtNum(p)}포인트${done ? ', 받음' : today ? ', 오늘' : ''}` },
        today ? '오늘' : `${i + 1}일차`, h('div', { class: 'day__dot' }, done ? '✓' : 'P'), h('b', { class: 'num' }, fmtNum(p)));
    }));
    days.style.listStyle = 'none'; days.style.padding = '0';
    return h('div', { class: 'row' },
      h('div', {}, h('p', { class: 'row__title' }, '7일 연속 출석하면 최대'), reward(total), h('p', { class: 'row__meta' }, a.periodLabel)),
      btn, h('div', { class: 'row__wide' }, days));
  }

  function timerRow(sum: RewardSummary) {
    const t = sum.timer;
    const btn = h('button', { class: 'btn', type: 'button' });
    const meta = h('p', { class: 'row__meta num' }, `오늘 ${t.claimedToday}/${t.dailyLimit}번 받았어요`);
    const paint = () => {
      const left = t.nextClaimAt ? Date.parse(t.nextClaimAt) - Date.now() : 0;
      if (t.state === 'limit') { btn.disabled = true; btn.textContent = '내일 다시'; return; }
      if (t.state === 'idle') { btn.disabled = false; btn.textContent = '타이머 시작'; return; }
      if (left > 0) { btn.disabled = true; btn.textContent = fmtClock(left); btn.setAttribute('aria-label', `${Math.ceil(left / 60000)}분 후 받을 수 있어요`); }
      else { btn.disabled = false; btn.textContent = '받기'; btn.removeAttribute('aria-label'); }
    };
    paint();
    tickers.push(paint);
    btn.addEventListener('click', () => {
      if (t.state === 'idle') void act(btn, () => api.startTimer(), '20분 뒤에 받을 수 있어요');
      else void act(btn, () => api.claimTimer(), `${t.reward}포인트를 받았어요`);
    });
    return h('div', { class: 'row' }, h('div', {}, h('p', { class: 'row__title' }, '20분마다 찾아오는 타임 혜택'), reward(t.reward), meta), btn);
  }

  function videoRow(sum: RewardSummary) {
    const v = sum.video;
    const max = v.milestones.at(-1)!.minutes;
    const totalMax = v.dailyLimitUnits * v.pointsPerUnit + v.milestones.reduce((a, m) => a + m.points, 0);
    const fill = h('i', {}); fill.style.width = `${Math.min(100, (v.todayUnits / max) * 100)}%`;
    return h('div', { class: 'row' },
      h('div', {}, h('p', { class: 'row__title' }, '영상 보고 받기, 하루 최대'), reward(totalMax),
        h('p', { class: 'row__meta num' }, `1분 볼 때마다 ${v.pointsPerUnit}P · 오늘 ${v.todayUnits}분 인정`)),
      h('a', { class: 'btn', href: '#/videos', role: 'button' }, '시청하기'),
      h('div', { class: 'row__wide miles' },
        h('div', { class: 'track track--mint', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': v.todayUnits, 'aria-label': '오늘 영상 시청 시간' }, fill),
        h('div', { class: 'miles__labels num' }, ...v.milestones.map((m) => h('span', {}, h('b', {}, `+${fmtNum(m.points)}`), `${m.minutes}분`)))));
  }

  function reserveRow(sum: RewardSummary) {
    const r = sum.reserve;
    const stage = r.state === 'none' ? 0 : r.state === 'reserved' ? 1 : 2;
    const btn = h('button', { class: 'btn', type: 'button', disabled: r.state === 'reserved' }, ['예약하기', '내일 받기', '받기'][stage]!);
    btn.addEventListener('click', () => stage === 0
      ? act(btn, () => api.reserveTomorrow(), '예약했어요. 내일 다시 오세요')
      : act(btn, () => api.claimReserve(), '예약 보상을 받았어요'));
    const steps = ['예약하기', '기다리기', '받기'].map((label, i) =>
      h('li', { class: `step${i < stage ? ' step--done' : i === stage ? ' step--on' : ''}` }, label));
    const ol = h('ol', { class: 'steps', 'aria-label': '예약 단계' }, ...steps);
    ol.style.listStyle = 'none'; ol.style.padding = '0';
    return h('div', { class: 'row' }, h('div', {}, h('p', { class: 'row__title' }, '오늘 예약하고 내일 받기'), reward(r.reward)), btn, h('div', { class: 'row__wide' }, ol));
  }

  function inviteRow(sum: RewardSummary) {
    const input = h('input', { class: 'input', id: 'invite', inputmode: 'text', autocomplete: 'off', maxlength: 12, placeholder: '코드 입력', 'aria-label': '친구에게 받은 초대 코드', disabled: sum.invite.applied });
    const btn = h('button', { class: 'btn btn--ghost', type: 'button', disabled: sum.invite.applied }, sum.invite.applied ? '입력 완료' : '확인');
    btn.addEventListener('click', () => act(btn, () => api.applyInvite(input.value), '초대 보상을 받았어요'));
    return h('div', { class: 'row' },
      h('div', { class: 'row__wide' }, h('p', { class: 'row__title' }, '친구에게 받은 초대 코드 입력'), reward(sum.invite.reward),
        h('p', { class: 'row__meta' }, '코드는 계정당 한 번만 입력할 수 있어요.'), h('div', { class: 'invite' }, input, btn)));
  }

  const tickers: (() => void)[] = [];
  function render() {
    if (!s) return;
    tickers.length = 0;
    set(el, 
      wallet(s),
      api.mode === 'mock' ? h('p', { class: 'mock-note' }, h('b', {}, '개발용 화면'), '실제 포인트·할인권이 지급되지 않습니다.') : null,
      h('section', { class: 'sheet', 'aria-labelledby': 'games' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'games' }, '게임하고 포인트 받기'), h('a', { class: 'link', href: '#/play' }, '전체 보기')),
        h('div', { class: 'games games--home' }, ...GAMES.map((g) => h('a', { class: `game game--${g.tone}`, href: g.href },
          h('span', { class: 'game__badge num' }, g.badge), h('p', { class: 'game__name' }, g.name))))),
      h('section', { class: 'sheet', 'aria-labelledby': 'missions' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'missions' }, '오늘의 미션')),
        auctionRow(), attendanceRow(s), timerRow(s), videoRow(s), reserveRow(s), inviteRow(s)),
      h('p', { class: 'foot' }, '포인트는 까까바 할인권으로만 교환할 수 있고 현금으로 바꿀 수 없습니다. 하루 적립 한도와 이벤트 조건은 바뀔 수 있습니다. ',
        h('a', { href: '#/history' }, '이용 조건 보기')));
  }

  async function load() {
    set(el, loading(4));
    try { s = await api.summary(); render(); } catch { set(el, retryView(load)); }
  }
  void load();
  stopTick = everySecond(() => tickers.forEach((f) => f()));
  return { el, dispose: () => stopTick() };
}
