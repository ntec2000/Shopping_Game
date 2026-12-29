// 새 메시지 소리. 알림음(kkakkaba-notice.mp3)은 사용자가 직접 만든 소리다. 메시지 내용은 어디에도 보내지 않는다
import { locale, tr } from '../ui/dom.ts';
const key = 'kkb.talk.voice.v1', BUZZ = 'kkb.talk.buzz.v1', NAME = 'kkb.talk.sayname.v1', RING = 'kkb.talk.ring.v1';
/** 알림음 다음에 음성, 알림음만, 음성만 */
export const RINGS = { both: ['알림음과 음성', './kkakkaba-notice-voice.mp3'], notice: ['알림음', './kkakkaba-notice.mp3'], voice: ['까까바 음성', './kkakkaba-voice.mp3'] } as const;
export type Ring = keyof typeof RINGS;
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, on: boolean) => { try { localStorage.setItem(k, on ? 'on' : 'off'); } catch { /* session only */ } };
const isRing = (v: string | null): v is Ring => v !== null && Object.hasOwn(RINGS, v);
let ringing: Ring = ((v) => isRing(v) ? v : 'both')(read(RING));
let clip: HTMLAudioElement | undefined;
let last = -Infinity;
let lastBuzz = -Infinity;
let enabled = read(key) !== 'off', buzzing = read(BUZZ) !== 'off', naming = read(NAME) === 'on';

// 브라우저는 첫 터치 전에는 소리를 막는다. 첫 터치 때 소리를 한 번 조용히 틀어 두면 그 뒤 새 글 소리가 난다
const unlock = () => {
  clip ??= new Audio(RINGS[ringing][1]); const a = clip; a.muted = true;
  void a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }, () => { a.muted = false; });
  void import('../ui/tones.ts').then((x) => x.wake()).catch(() => {});
};
if (typeof addEventListener === 'function') for (const t of ['pointerdown', 'keydown']) addEventListener(t, unlock, { once: true, capture: true });
export const voiceOn = () => enabled;
export const ring = () => ringing;
/** 첫 터치로 풀린 재생 칸을 그대로 쓰고 소리 파일만 바꾼다 */
export function setRing(r: Ring) { ringing = r; if (clip) clip.src = RINGS[r][1]; try { localStorage.setItem(RING, r); } catch { /* session only */ } }
export function setVoice(on: boolean) {
  enabled = on;
  if (!on) clip?.pause();
  write(key, on);
}
/** 새 메시지 진동. 앱을 보고 있을 때 울린다. 아이폰의 브라우저에는 진동 기능이 없다 */
export const canBuzz = () => typeof navigator.vibrate === 'function';
export const buzzOn = () => buzzing;
export const setBuzz = (on: boolean) => { buzzing = on; write(BUZZ, on); };
export function buzz(preview = false): boolean {
  const now = performance.now();
  if (!canBuzz() || !preview && (!buzzing || now - lastBuzz < 2500)) return false;
  lastBuzz = now; return navigator.vibrate([200, 100, 200]);
}
/** 보낸 사람 이름 읽어 주기. 처음에는 꺼져 있다. 이름이 밖으로 나가지 않게 기기 안의 목소리만 쓰고, 없으면 고른 알림 소리를 낸다 */
export const nameOn = () => naming;
export const setNameOn = (on: boolean) => { naming = on; write(NAME, on); };
const inner = () => 'speechSynthesis' in globalThis ? speechSynthesis.getVoices().find((v) => v.localService && v.lang.slice(0, 2) === locale().slice(0, 2)) : undefined;
export const canName = () => 'speechSynthesis' in globalThis;
if (naming) inner(); // 목소리 목록은 처음 물은 뒤에 채워진다
function sayName(who: string): boolean {
  const v = inner(); if (!v || speechSynthesis.speaking) return false;
  const u = new SpeechSynthesisUtterance(tr('{0}님의 새 메시지').replace('{0}', () => [...who].slice(0, 30).join(''))); u.voice = v; u.lang = v.lang; speechSynthesis.speak(u); return true;
}

export async function playVoice(preview = false, who = ''): Promise<boolean> {
  const now = performance.now();
  if (!preview && (!enabled || now - last < 2500)) return false;
  last = now;
  if (who && naming && sayName(who)) return true;
  try {
    clip ??= new Audio(RINGS[ringing][1]);
    clip.currentTime = 0;
    await clip.play();
    return true;
  } catch {
    last = -Infinity; // Browser may require a tap first.
    return false;
  }
}
