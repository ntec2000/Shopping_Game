// One short, local recording. No message content is sent to a speech service.
const key = 'kkb.talk.voice.v1';
let clip: HTMLAudioElement | undefined;
let last = -Infinity;
let enabled = true;
try { enabled = localStorage.getItem(key) !== 'off'; } catch { /* session only */ }

// 브라우저는 첫 터치 전에는 소리를 막는다. 첫 터치 때 소리를 한 번 조용히 틀어 두면 그 뒤 새 글 소리가 난다
const unlock = () => {
  clip ??= new Audio('./kkakkaba-voice.mp3'); const a = clip; a.muted = true;
  void a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }, () => { a.muted = false; });
  void import('../ui/tones.ts').then((x) => x.wake()).catch(() => {});
};
if (typeof addEventListener === 'function') for (const t of ['pointerdown', 'keydown']) addEventListener(t, unlock, { once: true, capture: true });
export const voiceOn = () => enabled;
export function setVoice(on: boolean) {
  enabled = on;
  if (!on) clip?.pause();
  try { localStorage.setItem(key, on ? 'on' : 'off'); } catch { /* session only */ }
}

export async function playVoice(preview = false): Promise<boolean> {
  const now = performance.now();
  if (!preview && (!enabled || now - last < 2500)) return false;
  last = now;
  try {
    clip ??= new Audio('./kkakkaba-voice.mp3');
    clip.currentTime = 0;
    await clip.play();
    return true;
  } catch {
    last = -Infinity; // Browser may require a tap first.
    return false;
  }
}
