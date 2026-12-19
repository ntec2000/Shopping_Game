import { api, ApiFailure, type HeartbeatInput, type VideoItem, type VideoSession } from '../api/index.ts';
import { closeOrBack } from '../bridge.ts';
import { fmtClock, fmtNum, h, svg, toast, tr } from '../ui/dom.ts';
import { icBack, icCC, icDown, icFlag, icMute, icPause, icPlay, icSound, icUp } from '../ui/icons.ts';
import type { Page } from '../ui/shell.ts';
import { TALK } from '../talk/flag.ts';
import { exTag, loading, retryView } from './common.ts';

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
  let seen = 0, limitReached = false, rewarded = false; // seen: 이 영상에서 본 위치(화면 표시용). 적립 판정은 서버만
  const reels: { root: HTMLElement; bar: HTMLElement; play: HTMLButtonElement; cc: HTMLElement; video: HTMLVideoElement | null }[] = [];
  const cur = () => reels[idx]?.video ?? null;

  // 포인트 코인 배지: 영상을 90%까지 보면 한 바퀴가 차고 적립된다. 아래 알약에 내 포인트
  const C_LEN = 163.4; // 2πr, r=26
  const ringFg = svg('circle', { cx: 32, cy: 32, r: 26, fill: 'none', stroke: '#30D1B4', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-dasharray': String(C_LEN), 'stroke-dashoffset': String(C_LEN) });
  const ringText = h('span', { class: 'coinring__pts num' }, '-');
  const coin = h('span', { class: 'coinring__coin', 'aria-hidden': 'true' }, 'P');
  const ring = h('div', { class: 'coinring', role: 'progressbar', 'aria-label': '이 영상 적립까지 진행', 'aria-valuemin': 0, 'aria-valuemax': 100 },
    svg('svg', { viewBox: '0 0 64 64', width: 64, height: 64 }, svg('circle', { cx: 32, cy: 32, r: 26, fill: 'rgba(0,0,0,.45)', stroke: 'rgba(255,255,255,.22)', 'stroke-width': 5 }), ringFg), coin, ringText);
  let shownPoints = -1;
  const status = h('p', { class: 'feed__status', 'aria-live': 'polite' }, '불러오는 중');
  const feed = h('div', { class: 'feed', tabindex: '-1' });
  // 화면 맨 위 한가운데: 적립까지 남은 시청 시간(크게) + 받을 포인트
  const remainEl = h('p', { class: 'feed__remain num', 'aria-hidden': 'true' }, '');
  const hud = h('div', { class: 'feed__hud' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '영상 닫기', onclick: () => closeOrBack() }, icBack()), h('div', { class: 'feed__goal' }, remainEl, status, exTag('예시 포인트')), ring);

  /** 이 영상을 본 정도(90%가 한 바퀴). 이미 적립한 영상은 꽉 찬 상태로 둔다. */
  function paintRing(_extraMs = 0) {
    const v = list[idx];
    const k = rewarded || !v ? 1 : Math.min(1, Math.max(seen, pos) / (v.durationMs * 0.9));
    ringFg.setAttribute('stroke-dashoffset', String(C_LEN * (1 - k)));
    ring.classList.toggle('is-done', rewarded);
    ring.setAttribute('aria-valuenow', String(Math.round(k * 100)));
    const left = rewarded || !v ? 0 : Math.max(0, v.durationMs * 0.9 - Math.max(seen, pos));
    const txt = tr(rewarded ? '적립 완료' : v ? `${fmtClock(left)} 남음` : '');
    if (remainEl.textContent !== txt) remainEl.textContent = txt;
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
      limitReached = r.limitReached; rewarded = !!r.rewarded; seen = Math.max(seen, pos);
      const gained = r.credited;
      if (gained > 0) { toast(`영상 시청 ${gained}포인트 적립`); if (list[idx]) list[idx]!.rewarded = true; }
      showPoints(r.points, gained);
      status.textContent = tr(rewarded ? '적립 완료 · 다음 영상으로 넘겨 보세요' : limitReached ? '오늘 영상 적립(10편)을 다 받았어요' : `끝까지 보면 ${list[idx]?.ad ? r.summary.adPoints : r.summary.points}P`);
      paintRing();
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'SESSION_ENDED') { status.textContent = tr('다른 기기에서 재생 중이라 적립이 멈췄어요'); session = null; }
      else status.textContent = tr('연결이 끊겨 이 구간은 적립되지 않아요');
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
      rewarded = !!v.rewarded; seen = 0;
      session = await api.startVideo(v.id);
      seen = session.creditedMs;
      await beat(playing ? 'playing' : 'paused');
    } catch { status.textContent = tr('영상 정보를 불러오지 못했어요'); }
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
    reels.forEach((r) => { r.play.replaceChildren(playing ? icPause() : icPlay()); r.play.setAttribute('aria-label', tr(playing ? '일시정지' : '재생')); r.play.style.opacity = playing ? '0' : '1'; });
    void beat(playing ? 'playing' : 'paused');
  }

  function build() {
    reels.length = 0;
    feed.replaceChildren(...list.map((v, i) => {
      const frameEl = h('div', { class: 'reel__frame', 'aria-hidden': 'true' });
      let video: HTMLVideoElement | null = null;
      if (v.src) {
        video = h('video', { class: 'reel__video', src: TALK && v.src.startsWith('/') ? `https://kkakkaba.com${v.src}` : v.src, playsinline: true, loop: true, preload: i === 0 ? 'auto' : 'metadata' });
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
      mute.addEventListener('click', () => { muted = !muted; reels.forEach((r) => { if (r.video) r.video.muted = muted; }); mute.replaceChildren(muted ? icMute() : icSound()); mute.setAttribute('aria-label', tr(muted ? '소리 켜기' : '소리 끄기')); });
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
  const step = (d: number) => reels[Math.max(0, Math.min(reels.length - 1, idx + d))]?.root.scrollIntoView({ behavior: 'smooth' });
  // PC: 위·아래 버튼으로 이전·다음 영상 (모바일은 위로 밀어 넘김)
  const nav = h('div', { class: 'feed__nav' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '이전 영상', onclick: () => step(-1) }, icUp()),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '다음 영상', onclick: () => step(1) }, icDown()));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') step(1);
    if (e.key === 'ArrowUp') step(-1);
    if (e.key === ' ') { e.preventDefault(); setPlaying(!playing); }
  };
  const cleanup: (() => void)[] = [];

  async function load() {
    void api.summary().then((x) => showPoints(x.points, 0)).catch(() => {});
    el.replaceChildren(loading(2));
    try {
      const sum = await api.summary();
      limitReached = sum.video.todayVideos >= sum.video.dailyLimit;
      list = await api.videoFeed();
      if (!list.length) { el.replaceChildren(h('div', { class: 'empty' }, h('h2', {}, '지금 볼 수 있는 영상이 없어요'), h('a', { class: 'btn', href: '#/' }, '리워드로 돌아가기'))); return; }
      build();
      el.replaceChildren(feed, hud, nav);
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
