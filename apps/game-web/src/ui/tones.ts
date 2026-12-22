/** 전화벨과 알람 소리. 음표로 직접 만들어 내므로 음원 파일도 저작권도 없다 */
type Note = readonly [freq: number, at: number, len: number]; // 주파수, 시작(초), 길이(초)
interface Tone { name: string; wave: OscillatorType; loop: number; notes: readonly Note[] }
const run = (fs: readonly number[], gap: number, len = gap, from = 0): Note[] => fs.map((f, i) => [f, from + i * gap, len]);
export const TONES = {
  ring: { name: '전화벨', wave: 'sine', loop: 2.4, notes: [...run([880, 1109, 880, 1109, 880, 1109], .12, .11), ...run([880, 1109, 880, 1109, 880, 1109], .12, .11, .9)] },
  morning: { name: '맑은 아침', wave: 'sine', loop: 3.2, notes: run([523, 659, 784, 1047, 784, 659], .3, .6) },
  bell: { name: '작은 종', wave: 'sine', loop: 2, notes: [[1319, 0, 1.4], [1976, 0, .7], [1319, .5, 1.2]] },
  beep: { name: '디지털', wave: 'square', loop: 1.2, notes: run([1000, 1000, 1000, 1000], .16, .08) },
  birds: { name: '새소리', wave: 'sine', loop: 2.2, notes: [...run([2400, 2900, 2600, 3100], .09, .07), ...run([2500, 3000, 2700], .09, .07, .8)] },
  march: { name: '힘찬 행진', wave: 'triangle', loop: 2.4, notes: run([392, 392, 523, 523, 659, 659, 784, 784], .22, .18) },
  wave: { name: '잔잔한 물결', wave: 'sine', loop: 4, notes: run([294, 440, 587, 440], .9, 1.4) },
  robot: { name: '로봇', wave: 'sawtooth', loop: 1.8, notes: run([220, 440, 330, 660, 220, 880], .14, .1) },
  lullaby: { name: '오르골', wave: 'triangle', loop: 4.2, notes: run([784, 659, 784, 1047, 988, 784, 880, 659], .45, .7) },
  siren: { name: '큰 경보', wave: 'square', loop: 1.2, notes: run([740, 988], .5, .48) },
} as const satisfies Record<string, Tone>;
export type ToneId = keyof typeof TONES;
export const isTone = (v: unknown): v is ToneId => typeof v === 'string' && Object.hasOwn(TONES, v);

let ctx: AudioContext | null = null;
/** 브라우저는 화면을 한 번 누른 뒤에만 소리를 낸다 */
/** 같은 tag로 다시 와도 소리·진동이 나게(같은 방에 두 번째 글이 오면 조용히 바뀌던 것). 브라우저마다 받는 값만 쓴다 */
export const LOUD = { renotify: true, vibrate: [200, 100, 200] } as NotificationOptions;
/** 첫 터치 때 소리 장치를 깨워 둔다(브라우저는 터치 전 소리를 막는다) */
export const wake = () => void audio();
function audio() { try { ctx ??= new AudioContext(); void ctx.resume().catch(() => {}); } catch { return null; } return ctx; }
/** 멈출 때까지 되풀이한다. gentle이면 30초 동안 점점 커진다. 돌려준 것을 부르면 멈춘다 */
export function playTone(id: ToneId, o: { volume?: number; gentle?: boolean; once?: boolean; buzz?: boolean } = {}): () => void {
  const t: Tone = TONES[id], c = audio(), gain = c?.createGain(), top = Math.min(1, Math.max(0, o.volume ?? .7)) * .35;
  if (c && gain) { gain.connect(c.destination); if (o.gentle) { gain.gain.setValueAtTime(top * .08, c.currentTime); gain.gain.linearRampToValueAtTime(top, c.currentTime + 30); } else gain.gain.value = top; }
  const bar = () => {
    if (o.buzz) navigator.vibrate?.([300, 200, 300]);
    if (!c || !gain || c.state !== 'running') return;
    for (const [f, at, len] of t.notes) {
      const osc = c.createOscillator(), g = c.createGain(), s = c.currentTime + at;
      osc.type = t.wave; osc.frequency.value = f; g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(1, s + .015); g.gain.exponentialRampToValueAtTime(.001, s + len);
      osc.connect(g).connect(gain); osc.start(s); osc.stop(s + len + .02);
    }
  };
  if (c?.state === 'running') bar(); else { if (o.buzz) bar(); void c?.resume().then(bar).catch(() => {}); }
  const timer = o.once ? 0 : setInterval(bar, t.loop * 1000);
  return () => { clearInterval(timer); if (o.buzz) navigator.vibrate?.(0); if (gain) { gain.gain.cancelScheduledValues(0); gain.gain.value = 0; setTimeout(() => gain.disconnect(), 100); } };
}
