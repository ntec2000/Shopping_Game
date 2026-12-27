/** 쉬운 모드: 글자와 단추를 크게, 움직임과 흐르는 글은 없앤다. 이 기기에만 적용된다 */
const KEY = 'kkb-easy', root = document.documentElement;
/** 눈 편한 화면: 따뜻한 색을 얇게 덮는다. 0이면 끔 */
const WARM = 'kkb-warm'; let veil: HTMLElement | null = null;
export const warmth = () => { try { return Math.max(0, Math.min(60, Number(localStorage.getItem(WARM)) || 0)); } catch { return 0; } };
export function setWarm(v: number) { try { if (v) localStorage.setItem(WARM, String(v)); else localStorage.removeItem(WARM); } catch { /* 이번만 */ } if (v && !veil) { veil = document.createElement('div'); veil.className = 'warm-veil'; root.append(veil); } if (veil) { veil.hidden = !v; veil.style.opacity = String(v / 100); } }
if (warmth()) setWarm(warmth());
export const easyOn = () => root.classList.contains('big-ui');
export function setEasy(on: boolean) { root.classList.toggle('big-ui', on); try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* 이번만 */ } }
try { root.classList.toggle('big-ui', localStorage.getItem(KEY) === '1'); } catch { /* 꺼진 채로 */ }
