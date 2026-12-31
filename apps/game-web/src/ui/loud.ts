import { sfxOn } from './sfx.ts';

/** 영상은 소리를 켠 채로 시작한다. 앱 소리를 끈 회원에게는 소리 없이 시작한다 */
export const startMuted = () => !sfxOn();
/** 재생하고 소리가 꺼진 채인지 알려 준다. 브라우저가 소리 있는 자동 재생을 막으면 소리 없이 다시 튼다. 그것도 막히면 실패한다 */
export async function playLoud(video: HTMLVideoElement, muted: boolean): Promise<boolean> {
  video.muted = muted;
  try { await video.play(); return muted; } catch (e) {
    if (muted || !(e instanceof DOMException) || e.name !== 'NotAllowedError') throw e;
    video.muted = true; await video.play(); return true;
  }
}
