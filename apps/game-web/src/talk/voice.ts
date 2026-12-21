// One short, local recording. No message content is sent to a speech service.
const key = 'kkb.talk.voice.v1';
let clip: HTMLAudioElement | undefined;
let last = -Infinity;
let enabled = true;
try { enabled = localStorage.getItem(key) !== 'off'; } catch { /* session only */ }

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
