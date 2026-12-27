/** 카메라, 마이크, 움직임 센서를 쓰는 도구. 허락은 단추를 누를 때만 묻고, 화면을 나가면 바로 끈다. 찍거나 녹음한 것을 남기지 않는다 */
import { acts, h, raw, set, svg, toast, tr } from '../ui/dom.ts';
import { readQr } from '../ui/qr.ts';
import { mediaGate } from '../ui/media-gate.ts';
import { holdScreen } from '../ui/wake-lock.ts';

export type Off = (f: () => void) => void;
const button = (label: string, run: () => void, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, onclick: run }, label);
/** 화면이 저절로 꺼지지 않게 한다 */
export function awake(off: Off) { off(holdScreen()); }
type Lens = MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number } };

/** 카메라 화면 하나. front를 바꾸면 다시 켠다 */
function lens(off: Off) {
  const v = h('video', { playsinline: true, muted: true, autoplay: true }), gate = mediaGate(); v.muted = true;
  let s: MediaStream | null = null, gone = false;
  const stop = () => { gate.cancel(); s?.getTracks().forEach((t) => t.stop()); s = null; v.srcObject = null; };
  off(() => { gone = true; stop(); });
  return { v, stop, track: () => s?.getVideoTracks()[0], async start(front = false) {
    if (gone) return false;
    stop(); let got: MediaStream | null;
    try { got = await gate.open(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: front ? 'user' : 'environment', width: { ideal: 1920 } } })); }
    catch { throw new Error(tr('카메라를 쓸 수 있게 허락해 주세요.')); }
    if (!got) return false;
    s = got; v.srcObject = s; await v.play().catch(() => {});
    return !gone && s === got;
  } };
}
const fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'err');

export function loupeTool(off: Off): HTMLElement[] {
  const cam = lens(off), box = h('div', { class: 'tl-lens', hidden: true }, cam.v), bar = h('div', { class: 'tl-col' }), size = h('input', { type: 'range', min: 1, max: 6, step: .1, value: '2', 'aria-label': '확대' }); let front = false, still = false, torch = false;
  const look = () => { cam.v.style.transform = `scale(${front ? -Number(size.value) : size.value}, ${size.value})`; }; size.oninput = look;
  const open = (f: boolean) => { front = f; still = torch = false; void cam.start(f).then((started) => { if (started) { box.hidden = false; look(); draw(); } }, fail); };
  const draw = () => { const t = cam.track(), can = (t?.getCapabilities?.() ?? {}) as Lens; set(bar, h('label', { class: 'tl-slide' }, h('span', {}, '확대'), size), acts(button(still ? '다시 보기' : '화면 멈추기', () => { still = !still; if (still) cam.v.pause(); else void cam.v.play().catch(fail); draw(); }), can.torch ? button(torch ? '불빛 끄기' : '불빛 켜기', () => { torch = !torch; void t!.applyConstraints({ advanced: [{ torch } as MediaTrackConstraintSet] }).then(draw, () => toast('불빛을 켜지 못했어요.', 'err')); }, 'btn--line') : null, button(front ? '돋보기로' : '거울로', () => open(!front), 'btn--line'))); };
  set(bar, button('돋보기 켜기', () => open(false), 'btn--block'), button('거울 켜기', () => open(true), 'btn--line btn--block')); return [box, bar, h('p', { class: 'muted' }, '작은 글씨를 크게 보거나 거울로 써요. 화면은 남기지 않아요.')];
}
export function qrTool(off: Off, make: () => HTMLElement): HTMLElement[] {
  const cam = lens(off), box = h('div', { class: 'tl-lens', hidden: true }, cam.v), out = h('div', { role: 'status' }), K = (window as unknown as { BarcodeDetector?: new (o?: object) => { detect(x: HTMLVideoElement): Promise<{ rawValue: string }[]> } }).BarcodeDetector; let timer = 0; const quit = () => { clearInterval(timer); cam.stop(); box.hidden = true; }; off(quit);
  const show = (t: string) => { quit(); let url: URL | null = null; try { const u = new URL(t); if (/^https?:$/.test(u.protocol)) url = u; } catch { /* 주소가 아님 */ } set(out, h('div', { class: 'tl-out' }, h('small', {}, url ? '주소를 담은 코드예요. 아는 곳인지 확인하고 여세요.' : '읽은 내용'), h('b', {}, raw(t))), acts(button('복사하기', () => { void navigator.clipboard.writeText(t).then(() => toast('복사했어요.'), () => toast('복사하지 못했어요.', 'err')); }), url ? h('a', { class: 'btn btn--line', href: url.href, target: '_blank', rel: 'noopener noreferrer' }, '열기') : null)); };
  const scan = () => { if (!K) { toast('이 브라우저는 카메라로 바로 읽지 못해요. 휴대폰 기본 카메라로 찍어 주세요.', 'err'); return; } const d = new K(); set(out); box.hidden = false; void cam.start().then((started) => { if (!started) return; clearInterval(timer); timer = window.setInterval(() => { void d.detect(cam.v).then((r) => { if (r[0]?.rawValue && !box.hidden) show(r[0].rawValue); }).catch(() => {}); }, 300); }, (e) => { quit(); fail(e); }); };
  const file = () => { const i = h('input', { type: 'file', accept: 'image/*', hidden: true }); i.onchange = () => { const f = i.files?.[0]; i.remove(); if (f) void readQr(f).then((t) => { if (t) show(t); else toast('사진에서 코드를 찾지 못했어요.', 'err'); }); }; document.body.append(i); i.click(); };
  return [h('h2', {}, '코드 읽기'), box, out, acts(button('카메라로 읽기', scan), button('사진에서 읽기', file, 'btn--line')), h('h2', {}, '코드 만들기'), make()];
}
export function noiseTool(off: Off): HTMLElement[] {
  const out = h('div', { class: 'tl-big', role: 'status' }, raw('0')), bar = h('meter', { min: 0, max: 100, value: 0, 'aria-label': '소리 크기' }), say = h('p', { class: 'tl-say' }, ''), box = h('div', {}), gate = mediaGate();
  let end = () => {}, gone = false, busy = false;
  off(() => { gone = true; gate.cancel(); end(); });
  const go = async () => {
    if (gone || busy) return;
    busy = true; let cleanup = () => { busy = false; }; end = cleanup;
    try {
      let s: MediaStream | null;
      try { s = await gate.open(() => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })); }
      catch { throw new Error(tr('마이크를 쓸 수 있게 허락해 주세요.')); }
      if (!s) return;
      let x: AudioContext | null = null, timer: ReturnType<typeof setInterval> | undefined, active = true;
      end = cleanup = () => { if (!active) return; active = false; clearInterval(timer); s.getTracks().forEach((k) => k.stop()); void x?.close().catch(() => {}); busy = false; if (!gone) idle(); };
      x = new AudioContext(); await x.resume(); if (!active) return;
      const a = x.createAnalyser(), b = new Float32Array(2048); a.fftSize = 2048; x.createMediaStreamSource(s).connect(a); let low = 0;
      timer = setInterval(() => { a.getFloatTimeDomainData(b); let n = 0; for (const v of b) n += v * v; const v = Math.max(0, Math.min(100, 20 * Math.log10(Math.sqrt(n / b.length) + 1e-7) + 95)); low = low * .6 + v * .4; const k = Math.round(low); out.textContent = String(k); bar.value = k; say.textContent = tr(k < 40 ? '조용해요' : k < 60 ? '이야기하는 정도예요' : k < 75 ? '시끄러워요' : '아주 시끄러워요. 오래 있으면 귀에 좋지 않아요.'); }, 200);
      set(box, button('그만 재기', () => end(), 'btn--line btn--block'));
    } catch (e) { if (end !== cleanup) return; cleanup(); busy = false; if (!gone) fail(e); }
  };
  const idle = () => set(box, button('소리 재기', () => void go(), 'btn--block')); idle();
  return [out, bar, say, box, h('p', { class: 'muted' }, '마이크마다 달라서 어림값이에요. 정확한 소음 측정이나 신고 자료로는 쓸 수 없어요. 소리는 남기지 않아요.')];
}
export function levelTool(off: Off): HTMLElement[] {
  const dot = h('i', {}), tilt = h('div', { class: 'tl-level' }, dot), deg = h('div', { class: 'tl-big', role: 'status' }, raw('0.0°')), needle = svg('g', {}, svg('path', { d: 'M50 12 58 50H42Z', class: 'is-n' }), svg('path', { d: 'M50 88 42 50h16Z' })), dial = svg('svg', { viewBox: '0 0 100 100', role: 'img', 'aria-label': tr('나침반'), class: 'tl-dial' }, svg('circle', { cx: 50, cy: 50, r: 46 }), needle), way = h('b', { role: 'status' }), box = h('div', {}), NAMES = ['북', '북동', '동', '남동', '남', '남서', '서', '북서']; let got = false, gone = false, pending = false;
  const on = (e: DeviceOrientationEvent) => { const x = e as DeviceOrientationEvent & { webkitCompassHeading?: number }; if (e.beta === null || e.gamma === null) return; got = true; const a = Math.max(-45, Math.min(45, e.gamma)), b = Math.max(-45, Math.min(45, e.beta)), t = Math.max(Math.abs(e.beta), Math.abs(e.gamma)); if (e.type === 'deviceorientation') { dot.style.transform = `translate(${a / 45 * 88}px, ${b / 45 * 88}px)`; deg.textContent = `${t.toFixed(1)}°`; tilt.classList.toggle('is-flat', t < 1); }
    const n = x.webkitCompassHeading ?? (e.absolute && e.alpha !== null ? 360 - e.alpha : null); if (n !== null) { needle.setAttribute('transform', `rotate(${-n} 50 50)`); way.textContent = `${tr(NAMES[Math.round(n / 45) % 8]!)} ${Math.round(n) % 360}°`; } };
  const go = async () => { if (gone || pending) return; pending = true; const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent; if (D?.requestPermission && await D.requestPermission().catch(() => 'denied') !== 'granted') throw new Error(tr('움직임 센서를 쓸 수 있게 허락해 주세요.')); if (gone) return; addEventListener('deviceorientation', on); addEventListener('deviceorientationabsolute', on as EventListener); set(box, h('p', { class: 'muted' }, '휴대폰을 평평한 곳에 눕혀 주세요. 나침반이 틀리면 휴대폰을 8자로 돌려 주세요.')); const t = setTimeout(() => { if (!got) set(box, h('p', { role: 'status' }, '이 기기에는 움직임 센서가 없어요. 휴대폰에서 열어 주세요.')); }, 1500); off(() => clearTimeout(t)); };
  off(() => { gone = true; removeEventListener('deviceorientation', on); removeEventListener('deviceorientationabsolute', on as EventListener); }); set(box, button('켜기', () => void go().catch((e) => { pending = false; if (!gone) fail(e); }), 'btn--block'));
  return [h('div', { class: 'tl-two' }, h('div', {}, h('h2', {}, '수평계'), tilt, deg), h('div', {}, h('h2', {}, '나침반'), dial, way)), box];
}
