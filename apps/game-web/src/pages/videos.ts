import { api, ApiFailure, type HeartbeatInput, type VideoItem, type VideoSession } from '../api/index.ts';
import { closeOrBack } from '../bridge.ts';
import { fmtClock, fmtNum, h, svg, toast } from '../ui/dom.ts';
import { icBack, icCC, icFlag, icMute, icPause, icPlay, icSound } from '../ui/icons.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';

/**
 * 9:16 세로 영상 피드. 까까바 영상 서버가 아직 없어 재생은 시뮬레이션이다 (mock 영상).
 * 적립은 서버가 heartbeat로 판정한다: 5초 간격 + 상태 변경 시 전송, 화면 숨김·정지·탐색은 구간을 끊는다.
 */
const HEARTBEAT_MS = 5000;

export function videosPage(): Page {
  const el = h('div', {});
  let disposed = false;
  let list: VideoItem[] = [];
  let idx = 0, playing = true, muted = true, captions = false;
  let session: VideoSession | null = null, seq = 0, pos = 0, lastFrame = 0, lastBeat = 0, raf = 0;
  let carryMs = 0, unitMs = 60_000, limitReached = false;
  const reels: { root: HTMLElement; bar: HTMLElement; play: HTMLButtonElement; cc: HTMLElement; video: HTMLVideoElement | null }[] = [];
  const cur = () => reels[idx]?.video ?? null;

  // 포인트 코인 배지: 원형 타이머가 60초마다 한 바퀴 돌고, 아래 알약에 내 포인트를 보여 준다
  const C_LEN = 163.4; // 2πr, r=26
  const ringFg = svg('circle', { cx: 32, cy: 32, r: 26, fill: 'none', stroke: '#30D1B4', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-dasharray': String(C_LEN), 'stroke-dashoffset': String(C_LEN) });
  const ringText = h('span', { class: 'coinring__pts num' }, '-');
  const coin = h('span', { class: 'coinring__coin', 'aria-hidden': 'true' }, 'P');
  const ring = h('div', { class: 'coinring', role: 'progressbar', 'aria-label': '다음 적립까지 시청 시간', 'aria-valuemin': 0, 'aria-valuemax': 60 },
    svg('svg', { viewBox: '0 0 64 64', width: 64, height: 64 }, svg('circle', { cx: 32, cy: 32, r: 26, fill: 'rgba(0,0,0,.45)', stroke: 'rgba(255,255,255,.22)', 'stroke-width': 5 }), ringFg), coin, ringText);
  let shownPoints = -1;
  const status = h('p', { class: 'feed__status', 'aria-live': 'polite' }, '불러오는 중');
  const feed = h('div', { class: 'feed', tabindex: '-1' });
  const hud = h('div', { class: 'feed__hud' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '영상 닫기', onclick: () => closeOrBack() }, icBack()), status, ring);

  /** 서버가 인정한 시간(carryMs)에, 재생 중이면 마지막 heartbeat 이후 경과분을 화면에서만 더해 부드럽게 돈다. 적립은 서버 값만. */
  function paintRing(extraMs = 0) {
    const v = limitReached ? unitMs : Math.min(unitMs, carryMs + Math.min(extraMs, HEARTBEAT_MS + 1000));
    ringFg.setAttribute('stroke-dashoffset', String(C_LEN * (1 - v / unitMs)));
    ring.setAttribute('aria-valuenow', String(Math.floor(v / 1000)));
  }
  function showPoints(p: number, gained: number) {
    if (shownPoints >= 0 && gained > 0) {
      ring.classList.remove('is-gain'); void ring.offsetWidth; ring.classList.add('is-gain');
      const pop = h('span', { class: 'coinring__pop num', 'aria-hidden': 'true' }, `+${gained}`);
      ring.append(pop); setTimeout(() => pop.remove(), 1200);
    }
    shownPoints = p; ringText.textContent = fmtNum(p);
  }

  async function beat(state: HeartbeatInput['state']) {
    if (!session) return;
    lastBeat = performance.now();
    try {
      const r = await api.heartbeat(session.id, { seq: ++seq, state, positionMs: Math.floor(pos) });
      carryMs = r.summary.carryMs; unitMs = 60_000; limitReached = r.limitReached;
      const gained = r.credited * r.summary.pointsPerUnit;
      if (gained > 0) toast(`${gained}포인트 적립`);
      showPoints(r.points, gained);
      status.textContent = limitReached ? '오늘 적립 한도에 도달했어요 · 시청은 계속할 수 있어요' : '시청 중 적립';
      paintRing();
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'SESSION_ENDED') { status.textContent = '다른 기기에서 재생 중이라 적립이 멈췄어요'; session = null; }
      else status.textContent = '연결이 끊겨 이 구간은 적립되지 않아요';
    }
  }

  async function startCurrent() {
    const v = list[idx]!;
    if (session) await api.endVideo(session.id, pos).catch(() => {});
    reels.forEach((r, i) => { if (r.video && i !== idx) r.video.pause(); });
    const vid = cur();
    if (vid) { vid.currentTime = 0; if (playing) void vid.play().catch(() => setPlaying(false)); }
    pos = 0; seq = 0; session = null;
    try {
      session = await api.startVideo(v.id);
      if (session.creditedMs >= v.durationMs - 1000) status.textContent = '이미 본 영상이라 적립되지 않아요';
      await beat(playing ? 'playing' : 'paused');
    } catch { status.textContent = '영상 정보를 불러오지 못했어요'; }
    lastFrame = performance.now();
  }

  function frame(t: number) {
    if (disposed) return;
    const dt = t - lastFrame; lastFrame = t;
    const v = list[idx];
    const vid = cur();
    if (v && vid) {
      const p = vid.currentTime * 1000;
      if (p + 1000 < pos) { void beat('ended'); pos = p; void beat('seek'); } // 반복 재생: 적립 없음
      else pos = p;
      const r = reels[idx];
      if (r && v.durationMs) r.bar.style.width = `${(pos / v.durationMs) * 100}%`;
      if (playing && !vid.paused && t - lastBeat >= HEARTBEAT_MS) void beat('playing');
      if (session) paintRing(playing && !vid.paused ? t - lastBeat : 0);
    } else if (v && playing && !document.hidden) {
      pos += Math.min(dt, 250); // 영상 파일이 없으면 재생 시뮬레이션
      if (pos >= v.durationMs) {
        void beat('ended');
        pos = 0; // 자동 반복: 서버가 이미 인정한 구간이므로 적립 없음
        void beat('seek');
      }
      const r = reels[idx];
      if (r) r.bar.style.width = `${(pos / v.durationMs) * 100}%`;
      if (t - lastBeat >= HEARTBEAT_MS) void beat('playing');
      if (session) paintRing(t - lastBeat);
    }
    raf = requestAnimationFrame(frame);
  }

  function setPlaying(p: boolean) {
    playing = p;
    const vid = cur();
    if (vid) { if (p) void vid.play().catch(() => {}); else vid.pause(); }
    reels.forEach((r) => { r.play.replaceChildren(playing ? icPause() : icPlay()); r.play.setAttribute('aria-label', playing ? '일시정지' : '재생'); r.play.style.opacity = playing ? '0' : '1'; });
    void beat(playing ? 'playing' : 'paused');
  }

  function build() {
    reels.length = 0;
    feed.replaceChildren(...list.map((v, i) => {
      const frameEl = h('div', { class: 'reel__frame', 'aria-hidden': 'true' });
      let video: HTMLVideoElement | null = null;
      if (v.src) {
        video = h('video', { class: 'reel__video', src: v.src, playsinline: true, loop: true, preload: i === 0 ? 'auto' : 'metadata' });
        video.muted = muted;
        // 버퍼링·탐색은 서버에 알려 그 구간을 끊는다
        video.addEventListener('waiting', () => { if (i === idx) void beat('buffering'); });
        video.addEventListener('playing', () => { if (i === idx) void beat('playing'); });
        video.addEventListener('seeking', () => { if (i === idx) void beat('seek'); });
        frameEl.append(video);
      }
      frameEl.style.background = `radial-gradient(120% 80% at 30% 20%, hsl(${v.hue} 75% 62%), hsl(${(v.hue + 50) % 360} 60% 22%))`;
      const play = h('button', { class: 'reel__play', type: 'button', 'aria-label': '일시정지' }, icPause());
      play.style.opacity = '0';
      play.addEventListener('click', () => setPlaying(!playing));
      frameEl.addEventListener('click', () => setPlaying(!playing));
      const bar = h('i', {});
      const cc = h('p', { class: 'reel__cc' }, `[자막] ${v.title}`);
      cc.hidden = !captions;
      const mute = h('button', { class: 'icon-btn', type: 'button', 'aria-label': muted ? '소리 켜기' : '소리 끄기' }, muted ? icMute() : icSound());
      mute.addEventListener('click', () => { muted = !muted; reels.forEach((r) => { if (r.video) r.video.muted = muted; }); mute.replaceChildren(muted ? icMute() : icSound()); mute.setAttribute('aria-label', muted ? '소리 켜기' : '소리 끄기'); });
      const ccBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': '자막 켜고 끄기', 'aria-pressed': String(captions) }, icCC());
      ccBtn.addEventListener('click', () => { captions = !captions; reels.forEach((r) => (r.cc.hidden = !captions)); ccBtn.setAttribute('aria-pressed', String(captions)); });
      const report = h('button', { class: 'icon-btn', type: 'button', 'aria-label': '영상 신고' }, icFlag());
      report.addEventListener('click', () => toast('신고가 접수됐어요. 검토 후 조치할게요'));
      const root = h('section', { class: 'reel', 'data-i': i, 'aria-roledescription': '영상', 'aria-label': `${i + 1}/${list.length} ${v.title}` },
        frameEl, play, cc,
        h('div', { class: 'reel__meta' }, h('p', {}, v.store), h('h2', {}, v.title), h('span', { class: 'reel__tag' }, `${v.tag} · ${fmtClock(v.durationMs)}${v.src ? '' : ' · 예시 화면'}`)),
        h('div', { class: 'reel__side' }, mute, ccBtn, report),
        h('div', { class: 'reel__progress', 'aria-hidden': 'true' }, bar));
      reels.push({ root, bar, play, cc, video });
      return root;
    }));
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting && e.intersectionRatio > 0.6) {
        const i = Number((e.target as HTMLElement).dataset.i);
        if (i !== idx) { idx = i; void startCurrent(); } // 스와이프 시 다음 영상 즉시 재생
      }
    }, { root: feed, threshold: [0.6] });
    reels.forEach((r) => io.observe(r.root));
    cleanup.push(() => io.disconnect());
  }

  const onVis = () => { void beat(document.hidden ? 'hidden' : playing ? 'playing' : 'paused'); };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') reels[Math.min(idx + 1, reels.length - 1)]?.root.scrollIntoView({ behavior: 'smooth' });
    if (e.key === 'ArrowUp') reels[Math.max(idx - 1, 0)]?.root.scrollIntoView({ behavior: 'smooth' });
    if (e.key === ' ') { e.preventDefault(); setPlaying(!playing); }
  };
  const cleanup: (() => void)[] = [];

  async function load() {
    void api.summary().then((x) => showPoints(x.points, 0)).catch(() => {});
    el.replaceChildren(loading(2));
    try {
      const sum = await api.summary();
      carryMs = sum.video.carryMs; limitReached = sum.video.todayUnits >= sum.video.dailyLimitUnits;
      list = await api.videoFeed();
      if (!list.length) { el.replaceChildren(h('div', { class: 'empty' }, h('h2', {}, '지금 볼 수 있는 영상이 없어요'), h('a', { class: 'btn', href: '#/' }, '리워드로 돌아가기'))); return; }
      build();
      el.replaceChildren(feed, hud);
      paintRing();
      feed.focus();
      await startCurrent();
      raf = requestAnimationFrame(frame);
    } catch { el.replaceChildren(retryView(load)); }
  }

  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('keydown', onKey);
  void load();
  return {
    el, immersive: true,
    dispose: () => {
      disposed = true; cancelAnimationFrame(raf); reels.forEach((r) => r.video?.pause()); // 뒤로 가면 영상 중지
      if (session) void api.endVideo(session.id, pos).catch(() => {});
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('keydown', onKey);
      cleanup.forEach((f) => f());
    },
  };
}
