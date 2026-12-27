/** 걷기 단추: 누른 동안만 휴대폰 흔들림으로 걸음을 어림한다(센서가 없으면 1분에 100보로 어림). 길과 위치는 적지 않는다 */
import { fmtNum, h, toast, tr } from '../ui/dom.ts';
import { stepCounter } from './health.ts';
import { askApp, inApp } from '../ui/app-shell.ts';

/** 가장 나중에 시작한 걷기. 앞 화면의 걷기가 늦게 끝나며 새 걷기의 센서를 끄지 않게 */
let last = 0;
/** save: 끝났을 때 걸음과 분을 돌려준다. again: 적을 것이 없을 때 */
export function walkBox(save: (steps: number, min: number) => void, again: () => void, live: (steps: number) => void = () => {}): { el: HTMLElement; stop: () => void } {
  let off: (() => unknown) | null = null, busy = false, gone = false;
  const out = h('b', { class: 'num hl-clock', 'aria-live': 'polite' }, '0:00 · 0보'), btn = h('button', { type: 'button', class: 'btn btn--mint' }, '걷기 시작');
  btn.addEventListener('click', async () => {
    if (off) { off(); return; } if (busy) return; busy = true; const my = ++last, rest = () => { if (inApp() && my === last) void askApp({ do: 'steps-off' }).catch(() => {}); };
    const D = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
    if (D?.requestPermission && (await D.requestPermission().catch(() => 'denied')) !== 'granted') toast('움직임 허락이 없어 시간으로 어림해요.');
    const native = async (ask = false) => { const n = inApp() ? (await askApp({ do: 'steps', ask }).catch(() => null))?.steps : null; return typeof n === 'number' ? n : null; }, from = await native(true); // 앱은 휴대폰의 걸음 센서를 읽어 화면을 꺼도 센다. 'steps-off'를 보낼 때까지 센서를 켜 둔다
    busy = false; if (gone) { rest(); return; } // 답을 기다리는 사이 화면을 떠났다
    const c = stepCounter(), t0 = Date.now(); let sensed = from !== null, walked = 0;
    const on = (e: DeviceMotionEvent) => { const a = e.accelerationIncludingGravity; if (a?.x == null) return; if (from !== null) return; sensed = true; c.push(Math.hypot(a.x ?? 0, a.y ?? 0, a.z ?? 0), e.timeStamp); };
    const count = () => from === null ? c.count : walked, read = async () => { const n = from === null ? null : await native(); if (n !== null) walked = Math.max(walked, n - from!); };
    addEventListener('devicemotion', on); btn.textContent = tr('걷기 끝');
    const tick = window.setInterval(() => { void read(); const s = Math.floor((Date.now() - t0) / 1000), n = sensed ? count() : Math.floor(s / 60 * 100); live(n); out.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · ${fmtNum(n)}${tr('보')}${sensed ? '' : ` (${tr('어림')})`}`; }, 1000);
    off = async () => {
      removeEventListener('devicemotion', on); clearInterval(tick); off = null; const min = Math.round((Date.now() - t0) / 60_000);
      if (from !== null) { busy = btn.disabled = true; await Promise.race([read(), new Promise((ok) => setTimeout(ok, 3500))]); busy = btn.disabled = false; } // 화면을 껐다 켜고 바로 끝내도 마지막 걸음까지 센다. 앱은 3초 안에 답한다
      rest();
      btn.textContent = tr('걷기 시작'); const n = sensed ? count() : min * 100;
      if (min >= 10) void import('../talk/talk-points.ts').then((m) => m.evt('walk', `walk:${Date.now()}`)).catch(() => {});
      if (min >= 1 || n > 0) { save(n, min); toast(tr('{0}분 걸었어요').replace('{0}', String(min))); } else again();
    };
  });
  return { el: h('div', { class: 'hl-timer' }, out, btn), stop: () => { gone = true; void off?.(); } };
}
