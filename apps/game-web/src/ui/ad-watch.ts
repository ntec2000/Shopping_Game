/**
 * 영상 한 편을 보는 동안의 타이머와 적립. 영상 화면과 톡 팝업 광고가 함께 쓴다.
 * 5초마다, 그리고 멈춤·끊김·끝에서 서버에 알린다. 포인트를 줄지는 서버만 정하고, 화면은 서버가 답한 것만 보여 준다.
 */
import { api, ApiFailure, type HeartbeatInput, type VideoItem, type VideoSession } from '../api/index.ts';
import { fmtNum, h, svg, toast, tr } from './dom.ts';
import { refreshPoints } from './shell.ts';
import { TALK } from '../talk/flag.ts';
import { clipSrc, ringOf } from '../talk/app/clip-link.ts';
import './ad-watch.css';

const BEAT_MS = 5000, LEN = 2 * Math.PI * 27;
export const srcOf = (v: VideoItem) => clipSrc(v.src ?? '', TALK);

/** 왼쪽 위 동그라미: 남은 초가 줄고 테두리가 찬다. 아래 알약에 받을 포인트 */
export function timer() {
  const arc = svg('circle', { cx: 32, cy: 32, r: 27, 'stroke-dasharray': LEN, 'stroke-dashoffset': LEN }), num = h('span', { class: 'aw-num num' }), pill = h('b', { class: 'aw-pill num' });
  const el = h('div', { class: 'aw', role: 'timer', 'aria-label': '남은 시간' }, svg('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' }, svg('circle', { cx: 32, cy: 32, r: 27 }), arc), num, pill);
  return { el, paint(k: number, text: string, label: string, done: boolean) {
    arc.setAttribute('stroke-dashoffset', String(LEN * (1 - k))); el.classList.toggle('is-done', done);
    if (num.textContent !== text) num.textContent = text; const t = tr(label); if (pill.textContent !== t) pill.textContent = t;
  } };
}

export interface Watch { ring: HTMLElement; stop: () => void }
/** video는 이미 주소가 있는 요소. points는 끝까지 보면 받을 포인트(서버 설정) */
export function watch(v: VideoItem, video: HTMLVideoElement, points: number, on: { end?: (say: string) => void } = {}): Watch {
  const ring = timer(); let s: VideoSession | null = null, seq = 0, raf = 0, last = 0, off = false, full = false, lost = '', queue: Promise<unknown> = Promise.resolve();
  const pos = () => Math.min(v.durationMs, Math.floor(video.currentTime * 1000));
  const paint = () => {
    const { left, k } = ringOf(video.ended ? v.durationMs : pos(), v.durationMs);
    ring.paint(v.rewarded ? 1 : k, v.rewarded ? '✓' : String(left), v.rewarded ? '받았어요' : full ? '오늘은 끝' : lost ? '적립 멈춤' : `+${fmtNum(points)}P`, !!v.rewarded);
  };
  /** 차례대로 하나씩 보낸다: 늦게 도착한 옛 알림이 새 알림을 덮지 않는다 */
  const beat = (state: HeartbeatInput['state']) => {
    const at = pos(); last = performance.now();
    return queue = queue.then(async () => {
      if (!s) return;
      try {
        const r = await api.heartbeat(s.id, { seq: ++seq, state, positionMs: at }); full = r.limitReached && !r.rewarded; lost = '';
        if (r.rewarded) v.rewarded = true;
        if (r.credited > 0) { ring.el.classList.add('is-gain'); toast(tr('포인트가 적립됐어요. +{0}P').replace('{0}', fmtNum(r.credited))); void refreshPoints(r.points); }
      } catch (e) { lost = e instanceof ApiFailure && e.code === 'SESSION_ENDED' ? '다른 화면에서 영상을 보고 있어 적립이 멈췄어요.' : '연결이 끊겨 포인트가 쌓이지 않았어요.'; if (e instanceof ApiFailure && e.code === 'SESSION_ENDED') s = null; }
      if (!off) paint();
    });
  };
  const begin = () => { queue = queue.then(async () => { s = null; seq = 0; try { s = await api.startVideo(v.id); } catch { lost = '연결이 끊겨 포인트가 쌓이지 않았어요.'; } }); void beat(video.paused ? 'paused' : 'playing'); };
  const ended = async () => { const had = !!v.rewarded; await beat('ended'); s = null; if (off) return; paint(); on.end?.(v.rewarded ? had ? '이미 포인트를 받은 영상이에요.' : '포인트를 받았어요.' : full ? '오늘 받을 수 있는 영상 포인트를 다 받았어요.' : lost || '건너뛴 곳이 있어 포인트가 쌓이지 않았어요. 처음부터 다시 봐 주세요.'); };
  const EV: [string, () => void][] = [['play', () => { if (!s && video.currentTime < 1) begin(); }], ['playing', () => void beat('playing')], ['pause', () => { if (!video.ended) void beat(document.hidden ? 'hidden' : 'paused'); }], ['waiting', () => void beat('buffering')], ['seeking', () => void beat('seek')], ['ended', () => void ended()]];
  for (const [n, f] of EV) video.addEventListener(n, f);
  const vis = () => { if (document.hidden) video.pause(); }; // 화면을 벗어나면 영상도 타이머도 멈춘다
  document.addEventListener('visibilitychange', vis);
  const frame = (t: number) => { if (off) return; if (!video.paused && s && t - last >= BEAT_MS) void beat('playing'); paint(); raf = requestAnimationFrame(frame); };
  paint(); begin(); raf = requestAnimationFrame(frame);
  return { ring: ring.el, stop: () => {
    if (off) return; off = true; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); for (const [n, f] of EV) video.removeEventListener(n, f);
    const at = pos(); video.pause(); queue = queue.then(() => s ? api.endVideo(s.id, at) : undefined).catch(() => {}).then(() => { s = null; });
  } };
}

/** 누르면 갈 곳: 앱 안 주소는 그대로, 바깥은 새 창 */
export const goLink = (href: string, label = '자세히 보기') => !href ? null : href.startsWith('#') ? h('a', { class: 'btn btn--block', href }, label) : h('a', { class: 'btn btn--block', href, target: '_blank', rel: 'noopener noreferrer' }, label);
