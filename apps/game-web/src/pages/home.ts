import { shownNum } from '../ui/shown.ts';
import { attendToday, type Overview } from '../perks/rules.ts';
import { homeBanners, maybeShowPopup } from '../market/widgets.ts';
import { api, type RewardSummary } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { shouldShowDailyPopup } from '../ui/daily-popup.ts';
import { fmtClock, fmtNum, fmtPoint, fmtWon, h, prefersReducedMotion, toast, withBusy, set, tr } from '../ui/dom.ts';
import { burst } from '../ui/fx.ts';
import { refreshPoints, type Page } from '../ui/shell.ts';
import { everySecond, exTag, loading, retryView, showError } from './common.ts';
import { GAMES } from './games-list.ts';
import { stampBoard, stampDates } from '../ui/stamp.ts';
import { modalOpen, openModal } from '../ui/modal.ts';
import { adFeed, maybeShowNotices } from '../ui/ads.ts';
import { kstDay } from '../config.ts';
import { introPending, openIntro } from '../ui/intro.ts';
import { featureOn } from '../ui/features.ts';
import { homeHero } from '../ui/hero.ts';
import { homeTop } from './home-top.ts';
import { TALK } from '../talk/flag.ts';

export function homePage(): Page {
  const el = h('div', {});
  const faceSlot = h('div', {}), pass = h('div', {}), widgets = h('div', {});
  if (TALK) { // 첫 화면 무게를 늘리지 않게 나중에. 멤버십 카드는 위에, 내 위젯은 화면 맨 아래에
    void import('../ui/mem-card.ts').then((m) => { pass.append(m.memCard()); top.el.querySelector('.k-find')?.after(pass); }, () => {});
    void import('../ui/widgets.ts').then((m) => widgets.append(m.widgetBoard('home')), () => {});
  }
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

  /** 홈 맨 위: 오늘 받을 혜택과 내 포인트 (2안 디자인 · 기능은 예전 지갑과 같음) */
  let lastPoints: number | null = null;
  function wallet(sum: RewardSummary) {
    const a = sum.attendance, per = a.rewards[0] ?? 0;
    const up = lastPoints !== null && sum.points > lastPoints; lastPoints = sum.points;
    const amount = h('p', { class: `wallet__amount num${up ? ' is-up' : ''}` }, fmtPoint(sum.points));
    const go = a.todayClaimed
      ? h('a', { class: 'btn btn--block', href: '#/exchange', role: 'button' }, TALK ? '까까바 앱으로 보내기' : '포인트 쓰기')
      : h('button', { class: 'btn btn--block', type: 'button', 'data-feature': 'attendance' }, `출석하고 ${fmtNum(per)}P 받기`);
    if (!a.todayClaimed) go.addEventListener('click', () => openAttendance(s!));
    return h('section', { class: 'wallet', 'aria-label': '오늘 받을 혜택과 내 포인트' },
      h('div', { class: 'wallet__today' },
        h('p', { class: 'wallet__label' }, a.todayClaimed ? '오늘 출석 완료' : '오늘 출석하면'),
        h('p', { class: 'wallet__gain num' }, a.todayClaimed ? `${a.streak}일째 출석 중` : `+${fmtNum(per)}P`),
        exTag()),
      h('div', { class: 'wallet__mine' },
        h('p', { class: 'wallet__label' }, '내 포인트'), amount,
        TALK ? null : h('p', { class: 'wallet__sub num' }, `보유 할인권 ${fmtNum(sum.coupons)}장`)),
      go,
      todayBar(sum),
      h('div', { class: 'wallet__actions' },
        a.todayClaimed ? null : h('a', { class: 'btn btn--line', href: '#/exchange', role: 'button' }, TALK ? '까까바 앱으로 보내기' : '포인트 쓰기'),
        h('a', { class: 'btn btn--line', href: '#/history', role: 'button' }, '적립 내역')));
  }

  /** 오늘 적립 막대: 0 ~ 하루 한도 (매일 0시에 새로 시작, 모은 포인트는 그대로) */
  function todayBar(sum: RewardSummary) {
    const t = sum.today, k = Math.min(1, t.earned / t.cap);
    const fill = h('i', {}); fill.style.width = `${k * 100}%`;
    return h('div', { class: 'today' },
      h('div', { class: 'today__row num' }, h('span', {}, '오늘 모은 포인트'), h('b', {}, `${fmtNum(t.earned)} / ${fmtNum(t.cap)}P`)),
      h('div', { class: 'today__bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': t.cap, 'aria-valuenow': t.earned, 'aria-label': '오늘 적립 한도' }, fill),
      h('p', { class: 'today__hint' }, k >= 1 ? '오늘 적립을 모두 채웠어요. 내일 0시에 다시 모을 수 있어요' : `하루 최대 ${shownNum('daily.total', 50000)}P까지 모을 수 있어요 (출석은 별도)`));
  }

  /** 실시간 경매 안내: 진행 중이면 지금 가격, 아니면 다음 회차까지 남은 시간 */
  function auctionRow() {
    const wrap = h('div', { class: 'feature' });
    const clock = h('b', { class: 'num' });
    void api.live().then((d) => {
      const r = d.current.status === 'live' ? d.current : d.next;
      const live = r === d.current;
      const start = Date.parse(r.startsAt), skew = Date.parse(d.now) - Date.now();
      tickers.push(() => { const s = Math.max(0, Math.ceil((start - Date.now() - skew) / 1000)); clock.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; });
      wrap.replaceChildren(
        h('div', {},
          h('p', { class: 'feature__kicker' }, live ? '실시간 경매 진행 중' : '다음 실시간 경매'),
          h('p', { class: 'feature__name' }, r.item.name),
          h('div', { class: 'feature__price num' }, live ? h('strong', {}, `지금 ${fmtWon(r.price)}`) : h('strong', {}, clock, ' 후 시작'), h('span', {}, `입찰자 ${fmtNum(r.real + r.ai)}명`, r.ai ? ` · ${tr(`이 가운데 AI ${fmtNum(r.ai)}명`)}` : '')),
          exTag('예시 상품·가격')),
        h('a', { class: 'btn btn--block row__wide', href: '#/live', role: 'button' }, live ? '경매 보러 가기' : r.registered ? '신청 완료 · 경매 보기' : '미리 신청하기'));
    }).catch(() => wrap.replaceChildren());
    return wrap;
  }

  /** 출석: 홈에는 날짜 도장판, 누르면 팝업에서 도장을 쾅 찍는다 (하루 한 번은 홈을 열 때 자동으로 팝업) */
  function attendanceBoard(sum: RewardSummary, onStamp: () => Promise<number | null>) {
    const a = sum.attendance;
    const filled = a.todayClaimed ? a.streak : a.streak % 7;
    return stampBoard({ filled, todayDone: a.todayClaimed, today: attendToday(a).base, bonus: a.weekBonus,
      dates: stampDates(a.todayClaimed ? Math.max(0, a.streak - 1) : a.streak % 7), onStamp });
  }
  function openAttendance(sum: RewardSummary) {
    let got: number | null = null;
    const amount = h('b', { class: 'att__amt num' }, '');
    const board = attendanceBoard(sum, async () => {
      try {
        const before = s!.points;
        s = await api.claimAttendance(); haptic('success'); got = s.points - before;
        return s.attendance.streak;
      } catch (e) { showError(e); return null; }
    });
    const card = h('div', { class: 'att' },
      h('div', { class: 'att__hero', 'aria-hidden': 'true' }, h('img', { src: './kkakkaba-symbol.svg', alt: '' }), h('span', { class: 'att__coin' }, 'P')),
      h('h2', { class: 'att__t' }, '7일 연속 출석하고 포인트 받기'),
      h('p', { class: 'att__sub' }, `오늘 ${fmtNum(attendToday(sum.attendance).base)}P · 7일째 ${fmtNum(sum.attendance.weekBonus)}P 보너스 · 하루 빠지면 처음부터`),
      board.el, amount);
    const m = openModal(card, { label: '출석 도장', onClose: () => { if (got !== null) render(); } });
    // 도장이 찍히면 금액이 튀어 오른다
    card.querySelector('.u353-go')?.addEventListener('click', () => {
      const t = setInterval(() => {
        if (got === null) return; clearInterval(t);
        amount.textContent = `+${fmtNum(got)}P`; amount.classList.add('is-on'); if (!prefersReducedMotion()) burst(card, 18); void refreshPoints(s!.points);
        toast(s!.attendance.streak === 7 ? `7일 완성! ${fmtNum(s!.attendance.weekBonus)}P 보너스` : `출석 ${fmtNum(got)}P 받았어요`);
        setTimeout(m.close, 1900);
      }, 120);
      setTimeout(() => clearInterval(t), 8000);
    });
  }
  function attendanceRow(sum: RewardSummary) {
    const a = sum.attendance;
    const board = attendanceBoard(sum, async () => { openAttendance(s!); return null; });
    // 하루 한 번 자동 팝업 (출석 전일 때만)
    const day = kstDay(Date.now());
    if (featureOn('attendance') && !a.todayClaimed && shouldShowDailyPopup(() => localStorage.getItem('kkb-att-pop'), day)) { try { localStorage.setItem('kkb-att-pop', day); } catch { /* 무시 */ } setTimeout(async () => { while (modalOpen()) await new Promise((r) => document.addEventListener('kkb-modal', r, { once: true })); if (/^#?\/?$/.test(location.hash)) openAttendance(s!); }, 400); }
    return h('div', { class: 'row row--stamp', 'data-feature': 'attendance' }, h('div', { class: 'row__wide' }, board.el, h('p', { class: 'row__meta' }, a.periodLabel)));
  }

  function timerRow(sum: RewardSummary) {
    const t = sum.timer;
    const btn = h('button', { class: 'btn', type: 'button' });
    const meta = h('p', { class: 'row__meta num' }, `오늘 ${t.claimedToday}/${t.dailyLimit}번 받았어요`);
    const paint = () => {
      const left = t.nextClaimAt ? Date.parse(t.nextClaimAt) - Date.now() : 0;
      if (t.state === 'limit') { btn.disabled = true; btn.textContent = tr('내일 다시'); return; }
      if (t.state === 'idle') { btn.disabled = false; btn.textContent = tr('타이머 시작'); return; }
      if (left > 0) { btn.disabled = true; btn.textContent = fmtClock(left); btn.setAttribute('aria-label', tr(`${Math.ceil(left / 60000)}분 후 받을 수 있어요`)); }
      else { btn.disabled = false; btn.textContent = tr('받기'); btn.removeAttribute('aria-label'); }
    };
    // 선 위에 받은 횟수를 번호로: 1…dailyLimit. 받은 칸은 채우고, 지금 기다리는 칸까지 선이 차오른다
    const fillLine = h('i', { class: 'tm-line__fill' });
    const dots = Array.from({ length: t.dailyLimit }, (_, i) => h('span', { class: `tm-dot${i < t.claimedToday ? ' is-done' : i === t.claimedToday && t.state !== 'limit' ? ' is-now' : ''}` }, String(i + 1)));
    const line = h('div', { class: 'tm-line', role: 'img', 'aria-label': `오늘 ${t.claimedToday}번째까지 받음` }, h('i', { class: 'tm-line__bar' }), fillLine, ...dots);
    const paintLine = () => {
      const n = t.dailyLimit, base = Math.min(t.claimedToday, n - 1);
      let part = 0;
      if (t.state !== 'idle' && t.state !== 'limit' && t.nextClaimAt) part = Math.max(0, Math.min(1, 1 - (Date.parse(t.nextClaimAt) - Date.now()) / (20 * 60_000)));
      fillLine.style.width = `${n > 1 ? ((t.claimedToday >= n ? n - 1 : Math.max(0, base - 1 + part)) / (n - 1)) * 100 : 0}%`;
    };
    paint(); paintLine();
    tickers.push(paint, paintLine);
    btn.addEventListener('click', () => {
      if (t.state === 'idle') void act(btn, () => api.startTimer(), '20분 뒤에 받을 수 있어요');
      else void act(btn, () => api.claimTimer(), `${t.reward}포인트를 받았어요`);
    });
    return h('div', { class: 'row', 'data-feature': 'timer' }, h('div', {}, h('p', { class: 'row__title' }, '20분마다 찾아오는 타임 혜택'), reward(t.reward), meta), btn, h('div', { class: 'row__wide' }, line));
  }

  function videoRow(sum: RewardSummary) {
    const v = sum.video;
    const fill = h('i', {}); fill.style.width = `${Math.min(100, (v.todayVideos / v.dailyLimit) * 100)}%`;
    return h('div', { class: 'row' },
      h('div', {}, h('p', { class: 'row__title' }, '영상 끝까지 보고 받기'), reward(v.points, '편당 '),
        h('p', { class: 'row__meta num' }, `광고 영상은 ${fmtNum(v.adPoints)}P · 영상마다 한 번 · 오늘 ${v.todayVideos}/${v.dailyLimit}편`)),
      h('a', { class: 'btn', href: '#/videos', role: 'button' }, '시청하기'),
      h('div', { class: 'row__wide' },
        h('div', { class: 'track track--mint', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': v.dailyLimit, 'aria-valuenow': v.todayVideos, 'aria-label': '오늘 적립한 영상 수' }, fill)));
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

  /** 오늘 미션 진행 (출석·타이머·영상·예약) — 리워드 앱들의 '오늘 할 일' 진행 표시 */
  function missionDone(sum: RewardSummary) {
    const list = [[featureOn('attendance'), sum.attendance.todayClaimed], [featureOn('timer'), sum.timer.claimedToday > 0],
      [featureOn('video'), sum.video.todayVideos > 0], [true, sum.reserve.state !== 'none']] as const;
    const on = list.filter(([f]) => f), done = on.filter(([, d]) => d).length;
    return h('span', { class: `mission-count num${done === on.length ? ' is-all' : ''}`, 'aria-label': `미션 ${on.length}개 중 ${done}개 완료` }, `${done}/${on.length} 완료`);
  }

  const top = homeTop();
  const hero = homeHero();
  const banners = homeBanners();
  const leftSlot = h('div', { class: 'tl-slot' });
  if (featureOn('perks')) void Promise.all([api.raw<Overview>('GET', '/v1/perks/overview'), import('./perks.ts')]).then(([o, m]) => set(leftSlot, m.todayLeft(o))).catch(() => {});
  const feedAd = adFeed(0); // 게임과 미션 사이 광고 한 칸 (다시 그려도 같은 칸을 쓴다)
  const tickers: (() => void)[] = [];
  function render() {
    if (!s) return;
    if (TALK) void Promise.all([import('../talk/session.ts'), import('../talk/profile-nudge.ts')]).then(([t, x]) => set(faceSlot, t.client ? x.profileBanner(t.client) : null), () => {}); // 사진이 없으면 프로필 완성 띠
    tickers.length = 0;
    set(el,
      ...(TALK ? [top.el, faceSlot, banners, h('section', { class: 'sheet', 'aria-label': '실시간 경매' }, auctionRow())] : [top.el, wallet(s), hero, banners]),
      leftSlot,
      api.mode === 'mock' ? h('p', { class: 'mock-note' }, h('b', {}, '개발용 화면'), '실제 포인트·할인권이 지급되지 않습니다.') : null,
      TALK ? null : h('section', { class: 'sheet', 'aria-labelledby': 'games' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'games' }, '게임하고 포인트 받기', exTag('예시 보상')), h('a', { class: 'link', href: '#/play' }, '전체 보기')),
        h('div', { class: 'games games--home' }, ...GAMES.map((g) => h('a', { class: `game game--${g.tone}`, href: g.href },
          h('p', { class: 'game__name' }, g.name), h('span', { class: 'game__badge num' }, g.badge))))),
      feedAd,
      h('section', { class: 'sheet', 'aria-labelledby': 'missions' },
        h('div', { class: 'sheet__head' }, h('h2', { id: 'missions' }, '오늘의 미션', exTag('예시 보상')), missionDone(s)),
        attendanceRow(s), TALK ? null : auctionRow(), videoRow(s), timerRow(s), reserveRow(s)),
      TALK ? widgets : null,
      h('p', { class: 'foot' }, `포인트는 현금으로 바꿀 수 없습니다. 하루 적립 한도는 ${shownNum('daily.total', 50000)}P(출석 별도)이며 모은 포인트는 사라지지 않습니다. 이벤트 조건은 바뀔 수 있습니다. `,
        h('a', { href: '#/history' }, '이용 조건 보기')));
  }

  async function load() {
    if (TALK) set(el, top.el, widgets); else set(el, loading(4)); // 톡 앱은 시안의 첫 화면을 바로 보인다
    try { s = await api.summary(); if (introPending()) openIntro(); render(); void maybeShowNotices(kstDay(Date.now())).finally(() => void maybeShowPopup()); } catch { set(el, TALK ? top.el : null, retryView(load), TALK ? widgets : null); }
  }
  void load();
  stopTick = everySecond(() => tickers.forEach((f) => f()));
  return { el, dispose: () => { stopTick(); top.dispose(); } };
}
