/** 쉬운 모드: 글자와 단추를 크게, 움직임과 흐르는 글은 없앤다. 이 기기에만 적용된다 */
const KEY = 'kkb-easy', root = document.documentElement;
export const easyOn = () => root.classList.contains('big-ui');
export function setEasy(on: boolean) { root.classList.toggle('big-ui', on); try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* 이번만 */ } }
try { root.classList.toggle('big-ui', localStorage.getItem(KEY) === '1'); } catch { /* 꺼진 채로 */ }
