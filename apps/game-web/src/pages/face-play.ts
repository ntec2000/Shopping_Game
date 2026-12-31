/** 표정 놀이방: 웃음 참기, 눈싸움, 표정 따라 하기. 카메라는 한 판 동안만 켜고, 얼굴은 이 기기 안에서만 읽는다(저장·전송 없음) */
import { mediaGate } from '../ui/media-gate.ts';
import { acts, h, set, toast, tr } from '../ui/dom.ts';
import { play } from '../ui/sfx-game.ts';
import { beat } from '../ui/sfx-beat.ts';
import type { Page } from '../ui/shell.ts';

type Mode = 'smile' | 'stare' | 'copy';
type S = Record<string, number>;
const MODES: [Mode, string, string, string][] = [['smile', '😐', '웃음 참기', '화면의 웃긴 말을 보고도 웃지 않고 버텨요.'], ['stare', '👀', '눈싸움', '눈을 깜빡이면 끝나요.'], ['copy', '🤪', '표정 따라 하기', '나오는 표정을 3초 안에 따라 해요.']];
const JOKES = ['🐮 소가 웃으면? 우하하', '🍞 빵이 놀라면? 빵 터져요', '🐝 벌이 결혼하면? 꿀혼', '🍎 사과가 웃으면? 풋사과', '🐟 물고기가 노래하면? 참치~', '🥒 오이가 화나면? 오이씨!', '🐧 펭귄이 다니는 중학교는? 냉방중', '🦷 이가 웃으면? 이히히'];
const g = (s: S, k: string) => s[k] ?? 0, avg = (s: S, a: string, b: string) => (g(s, a) + g(s, b)) / 2;
/** 따라 할 표정: 평소 표정(b)보다 확실히 달라야 인정 */
export const POSES: [string, string, (s: S, b: S) => boolean][] = [
  ['😁', '활짝 웃기', (s, b) => avg(s, 'mouthSmileLeft', 'mouthSmileRight') > Math.max(0.55, avg(b, 'mouthSmileLeft', 'mouthSmileRight') + 0.3)],
  ['😮', '입 크게 벌리기', (s, b) => g(s, 'jawOpen') > g(b, 'jawOpen') + 0.35],
  ['😉', '한쪽 눈 감기', (s) => Math.abs(g(s, 'eyeBlinkLeft') - g(s, 'eyeBlinkRight')) > 0.45],
  ['😗', '뽀뽀 입', (s, b) => g(s, 'mouthPucker') > g(b, 'mouthPucker') + 0.4],
  ['😠', '눈썹 찌푸리기', (s, b) => avg(s, 'browDownLeft', 'browDownRight') > avg(b, 'browDownLeft', 'browDownRight') + 0.3],
  ['😲', '눈썹 올리기', (s, b) => g(s, 'browInnerUp') > g(b, 'browInnerUp') + 0.35],
];
/** 웃음 참기·눈싸움에서 졌는지 */
export const lostAt = (mode: 'smile' | 'stare', s: S, b: S) => mode === 'smile'
  ? avg(s, 'mouthSmileLeft', 'mouthSmileRight') > Math.max(0.45, avg(b, 'mouthSmileLeft', 'mouthSmileRight') + 0.25)
  : Math.max(g(s, 'eyeBlinkLeft'), g(s, 'eyeBlinkRight')) > Math.max(0.55, Math.max(g(b, 'eyeBlinkLeft'), g(b, 'eyeBlinkRight')) + 0.3);
const BEST = 'kkb-face-best', wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const best = (): S => { try { return JSON.parse(localStorage.getItem(BEST) ?? '{}') as S; } catch { return {}; } };

export function facePlayPage(): Page {
  const el = h('div', { class: 'fp' }); let stopNow = () => {}; const gate = mediaGate();
  const menu = () => set(el, h('section', { class: 'sheet' }, h('h2', {}, '표정 놀이방'), h('p', { class: 'muted' }, '카메라로 내 표정을 읽어요. 얼굴은 이 기기 안에서만 보고, 찍거나 보내지 않아요. 밝은 곳에서 얼굴 정면을 보여 주세요.'),
    ...MODES.map(([k, em, name, how]) => h('button', { type: 'button', class: 'talk-row fp-mode', onclick: () => void run(k) }, h('span', { class: 'fp-em', 'aria-hidden': 'true' }, em), h('span', { class: 'talk-row__t' }, h('b', {}, name), h('small', {}, `${tr(how)}${best()[k] ? ` · ${tr('최고')} ${best()[k]}` : ''}`))))));
  async function run(mode: Mode) {
    let got: MediaStream | null; try { got = await gate.open(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 }, audio: false })); } catch { toast('카메라를 켜지 못했어요. 브라우저에서 카메라를 허락해 주세요.', 'err'); return; }
    if (!got) return; const stream = got;
    let stopped = false; const drum = beat(mode === 'copy' ? 'bounce' : 'think'); const stop = () => { stopped = true; drum.stop(); stream.getTracks().forEach((t) => t.stop()); }; stopNow = stop;
    const v = h('video', { class: 'fp-video', playsinline: true, muted: true, autoplay: true }) as HTMLVideoElement; v.srcObject = stream;
    const say = h('p', { class: 'fp-say', 'aria-live': 'polite' }, '평소 표정으로 2초만 있어 주세요'), big = h('p', { class: 'fp-big' });
    set(el, h('section', { class: 'sheet fp-stage' }, v, big, say, h('button', { type: 'button', class: 'btn btn--line', onclick: () => { stop(); menu(); } }, '그만하기')));
    try { await v.play(); } catch { /* 자동 재생이 막혀도 프레임은 읽힌다 */ }
    const { faceScores } = await import('../talk/video-fx.ts');
    const read = async (): Promise<S | null> => { drum.touch(); try { return await faceScores(v); } catch { return null; } };
    const base: S = {}; let n = 0; const t0 = performance.now(); // 2초 동안 평소 표정을 재서 기준으로 삼는다
    while (!stopped && performance.now() - t0 < 2000) { const s = await read(); if (s) { n++; for (const [k, x] of Object.entries(s)) base[k] = (base[k] ?? 0) + x; } await wait(80); }
    if (stopped) return; if (!n) { stop(); toast('얼굴을 찾지 못했어요. 밝은 곳에서 다시 해 주세요.', 'err'); menu(); return; }
    for (const k of Object.keys(base)) base[k] = base[k]! / n;
    let score = 0, lost = false, miss = 0; drum.start(); const start = performance.now();
    if (mode === 'copy') {
      for (let round = 0; round < 8 && !stopped; round++) {
        const p = POSES[Math.floor(Math.random() * POSES.length)]!; big.textContent = p[0]; say.textContent = tr(p[1]); const until = performance.now() + 3000; let ok = false;
        while (!stopped && performance.now() < until && !ok) { const s = await read(); ok = !!s && p[2](s, base); await wait(60); }
        if (ok) { score++; play('correct'); } else play('wrong'); await wait(400);
      }
    } else {
      let j = 0, nextJoke = 0;
      while (!stopped && !lost && performance.now() - start < 60_000) {
        if (mode === 'smile' && performance.now() > nextJoke) { big.textContent = tr(JOKES[j++ % JOKES.length]!); nextJoke = performance.now() + 3500; }
        const s = await read(); if (!s) { if (++miss > 25) lost = true; await wait(50); continue; } miss = 0;
        lost = lostAt(mode, s, base); score = Math.floor((performance.now() - start) / 1000); say.textContent = tr('{0}초 버티는 중').replace('{0}', String(score)); await wait(50);
      }
    }
    if (stopped) return; stop();
    void import('../talk/talk-points.ts').then((m) => m.evt('play', `play:${Date.now()}`)).catch(() => {}); // 참여 포인트(서버가 하루 횟수로 막음)
    const b = best(), top = score > (b[mode] ?? 0); if (top) localStorage.setItem(BEST, JSON.stringify({ ...b, [mode]: score })); play(top ? 'win' : 'lose');
    set(el, h('section', { class: 'sheet fp-done' }, h('p', { class: 'fp-big' }, lost ? (mode === 'smile' ? '😆' : '😵') : '🎉'),
      h('h2', {}, mode === 'copy' ? tr('{0}개 성공 (8개 중)').replace('{0}', String(score)) : tr('{0}초').replace('{0}', String(score))), top ? h('p', {}, '내 최고 기록이에요!') : null,
      acts(h('button', { type: 'button', class: 'btn btn--block', onclick: () => void run(mode) }, '다시 하기'), h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: menu }, '다른 놀이'))));
  }
  menu();
  return { el, title: '표정 놀이방', dispose: () => { gate.cancel(); stopNow(); } };
}
